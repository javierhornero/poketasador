"""Imágenes simuladas de cartas vistas por la cámara: escenas enteras y recortes.

Esquinas siempre en orden: sup-izq, sup-der, inf-der, inf-izq (de la carta, no de la foto).
"""
import math

import cv2
import numpy as np

CW, CH = 63.0, 88.0  # mm


def rnd(rng, a, b):
    return float(rng.uniform(a, b))


# ---------- Defectos de cámara ----------

def reflejos(rng, img, fuerza=1.0):
    """Manchas y bandas de luz, como en fundas y hojas de carpeta."""
    h, w = img.shape[:2]
    s = 8
    capa = np.zeros((h // s + 1, w // s + 1), np.float32)
    H, W = capa.shape
    for _ in range(int(rng.integers(1, 4))):
        if rng.random() < 0.5:
            cv2.ellipse(capa, (int(rng.integers(0, W)), int(rng.integers(0, H))),
                        (max(1, int(W * rnd(rng, .03, .25))), max(1, int(H * rnd(rng, .02, .15)))), rnd(rng, 0, 180), 0, 360,
                        rnd(rng, .3, 1), -1)
        else:
            p = (int(rng.integers(-W, 2 * W)), 0)
            q = (int(rng.integers(-W, 2 * W)), H)
            cv2.line(capa, p, q, rnd(rng, .15, .6), max(1, int(W * rnd(rng, .02, .15))))
    k = rnd(rng, .5, max(.6, W * .05))
    capa = cv2.GaussianBlur(capa, (0, 0), k)
    capa = cv2.resize(capa, (w, h))[..., None] * fuerza
    return img * (1 - capa) + 255 * capa


def arcoiris(rng, img):
    """Brillo holográfico suave."""
    h, w = img.shape[:2]
    a = rnd(rng, 0, 2 * math.pi)
    y, x = np.mgrid[0:h:4, 0:w:4].astype(np.float32)
    t = (x * math.cos(a) + y * math.sin(a)) / w * rnd(rng, 2, 14) + rnd(rng, 0, 6)
    capa = np.stack([np.sin(t), np.sin(t + 2.1), np.sin(t + 4.2)], -1)
    capa = cv2.resize(capa, (w, h))
    return img + capa * rnd(rng, 5, 38)


def luz(rng, img):
    """Exposición, contraste, temperatura de color y degradado de luz."""
    img = np.clip(img, 0, 255) / 255.0
    img = img ** rnd(rng, .65, 1.6)
    img = img * (np.array([rnd(rng, .8, 1.12), rnd(rng, .92, 1.05), rnd(rng, .85, 1.15)], np.float32) * rnd(rng, .45, 1.2))
    img = img + rnd(rng, -.03, .10)
    h, w = img.shape[:2]
    g = cv2.resize(rng.uniform(.65, 1.2, (2, 2)).astype(np.float32), (w, h))[..., None]
    return np.clip(img * g, 0, 1) * 255


def enfoque(rng, img, maximo):
    """Desenfoque o movimiento. `maximo` en píxeles."""
    r = rng.random()
    if r < .45:
        return cv2.GaussianBlur(img, (0, 0), rnd(rng, .2, max(.25, maximo)))
    if r < .7:
        n = max(2, int(rnd(rng, 1, maximo * 3) + 1))
        k = np.zeros((n, n), np.float32)
        a = rnd(rng, 0, math.pi)
        c = (n - 1) / 2
        cv2.line(k, (round(c - c * math.cos(a)), round(c - c * math.sin(a))), (round(c + c * math.cos(a)), round(c + c * math.sin(a))), 1.0)
        return cv2.filter2D(img, -1, k / max(k.sum(), 1e-6))
    return img


def sensor(rng, img):
    """Ruido y compresión."""
    img = img + rng.standard_normal(img.shape, np.float32) * rnd(rng, 0, 9)
    img = np.clip(img, 0, 255).astype(np.uint8)
    if rng.random() < .6:
        _, b = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(45, 96))])
        img = cv2.imdecode(b, cv2.IMREAD_COLOR)
    return img


