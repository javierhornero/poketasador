"""Presta a las cartas japonesas sin imagen la huella de la occidental con la misma ilustración.

Usa la base de datos abierta de TCGdex (licencia MIT) en cache/tcgdex-db. Dos cartas se
emparejan si coinciden Pokémon, PS, ilustrador y ataques (coste y daño). Se lee como texto:
no se ejecuta nada de esos archivos.

  python emparejar.py    comprueba el método con las cartas que sí tienen imagen
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

import comun as c

BD = c.CACHE / 'tcgdex-db'


def _bloque(t: str, clave: str) -> str:
    """Texto entre corchetes de `clave: [ ... ]`."""
    m = re.search(rf'\b{clave}\s*:\s*\[', t)
    if not m:
        return ''
    n, i = 1, m.end()
    while i < len(t) and n:
        n += {'[': 1, ']': -1}.get(t[i], 0)
        i += 1
    return t[m.end():i - 1]


def leer_carta(t: str) -> dict:
    ata = []
    b = _bloque(t, 'attacks')
    trozos = re.split(r'\bname\s*:', b)
    # Coste y daño, en orden de aparición, sin depender del orden de los campos.
    costes = [len(re.findall(r'["\']\w+["\']', x)) for x in re.findall(r'\bcost\s*:\s*\[([^\]]*)\]', b)]
    danos = [int(x) for x in re.findall(r'\bdamage\s*:\s*["\']?(\d+)', b)]
    ata = (len(trozos) - 1, tuple(sorted(costes)), tuple(sorted(danos)))
    il = re.search(r'\billustrator\s*:\s*["\']([^"\']*)', t)
    hp = re.search(r'\bhp\s*:\s*(\d+)', t)
    cat = re.search(r'\bcategory\s*:\s*["\'](\w+)', t)
    return {'dex': tuple(sorted(int(x) for x in re.findall(r'\d+', _bloque(t, 'dexId')))), 'hp': int(hp[1]) if hp else 0,
            'il': re.sub(r'[^a-z0-9]', '', il[1].lower()) if il else '', 'ata': ata, 'cat': cat[1].lower().replace('é', 'e') if cat else ''}


def base(carpeta: str) -> dict:
    """id de carta -> datos, para todas las expansiones de una carpeta de la base de datos."""
    r = {}
    for f in (BD / carpeta).glob('*/*.ts'):
        d = f.with_suffix('')
        if not d.is_dir():
            continue
        t = f.read_text('utf-8')
        ident = re.search(r'\bid\s*:\s*["\']([^"\']+)', t)
        fecha = re.search(r'["\'](\d{4})-(\d\d)', t)
        if not ident:
            continue
        mes = int(fecha[1]) * 12 + int(fecha[2]) if fecha else None
        for x in d.glob('*.ts'):
            k = leer_carta(x.read_text('utf-8'))
            k['mes'] = mes
            r[f'{ident[1]}-{x.stem}'] = k
    return r


def clave(k: dict):
    if not k['dex'] or not k['hp'] or not k['il'] or not k['ata'][0]:
        return None
    return k['dex'], k['hp'], k['il'], k['ata']


IGUAL = .9  # dos huellas así de parecidas llevan el mismo dibujo


def prestar(V: dict, validar: bool = False) -> dict[str, tuple[str, np.ndarray]]:
    """Huella para las japonesas sin imagen: {id: (regla, huella)}.

    V: {'en-id': huella...} de las cartas con imagen. Solo se usan reglas que aciertan ≥ 98 %:
      occ  una única occidental encaja (salió de 3 meses antes a 24 después), o varias iguales
      ja   la misma carta japonesa en otra expansión
    Entre occidentales no se hace: el mismo criterio solo acierta el 46 % (ilustraciones alternativas).
    `validar`: lo calcula para las que SÍ tienen imagen, sin mirar la suya.
    """
    n = lambda v: v / np.linalg.norm(v)
    una = lambda i: n(sum(V[f'{l}-{i}'] for l in ('es', 'en') if f'{l}-{i}' in V))
    Bo, Bj = base('data'), base('data-asia')
    exp = lambda i: i.rsplit('-', 1)[0]
    occ = {x['id'] for l in ('en', 'es') for x in c.cartas(l, c.indice_occ()) if f"{l}-{x['id']}" in V}
    ja = [x['id'] for x in c.cartas('ja', c.indice_ja())]
    po, pj = defaultdict(list), defaultdict(list)
    for i in sorted(occ):
        if i in Bo and (q := clave(Bo[i])):
            po[q].append(i)
    for i in ja:
        if f'ja-{i}' in V and i in Bj and (q := clave(Bj[i])):
            pj[q].append(i)
    r = {}
    for i in ja:
        d = Bj.get(i)
        if (f'ja-{i}' in V) != validar or not d or not (q := clave(d)):
            continue
        a = [una(o) for o in po[q] if Bo[o]['mes'] and d['mes'] and -3 <= Bo[o]['mes'] - d['mes'] <= 24]
        b = [o for o in pj[q] if o != i]
        for regla, W in (('occ', a), ('ja', [V[f'ja-{o}'] for o in b] if all(exp(o) != exp(i) for o in b) else [])):
            if W and (np.stack(W) @ np.stack(W).T).min() >= IGUAL:
                r[i] = (regla, n(np.sum(W, 0)))
                break
    return r


if __name__ == '__main__':
    import catalogo
    sys.stdout.reconfigure(encoding='utf-8')
    V = catalogo.todas()
    P, N = prestar(V, validar=True), prestar(V)
    for g in ('occ', 'ja'):
        s = np.array([v @ V[f'ja-{i}'] for i, (k, v) in P.items() if k == g])
        print(f'{g}: comprobables {len(s)}, mismo dibujo (>0,8) {np.mean(s > .8):.1%} | se prestan {sum(k == g for k, _ in N.values())}')
