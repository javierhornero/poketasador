"""Detector propio: centro de cada carta y sus 4 esquinas, todas las cartas a la vez.

  python detector.py entrenar [épocas]
  python detector.py medir
  python detector.py exportar
"""
import sys
import time

import numpy as np
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F

import comun as c

MEDIA = torch.tensor([.485, .456, .406]).view(3, 1, 1)
DESV = torch.tensor([.229, .224, .225]).view(3, 1, 1)
PASO = 8
ESC = 64.0  # las esquinas se predicen en unidades de 64 px
PESOS = c.CACHE / 'detector.pt'


def sep(a, b):
    return nn.Sequential(nn.Conv2d(a, a, 5, padding=2, groups=a, bias=False), nn.BatchNorm2d(a),
                         nn.Conv2d(a, b, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU(inplace=True))


class Detector(nn.Module):
    def __init__(self, pre=False):
        super().__init__()
        self.base = timm.create_model('mobilenetv3_small_100', pretrained=pre, features_only=True, out_indices=(2, 3, 4))
        ch = self.base.feature_info.channels()
        n = 64
        self.lat = nn.ModuleList(nn.Conv2d(x, n, 1) for x in ch)
        self.mez = nn.ModuleList(sep(n, n) for _ in ch)
        self.cab = nn.Sequential(sep(n, n), sep(n, n))
        self.cen = nn.Conv2d(n, 1, 1)
        self.esq = nn.Conv2d(n, 8, 1)
        nn.init.constant_(self.cen.bias, -4)
        self.register_buffer('m', MEDIA[None]); self.register_buffer('d', DESV[None])

    def forward(self, x):  # x: RGB 0..1
        a, b, d = self.base((x - self.m) / self.d)
        p = self.mez[2](self.lat[2](d))
        p = self.mez[1](self.lat[1](b) + F.interpolate(p, scale_factor=2.0, mode='nearest'))
        p = self.mez[0](self.lat[0](a) + F.interpolate(p, scale_factor=2.0, mode='nearest'))
        p = self.cab(p)
        return torch.sigmoid(self.cen(p)), self.esq(p)


def objetivos(Y, h, w):
    """Mapa de centros, esquinas relativas y peso de cada celda."""
    n = len(Y)
    gy, gx = np.mgrid[0:h, 0:w].astype(np.float32)
    px, py = gx * PASO + PASO / 2, gy * PASO + PASO / 2
    M = np.zeros((n, 1, h, w), np.float32)
    E = np.zeros((n, 8, h, w), np.float32)
    P = np.zeros((n, 1, h, w), np.float32)
    for i in range(n):
        for q in Y[i]:
            if np.isnan(q[0, 0]):
                continue
            cx, cy = q.mean(0)
            lado = min(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[3] - q[0]))
            s = max(lado * .09, 4.0)
            g = np.exp(-((px - cx) ** 2 + (py - cy) ** 2) / (2 * s * s))
            j, k = min(h - 1, int(cy // PASO)), min(w - 1, int(cx // PASO))
            g[j, k] = 1
            mejor = g > np.maximum(M[i, 0], .3)
            M[i, 0] = np.maximum(M[i, 0], g)
            for z in range(4):
                E[i, 2 * z][mejor] = ((q[z, 0] - px) / ESC)[mejor]
                E[i, 2 * z + 1][mejor] = ((q[z, 1] - py) / ESC)[mejor]
            P[i, 0][mejor] = g[mejor] * 40 / max(lado, 20)
    return map(torch.from_numpy, (M, E, P))


def entrenar(epocas):
    torch.manual_seed(0)
    X = np.load(c.CACHE / 'escenas/entreno_x.npy', mmap_mode='r'); Y = np.load(c.CACHE / 'escenas/entreno_y.npy')
    red = Detector(True).to(memory_format=torch.channels_last)
    lote = 16
    pasos = epocas * (len(X) // lote)
    opt = torch.optim.AdamW(red.parameters(), 2e-3, weight_decay=1e-2)
    lr = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=pasos, pct_start=.1)
    rng = np.random.default_rng(0)
    t0, n, media = time.time(), 0, np.zeros(2)
    for ep in range(epocas):
        orden = rng.permutation(len(X))
        for k in range(len(X) // lote):
            ids = np.sort(orden[k * lote:(k + 1) * lote])
            x, y = X[ids].copy(), Y[ids].copy()
            if rng.random() < .25:  # media vuelta
                x = x[:, ::-1, ::-1].copy(); y = np.array([x.shape[2], x.shape[1]], np.float32) - y
            xt = torch.from_numpy(x[..., ::-1].copy()).permute(0, 3, 1, 2).float() / 255
            xt = (xt * torch.empty(lote, 3, 1, 1).uniform_(.8, 1.2)).clamp(0, 1).contiguous(memory_format=torch.channels_last)
            M, E, P = objetivos(y, x.shape[1] // PASO, x.shape[2] // PASO)
            red.train()
            m, e = red(xt)
            m = m.clamp(1e-4, 1 - 1e-4)
            pos = (M == 1).float(); num = pos.sum().clamp(min=1)
            l1 = -(pos * (1 - m) ** 2 * m.log() + (1 - pos) * (1 - M) ** 4 * m ** 2 * (1 - m).log()).sum() / num
            l2 = (P * F.smooth_l1_loss(e, E, reduction='none', beta=.03)).sum() / P.sum().clamp(min=1) / 8
            opt.zero_grad(); (l1 + 12 * l2).backward()
            nn.utils.clip_grad_norm_(red.parameters(), 5); opt.step(); lr.step()
            n += 1; media += [l1.item(), l2.item()]
            if n % 100 == 0:
                print(f'{n}/{pasos} centro {media[0]/100:.3f} esquinas {media[1]/100:.4f} {time.time()-t0:.0f}s', flush=True); media[:] = 0
            if n % 300 == 0:
                torch.save(red.state_dict(), PESOS)
        torch.save(red.state_dict(), PESOS)
        medir(red, 200)


def decodificar(m, e, umbral=.35, maximo=40):
    """Mapa -> lista de (confianza, 4x2). Igual que en la app (src/vivo/detector.ts)."""
    mx = F.max_pool2d(m, 3, 1, 1)
    m = (m * (m == mx))[0, 0].numpy(); e = e[0].numpy()
    ys, xs = np.where(m > umbral)
    o = np.argsort(-m[ys, xs])[:maximo]
    r = []
    for y, x in zip(ys[o], xs[o]):
        q = e[:, y, x].reshape(4, 2) * ESC + np.array([x, y]) * PASO + PASO / 2
        lado = np.linalg.norm(q[1] - q[0])
        if all(np.hypot(*(q.mean(0) - p.mean(0))) > .45 * lado for _, p in r):
            r.append((float(m[y, x]), q))
    return r


@torch.no_grad()
def medir(red=None, n=600):
    if red is None:
        red = Detector(); red.load_state_dict(torch.load(PESOS))
    red.eval()
    X = np.load(c.CACHE / 'escenas/prueba_x.npy', mmap_mode='r'); Y = np.load(c.CACHE / 'escenas/prueba_y.npy')
    ok = tot = falsas = 0; errs = []
    for i in range(n):
        x = torch.from_numpy(X[i][..., ::-1].copy()).permute(2, 0, 1)[None].float() / 255
        d = decodificar(*red(x)); usadas = set()
        for q in Y[i]:
            if np.isnan(q[0, 0]):
                continue
            dentro = ((q >= -4) & (q <= [292, 516])).all()
            lado = np.linalg.norm(q[1] - q[0]); mejor = None
            for j, (_, p) in enumerate(d):
                er = np.linalg.norm(p - q, axis=1).mean() / lado
                if j not in usadas and er < .12 and (mejor is None or er < mejor[0]):
                    mejor = (er, j)
            if mejor:
                usadas.add(mejor[1])
            if dentro:
                tot += 1
                if mejor:
                    ok += 1; errs.append(mejor[0])
        falsas += sum(1 for j, (s, p) in enumerate(d) if j not in usadas and all(
            np.hypot(*(p.mean(0) - q.mean(0))) > .5 * np.linalg.norm(q[1] - q[0]) for q in Y[i] if not np.isnan(q[0, 0])))
    print(f'>> detectadas {ok}/{tot} = {ok/tot:.1%} | falsas {falsas} en {n} escenas | error de esquinas: mediana {np.median(errs):.2%}, p90 {np.quantile(errs,.9):.2%} del ancho', flush=True)


def exportar():
    red = Detector(); red.load_state_dict(torch.load(PESOS)); red.eval()
    f = c.CACHE / 'detector.onnx'
    torch.onnx.export(red, torch.zeros(1, 3, 512, 288), str(f), input_names=['x'], output_names=['centro', 'esquinas'],
                      opset_version=17, dynamo=False, dynamic_axes={'x': {2: 'h', 3: 'w'}, 'centro': {2: 'a', 3: 'b'}, 'esquinas': {2: 'a', 3: 'b'}})
    print(f, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    torch.set_num_threads(int(__import__('os').environ.get('HILOS', 8)))
    {'entrenar': lambda: entrenar(int(sys.argv[2]) if len(sys.argv) > 2 else 6), 'medir': medir, 'exportar': exportar}[sys.argv[1]]()
