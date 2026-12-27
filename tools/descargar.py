"""Descarga las imágenes de TCGdex. Se puede cortar y repetir: no baja lo que ya está.

  python descargar.py
"""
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
    for l in ('es', 'en', 'ja'):
        c.expansiones(l, renovar=True)
    lista = [x for l in ('es', 'en') for x in c.cartas(l, c.indice_occ())] + c.cartas('ja', c.indice_ja())
    cuenta: dict[str, int] = {}
    with ThreadPoolExecutor(6) as pool:
        for n, r in enumerate(pool.map(bajar, lista), 1):
            cuenta[r] = cuenta.get(r, 0) + 1
            if n % 2000 == 0 or n == len(lista):
                print(f'{n}/{len(lista)} {cuenta}', flush=True)


if __name__ == '__main__':
    main()
