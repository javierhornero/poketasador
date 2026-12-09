# PokéTasador — Especificación para Claude Code

## Resumen

PokéTasador es una web app (PWA) de uso personal para iPhone que identifica cartas Pokémon a partir de una foto y muestra su precio orientativo de mercado. La usa un comprador-vendedor de cartas para tasar cartas sueltas o colecciones enteras mientras negocia.

- **Usuario único:** el propio dueño. No hay cuentas, login ni publicación en la App Store.
- **Objetivo:** escanear rápido, ver el precio de cada carta y el total de un lote, y calcular cuánto pagar con un porcentaje ajustable.
- **Idioma de la interfaz:** español.
- **Moneda:** euros (precios de Cardmarket).

## Plataforma y stack

La app es una PWA que se instala en el iPhone desde Safari con «Compartir → Añadir a pantalla de inicio». No hay app nativa ni IPA.

| Aspecto | Decisión |
| --- | --- |
| Framework | Vite + React + TypeScript (propuesta; Claude Code puede justificar otra opción) |
| Estilo | Mobile-first, pensado para iPhone en vertical, botones grandes para usar con una mano |
| Instalación | `manifest.webmanifest` con `display: standalone`, `apple-touch-icon` y meta tags de iOS para pantalla completa |
| Almacenamiento | IndexedDB en el propio móvil (historial de lotes y ajustes). Sin backend propio |
| Hosting | Estático y gratuito con HTTPS: GitHub Pages o Netlify. La cámara exige HTTPS |
| Cámara | `getUserMedia` con cámara trasera y guía visual para encuadrar la carta; alternativa `<input type="file" accept="image/*" capture="environment">` si falla |
| Offline | Service worker que cachea la interfaz. Identificar y consultar precios requiere conexión |

El README debe incluir los pasos para desplegarla y para añadirla a la pantalla de inicio del iPhone.

## Fuentes de datos

