"""Ajusta las esquinas de cada carta: mira el recorte con margen y corrige el cuadro del detector.

  python refinador.py datos | entrenar [pasos] | medir | exportar
"""
import multiprocessing as mp
import sys
import time

import cv2
import numpy as np
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F

import comun as c

W, H, MG = 128, 176, .14  # recorte y margen alrededor de la carta (en fracción de su tamaño)
PESOS = c.CACHE / 'refinador.pt'
# Dónde caen las esquinas si el detector acierta.
BASE = np.float32([[MG, MG], [1 + MG, MG], [1 + MG, 1 + MG], [MG, 1 + MG]]) / (1 + 2 * MG) * [W, H]


def recortar(img, q):
    """Recorte enderezado con margen, y la homografía recorte -> imagen."""
    M = cv2.getPerspectiveTransform(BASE.astype(np.float32), q.astype(np.float32))
    lado = np.linalg.norm(q[1] - q[0])
    if lado > 1.6 * W:  # reducir antes, para no perder detalle a saltos
        z = 1.2 * W / lado
        img = cv2.resize(img, None, fx=z, fy=z, interpolation=cv2.INTER_AREA); M = np.diag([z, z, 1]) @ M
        return cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), np.diag([1 / z, 1 / z, 1]) @ M
    return cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), M


def _hacer(semilla):
    import generar_escenas as g
    import sintetico as s
    rng = np.random.default_rng(semilla)
    img, Q, _ = s.escena(rng, g._tomar, g.FONDOS, 576, 1024)
    X, Y = [], []
    for q in Q[rng.permutation(len(Q))[:8]]:
        a = np.linalg.norm(q[1] - q[0])
        if a < 55:
            continue
        m = q + rng.normal(0, .032 * a, 2) + rng.normal(0, .028 * a, (4, 2)) + (q - q.mean(0)) * rng.normal(0, .03)
        x, M = recortar(img, m)
        y = cv2.perspectiveTransform(q.reshape(-1, 1, 2), np.linalg.inv(M).astype(np.float32)).reshape(4, 2)
        if np.abs(y - BASE).max() < 40:
            X.append(x); Y.append((y - BASE) / W)
    return np.uint8(X).reshape(-1, H, W, 3), np.float32(Y).reshape(-1, 4, 2)


def datos():
    import generar_escenas as g
    for nombre, n, base, prueba in (('prueba', 250, 90_000_000, True), ('entreno', 7000, 80_000_000, False)):
        t = time.time()
        with mp.Pool(6, g._preparar, (prueba,)) as p:
            R = list(p.imap(_hacer, range(base, base + n), 16))
        np.save(c.CACHE / f'escenas/ref_{nombre}_x.npy', np.concatenate([r[0] for r in R]))
        np.save(c.CACHE / f'escenas/ref_{nombre}_y.npy', np.concatenate([r[1] for r in R]))
        print(nombre, sum(len(r[0]) for r in R), f'{time.time()-t:.0f}s', flush=True)


class Refinador(nn.Module):
    def __init__(self, pre=False):
        super().__init__()
        self.base = timm.create_model('mobilenetv3_small_100', pretrained=pre, features_only=True, out_indices=(3,))
        n = self.base.feature_info.channels()[-1]
        self.conv = nn.Sequential(nn.Conv2d(n, 48, 1, bias=False), nn.BatchNorm2d(48), nn.ReLU(inplace=True))
        self.fc = nn.Sequential(nn.Linear(48 * 88, 192), nn.ReLU(inplace=True), nn.Linear(192, 8))
        self.register_buffer('m', torch.tensor([.485, .456, .406]).view(1, 3, 1, 1))
        self.register_buffer('d', torch.tensor([.229, .224, .225]).view(1, 3, 1, 1))

    def forward(self, x):  # RGB 0..1 -> corrección de las 4 esquinas, en anchos de recorte
        return self.fc(self.conv(self.base((x - self.m) / self.d)[0]).flatten(1)) * .1


def ten(X):
    return torch.from_numpy(np.ascontiguousarray(X[..., ::-1])).permute(0, 3, 1, 2).float() / 255


def entrenar(pasos):
    torch.manual_seed(0); rng = np.random.default_rng(0)
    X = np.load(c.CACHE / 'escenas/ref_entreno_x.npy'); Y = np.load(c.CACHE / 'escenas/ref_entreno_y.npy')
    red = Refinador(True).to(memory_format=torch.channels_last)
    opt = torch.optim.AdamW(red.parameters(), 1e-3, weight_decay=.02)
    lr = torch.optim.lr_scheduler.OneCycleLR(opt, 2.5e-3, total_steps=pasos, pct_start=.1)
    t0, ac = time.time(), 0.
    for n in range(1, pasos + 1):
        i = rng.integers(0, len(X), 64)
        x = (ten(X[i]) * torch.empty(64, 3, 1, 1).uniform_(.8, 1.2)).clamp(0, 1).contiguous(memory_format=torch.channels_last)
        red.train(); l = F.smooth_l1_loss(red(x), torch.from_numpy(Y[i]).flatten(1), beta=.01)
        opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(red.parameters(), 2); opt.step(); lr.step(); ac += l.item()
        if n % 200 == 0:
            print(f'{n}/{pasos} {ac/200:.5f} {time.time()-t0:.0f}s', flush=True); ac = 0.; torch.save(red.state_dict(), PESOS)
    medir(red)


def cargar():
    r = Refinador(); r.load_state_dict(torch.load(PESOS)); return r.eval()


@torch.no_grad()
def medir(red=None):
    red = (red or cargar()).eval()
    X = np.load(c.CACHE / 'escenas/ref_prueba_x.npy'); Y = np.load(c.CACHE / 'escenas/ref_prueba_y.npy')
    P = torch.cat([red(ten(X[i:i + 64])) for i in range(0, len(X), 64)]).numpy().reshape(-1, 4, 2)
    e = lambda D: np.linalg.norm(D, axis=2).mean(1) * (1 + 2 * MG)
    a, b = e(Y), e(P - Y)
    print(f'>> error de esquinas: antes {np.median(a):.2%} (p90 {np.quantile(a,.9):.2%}) -> después {np.median(b):.2%} (p90 {np.quantile(b,.9):.2%}) del ancho, {len(X)} cartas')


def exportar():
    f = c.CACHE / 'refinador.onnx'
    torch.onnx.export(cargar(), torch.zeros(2, 3, H, W), str(f), input_names=['x'], output_names=['ajuste'], opset_version=17,
                      dynamo=False, dynamic_axes={'x': {0: 'n'}, 'ajuste': {0: 'n'}})
    print(f, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    torch.set_num_threads(int(__import__('os').environ.get('HILOS', 8)))
    {'datos': datos, 'entrenar': lambda: entrenar(int(sys.argv[2]) if len(sys.argv) > 2 else 2500), 'medir': medir, 'exportar': exportar}[sys.argv[1]]()
