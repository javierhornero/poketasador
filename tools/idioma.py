"""Idioma de cada carta (ES / EN / JA) mirando el texto del recorte enderezado, en gris.

  python idioma.py entrenar [pasos] | medir | exportar
"""
import sys
import time

import numpy as np
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F

import comun as c

PESOS = c.CACHE / 'idioma.pt'
NUEVO = c.CACHE / 'idioma_nuevo.pt'  # solo sustituye a PESOS si mide mejor
NOMBRES = ['ES', 'EN', 'JA']


class Idioma(nn.Module):
    """Mira la carta a 320x448; decide con la media y el máximo de todas las zonas."""

    def __init__(self, pre=False):
        super().__init__()
        self.base = timm.create_model('mobilenetv3_small_100', pretrained=pre, features_only=True, in_chans=1, out_indices=(3,))
        n = self.base.feature_info.channels()[-1]
        self.conv = nn.Sequential(nn.Conv2d(n, 128, 1, bias=False), nn.BatchNorm2d(128), nn.ReLU(inplace=True),
                                  nn.Conv2d(128, 128, 3, padding=1, groups=128, bias=False), nn.BatchNorm2d(128), nn.ReLU(inplace=True))
        self.drop = nn.Dropout(.2)
        self.fc = nn.Linear(256, 3)

    def forward(self, x):  # gris 0..1
        m = x.mean((2, 3), keepdim=True)
        d = ((x - m) ** 2).mean((2, 3), keepdim=True).sqrt() + .02
        x = self.conv(self.base((x - m) / d)[0])
        return self.fc(self.drop(torch.cat([x.mean((2, 3)), x.amax((2, 3))], 1)))


def gris(X):
    """BGR uint8 -> gris 0..1 (mismos pesos que en la app)."""
    x = torch.from_numpy(np.ascontiguousarray(X)).float()
    return ((x[..., 0] * .114 + x[..., 1] * .587 + x[..., 2] * .299) / 255)[:, None]


def entrenar(pasos):
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    X = np.load(c.CACHE / 'recortes/epocas_x.npy', mmap_mode='r'); Y = np.load(c.CACHE / 'recortes/epocas_y.npy')
    grupos = [np.where(Y[:, 1] == k)[0] for k in range(3)]
    red = (cargar() if PESOS.exists() else Idioma(True)).to(memory_format=torch.channels_last)  # sigue desde lo aprendido
    opt = torch.optim.AdamW(red.parameters(), 1e-3, weight_decay=.02)
    lr = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=pasos, pct_start=.1)
    t0, ac = time.time(), np.zeros(2)
    for n in range(1, pasos + 1):
        ids = np.sort(np.concatenate([rng.choice(g, k, replace=False) for g, k in zip(grupos, (13, 13, 6))]))
        x = gris(np.stack([X[i] for i in ids])); y = torch.from_numpy(Y[ids, 1]).long()
        red.train()
        s = red(x.contiguous(memory_format=torch.channels_last)); l = F.cross_entropy(s, y, label_smoothing=.02)
        opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(red.parameters(), 5); opt.step(); lr.step()
        ac += [l.item(), (s.argmax(1) == y).float().mean().item()]
        if n % 100 == 0:
            print(f'{n}/{pasos} pérdida {ac[0]/100:.3f} aciertos {ac[1]/100:.1%} {time.time()-t0:.0f}s', flush=True); ac[:] = 0
            torch.save(red.state_dict(), NUEVO)
    medir(red, 'retenidas')
    medir(red)


def cargar():
    red = Idioma(); red.load_state_dict(torch.load(PESOS)); return red.eval()


@torch.no_grad()
def medir(red=None, juego='prueba'):
    red = (red or cargar()).eval()
    X = np.load(c.CACHE / f'recortes/{juego}_x.npy', mmap_mode='r'); Y = np.load(c.CACHE / f'recortes/{juego}_y.npy')
    P = torch.cat([red(gris(X[i:i + 50])).softmax(1) for i in range(0, len(X), 50)]).numpy()
    y = Y[:, 1].astype(int); ok = P.argmax(1) == y; conf = P.max(1)
    print(f'>> un solo fotograma, cartas nunca vistas: {ok.mean():.2%}  (JA {ok[y==2].mean():.2%}, ES {ok[y==0].mean():.2%}, EN {ok[y==1].mean():.2%})')
    if juego in ('global', 'retenidas'):
        from generar_recortes import lista
        L = lista(juego); serie = np.array([L[int(k)]['set'] for k in Y[:, 0]])
        sg = conf > .97
        print('   por expansión, dado por seguro (>0,97) y mal:', [(s, int(np.sum(sg & ~ok & (serie == s))), int(np.sum(serie == s))) for s in sorted(set(serie), key=lambda s: -np.sum(sg & ~ok & (serie == s)))[:15]])
        for k, n in enumerate(NOMBRES):
            print(f'   {n}: confunde con', {NOMBRES[j]: int(np.sum((P.argmax(1) == j) & (y == k) & sg)) for j in range(3) if j != k}, 'de', int(np.sum((y == k) & sg)), 'seguras')
    for lo, hi in ((85, 130), (130, 200), (200, 300), (300, 520)):
        z = (Y[:, 2] >= lo) & (Y[:, 2] < hi); print(f'   ancho {lo}-{hi}px: {ok[z].mean():.1%}')
    for u in (.8, .9, .95, .97, .99):
        z = conf > u; print(f'   confianza>{u}: seguras {z.mean():.1%}, correctas {ok[z].mean():.2%}')


def exportar():
    red = cargar(); f = c.CACHE / 'idioma.onnx'
    torch.onnx.export(red, torch.zeros(2, 1, 448, 320), str(f), input_names=['x'], output_names=['idioma'], opset_version=17,
                      dynamo=False, dynamic_axes={'x': {0: 'n'}, 'idioma': {0: 'n'}})
    print(f, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    torch.set_num_threads(int(__import__('os').environ.get('HILOS', 8)))
    {'entrenar': lambda: entrenar(int(sys.argv[2]) if len(sys.argv) > 2 else 1500), 'medir': lambda: medir(None, sys.argv[2] if len(sys.argv) > 2 else 'prueba'), 'exportar': exportar}[sys.argv[1]]()
