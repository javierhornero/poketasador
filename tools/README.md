# Herramientas del modo en vivo

Generan lo que la app necesita para reconocer cartas en el propio iPhone: `public/reconocimiento/` (huellas, datos mínimos y modelos). Las imágenes de las cartas se quedan en `tools/cache/`, que no se sube al repo.

## Preparar (una vez, en PowerShell, desde la carpeta del repo)

```powershell
python -m venv tools\.venv
tools\.venv\Scripts\python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
tools\.venv\Scripts\python -m pip install -r tools\requirements.txt
```

## Añadir expansiones al índice

1. Añade sus ids de TCGdex a `INDICE_OCC` (español e inglés) o `INDICE_JA` (japonés) en `comun.py`.
2. Descarga las imágenes que falten (se puede cortar y repetir) y regenera el índice:

```powershell
tools\.venv\Scripts\python tools\descargar.py
tools\.venv\Scripts\python tools\construir_indice.py
```

No hace falta volver a entrenar nada: los modelos se entrenaron con otras expansiones. El script dice qué cartas no tienen imagen y, por tanto, no se pueden reconocer.

## Volver a entrenar los modelos (opcional, unas horas sin GPU)

`descargar.py --entreno` → `generar_escenas.py` → `detector.py entrenar` → `refinador.py datos` y `entrenar` → `generar_recortes.py` → `huella.py entrenar` → `idioma.py entrenar`, y `exportar` en cada uno de los cuatro modelos. Los fondos de las escenas son fotos de [Imagenette](https://github.com/fastai/imagenette) en `cache/fondos/`.

| Archivo | Qué hace |
| --- | --- |
| `sintetico.py` | Simula cartas vistas por la cámara: carpetas, fundas, reflejos, desenfoque |
| `detector.py` | Encuentra las 4 esquinas de todas las cartas a la vez |
| `refinador.py` | Afina las esquinas de cada carta mirándola de cerca |
| `huella.py` | Convierte cada carta en 192 números que se comparan con el índice |
| `idioma.py` | Distingue español, inglés y japonés por el texto |
| `generar_videos.py`, `probar_app.mjs` | Prueban la app entera con vídeos simulados de páginas mezcladas |

Los cuatro modelos parten de MobileNetV3 (`timm`, licencia Apache 2.0).