# ---------- Recorte de una carta ----------

def recorte(rng, carta, ancho, salida=(320, 448), error=.014, max_desenfoque=1.3):
    """Una carta como la vería la app: capturada con `ancho` píxeles y enderezada con algo de error."""
    a = max(40, int(ancho))
    im = cv2.resize(carta, (a, round(a * CH / CW)), interpolation=cv2.INTER_AREA).astype(np.float32)
    if rng.random() < .35:
        im = arcoiris(rng, im)
    if rng.random() < .3:  # funda: menos contraste
        v = rnd(rng, .03, .22)
        im = im * (1 - v) + rnd(rng, 140, 240) * v
    im = luz(rng, im)
    if rng.random() < .45:
        im = reflejos(rng, im, rnd(rng, .3, .95))
    im = sensor(rng, enfoque(rng, im, max_desenfoque * max(1, a / 350)))
    h, w = im.shape[:2]
    W, H = salida
    # Error al situar las esquinas
    q = np.float32([[0, 0], [w, 0], [w, h], [0, h]]) + rng.normal(0, error * w, (4, 2)).astype(np.float32)
    q += rng.normal(0, error * w * .6, 2).astype(np.float32)
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [W, 0], [W, H], [0, H]]), q)
    fondo = tuple(float(x) for x in rng.integers(0, 256, 3))
    return cv2.warpPerspective(im, M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=fondo)


# ---------- Escena completa ----------

_mascaras = {}


def mascara(w, h):
    if (w, h) not in _mascaras:
        m = np.zeros((h, w), np.uint8)
        r = max(1, round(w * .045))
        cv2.rectangle(m, (r, 0), (w - r - 1, h - 1), 255, -1)
        cv2.rectangle(m, (0, r), (w - 1, h - r - 1), 255, -1)
        for x, y in ((r, r), (w - r - 1, r), (r, h - r - 1), (w - r - 1, h - r - 1)):
            cv2.circle(m, (x, y), r, 255, -1)
        _mascaras[(w, h)] = m
    return _mascaras[(w, h)]


def _textura(rng, W, H, fondos):
    r = rng.random()
    if r < .6 and len(fondos):
        f = fondos[int(rng.integers(len(fondos)))]
        z = max(W / f.shape[1], H / f.shape[0]) * rnd(rng, 1, 2.5)
        f = cv2.resize(f, (math.ceil(f.shape[1] * z), math.ceil(f.shape[0] * z)))
        x, y = int(rng.integers(0, f.shape[1] - W + 1)), int(rng.integers(0, f.shape[0] - H + 1))
        return f[y:y + H, x:x + W].astype(np.float32)
    color = rng.uniform(0, 255, 3) if rng.random() < .5 else np.full(3, rng.uniform(0, 255)) + rng.normal(0, 12, 3)
    n = [cv2.resize(rng.standard_normal((max(1, H // d), max(1, W // e)), np.float32), (W, H)) for d, e in ((4, 4), (40, 6), (90, 90))]
    g = n[0] * rnd(rng, 0, 8) + n[1] * rnd(rng, 0, 14) + n[2] * rnd(rng, 0, 25)
    return color[None, None].astype(np.float32) + g[..., None]


def _camara(rng, W, H, ancho_mm, alto_mm, llenar, giro):
    """Homografía de milímetros (centrados en 0) a píxeles, con giro e inclinación."""
    a, b = math.radians(rng.normal(0, 13)), math.radians(rng.normal(0, 13))
    g = math.radians(giro)
    Rz = np.array([[math.cos(g), -math.sin(g), 0], [math.sin(g), math.cos(g), 0], [0, 0, 1]])
    Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    R = Rx @ Ry @ Rz
    f = 1.35 * max(W, H) / 1.6
    gw = abs(ancho_mm * math.cos(g)) + abs(alto_mm * math.sin(g))
    gh = abs(ancho_mm * math.sin(g)) + abs(alto_mm * math.cos(g))
    z = f * max(gw / W, gh / H) / llenar
    holgura = max(0, 1 - llenar) / 2
    cx, cy = W * (.5 + rnd(rng, -1, 1) * (holgura + .06)), H * (.5 + rnd(rng, -1, 1) * (holgura + .06))
    K = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1]])
    return K @ np.column_stack([R[:, 0], R[:, 1], np.array([0, 0, z])])


def _proy(M, p):
    return cv2.perspectiveTransform(np.float32(p).reshape(-1, 1, 2), M.astype(np.float32)).reshape(-1, 2)


def _rect(cx, cy, w, h, g=0.0):
    c, s = math.cos(g), math.sin(g)
    return np.float32([[cx + x * c - y * s, cy + x * s + y * c] for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))])