Los datos de las cartas y los precios salen de TCGdex. El reconocimiento de la foto se hace con un modelo de visión. La API oficial de Cardmarket no sirve porque no admite solicitudes nuevas (https://help.cardmarket.com/en/cardmarket-api).

### Cartas y precios: TCGdex

- API gratuita y sin clave. Ejemplo: `GET https://api.tcgdex.net/v2/en/cards/swsh3-136` (documentación de precios: https://tcgdex.dev/markets-prices).
- El precio va dentro del objeto de la carta, en `pricing`. Si una tienda no tiene la carta, ese bloque no aparece.
- **Cardmarket (EUR, actualizado a diario):** `avg`, `low` y `trend`, y medias `avg1`, `avg7` y `avg30`. Las versiones holo usan el sufijo `-holo`.
- **Precio orientativo mostrado:** `trend` de Cardmarket. En el detalle de cada carta se ve también `low` y `avg30`.
- El precio es el mismo para cualquier estado e idioma. El estado y el idioma son datos informativos: **la app no aplica descuentos por estado**.
- Hay que manejar variantes (normal, holo, reverse) y cartas sin precio («sin precio», con los botones de enlaces activos).

### Reconocimiento de la carta

Propuesta: enviar la foto a un modelo de visión (por ejemplo la API de Anthropic) para que extraiga nombre, número de colección (p. ej. `025/198`), código de expansión e idioma. Con eso se busca la carta en TCGdex.

- La clave de la API se introduce en Ajustes y se guarda solo en el móvil. Nunca va en el código ni en el repositorio.
- Llamada directa desde el navegador con la cabecera `anthropic-dangerous-direct-browser-access: true` (aceptable por ser una app personal).
- Antes de enviarla, la foto se recorta y se reduce para que la llamada sea rápida y barata.
- Alternativa a valorar: Pokémon TCG API (pokemontcgapi.com), que ofrece identificación por foto. Revisar precio y condiciones.

### Idiomas

Inglés, español y japonés. **Pendiente de verificar:** qué cobertura tiene TCGdex de cartas japonesas y si tienen precio de Cardmarket. Si no lo tienen, la carta se muestra sin precio y con los botones de eBay y Cardmarket.

## Escaneo: modo carta y modo lote

La pantalla de inicio ofrece dos modos: **Modo carta** y **Modo lote**. Los dos comparten el mismo paso de escaneo.

### Paso de escaneo (común)

1. Se abre la cámara con un marco para encuadrar la carta y un botón de disparo.
2. La app identifica la carta.
    - Si está segura, pasa directamente al paso 3.
    - Si no está segura, muestra **3 o 4 candidatas** con imagen, nombre, expansión y número, y el usuario toca la correcta.
    - Si ninguna es correcta: búsqueda manual por nombre o número, o repetir la foto.
3. Ficha de confirmación con imagen oficial, nombre, expansión, número y precio. El usuario elige:
    - **Estado** (obligatorio): Mint, Near Mint, Excellent, Good, Light Played, Played, Poor.
    - **Idioma:** inglés, español o japonés. Viene preseleccionado con el que detectó la foto.
    - **Gradeada:** interruptor, apagado por defecto. Si se enciende, aparece un campo opcional de precio manual.

### Modo carta

Tras confirmar, se muestra el resultado de esa carta: precio orientativo, rango (`low`, `avg30`) y los botones eBay, Cardmarket y PriceCharting (este último solo si es gradeada). Un botón permite escanear otra.

### Modo lote

- Tras confirmar cada carta, vuelve a la cámara al instante para escanear la siguiente.
- Arriba se ve siempre el contador de cartas y el **total acumulado**, que se actualiza en tiempo real.
- Un botón **Ver lista** lleva a la pantalla LISTA en cualquier momento.
- El lote en curso se guarda solo en IndexedDB para no perderlo si se cierra la app.

## Pantalla LISTA

La LISTA muestra todas las cartas del lote, se puede editar y recalcula el total con cada cambio. Abajo del todo hay un botón **Finalizar** que lleva al resumen final.

### Cada fila

- Miniatura, nombre, expansión y número.
- **Estado**, **idioma** y una etiqueta «Gradeada» si lo es.
- **Precio orientativo** (`trend`). Si es gradeada, muestra el precio manual o «sin precio».
- Acciones: **Editar** (estado, idioma, gradeada, precio manual o cambiar la carta por otra) y **Quitar** (con opción de deshacer).
- Botones de enlaces: **eBay**, **Cardmarket** y, solo en gradeadas, **PriceCharting**.

### Total

- Suma de los precios de las cartas no gradeadas, más las gradeadas que tengan precio manual.
- Se indica cuántas cartas no suman por no tener precio.

### Enlaces externos

Los tres botones abren una pestaña nueva (o la app de eBay si está instalada). La búsqueda se arma con nombre + número de colección, y se añade «Japanese» si la carta es japonesa.

| Botón | URL | Notas |
| --- | --- | --- |
| eBay | `https://www.ebay.com/sch/i.html?_nkw={búsqueda}&LH_Sold=1&LH_Complete=1` | Solo ventas completadas. Dominio por defecto ebay.com, cambiable a ebay.es en Ajustes |
| Cardmarket | Ficha del producto si TCGdex da su identificador; si no, `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString={búsqueda}` | Ver ofertas actuales con estado e idioma |
| PriceCharting | `https://www.pricecharting.com/search-products?type=prices&q={búsqueda}` | Solo en cartas gradeadas. Precios por grado (PSA 10, PSA 9…) |

La app no lee precios de eBay ni de PriceCharting: los botones solo abren las búsquedas.

## Resumen final y barra de porcentaje

Al pulsar **Finalizar** en la LISTA se abre el resumen. La barra solo aparece aquí, cuando la lista ya está cerrada con sus estados y precios.

- Número de cartas y **valor total de mercado** del lote.
- **Barra de porcentaje** (slider) de 0 % a 100 %, en pasos de 1 %, con valor inicial del 50 %.
- Debajo, en grande, la **cantidad a pagar** = total × porcentaje, redondeada a euros. Se recalcula en tiempo real mientras se mueve la barra.
- Botón **Volver a la lista** para corregir algo. Al volver y regresar, el porcentaje elegido se mantiene.
- Botón **Guardar lote**, que lo guarda en el historial con su fecha, cartas, total, porcentaje y cantidad final.

No hay botones de trade ni de compra. La negociación la hace el usuario a partir de estas cifras.

## Historial y ajustes

### Historial de lotes

- Lista de lotes guardados, del más reciente al más antiguo: fecha, número de cartas, total de mercado, porcentaje y cantidad pagada.
- Al abrir uno se ve su LISTA en modo lectura, con los botones de enlaces activos.
- Se puede borrar un lote (con confirmación).
- Los precios guardados son los del día del escaneo. No se actualizan.

### Ajustes

| Ajuste | Valor por defecto |
| --- | --- |
| Dominio de eBay | ebay.com (alternativa: ebay.es) |
| Clave de la API de reconocimiento | Vacía; se pide la primera vez que se escanea |
| Porcentaje inicial de la barra | 50 % |

Todo se guarda en IndexedDB en el propio iPhone.

## Alcance de la v1 y criterios de aceptación

### Fuera de la v1

- Inventario del stock (compras, ventas y beneficio).
- Exportar a Excel o CSV.
- Descuentos automáticos por estado.
- Precios de cartas gradeadas leídos automáticamente.
- Alertas de precio y lista de cartas buscadas.

### Criterios de aceptación

- [ ] Se instala en el iPhone desde Safari y se abre a pantalla completa.
- [ ] Escanea una carta en inglés, español y japonés y la identifica, o muestra 3–4 candidatas.
- [ ] Al confirmar se eligen estado, idioma y gradeada.
- [ ] El modo carta muestra el precio y los botones de enlaces.
- [ ] El modo lote acumula cartas y muestra el total en tiempo real.
- [ ] En la LISTA se puede editar y quitar cartas, y el total se recalcula.
- [ ] Los botones de eBay, Cardmarket y PriceCharting abren la búsqueda correcta.
- [ ] El resumen final recalcula la cantidad a pagar al mover la barra.
- [ ] Los lotes se guardan en el historial y sobreviven a cerrar la app.
- [ ] La clave de la API no aparece en el código ni en el repositorio.

### Orden de trabajo sugerido

1. Esqueleto PWA instalable y despliegue en GitHub Pages o Netlify.
2. Búsqueda manual de cartas en TCGdex con precio (sin cámara).
3. Cámara y reconocimiento con candidatas.
4. Modo lote, LISTA y enlaces.
5. Resumen final, historial y ajustes.

### Verificado (9-12-2026, con llamadas reales a TCGdex)

- **Cartas japonesas:** TCGdex tiene precio de Cardmarket para las japonesas desde Sol y Luna hasta los sets de 2026; las anteriores a 2004 no tienen precio («sin precio» + enlaces). Solo ~30 % de las japonesas tiene imagen (faltan Sol y Luna y la era Mega). Si no hay imagen se muestra un recuadro con nombre y número (no hay forma fiable de relacionar una carta japonesa con su equivalente inglesa, y mostrar otra carta confundiría). Los sets japoneses tienen IDs propios (`SV2a`, `S12a`), no traducibles a los ingleses: el reconocimiento debe leer el nombre en japonés y el código de set impreso.
- **Búsqueda manual de japonesas:** el usuario no sabe japonés, así que escribe el nombre del Pokémon en español o inglés y la app lo traduce con una tabla de nombres (PokéAPI, `src/data/pokemon-names.json`). En los resultados japoneses se muestra el nombre en español debajo del japonés. Entrenadores, objetos y energías no se traducen: se buscan por número.
- **Español:** mismo ID y mismo precio que la inglesa; cambian nombre de set e imagen.
- **Ficha de Cardmarket:** TCGdex da `pricing.cardmarket.idProduct`. La URL `https://www.cardmarket.com/en/Pokemon/Products?idProduct={idProduct}` abre la ficha (comprobado a mano). Si no hay `idProduct`, se usa la búsqueda.
- **Reglas de datos:**
  - Excluir cartas de TCG Pocket (serie `tcgp`, sets `A1`, `A2a`…), que aparecen en las búsquedas.
  - El número (`localId`) va con o sin ceros según el set (`sv01-025`, `basep-25`) y el filtro `localId` de la API busca coincidencias parciales: comparar el número en el cliente sin ceros a la izquierda.
  - Los campos sin sufijo (`trend`, `low`, `avg30`) son el precio de la versión estándar de la carta, sea normal u holo: en una carta solo-holo (p. ej. `sv03.5-006`, Charizard ex) `trend` es su precio y `trend-holo` viene a 0 o con valores sin sentido. Los campos `-holo` solo se usan como precio de la versión **reverse**, y solo si la carta tiene `variants.reverse`.
  - Un precio `0` o `null` significa «sin precio», nunca 0 €.
