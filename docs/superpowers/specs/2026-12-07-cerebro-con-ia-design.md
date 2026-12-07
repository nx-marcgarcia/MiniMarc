# Búsqueda por significado, «Pregúntale a mi cerebro» y texto de fotos (bloque 5 v2, parte con IA)

Fecha: 2026-12-07 · Origen: hoja de ruta v2, ideas 5 y 6. Marc aprobó las tres funciones («adelante») tras la estimación de coste (≈1 €/mes con uso intenso, clave de pago). Lo que no viene de ahí es **decisión mía**.

## Restricciones

- **Nada de Trabajo va a la IA:** ni elementos con área Trabajo ni los de un proyecto de Trabajo se indexan, se mandan como contexto ni se leen sus fotos. Si un elemento pasa a Trabajo, su vector se borra en la siguiente pasada.
- Todo cuenta contra el tope diario de llamadas a Gemini (`GEMINI_DAILY_CAP`, 200 por defecto).
- Migración `0017_cerebro_ia.sql` (la aplica Marc): extensión `vector`, tabla `item_embeddings`, función `match_items`, columna `items.photo_text` (y `search_text` la incluye), marca `item_photos.text_read_at`. Sin ella todo funciona como antes y las funciones nuevas no aparecen.

## 1. Búsqueda por significado

- Modelo `gemini-embedding-001`, 768 dimensiones. Texto indexado: título, notas, campos propios, autor, título del enlace y texto de fotos (máx. 2000 caracteres). Se guarda un hash del texto: solo se recalcula lo que cambió.
- Se indexa en el cron (cada 30 min): hasta 100 elementos por pasada en **una** llamada por lotes. Lo nuevo tarda como mucho media hora en encontrarse por significado.
- En /buscar, debajo de los resultados de texto, **Por significado**: hasta 8 elementos parecidos (similitud ≥ 0,62, ajustable con `SEMANTIC_MIN_SIMILARITY`) que no salieron ya. Se lanza con un botón («Buscar por significado»), no al escribir: así la consulta solo va a la IA cuando Marc lo pide (una consulta puede ser de Trabajo) y no gasta llamadas. ⌘K no lo usa.

## 2. «Pregúntale a mi cerebro» (`/preguntar`)

- Pregunta → contexto: hasta 20 elementos (por significado y por texto, sin Trabajo ni papelera) con tipo, estado, fechas y notas recortadas → una llamada a `gemini-3.5-flash-lite` que devuelve JSON `{ answer, sources[], found }`.
- La respuesta enlaza los elementos usados (solo ids que estaban en el contexto) y dice claramente cuando no encuentra nada. No se guarda ni la pregunta ni la respuesta. Entrada en ⌘K y en la Biblioteca.

## 3. Texto de fotos y documentos

- En el cron, hasta 5 fotos por pasada sin leer (de elementos que no son de Trabajo): una llamada con la imagen pidiendo el texto visible tal cual. Se guarda en `items.photo_text` (todas las fotos del elemento juntas), y entra en la búsqueda de texto y en el índice por significado.
- Una foto sin texto marca igualmente `text_read_at` para no volver a leerla.
- Al borrar una foto se vacía `photo_text` del elemento y sus otras fotos se vuelven a leer en la siguiente pasada.

## Limitaciones conocidas

- Las listas leen como mucho 1000 elementos por consulta (límite de PostgREST, ya existente en toda la app).

## No objetivos

Resumen automático de enlaces, historial de preguntas, chat con varias vueltas, leer PDF.
