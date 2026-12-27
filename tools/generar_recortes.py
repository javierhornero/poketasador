"""Recortes simulados para la huella y el idioma (cache/recortes): entreno, prueba y ajenas."""
import multiprocessing as mp

import cv2
import numpy as np

import comun as c
import sintetico as s

W, H = 320, 448
JUEGOS = {  # nombre: (occidentales, japonesas, cuántos, semilla)
    'prueba': (c.INDICE_OCC, c.INDICE_JA, 4000, 50_000_000),
    'ajenas': (c.AJENAS_OCC, c.AJENAS_JA, 900, 60_000_000),
    'entreno': (c.ENTRENO_OCC, c.ENTRENO_JA, 22000, 70_000_000),
}


def lista(juego):
    """Cartas distintas (ES e EN son la misma). Las posiciones son la etiqueta de cada recorte."""
    occ, ja = JUEGOS[juego][:2]
    return c.cartas('es', occ) + c.cartas('ja', ja)


def _ini(juego):
    global L
    cv2.setNumThreads(1)
    L = lista(juego)


def _hacer(semilla):
    rng = np.random.default_rng(semilla)
    ja = [i for i, x in enumerate(L) if x['lang'] == 'ja']
    while True:
        lang = int(rng.choice(3, p=[.37, .37, .26]))  # 0 es, 1 en, 2 ja
        k = int(rng.integers(ja[0], len(L)) if lang == 2 else rng.integers(0, ja[0]))
        im = c.leer(c.ruta_imagen(['es', 'en', 'ja'][lang], L[k]['id']))
        if im is not None:
            break
    ancho = float(np.exp(rng.uniform(np.log(85), np.log(520))))
    return s.recorte(rng, im, ancho, (W, H)), k, lang, ancho


if __name__ == '__main__':
    d = c.CACHE / 'recortes'
    d.mkdir(parents=True, exist_ok=True)
    for j, (_, _, n, base) in JUEGOS.items():
        X = np.lib.format.open_memmap(d / f'{j}_x.npy', 'w+', np.uint8, (n, H, W, 3))
        Y = np.zeros((n, 3), np.float32)
        with mp.Pool(7, _ini, (j,)) as p:
            for i, (x, *y) in enumerate(p.imap(_hacer, range(base, base + n), 32)):
                X[i], Y[i] = x, y
        np.save(d / f'{j}_y.npy', Y)
        print(j, n, flush=True)
