# PokéTasador

PWA personal para iPhone que identifica cartas Pokémon con una foto y muestra su precio orientativo de Cardmarket (vía [TCGdex](https://tcgdex.dev)). Permite tasar cartas sueltas o lotes enteros y calcular cuánto pagar.

**App publicada:** https://javierhornero.github.io/poketasador/

La especificación completa está en [SPEC.md](SPEC.md).

## Modo en vivo

Al pulsar **En vivo** y apuntar con la cámara sale el precio encima de todas las cartas a la vez, sin hacer fotos. El iPhone las reconoce él solo; internet solo se usa para descargar las huellas (una vez) y los precios.

- **Buscar cartas de valor:** las que llegan al precio mínimo salen grandes y en verde; las baratas, pequeñas y apagadas. El botón **Desde 20 €** cambia el mínimo con un toque.
- Reconoce unas 28.700 cartas: el 97 % de las españolas e inglesas de TCGdex y el 60 % de las japonesas. No puede reconocer las que no tienen ninguna imagen disponible.
- El idioma se detecta en cada carta. Si no está claro entre español e inglés, sale `ES/EN` con el precio común.
- Si el mismo dibujo se ha impreso en varias expansiones, sale un rango de precios en ámbar o apagado. Al tocarla se elige la edición por el número.
- `≈` indica un precio provisional de Cardmarket para todos los idiomas juntos. El japonés es el suyo propio.
- **Prueba** (arriba a la derecha) permite marcar aciertos, ver la velocidad y copiar un informe.

Especificación: [SPEC-MODO-EN-VIVO.md](SPEC-MODO-EN-VIVO.md). Cómo se generan las huellas: [tools/README.md](tools/README.md).

## Desarrollo en el PC

Requisitos: Node.js 26 o superior.

```bash
npm install
npm run dev       # servidor de desarrollo en http://localhost:5173/poketasador/
npm run build     # compila a dist/ (comprueba tipos antes)
npm run preview   # sirve dist/ en http://localhost:4173/poketasador/ (con service worker)
npm run icons     # regenera los PNG de iconos a partir de public/favicon.svg
npm run names     # regenera src/data/pokemon-names.json (nombres EN/ES/JA, desde PokéAPI)
```

`pokemon-names.json` permite buscar cartas japonesas escribiendo el nombre del Pokémon en español o inglés. Conviene regenerarlo cuando salgan Pokémon nuevos.

El service worker solo funciona con `npm run build` + `npm run preview`, no con `npm run dev`.

## Despliegue

Cada `git push` a `main` lanza el workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml), que compila la app y la publica en GitHub Pages.

Configuración inicial (solo una vez): en GitHub, **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Para ver si un despliegue ha ido bien: pestaña **Actions** del repositorio.

## Instalar en el iPhone

1. Abre https://javierhornero.github.io/poketasador/ en **Safari** (en otros navegadores de iOS el menú puede ser distinto).
2. Pulsa **Compartir** (cuadrado con flecha hacia arriba).
3. Elige **Añadir a pantalla de inicio** y confirma.
4. Abre PokéTasador desde el icono: se abre a pantalla completa, sin la barra de Safari.

Cuando se publique una versión nueva, la app mostrará el aviso «Hay una versión nueva» con el botón **Actualizar**.

## Clave de la API de reconocimiento

La clave de Anthropic se introduce en **Ajustes** dentro de la app y se guarda solo en el iPhone (IndexedDB). No está en el código ni en este repositorio, y no debe añadirse nunca.

## Licencia

[PolyForm Noncommercial 1.0.0](LICENSE.md): puedes usar, estudiar y modificar el código para fines **no comerciales** (uso personal, aprendizaje, investigación…). No se permite venderlo ni usarlo con fines comerciales.

Copyright (c) 2026 javierhornero.
