"""Recortes simulados para la huella y el idioma (cache/recortes): entreno, prueba y ajenas."""
import multiprocessing as mp
import sys

import cv2
import numpy as np

import comun as c
import sintetico as s

W, H = 320, 448
def _resto(todas, fuera):
    return [s for s in todas if s not in fuera]


JUEGOS = {  # nombre: (occidentales, japonesas, cuántos, semilla)
    'prueba': (c.PRUEBA_OCC, c.PRUEBA_JA, 4000, 50_000_000),
    'ajenas': (c.AJENAS_OCC, c.AJENAS_JA, 900, 60_000_000),
    'entreno': (c.ENTRENO_OCC, c.ENTRENO_JA, 22000, 70_000_000),
    # Todas las épocas menos las retenidas, y las retenidas para medir.
    'epocas': (_resto(c.indice_occ(), c.RETENIDAS_OCC), _resto(c.indice_ja(), c.RETENIDAS_JA), 30000, 100_000_000),
    'retenidas': (c.RETENIDAS_OCC, c.RETENIDAS_JA, 3000, 140_000_000),
    # Cartas de cualquier época que los modelos no han visto, para medir con el catálogo entero.
    'global': (_resto(c.indice_occ(), c.ENTRENO_OCC), _resto(c.indice_ja(), c.ENTRENO_JA), 5000, 40_000_000),
}


def lista(juego):
    """Cartas distintas (ES e EN son la misma). Las posiciones son la etiqueta de cada recorte."""
    occ, ja = JUEGOS[juego][:2]
    es = {x['id']: x for x in c.cartas('es', occ)}
    en = {x['id']: x for x in c.cartas('en', occ)}
    # Una entrada por carta occidental; «lang» es el idioma del que hay ficha.
    return list({**en, **es}.values()) + c.cartas('ja', ja)


def _ini(juego):
    global L, PROPIAS
    cv2.setNumThreads(1)
    L = lista(juego)
    # Solo imágenes de TCGdex: las de completar.py no se usan para entrenar.
    occ, ja = JUEGOS[juego][:2]
    PROPIAS = {(l, x['id']) for l, g in (('es', occ), ('en', occ), ('ja', ja)) for x in c.cartas(l, g) if x.get('image')}


def _hacer(semilla):
    rng = np.random.default_rng(semilla)
    ja = [i for i, x in enumerate(L) if x['lang'] == 'ja']
    while True:
        lang = int(rng.choice(3, p=[.37, .37, .26]))  # 0 es, 1 en, 2 ja
        k = int(rng.integers(ja[0], len(L)) if lang == 2 else rng.integers(0, ja[0]))
        l = ['es', 'en', 'ja'][lang]
        im = c.leer(c.ruta_imagen(l, L[k]['id'])) if (l, L[k]['id']) in PROPIAS else None
        if im is not None:
            break
    ancho = float(np.exp(rng.uniform(np.log(85), np.log(520))))
    return s.recorte(rng, im, ancho, (W, H)), k, lang, ancho


if __name__ == '__main__':
    d = c.CACHE / 'recortes'
    d.mkdir(parents=True, exist_ok=True)
    for j, (_, _, n, base) in JUEGOS.items():
        if sys.argv[1:] and j not in sys.argv[1:]:
            continue
        X = np.lib.format.open_memmap(d / f'{j}_x.npy', 'w+', np.uint8, (n, H, W, 3))
        Y = np.zeros((n, 3), np.float32)
        with mp.Pool(7, _ini, (j,)) as p:
            for i, (x, *y) in enumerate(p.imap(_hacer, range(base, base + n), 32)):
                X[i], Y[i] = x, y
        np.save(d / f'{j}_y.npy', Y)
        print(j, n, flush=True)
