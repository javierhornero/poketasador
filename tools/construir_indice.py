"""Genera lo que descarga la app: huellas (int8), datos mínimos de las cartas y modelos.

Cada archivo lleva su huella SHA en el nombre, así el móvil solo baja lo que cambia.
No se copia ninguna imagen: solo números y nombres.
"""
import hashlib
import json

import numpy as np
import requests  # noqa: F401  (lo usa comun)

import comun as c
import huella


def publicar(nombre: str, datos: bytes) -> dict:
    base, ext = nombre.rsplit('.', 1)
    for viejo in c.SALIDA.glob(f'{base}-*.{ext}'):
        viejo.unlink()
    f = f'{base}-{hashlib.sha256(datos).hexdigest()[:10]}.{ext}'
    (c.SALIDA / f).write_bytes(datos)
    return {'archivo': f, 'bytes': len(datos)}


def main() -> None:
    c.SALIDA.mkdir(parents=True, exist_ok=True)
    occ, ja = c.cartas('es', c.INDICE_OCC), c.cartas('ja', c.INDICE_JA)
    en = {x['id']: x for x in c.cartas('en', c.INDICE_OCC)}
    L = occ + ja
    red = huella.cargar()
    V = huella.indice(red, L)
    hay = np.linalg.norm(V, axis=1) > .5
    sin = [f"{x['lang']} {x['id']} {x['name']}" for x, h in zip(L, hay) if not h]
    fichas = []
    for x, h in zip(L, hay):
        if not h:
            continue
        ficha = {'id': x['id'], 'num': f"{x['localId']}/{x['official']:03d}", 'set': x['set'],
                 'img': x['image'].split(f"/{x['lang']}/", 1)[1]}
        if x['lang'] == 'ja':
            ficha['ja'] = x['name']
        else:
            ficha['es'], ficha['en'] = x['name'], en.get(x['id'], x)['name']
        fichas.append(ficha)
    sets = {}
    for x in occ + list(en.values()) + ja:
        sets.setdefault(x['set'], {})[x['lang']] = x['setName']
    Q = np.clip(np.round(V[hay] * 127 / np.abs(V[hay]).max(1, keepdims=True)), -127, 127).astype(np.int8)
    doc = {'dim': huella.DIM, 'sets': sets, 'cartas': fichas}
    archivos = {
        'cartas': publicar('cartas.json', json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()),
        'huellas': publicar('huellas.bin', Q.tobytes()),
    }
    for m in ('detector', 'refinador', 'huella', 'idioma'):
        archivos[m] = publicar(f'{m}.onnx', (c.CACHE / f'{m}.onnx').read_bytes())
    version = hashlib.sha256(json.dumps(archivos, sort_keys=True).encode()).hexdigest()[:10]
    (c.SALIDA / 'version.json').write_text(json.dumps({'version': version, 'archivos': archivos}, indent=1), 'utf-8')
    print(f'{len(fichas)} cartas en el índice | sin imagen (no reconocibles): {len(sin)} {sin}')
    en_sin = [x['id'] for x in en.values() if not c.ruta_imagen('en', x['id']).exists()]
    print(f'sin imagen inglesa pero reconocibles por la española: {en_sin}')
    print(f"peso total: {sum(a['bytes'] for a in archivos.values())/1e6:.1f} MB")


if __name__ == '__main__':
    main()
