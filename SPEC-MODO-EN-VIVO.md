# PokéTasador: modo en vivo (ampliación del SPEC.md)

## Objetivo

Apuntar con la cámara del iPhone y ver el precio en euros encima de **todas las cartas que salgan en la imagen a la vez**, sin pulsar nada: una página de carpeta, varias cartas sobre una mesa o una sola. **Puede haber cartas en español, inglés y japonés mezcladas en la misma imagen**: cada una se reconoce en su idioma y lleva el precio de ese idioma. No hay modo "carta a carta" ni marco donde encajar una carta. Solo se toca una carta para ver su ficha. Las etiquetas siguen a las cartas al mover el móvil.

Esta ampliación se suma a lo que ya define `SPEC.md` (lista, lotes, estado, idioma, botones de eBay/Cardmarket/PriceCharting, barra de porcentaje final, historial). Si algo choca, manda este documento para todo lo que sea escanear: **el modo en vivo sustituye al escaneo por foto**.

Si el repo ya tiene código, léelo antes y reutiliza lo que sirva. Si solo está `SPEC.md`, construye primero la base mínima (PWA, cámara, consulta a TCGdex, lista) y luego sigue las fases de aquí.

## Restricciones

- **Todo ocurre sobre el vídeo de la cámara.** Sin botón de disparo, sin hacer ni subir fotos, sin congelar la imagen y sin pantalla de "analizando". No incluir `<input type="file">` ni como alternativa. Si no hay permiso de cámara, explicar cómo activarlo.
- PWA instalada desde Safari, alojada en GitHub Pages. Sin app nativa ni cuenta de Apple Developer. El único servidor es un intermediario mínimo y gratuito para los precios (ver "Fuente de precios").
- Repo público: ninguna clave de API ni dato personal en el código.
- El reconocimiento en vivo se hace **en el propio iPhone**. No se manda cada fotograma a una IA en la nube: sería lento y costaría dinero en cada escaneo.
- Interfaz en español, precios en euros.

## Qué ve el usuario

1. Abre la app y pulsa **En vivo**. Cámara trasera a pantalla completa.
2. Arriba: contador de cartas detectadas y suma de sus precios. No hay selector de idioma: se detecta en cada carta.
3. Sobre cada carta, una etiqueta con tres estados:
   - **Precio** (fondo oscuro): identificada con seguridad. Lleva el idioma detectado. Ejemplo: `ES 1,20 €`.
   - **Precio en verde y borde verde**: supera el umbral de "carta buena" (20 € por defecto, editable en Ajustes).
   - **`?` en ámbar**: hay dudas. Al tocarla salen 3 o 4 candidatas con imagen, expansión, número y precio.
   - **Idioma dudoso**: `¿ES/EN?` en ámbar. Al tocarla se elige el idioma. No se da por bueno el precio de uno de los dos.
   - Si está identificada pero no hay precio en su idioma: `ES sin precio`. Nunca `0 €`, y nunca el precio inglés como si fuera el español. En la ficha sí puede salir el inglés, indicado como referencia.
4. Al tocar una etiqueta: ficha con imagen, nombre, expansión, número, idioma (se puede corregir), precio en ese idioma, precio en los otros idiomas como comparación, fecha del precio, botones externos y **Añadir a la lista** (eligiendo estado).
5. Botón **Añadir todas**: pasa a la lista las cartas identificadas con seguridad que se ven en ese momento. La cámara sigue en marcha.
6. Si una carta sale como `?`, la app lo sigue intentando sola con los siguientes fotogramas mientras se mueve el móvil o se acerca.

Regla principal: **es peor un precio equivocado que un `?`**. Ante la duda, no se muestra un precio como seguro.

## Cómo funciona por dentro

