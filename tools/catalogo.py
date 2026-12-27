"""Huellas del catálogo entero, calculadas una vez y guardadas (cache/huellas_*.npz).

  python catalogo.py          calcula las que falten
  python catalogo.py medir    aciertos contra TODO el catálogo con cartas nunca vistas
"""
import hashlib
import sys
import time

import numpy as np

import comun as c
import huella as h
from generar_recortes import JUEGOS, lista


def todas() -> dict:
    """{'es-id': huella, 'en-id': ..., 'ja-id': ...} para todas las imágenes descargadas."""
    red = h.cargar()
    marca = hashlib.sha256(h.PESOS.read_bytes()).hexdigest()[:8]
    f = c.CACHE / f'huellas_{marca}.npz'
    r = {}
    if f.exists():
        d = np.load(f); r = dict(zip(d['ids'].tolist(), d['v']))
    pend = [(l, x['id']) for l, s in (('es', c.indice_occ()), ('en', c.indice_occ()), ('ja', c.indice_ja())) for x in c.cartas(l, s)
            if f"{l}-{x['id']}" not in r and c.ruta_imagen(l, x['id']).exists()]
    from concurrent.futures import ThreadPoolExecutor
    t = time.time()
    with ThreadPoolExecutor(4) as pool:
        for i in range(0, len(pend), 512):
            P = pend[i:i + 512]
            ims = list(pool.map(lambda p: h.c.leer(c.ruta_imagen(*p)), P))
            ok = [(p, h.peq(m)) for p, m in zip(P, ims) if m is not None]
            for (p, _), v in zip(ok, h.calcular(red, [m for _, m in ok])):
                r[f'{p[0]}-{p[1]}'] = v
            if i % 5120 == 0:
                print(f'{i}/{len(pend)} {time.time()-t:.0f}s', flush=True)
    if pend:
        np.savez(f, ids=np.array(list(r)), v=np.stack(list(r.values())))
    return r


def matriz(V: dict):
    """Filas del índice: una por carta occidental (media ES/EN) y una por japonesa."""
    occ = sorted({k[3:] for k in V if k[:2] in ('es', 'en')}); ja = sorted(k[3:] for k in V if k[:2] == 'ja')
    M = np.stack([sum(V[f'{l}-{i}'] for l in ('es', 'en') if f'{l}-{i}' in V) for i in occ] + [V[f'ja-{i}'] for i in ja])
    return occ + ja, np.arange(len(occ) + len(ja)) >= len(occ), M / np.linalg.norm(M, axis=1, keepdims=True)


def medir(juego='global'):
    ids, ja, M = matriz(todas()); pos = {(b, i): n for n, (i, b) in enumerate(zip(ids, ja))}
    L = lista(juego); X, Y = h.recortes(juego); Q = h.calcular(h.cargar(), X)
    np.savez(c.CACHE / f'medir_{juego}.npz', Q=Q, Y=Y)
    S = Q @ M.T; esja = Y[:, 1] == 2; S[esja[:, None] != ja[None]] = -1
    y = np.array([pos[(e, L[int(k)]['id'])] for k, e in zip(Y[:, 0], esja)])
    K = 12; o = np.argpartition(-S, K, 1)[:, :K]; o = np.take_along_axis(o, np.argsort(-np.take_along_axis(S, o, 1), 1), 1)
    s = np.take_along_axis(S, o, 1); ok = o[:, 0] == y; t4 = (o[:, :4] == y[:, None]).any(1)
    print(f'>> {juego}: {len(ids)} cartas en el índice ({ja.sum()} japonesas) | top1 {ok.mean():.2%} top4 {t4.mean():.2%}')
    print('   parecido correcto p1/5/50', np.quantile(s[ok, 0], [.01, .05, .5]).round(3))
    g = np.einsum('nkd,nd->nk', M[o], M[o[:, 0]])  # parecido de cada candidata con la primera
    for T in (.88, .91, .94):
        gem = g > T; gem[:, 0] = True
        otra = np.where(gem, -1, s).max(1); mg = s[:, 0] - np.maximum(otra, s[:, -1])  # rival con OTRO dibujo
        m2 = s[:, 0] - s[:, 1]; sola = gem.sum(1) == 1; dentro = (gem & (o == y[:, None])).any(1)
        print(f'   gemelas >{T}: {np.mean(~sola):.1%} de las cartas tienen gemela | dibujo correcto {dentro.mean():.2%}')
        for a, b in ((.8, .07), (.8, .05), (.8, .035), (.75, .07), (.75, .05)):
            z = (s[:, 0] > a) & (mg > b); print(f'      >{a} margen >{b}: aceptadas {z.mean():.1%}, dibujo mal {np.mean(~dentro[z]):.2%} | sin gemela {np.mean(z & sola):.1%} con carta mal {np.mean(~ok[z & sola]):.2%}')
        z = (s[:, 0] > .8) & (mg > .05) & ~sola
        for a, b in ((0, .01), (.01, .02), (.02, .03), (.03, .05), (.05, 1)):
            w = z & (m2 >= a) & (m2 < b); print(f'      entre gemelas, margen {a}-{b}: {w.sum()} casos, acierta {ok[w].mean() if w.any() else 0:.1%}')
    for lo, hi in ((85, 130), (130, 200), (200, 300), (300, 520)):
        z = (Y[:, 2] >= lo) & (Y[:, 2] < hi); print(f'   ancho {lo}-{hi}: top1 {ok[z].mean():.1%} top4 {t4[z].mean():.1%} parecido p5 {np.quantile(s[z, 0], .05):.2f}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    medir(sys.argv[2] if len(sys.argv) > 2 else 'global') if 'medir' in sys.argv else print(len(todas()), 'huellas')
