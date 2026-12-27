"""Huella visual: MobileNetV3 ajustado para que la foto de una carta se parezca a su imagen oficial.

  python huella.py entrenar [pasos]
  python huella.py medir
  python huella.py exportar
"""
import sys
import time

import cv2
import numpy as np
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F

import comun as c
from generar_recortes import lista

W, H, DIM = 160, 224, 192
PESOS = c.CACHE / 'huella.pt'


class Red(nn.Module):
    """Tronco convolucional + proyección a 192 números normalizados."""

    def __init__(self, pre=False):
        super().__init__()
        self.base = timm.create_model('mobilenetv3_large_100', pretrained=pre, features_only=True, out_indices=(4,))
        n = self.base.feature_info.channels()[-1]
        self.red = nn.Sequential(nn.Conv2d(n, 96, 1, bias=False), nn.BatchNorm2d(96), nn.ReLU(inplace=True))
        self.fc = nn.Linear(96 * 35, DIM)
        self.register_buffer('m', torch.tensor([.485, .456, .406]).view(1, 3, 1, 1))
        self.register_buffer('d', torch.tensor([.229, .224, .225]).view(1, 3, 1, 1))

    def forward(self, x):  # RGB 0..1, 224x160 -> mapa 7x5
        x = self.red(self.base((x - self.m) / self.d)[0])
        return F.normalize(self.fc(x.flatten(1)), dim=1)


def peq(im):
    return cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)


def a_tensor(ims):
    return torch.from_numpy(np.ascontiguousarray(np.stack(ims)[..., ::-1])).permute(0, 3, 1, 2).float() / 255


def referencias(L):
    """Imágenes oficiales reducidas: ES (o JA) y EN de cada carta. None si falta."""
    a = [peq(i) if (i := c.leer(c.ruta_imagen('ja' if x['lang'] == 'ja' else 'es', x['id']))) is not None else None for x in L]
    b = [peq(i) if x['lang'] != 'ja' and (i := c.leer(c.ruta_imagen('en', x['id']))) is not None else None for x in L]
    return a, b


def recortes(juego):
    """Recortes a 160x224, guardados para no releer varios GB."""
    f = c.CACHE / 'recortes' / f'{juego}_160.npy'
    if not f.exists():
        X = np.load(c.CACHE / 'recortes' / f'{juego}_x.npy', mmap_mode='r')
        np.save(f, np.stack([peq(x) for x in X]))
    return np.load(f), np.load(c.CACHE / 'recortes' / f'{juego}_y.npy')


@torch.no_grad()
def calcular(red, ims):
    red.eval()
    return np.concatenate([red(a_tensor(ims[i:i + 64])).numpy() for i in range(0, len(ims), 64)])


def indice(red, L):
    """Una huella por carta: media de ES y EN si están las dos."""
    a, b = referencias(L)
    S = np.zeros((len(L), DIM), np.float32)
    for g in (a, b):
        ids = [i for i, x in enumerate(g) if x is not None]
        if ids:
            S[ids] += calcular(red, [g[i] for i in ids])
    n = np.linalg.norm(S, axis=1, keepdims=True)
    return S / np.maximum(n, 1e-6)


