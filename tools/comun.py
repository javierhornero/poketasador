"""Rutas, expansiones y utilidades compartidas por las herramientas."""
import json
import time
from pathlib import Path

import cv2
import numpy as np
import requests

RAIZ = Path(__file__).resolve().parent
CACHE = RAIZ / 'cache'
IMAGENES = CACHE / 'imagenes'
SALIDA = RAIZ.parent / 'public' / 'reconocimiento'
API = 'https://api.tcgdex.net/v2'

# Expansiones que reconoce la app. Para añadir otra basta con ponerla aquí:
# (id occidental ES/EN) o (id japonés).
INDICE_OCC = ['sv03.5', 'sv03']
INDICE_JA = ['SV2a', 'SV3']

# Expansiones SOLO para entrenar. Nunca incluyen las del índice de la fase 1:
# así los aciertos se miden con cartas que los modelos no han visto.
ENTRENO_OCC = ['sv01', 'sv02', 'sv05', 'sv06', 'swsh9', 'swsh12']
ENTRENO_JA = ['SV1S', 'SV2D', 'SV4K', 'SV5K', 'SV6', 'S12a']

# Cartas que no están ni en el índice ni en el entrenamiento: deben salir como «?».
AJENAS_OCC = ['sv07']
AJENAS_JA = ['SV7']

_sesion = requests.Session()
_sesion.headers['User-Agent'] = 'card-index-builder/1.0'


def pedir(url: str, intentos: int = 5) -> requests.Response:
    """GET con reintentos y espera creciente (respeta 429 y caídas)."""
    for n in range(intentos):
        try:
            r = _sesion.get(url, timeout=30)
            if r.status_code == 404:
                return r
            if r.ok:
                return r
            espera = float(r.headers.get('Retry-After', 2 ** n)) if r.status_code == 429 else 2 ** n
        except requests.RequestException:
            espera = 2 ** n
        time.sleep(min(espera, 60))
    raise RuntimeError(f'No se ha podido descargar {url}')


def cartas(idioma: str, sets: list[str]) -> list[dict]:
    """Cartas de unas expansiones: id, localId, name, image, set, setName, official."""
    salida = []
    for s in sets:
        f = CACHE / 'sets' / f'{idioma}_{s}.json'
        if not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            r = pedir(f'{API}/{idioma}/sets/{s}')
            r.raise_for_status()
            f.write_bytes(r.content)
        d = json.loads(f.read_text('utf-8'))
        for c in d['cards']:
            salida.append({**c, 'set': s, 'setName': d['name'], 'official': d['cardCount']['official'], 'lang': idioma})
    return salida


def ruta_imagen(idioma: str, id_carta: str) -> Path:
    return IMAGENES / idioma / f'{id_carta}.webp'


def leer(ruta: Path) -> np.ndarray | None:
    """Lee una imagen BGR (cv2.imread no admite rutas con acentos en Windows)."""
    if not ruta.exists():
        return None
    return cv2.imdecode(np.fromfile(ruta, np.uint8), cv2.IMREAD_COLOR)