def escena(rng, tomar, fondos, W=288, H=512, tipo=None, defectos=True, rejilla=None, llenar=None):
    """Devuelve (imagen, esquinas Nx4x2, etiquetas). `tomar(rng)` da (imagen de carta, etiqueta)."""
    img = _textura(rng, W, H, fondos)
    esc = W / 288
    if tipo is None:
        tipo = rng.choice(['carpeta', 'mesa', 'una', 'nada'], p=[.48, .30, .16, .06])
    sitios = []
    if tipo == 'carpeta':
        c, f = rejilla or [(3, 3), (3, 3), (3, 3), (2, 2), (4, 3), (3, 2), (2, 3), (6, 3), (4, 4), (1, 2), (2, 1)][int(rng.integers(11))]
        hx, hy = CW + rnd(rng, 1.5, 9), CH + rnd(rng, 1.5, 9)
        aw, ah = c * hx + 8, f * hy + 8
        giro = rng.normal(0, 6) if rng.random() < .8 else rng.normal(0, 25)
        if c >= 6 and rng.random() < .6:
            giro += 90 * rng.choice([-1, 1])
        M = _camara(rng, W, H, aw, ah, llenar or rnd(rng, .75, 1.35), giro)
        if rng.random() < .85:  # la hoja
            color = [np.array([20, 20, 20]), np.array([235, 235, 235]), rng.uniform(0, 255, 3)][int(rng.choice(3, p=[.5, .25, .25]))]
            capa = img.copy()
            cv2.fillConvexPoly(capa, _proy(M, _rect(0, 0, aw + rnd(rng, 0, 30), ah + rnd(rng, 0, 20))).astype(int), tuple(float(x) for x in color))
            v = rnd(rng, .6, 1)
            img = capa * v + img * (1 - v)
        vacio = rnd(rng, 0, .4) if rng.random() < .4 else 0
        lado = tuple(float(x) for x in np.full(3, rnd(rng, 30, 255)))
        for i in range(f):
            for j in range(c):
                x, y = (j - (c - 1) / 2) * hx, (i - (f - 1) / 2) * hy
                bolsillo = _proy(M, _rect(x, y, hx - 1, hy - 1))
                if rng.random() < .8:
                    cv2.polylines(img, [bolsillo.astype(int)], True, lado, max(1, round(esc)), cv2.LINE_AA)
                if rng.random() >= vacio:
                    t = max(0, hx - CW) / 3
                    sitios.append(_rect(x + rnd(rng, -t, t), y + rnd(rng, -t, t), CW, CH, math.radians(rng.normal(0, 1.2))))
    elif tipo == 'mesa':
        n = int(rng.integers(2, 13))
        lado = math.sqrt(n) * rnd(rng, 85, 125)
        aw, ah = lado * .8, lado * 1.35
        M = _camara(rng, W, H, aw + 40, ah + 40, rnd(rng, .8, 1.25), rng.normal(0, 8))
        libre = rng.random() < .35
        for _ in range(n * 6):
            if len(sitios) >= n:
                break
            p = np.array([rnd(rng, -aw / 2, aw / 2), rnd(rng, -ah / 2, ah / 2)])
            if any(np.hypot(*((p - s.mean(0)) / np.array([CW, CH]))) < (.8 if libre else .97) for s in sitios):
                continue
            g = rnd(rng, -180, 180) if libre else rng.normal(0, 12)
            sitios.append(_rect(*p, CW, CH, math.radians(g)))
    elif tipo == 'una':
        M = _camara(rng, W, H, CW, CH, rnd(rng, .3, 1.05), rng.normal(0, 14) if rng.random() < .85 else rnd(rng, -180, 180))
        sitios.append(_rect(0, 0, CW, CH))
    if tipo in ('mesa', 'una', 'nada') and rng.random() < .45:  # objetos que no son cartas
        for _ in range(int(rng.integers(1, 4))):
            p = _rect(rnd(rng, 0, W), rnd(rng, 0, H), W * rnd(rng, .1, .5), W * rnd(rng, .1, .7), rnd(rng, 0, 6))
            cv2.fillConvexPoly(img, p.astype(int), tuple(float(x) for x in rng.uniform(0, 255, 3)), cv2.LINE_AA)

    esquinas, etiquetas = [], []
    for s in sitios:
        q = _proy(M, s)
        cen = q.mean(0)
        if q[:, 0].max() < 0 or q[:, 1].max() < 0 or q[:, 0].min() > W or q[:, 1].min() > H:
            continue
        carta, etq = tomar(rng)
        w_px = max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3]))
        if w_px * 1.6 < carta.shape[1]:
            z = w_px * 1.3 / carta.shape[1]
            carta = cv2.resize(carta, None, fx=z, fy=z, interpolation=cv2.INTER_AREA)
        ch, cw = carta.shape[:2]
        c = carta.astype(np.float32)
        if defectos and rng.random() < .3:
            c = arcoiris(rng, c)
        x0, y0 = np.floor(q.min(0) - 2).astype(int).clip(0)
        x1, y1 = np.ceil(q.max(0) + 2).astype(int)
        x1, y1 = min(x1, W), min(y1, H)
        if x1 - x0 < 3 or y1 - y0 < 3:
            continue
        d = q - np.float32([x0, y0])
        T = cv2.getPerspectiveTransform(np.float32([[0, 0], [cw, 0], [cw, ch], [0, ch]]), d.astype(np.float32))
        tam = (int(x1 - x0), int(y1 - y0))
        if rng.random() < .35 and tipo != 'nada':  # borde de la funda
            fs = _proy(M, (s - s.mean(0)) * rnd(rng, 1.03, 1.09) + s.mean(0))
            cv2.polylines(img, [fs.astype(int)], True, tuple(float(v) for v in np.full(3, rnd(rng, 60, 255))), max(1, round(esc)), cv2.LINE_AA)
        a = cv2.warpPerspective(mascara(cw, ch), T, tam)[..., None].astype(np.float32) / 255
        c = cv2.warpPerspective(c, T, tam, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        zona = img[y0:y1, x0:x1]
        img[y0:y1, x0:x1] = zona * (1 - a) + c * a
        if 0 <= cen[0] < W and 0 <= cen[1] < H:
            esquinas.append(q)
            etiquetas.append(etq)
    if tipo in ('una', 'mesa') and rng.random() < .3:  # dedos
        piel = (rnd(rng, 60, 170), rnd(rng, 90, 190), rnd(rng, 130, 240))
        for _ in range(int(rng.integers(1, 4))):
            x, y = (rnd(rng, -.05, 1.05) * W, H * rng.choice([rnd(rng, 0, .1), rnd(rng, .85, 1)]))
            cv2.ellipse(img, (int(x), int(y)), (int(W * rnd(rng, .03, .08)), int(H * rnd(rng, .05, .16))), rnd(rng, -40, 40), 0, 360, piel, -1, cv2.LINE_AA)
    if defectos:
        if rng.random() < .55:
            img = reflejos(rng, img, rnd(rng, .3, .95))
        img = sensor(rng, enfoque(rng, luz(rng, img), 1.1 * esc))
    else:
        img = np.clip(img, 0, 255).astype(np.uint8)
    return img, np.float32(esquinas).reshape(-1, 4, 2), etiquetas
