"""Genera lo que descarga la app: huellas (int8), datos mínimos de las cartas y modelos.

Cada archivo lleva su huella SHA en el nombre, así el móvil solo baja lo que cambia.
No se copia ninguna imagen: solo números y nombres.
"""
import hashlib
import json

import numpy as np

import catalogo
import comun as c
import emparejar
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
    hoy = catalogo.todas()
    es = {x['id']: x for x in c.cartas('es', c.indice_occ())}
    en = {x['id']: x for x in c.cartas('en', c.indice_occ())}
    ja = {x['id']: x for x in c.cartas('ja', c.indice_ja())}
    # Japonesas sin imagen: huella prestada de otra con la misma ilustración (ver emparejar.py).
    con = {i for i in {**en, **es} if f'en-{i}' in hoy or f'es-{i}' in hoy}
    presta = emparejar.prestar(hoy)
    una = lambda i: sum(hoy[f'{l}-{i}'] for l in ('es', 'en') if f'{l}-{i}' in hoy)
    num = lambda x: f"{x['localId']}/{x['official']:03d}" if x.get('official') else x['localId']
    fichas, filas, sin = [], [], {'occ': 0, 'ja': 0}

    for i in {**en, **es}:
        if i not in con:
            sin['occ'] += 1
            continue
        e, n = es.get(i), en.get(i)
        x = e or n
        f = {'id': i, 'num': num(x), 'set': x['set']}
        fotos = [(l, y) for l, y in (('es', e), ('en', n)) if y and y.get('image')]
        if fotos:
            f['img'] = fotos[0][1]['image'].split(f'/{fotos[0][0]}/', 1)[1]
            if len(fotos) == 1:
                f['imgL'] = fotos[0][0]
        for l, y in (('es', e), ('en', n)):
            if y:
                f[l] = y['name']
        fichas.append(f); filas.append(una(i))
    for i, x in ja.items():
        v = hoy.get(f'ja-{i}')
        if v is None and i in presta:
            v = presta[i][1]
        if v is None:
            sin['ja'] += 1
            continue
        f = {'id': i, 'num': num(x), 'set': x['set'], 'ja': x['name']}
        if x.get('image'):
            f['img'] = x['image'].split('/ja/', 1)[1]
        fichas.append(f); filas.append(v)

    sets = {}
    for x in [*es.values(), *en.values(), *ja.values()]:
        sets.setdefault(x['set'], {})[x['lang']] = x['setName']
    V = np.stack(filas)
    Q = np.clip(np.round(V * 127 / np.abs(V).max(1, keepdims=True)), -127, 127).astype(np.int8)
    doc = {'dim': huella.DIM, 'sets': sets, 'cartas': fichas}
    archivos = {
        'cartas': publicar('cartas.json', json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()),
        'huellas': publicar('huellas.bin', Q.tobytes()),
    }
    for m in ('detector', 'refinador', 'huella', 'idioma'):
        archivos[m] = publicar(f'{m}.onnx', (c.CACHE / f'{m}.onnx').read_bytes())
    version = hashlib.sha256(json.dumps(archivos, sort_keys=True).encode()).hexdigest()[:10]
    (c.SALIDA / 'version.json').write_text(json.dumps({'version': version, 'archivos': archivos}, indent=1), 'utf-8')
    nj = sum('ja' in f for f in fichas)
    print(f'{len(fichas)} cartas en el índice: {len(fichas) - nj} occidentales y {nj} japonesas ({len(presta)} con huella prestada)')
    print(f"no reconocibles: {sin['occ']} occidentales y {sin['ja']} japonesas")
    print(f"peso total: {sum(a['bytes'] for a in archivos.values())/1e6:.1f} MB", {k: round(a['bytes'] / 1e6, 1) for k, a in archivos.items()})


if __name__ == '__main__':
    main()
