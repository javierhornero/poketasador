"""Descarga las imágenes de TCGdex. Se puede cortar y repetir: no baja lo que ya está.

  python descargar.py            solo las expansiones del índice
  python descargar.py --entreno  también las de entrenamiento y las ajenas
"""
import sys
from concurrent.futures import ThreadPoolExecutor

import comun as c


def bajar(carta: dict) -> str:
    if not carta.get('image'):
        return 'sin imagen'
    destino = c.ruta_imagen(carta['lang'], carta['id'])
    if destino.exists():
        return 'ya estaba'
    r = c.pedir(f"{carta['image']}/high.webp")
    if r.status_code == 404:
        return 'sin imagen'
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_suffix('.tmp')
    temporal.write_bytes(r.content)
    temporal.replace(destino)  # nunca deja un archivo a medias
    return 'bajada'


def main() -> None:
    occ, ja = list(c.INDICE_OCC), list(c.INDICE_JA)
    if '--entreno' in sys.argv:
        occ += c.ENTRENO_OCC + c.AJENAS_OCC
        ja += c.ENTRENO_JA + c.AJENAS_JA
    lista = [x for l in ('es', 'en') for x in c.cartas(l, occ)] + c.cartas('ja', ja)
    cuenta: dict[str, int] = {}
    with ThreadPoolExecutor(6) as pool:
        for n, r in enumerate(pool.map(bajar, lista), 1):
            cuenta[r] = cuenta.get(r, 0) + 1
            if n % 250 == 0 or n == len(lista):
                print(f'{n}/{len(lista)} {cuenta}', flush=True)


if __name__ == '__main__':
    main()
