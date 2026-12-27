"""Vídeos simulados para probar la app entera: la cámara recorre páginas con idiomas mezclados.

Cada vídeo (cache/videos/*.mjpeg) lleva al lado un .json con las cartas correctas por casilla.
"""
import json
import math
import multiprocessing as mp
import sys

import cv2
import numpy as np

import comun as c
import sintetico as s

W, H, FPS, SEG = 1080, 1920, 15, 7
# nombre: (columnas, filas, ajenas, llenado, luz difícil)
VIDEOS = {f'pagina{i}': (3, 3, False, 1.0, i % 3 == 2) for i in range(8)}
VIDEOS |= {'doble0': (6, 3, False, .97, False), 'doble1': (6, 3, False, .97, False), 'sola0': (1, 1, False, .8, False), 'ajenas0': (3, 3, True, 1.0, False), 'ajenas1': (3, 3, True, 1.0, False)}
# Cartas de todas las épocas (expansiones que los modelos no han visto).
VIDEOS |= {f'epoca{i}': (3, 3, False, 1.0, i % 3 == 2) for i in range(8)} | {'epocadoble0': (6, 3, False, .97, False)}


def hacer(nombre):
    cv2.setNumThreads(1)
    col, fil, ajenas, llenar, dificil = VIDEOS[nombre]
    rng = np.random.default_rng(sum(map(ord, nombre)) * 77)
    occ, ja = (c.AJENAS_OCC, c.AJENAS_JA) if ajenas else (c.PRUEBA_OCC, c.PRUEBA_JA)
    if nombre.startswith('epoca'):
        occ, ja = c.RETENIDAS_OCC, c.RETENIDAS_JA
    grupos = {'es': c.cartas('es', occ), 'en': c.cartas('en', occ), 'ja': c.cartas('ja', ja)}
    idiomas = (['es', 'en', 'ja'] * (col * fil))[:col * fil]
    rng.shuffle(idiomas)
    if col * fil == 1:
        idiomas = ['es']
    cartas = []
    for l in idiomas:
        while True:
            x = grupos[l][int(rng.integers(len(grupos[l])))]
            im = c.leer(c.ruta_imagen(l, x['id']))
            if im is not None:
                break
        im = im.astype(np.float32)
        if rng.random() < .3:
            im = s.arcoiris(rng, im)
        cartas.append((x, l, np.clip(im, 0, 255).astype(np.uint8)))
    # La hoja completa, a 9 px/mm, para luego moverla con una sola transformación.
    k, hx, hy = 9.0, s.CW + 5, s.CH + 5
    aw, ah = col * hx + 14, fil * hy + 14
    hoja = np.full((int(ah * k), int(aw * k), 3), 22 if rng.random() < .6 else 225, np.uint8)
    casillas = []
    for n, (x, l, im) in enumerate(cartas):
        i, j = divmod(n, col)
        x0, y0 = int((7 + j * hx + 2.5) * k), int((7 + i * hy + 2.5) * k)
        w, h = int(s.CW * k), int(s.CH * k)
        im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
        m = s.mascara(w, h)[..., None] > 127
        zona = hoja[y0:y0 + h, x0:x0 + w]; zona[:] = np.where(m, im, zona)
        cv2.rectangle(hoja, (x0 - 14, y0 - 14), (x0 + w + 14, y0 + h + 14), (130, 130, 130), 3)
        casillas.append({'carta': x['id'], 'idioma': l, 'nombre': x['name']})
    fondos = [i for f in sorted((c.CACHE / 'fondos').rglob('*.JPEG'))[::97] if (i := c.leer(f)) is not None]
    fondo = s._textura(rng, W, H, fondos).astype(np.uint8)
    luz = np.random.default_rng(int(rng.integers(1e9)))
    est = luz.bit_generator.state
    fase = rng.uniform(0, 6.28, 8)
    # Se deja ver la hoja entera en la parte del vídeo que cabe en la pantalla del iPhone (886 px de 1080).
    ancho_util = 886 * llenar
    z0 = min(ancho_util / hoja.shape[1], 1500 / hoja.shape[0])
    centros = []
    d = c.CACHE / 'videos'
    d.mkdir(exist_ok=True)
    with open(d / f'{nombre}.mjpeg', 'wb') as f:
        for t in range(FPS * SEG):
            q = t / FPS
            on = lambda a, b, n: a * math.sin(b * q + fase[n]) + a * .4 * math.sin(2.7 * b * q + fase[n + 1])
            z = z0 * (1 + on(.02, .7, 0))
            g = math.radians(on(2, .8, 1)); cx, cy = W / 2 + on(14, 1.1, 2), H / 2 + on(18, .9, 3)
            hw, hh = hoja.shape[1] / 2, hoja.shape[0] / 2
            px, py = on(5e-5, .6, 4), 9e-5 + on(5e-5, .5, 5)
            A = np.array([[1, 0, -hw], [0, 1, -hh], [0, 0, 1.0]])
            R = np.array([[z * math.cos(g), -z * math.sin(g), 0], [z * math.sin(g), z * math.cos(g), 0], [px, py, 1]])
            M = np.array([[1, 0, cx], [0, 1, cy], [0, 0, 1.0]]) @ R @ A
            red = cv2.resize(hoja, None, fx=.6, fy=.6, interpolation=cv2.INTER_AREA) if z < .6 else hoja
            esc = red.shape[1] / hoja.shape[1]
            im = cv2.warpPerspective(red, M @ np.diag([1 / esc, 1 / esc, 1]), (W, H), flags=cv2.INTER_LINEAR, dst=fondo.copy(), borderMode=cv2.BORDER_TRANSPARENT).astype(np.float32)
            luz.bit_generator.state = est  # misma luz y mismos reflejos en todo el vídeo
            im = s.luz(luz, im)
            im = s.reflejos(luz, im, .8 if dificil else .35)
            im = cv2.GaussianBlur(im, (0, 0), 1.3 if dificil else .8)
            im += rng.standard_normal(im.shape, np.float32) * (6 if dificil else 3)
            _, b = cv2.imencode('.jpg', np.clip(im, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
            f.write(b.tobytes())
            if t == 0:
                b.tofile(d / f'{nombre}.jpg')
    for n, x in enumerate(casillas):
        i, j = divmod(n, col); x['casilla'] = [j, i]
    (d / f'{nombre}.json').write_text(json.dumps({'columnas': col, 'filas': fil, 'ajenas': False,  # con el catálogo entero ya no hay cartas de fuera
                                                   'cartas': casillas}, ensure_ascii=False), 'utf-8')
    return nombre


if __name__ == '__main__':
    with mp.Pool(4) as p:
        for n in p.imap_unordered(hacer, [v for v in VIDEOS if not sys.argv[1:] or v.startswith(sys.argv[1])]):
            print(n, flush=True)