| Paso | Qué hace | Propuesta (se puede cambiar justificándolo con mediciones) |
| --- | --- | --- |
| 1. Detectar | Encuentra las cartas del fotograma, varias a la vez, también en fundas | Detector pequeño en ONNX (con licencia permisiva), entrenado con composiciones sintéticas de cartas sobre fondos variados |
| 2. Seguir | Da un ID a cada carta y mueve su etiqueta | Seguimiento por solapamiento y suavizado. Cada carta se identifica una vez, no en cada fotograma |
| 3. Recortar | Endereza la perspectiva y descarta recortes borrosos | Homografía y medida de nitidez |
| 4. Identificar | Compara la carta con todo el catálogo | Huella visual (embedding) con un modelo ligero tipo MobileCLIP, y búsqueda por similitud en un índice local |
| 5. Confirmar | Distingue cartas con la misma ilustración | OCR del número de colección si se lee bien, y acuerdo entre varios fotogramas |
| 6. Idioma | Decide ES / EN / JA en cada carta por separado | Clasificador pequeño sobre las zonas de texto del recorte, con acuerdo entre varios fotogramas |
| 7. Precio | Busca el precio de esa carta **en ese idioma** | Precios guardados en el móvil; si falta alguno, una sola petición para todas las que falten |

- Ejecutar con `onnxruntime-web` dentro de un Web Worker para no bloquear la cámara. Probar WebGPU y dejar WASM como respaldo.
- El dibujo de etiquetas va a la velocidad de la cámara. La detección va a menos frecuencia.
- La similitud visual no es una probabilidad. Los umbrales de "seguro" y "dudoso" se calibran con cartas reales vistas en vivo, teniendo en cuenta la distancia entre la primera y la segunda candidata.

### Idioma

- La ilustración suele ser la misma en español e inglés, así que la huella visual **no** distingue el idioma: hay que mirar el texto.
- Japonés frente a español/inglés: lo separa la escritura. Las japonesas tienen además su propio catálogo, expansiones y numeración, así que van en su propio índice.
- Español frente a inglés: pistas como `PS` / `HP`, `Debilidad` / `Weakness` o `Básico` / `Basic`. Es lo más difícil con 9 cartas en pantalla, porque el texto sale pequeño. Medirlo aparte en la fase 1.

### Índice del catálogo

- Un script que se ejecuta en el PC (Windows) descarga las imágenes de TCGdex, calcula las huellas y genera un archivo compacto (int8). Debe poder reanudarse, respetar la API y no volver a descargar lo que ya tiene.
- Al repo se suben las huellas y los datos mínimos (id, nombre, expansión, número), **no las imágenes**.
- La app descarga el índice una vez, lo guarda en el móvil y comprueba si hay versión nueva.
- Español e inglés comparten huella cuando la ilustración es la misma: no duplicarla.
- El mismo script debe servir para añadir todas las demás expansiones y las que salgan nuevas, sin meter cartas a mano.
- Objetivo de peso con el catálogo completo: menos de 100 MB en el iPhone, modelos incluidos.
- Un informe del script indica cuántas cartas no tienen imagen y, por tanto, no se pueden reconocer.

### Precios al instante

- La app descarga al abrirse el archivo de precios reunido ese día y lo guarda en el móvil.
- Si aparece una carta sin precio guardado, lo pide en segundo plano sin parar la cámara.
- Sin conexión, usa el último precio guardado y muestra su fecha.

## Fuente de precios

Precio de Cardmarket en euros, por idioma y **sin pagar ninguna suscripción**. Se combinan tres fuentes gratuitas:

| Idioma | Fuente | Dato que se muestra |
| --- | --- | --- |
| Japonés | Guía de precios diaria que publica Cardmarket (`price_guide_6.json` y catálogo de productos) | Media de 30 días. Las cartas japonesas son productos aparte, así que el precio es el suyo |
| Español | pokemon-api.com, plan gratuito (100 peticiones/día) | Mínimo en Near Mint en español (`lowest_near_mint_ES`) |
| Inglés | PkmnPrices, plan gratuito (500 créditos/día) | Precio de mercado en Near Mint en inglés |

- La guía de Cardmarket **no separa español e inglés**: comparten producto. Para esas cartas solo vale como referencia general, indicada como `todos los idiomas`, nunca como precio en español.
- Un mínimo y una media no son lo mismo. La ficha indica siempre de qué dato se trata.
- **Tope de gasto: 0 €.** El plan gratuito de pokemon-api.com, a través de RapidAPI, cobra las peticiones que pasen del límite. El proceso debe parar en 90 al día. No contratar nada ni añadir una tarjeta sin permiso del usuario.
- Antes de programarlo, comprobar con peticiones reales: que el campo en español viene en el plan gratuito, cuántas cartas trae cada petición al pedir una expansión entera, y las condiciones de uso de las tres fuentes.
- La capa de precios debe ser intercambiable: una función `precio(carta, idioma, estado)`.
- El usuario no quiere pagar nada, ni siquiera un mes suelto. Si una fuente gratuita no sirve, buscar otra gratuita y explicárselo.