def entrenar(pasos):
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    L = lista('entreno'); a, b = referencias(L); X, Y = recortes('entreno')
    por = {}
    for i, y in enumerate(Y):
        por.setdefault(int(y[0]), []).append(i)
    occ = np.array([k for k in por if L[k]['lang'] != 'ja']); ja = np.array([k for k in por if L[k]['lang'] == 'ja'])
    red = Red(True).to(memory_format=torch.channels_last)
    opt = torch.optim.AdamW([{'params': red.base.parameters()}, {'params': [*red.red.parameters(), *red.fc.parameters()]}], 1e-3, weight_decay=.02)
    lr = torch.optim.lr_scheduler.OneCycleLR(opt, [6e-4, 2e-3], total_steps=pasos, pct_start=.1)
    N, t0, acum = 40, time.time(), 0.0
    for n in range(1, pasos + 1):
        g = occ if rng.random() < .64 else ja  # occidentales y japonesas no compiten: comparten dibujos
        ks = rng.choice(g, N, replace=False)
        ims = [X[por[k][int(rng.integers(len(por[k])))]] for k in ks]
        refs = [(b[k] if b[k] is not None and (a[k] is None or rng.random() < .5) else a[k]) for k in ks]
        x = a_tensor(ims + refs)
        x[:N] = (x[:N] * torch.empty(N, 3, 1, 1).uniform_(.85, 1.15)).clamp(0, 1)
        red.train()
        e = red(x.contiguous(memory_format=torch.channels_last))
        s = e[:N] @ e[N:].T * 18
        t = torch.arange(N)
        perdida = (F.cross_entropy(s, t, label_smoothing=.02) + F.cross_entropy(s.T, t, label_smoothing=.02)) / 2
        opt.zero_grad(); perdida.backward(); nn.utils.clip_grad_norm_(red.parameters(), 5); opt.step(); lr.step()
        acum += perdida.item()
        if n % 100 == 0:
            print(f'{n}/{pasos} pérdida {acum/100:.3f} {time.time()-t0:.0f}s', flush=True); acum = 0.0
            torch.save(red.state_dict(), PESOS)
    medir(red)


def cargar():
    red = Red(); red.load_state_dict(torch.load(PESOS)); return red.eval()


def medir(red=None):
    red = red or cargar()
    L = lista('prueba'); R = indice(red, L); ja = np.array([x['lang'] == 'ja' for x in L])
    X, Y = recortes('prueba'); Q = calcular(red, X)
    S = Q @ R.T
    S[(Y[:, 1] == 2)[:, None] != ja[None]] = -1  # catálogo de su idioma
    o = np.argsort(-S, 1); ok = o[:, 0] == Y[:, 0]; t4 = (o[:, :4] == Y[:, :1]).any(1)
    s1 = np.take_along_axis(S, o[:, :1], 1)[:, 0]; mg = s1 - np.take_along_axis(S, o[:, 1:2], 1)[:, 0]
    print(f'>> cartas nunca vistas en el entrenamiento: top1 {ok.mean():.2%} top4 {t4.mean():.2%}')
    for lo, hi in ((85, 130), (130, 200), (200, 300), (300, 520)):
        z = (Y[:, 2] >= lo) & (Y[:, 2] < hi); print(f'   ancho {lo}-{hi}px: top1 {ok[z].mean():.1%} top4 {t4[z].mean():.1%}')
    XA, YA = recortes('ajenas'); SA = calcular(red, XA) @ R.T
    SA[(YA[:, 1] == 2)[:, None] != ja[None]] = -1
    SA.sort(1); a1, am = SA[:, -1], SA[:, -1] - SA[:, -2]
    for u in (.5, .55, .6, .65, .7):
        for m in (.05, .1, .15):
            z, w = (s1 > u) & (mg > m), (a1 > u) & (am > m)
            print(f'   umbral {u} margen {m}: seguras {z.mean():.1%}, correctas {ok[z].mean():.2%}, ajenas aceptadas {w.mean():.2%}')


def exportar():
    red = cargar(); f = c.CACHE / 'huella.onnx'
    torch.onnx.export(red, torch.zeros(2, 3, H, W), str(f), input_names=['x'], output_names=['huella'], opset_version=17,
                      dynamo=False, dynamic_axes={'x': {0: 'n'}, 'huella': {0: 'n'}})
    print(f, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    torch.set_num_threads(int(__import__('os').environ.get('HILOS', 8)))
    {'entrenar': lambda: entrenar(int(sys.argv[2]) if len(sys.argv) > 2 else 1500), 'medir': medir, 'exportar': exportar}[sys.argv[1]]()
