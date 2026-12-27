"""Rutas, expansiones y utilidades compartidas por las herramientas."""
import json
import time
from pathlib import Path
from urllib.parse import quote

import cv2
import numpy as np
import requests

RAIZ = Path(__file__).resolve().parent
CACHE = RAIZ / 'cache'
IMAGENES = CACHE / 'imagenes'
SALIDA = RAIZ.parent / 'public' / 'reconocimiento'
API = 'https://api.tcgdex.net/v2'

# La app reconoce todas las expansiones físicas de TCGdex (ver `indice_occ` e `indice_ja`).
# Las nuevas entran solas al volver a ejecutar descargar.py y construir_indice.py.
# Fuera: las cartas gigantes (jumbo), que repiten la ilustración de la carta normal.
EXCLUIDAS = {'jumbo'}

# Expansiones con las que se miden los aciertos (nunca se entrena con ellas).
PRUEBA_OCC = ['sv03.5', 'sv03']
PRUEBA_JA = ['SV2a', 'SV3']

# Expansiones enteras de cada época que no se enseñan a los modelos: miden con cartas nuevas.
RETENIDAS_OCC = [*PRUEBA_OCC, 'sv07', 'me02', 'swsh7', 'sm5', 'xy5', 'bw4', 'hgss2', 'pl2', 'dp3', 'ex6', 'ecard1', 'neo1']
RETENIDAS_JA = [*PRUEBA_JA, 'SV7', 'S9', 'S12']

# Expansiones SOLO para entrenar. Nunca incluyen las de prueba:
# así los aciertos se miden con cartas que los modelos no han visto.
ENTRENO_OCC = ['sv01', 'sv02', 'sv05', 'sv06', 'swsh9', 'swsh12']
ENTRENO_JA = ['SV1S', 'SV2D', 'SV4K', 'SV5K', 'SV6', 'S12a']

# Ni se entrenan ni son de prueba: se usan como cartas «de fuera» al medir.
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
            r = pedir(f"{API}/{idioma}/sets/{quote(s, safe='')}")
            if r.status_code == 404:  # expansión que no salió en ese idioma
                continue
            r.raise_for_status()
            f.write_bytes(r.content)
        d = json.loads(f.read_text('utf-8'))
        for c in d['cards']:
            salida.append({**c, 'set': s, 'setName': d['name'], 'official': d['cardCount']['official'], 'lang': idioma})
    return salida


def expansiones(idioma: str, renovar: bool = False) -> list[str]:
    """Todas las expansiones físicas de un idioma (sin TCG Pocket, que es digital)."""
    f = CACHE / 'sets' / f'_lista_{idioma}.json'
    if renovar or not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        todas = pedir(f'{API}/{idioma}/sets').json()
        pocket = {s['id'] for s in pedir(f'{API}/{idioma}/sets?serie=tcgp').json()}
        f.write_text(json.dumps([s['id'] for s in todas if s['id'] not in pocket | EXCLUIDAS]), 'utf-8')
    return json.loads(f.read_text('utf-8'))


def indice_occ() -> list[str]:
    es = set(expansiones('es'))
    en = expansiones('en')
    return en + sorted(es - set(en))


def indice_ja() -> list[str]:
    return expansiones('ja')


def ruta_imagen(idioma: str, id_carta: str) -> Path:
    return IMAGENES / idioma / f'{id_carta}.webp'


def leer(ruta: Path) -> np.ndarray | None:
    """Lee una imagen BGR (cv2.imread no admite rutas con acentos en Windows)."""
    if not ruta.exists():
        return None
    return cv2.imdecode(np.fromfile(ruta, np.uint8), cv2.IMREAD_COLOR)