### Cómo se reúnen los precios

- Una GitHub Action diaria descarga la guía de Cardmarket (el navegador no puede leerla directamente por CORS), la reduce a lo necesario y pide a las otras dos fuentes las cartas que toquen ese día.
- Orden de las peticiones: primero las cartas que el usuario ya ha escaneado, luego las expansiones elegidas, luego el resto por turnos. Cada precio lleva su fecha.
- El resultado se guarda en el intermediario, no en el repo. La app lo descarga al abrirse, y así el precio sale al instante.
- Una carta nueva sin precio en español sale como `ES sin precio` y se pide en ese momento si queda cupo.

### Las claves de las API

- No van en la app ni en el código. Van como secretos en GitHub Actions y en un intermediario mínimo (por ejemplo, Cloudflare Workers en su plan gratuito), protegido con un código de acceso que el usuario escribe una vez en el móvil.
- No publicar en el repo archivos con los precios del proveedor. Revisar sus condiciones antes de guardar datos.

### Qué precio se enseña

- El dato de la tabla anterior para el idioma de la carta. En español e inglés sale de ofertas, así que es lo que se pide, no necesariamente lo que se paga.
- Mostrar siempre la fecha del precio.
- Desde la cámara no se distingue con fiabilidad una reverse/holo de una normal: si los precios difieren mucho, enseñar ambos.
- La ficha tiene un botón que abre la carta en Cardmarket, con el filtro de idioma si la URL lo permite.
- DeepSeek no se usa: no es una fuente de precios y podría inventarlos.

## Fases

Al terminar cada fase: desplegar, explicar cómo probarla en el iPhone y **parar hasta recibir el visto bueno**.

1. **Varias cartas y 3 idiomas en vivo.** Índice de prueba con 151 y Llamas Obsidianas (Obsidian Flames / Ruler of the Black Flame), en ES, EN y JA. Todas las cartas a la vez, cada una con su etiqueta, su idioma y, al tocarla, su ficha. Probar con una página de 9 que mezcle los tres idiomas. Los precios pueden ser provisionales hasta la fase 2. Medir en el iPhone real: velocidad, memoria, aciertos de carta y **aciertos de idioma por separado**.
2. **Precios por idioma, gratis.** GitHub Action, intermediario y las tres fuentes. Comprobar con unas 20 cartas del usuario que cada precio cuadra con Cardmarket filtrando por idioma, e informar de cuántas quedan sin precio.
3. **Catálogo completo en los 3 idiomas.** Estados seguro / dudoso, candidatas, contador y suma.
4. **Añadir a la lista desde el vídeo.** Integración con lotes, estado e historial.

Si la fase 1 no alcanza una velocidad usable en el iPhone, parar y explicar las alternativas antes de seguir.

## Criterios de aceptación

Son objetivos, no resultados garantizados. Se miden en vivo, pasando la cámara por al menos 100 cartas reales (sueltas, en funda, en carpeta, con reflejos y poca luz). Un modo de prueba permite marcar cada resultado como bien o mal tocando la etiqueta y muestra el porcentaje de aciertos.

- Una carta quieta y bien iluminada: precio en menos de 1 segundo.
- Página de 9 cartas: todas las etiquetas en menos de 3 segundos. Los precios van apareciendo según se reconoce cada carta, sin esperar a las demás.
- Sin límite fijo de cartas en pantalla. Probar también con 18 (carpeta abierta). Si una se ve demasiado pequeña o borrosa, sale como `?` hasta acercarse.
- De las cartas marcadas como seguras, al menos el 98 % son correctas.
- El idioma es correcto en al menos el 98 % de las cartas en las que la app lo da por seguro.
- La carta correcta está entre las 4 candidatas en al menos el 95 % de los casos.
- 5 minutos de uso seguido sin que Safari cierre la app.

## Fuera de esta versión

- Decidir el estado de la carta (NM, EX...) por la cámara.
- Detectar falsificaciones.
- Publicar anuncios automáticamente.
- Cartas gradeadas dentro de su cápsula.
