"""Completa imágenes que TCGdex no tiene (galerías, shiny vault, promos) desde pokemontcg.io.

Solo se piden las que faltan, de una en una y sin prisa. Sirven para calcular su huella: no se
usan para entrenar ni se publican. Se exige que coincidan el número y el nombre.
"""
import re
import sys
import time
import unicodedata

import comun as c

DATOS = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en/'
# expansión de TCGdex -> la de pokemontcg.io
SETS = {'swsh4.5sv': 'swsh45sv', 'sm7.5': 'sm75', 'swsh12.5gg': 'swsh12pt5gg', 'swsh9tg': 'swsh9tg', 'swsh10tg': 'swsh10tg',
        'swsh11tg': 'swsh11tg', 'swsh12tg': 'swsh12tg', 'cel25cc': 'cel25c', 'smp': 'smp', 'svp': 'svp', 'swshp': 'swshp',
        'ecard2': 'ecard2', 'ecard3': 'ecard3', 'hgssp': 'hsp', 'bwp': 'bwp', 'xyp': 'xyp', 'ex5.5': None, 'pop6': 'pop6'}


def norm(s: str) -> str:
    s = unicodedata.normalize('NFKD', s.lower().replace('★', '').replace('☆', '').replace('δ', ''))
    return re.sub(r'[^a-z0-9]', '', s)


def num(s: str) -> str:
    return re.sub(r'^([A-Za-z]*)0+(?=\d)', r'\1', s).upper()


def main() -> None:
    total, no = 0, []
    for s, otro in SETS.items():
        faltan = [x for x in c.cartas('en', [s]) if not c.ruta_imagen('en', x['id']).exists() and not c.ruta_imagen('es', x['id']).exists()]
        if not faltan or not otro:
            continue
        r = c.pedir(f'{DATOS}{otro}.json')
        if r.status_code == 404:
            print(s, 'sin datos'); continue
        ellos = r.json()
        n = 0
        for x in faltan:
            m = [y for y in ellos if norm(y['name']) == norm(x['name']) and (s == 'cel25cc' or num(y['number']) == num(x['localId']))]
            if len(m) != 1:
                no.append(x['id']); continue
            i = c.pedir(m[0]['images'].get('large') or m[0]['images']['small'])
            if i.status_code == 404:
                no.append(x['id']); continue
            f = c.ruta_imagen('en', x['id']); f.parent.mkdir(parents=True, exist_ok=True)
            t = f.with_suffix('.tmp'); t.write_bytes(i.content)
            if c.leer(t) is None:
                t.unlink(); no.append(x['id']); continue
            t.replace(f); n += 1; total += 1
            time.sleep(.15)
        print(f'{s}: {n}/{len(faltan)}', flush=True)
    print('añadidas', total, '| sin pareja', len(no), no)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
