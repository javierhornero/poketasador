"""Genera las escenas con las que se entrena y prueba el detector (en cache/escenas)."""
import multiprocessing as mp
import sys

import cv2
import numpy as np

import comun as c
import sintetico as s

W, H, MAX = 288, 512, 20


def _preparar(prueba):
    global CARTAS, FONDOS
    cv2.setNumThreads(1)
    rng = np.random.default_rng(1)
    occ, ja = (c.INDICE_OCC, c.INDICE_JA) if prueba else (c.ENTRENO_OCC, c.ENTRENO_JA)
    lista = c.cartas('es', occ) + c.cartas('en', occ) + c.cartas('ja', ja)
    elegidas = rng.permutation(len(lista))[:600]
    CARTAS = [cv2.resize(i, (300, 419), interpolation=cv2.INTER_AREA) for k in elegidas
              if (i := c.leer(c.ruta_imagen(lista[k]['lang'], lista[k]['id']))) is not None]
    f = sorted((c.CACHE / 'fondos').rglob('*.JPEG'))
    f = f[::9] if prueba else [x for n, x in enumerate(f) if n % 9][::3]
    FONDOS = [i for x in f if (i := c.leer(x)) is not None]


def _tomar(rng):
    return CARTAS[int(rng.integers(len(CARTAS)))], 0


def _hacer(semilla):
    img, q, _ = s.escena(np.random.default_rng(semilla), _tomar, FONDOS, W, H)
    e = np.full((MAX, 4, 2), np.nan, np.float32)
    e[:min(MAX, len(q))] = q[:MAX]
    return img, e


def generar(nombre, n, base):
    d = c.CACHE / 'escenas'
    d.mkdir(parents=True, exist_ok=True)
    X = np.lib.format.open_memmap(d / f'{nombre}_x.npy', 'w+', np.uint8, (n, H, W, 3))
    Y = np.lib.format.open_memmap(d / f'{nombre}_y.npy', 'w+', np.float32, (n, MAX, 4, 2))
    with mp.Pool(10, _preparar, (nombre == 'prueba',)) as p:
        for i, (x, y) in enumerate(p.imap(_hacer, range(base, base + n), 16)):
            X[i], Y[i] = x, y
    print(nombre, n, flush=True)


if __name__ == '__main__':
    generar('prueba', 600, 10_000_000)
    generar('entreno', int(sys.argv[1]) if len(sys.argv) > 1 else 14000, 0)
