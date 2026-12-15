# Vídeos: biblioteca de reels de Instagram y YouTube

Fecha: 2026-12-14 · Origen: conversación con Marc. Lo que no viene de él está marcado como **decisión mía**.

## Por qué

Guardar vídeos en Instagram y YouTube «es un coñazo» y luego no se encuentran. Marc quiere una biblioteca propia de reels y shorts (recetas, recetas fit, trucos de cocina, trucos de coche, cosas interesantes) que **siempre encuentre cuando la busque**: por lo que se dice en el vídeo, por filtros y, muchas veces, **por la portada**, porque no sabe qué busca hasta que lo ve. Y quiere poder **leerlo todo sin ver el vídeo**: un resumen bueno y directo de qué es y cómo se hace, y en las recetas los ingredientes y los pasos.

Éxito: compartir un reel cuesta lo mismo que darle a «guardar» en Instagram, y meses después lo encuentra en segundos y lo cocina leyendo la ficha.

## Restricciones

- **100 % gratis.** Nada de servicios de pago. IA: la clave gratuita de Gemini que ya usa la app. Procesar Instagram: GitHub Actions (minutos gratis del repo privado `nx-marcgarcia/MiniMarc`).
- **Dentro de Mi cerebro** (este repo), no una app aparte. Reutiliza captura, Gemini (`lib/ai`), Supabase, fotos (`lib/photos`, bucket `photos`), Telegram (`lib/telegram`), búsqueda, búsqueda por significado y «Pregúntale a mi cerebro».
- Todo cuenta contra `GEMINI_DAILY_CAP` (200). Un vídeo = una llamada de análisis.
- Los vídeos son siempre **Personal**: nunca área Trabajo.
- Migración nueva `0021_videos.sql` (la aplica Marc en el SQL Editor, como las demás). Sin ella la app funciona como antes y «Vídeos» no aparece.
- Vercel Hobby: no se pueden ejecutar binarios como yt-dlp ni descargas largas; por eso Instagram va por GitHub Actions.

## Enfoques considerados

1. **Sección «Vídeos» dentro de Mi cerebro** (elegido por Marc). Sin piezas nuevas que mantener, misma PWA y diseño, y la búsqueda por significado y «Pregúntale a mi cerebro» funcionan con los vídeos sin hacer nada.
2. App separada con su propio bot y base de datos: el doble de mantenimiento para lo mismo.
3. Servidor propio (VPS, mini PC u Oracle Cloud Free): descartado. Marc no tiene mini PC, quiere coste cero y Oracle es frágil (disponibilidad y reclamación de máquinas).

## Qué ve Marc

### Guardar

- Desde Instagram o YouTube: **Compartir → bot de Telegram** (o el atajo de Siri / hoja de compartir del iPhone, la extensión o la barra de captura: cualquier captura que contenga un enlace de vídeo).
- Respuesta inmediata en Telegram: «Procesando el vídeo…». Al terminar (≈1 min), un mensaje: «Guardado: *Bowl proteico de pollo* · 🥗 Fit», con el enlace a su ficha.
- Si el enlace ya estaba guardado no se vuelve a procesar: «Ya lo tenías: *…*» con el enlace.
- Si falla: «No he podido procesar el vídeo» y el elemento queda guardado con el enlace y estado de error, con el botón **Reintentar** en su ficha.

### Biblioteca → Vídeos (`/videos`)

```
┌──────────────────────────────────────────────┐
│ 🔍 Buscar en vídeos…                         │
│ [Todas] [Recetas] [Fit] [Trucos cocina]      │
│ [Coche] [Otros]      Fuente: [IG] [YT]       │
├──────────────────────────────────────────────┤
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐          │
│ │portada│ │portada│ │portada│ │portada│      │
│ └──────┘ └──────┘ └──────┘ └──────┘          │
│ Bowl     Limpiar  Tortitas Pan sin           │
│ proteico faros    avena    amasar            │
│ 🥗 Fit   🚗 Coche  🥗 Fit   🍳 Recetas       │
└──────────────────────────────────────────────┘
```

- **Cuadrícula de portadas** (formato vertical 9:16) con título y categoría; lo más nuevo primero. Los que se están procesando salen con su portada o un marcador y «Procesando…».
- **Filtros:** categoría (chips), fuente (Instagram / YouTube) y etiquetas. **Búsqueda** de texto sobre título, resumen, ingredientes, pasos, etiquetas, descripción del post y transcripción.
- Entrada en la Biblioteca y en ⌘K.

### Ficha de un vídeo

```
┌──────────────────────────────────────────────┐
│ ← Volver                        🥗 Fit  ✏️    │
│ ┌────────────┐  Bowl proteico de pollo       │
│ │   vídeo    │  @fitcocina · Instagram · ↗   │
│ │ incrustado │  Guardado el 14 dic 2026      │
│ └────────────┘  #pollo #airfryer #rápido     │
├──────────────────────────────────────────────┤
│ RESUMEN                                      │
│ Qué es, cómo se hace y los trucos clave…     │
├──────────────────────────────────────────────┤
│ INGREDIENTES             PASOS               │
│ • 200 g pechuga          1. Cortar el pollo… │
│ • ...                    2. ...              │
├──────────────────────────────────────────────┤
│ ▸ Transcripción completa (plegada)           │
└──────────────────────────────────────────────┘
```

- **Resumen arriba del todo**: directo y completo, para no tener que ver el vídeo (qué es, cómo se hace, cantidades, tiempos y temperaturas, trucos).
- **Recetas:** ingredientes (con cantidades si se dicen o se ven) y pasos numerados.
- **Lo demás** (trucos de coche, de cocina, etc.): el resumen y, si es un tutorial, sus pasos. Sin ingredientes.
- Vídeo **incrustado** desde Instagram o YouTube, y enlace al original.
- Se pueden corregir título, categoría y etiquetas (edición normal de elementos e historial de cambios, ya existentes).
- Transcripción completa plegada al final.

## Cómo funciona

### Tipo nuevo `video`

En el registro `lib/items/itemTypes.ts`. `link` guarda la URL original normalizada. Campos propios (`fields`), **propuesta mía**:

- `source`: `instagram` | `youtube`
- `category`: una de las categorías (ver abajo)
- `author` (cuenta o canal), `caption` (descripción del post), `durationSec`
- `summary`, `ingredients[]`, `steps[]`, `transcript`
- `thumbnailPath` (ruta en el bucket `photos`)
- `processing`: `pendiente` | `listo` | `error`, más `processingError` y `attempts`

Lo que haya que filtrar o consultar con eficiencia (estado de procesado, categoría, fuente) puede ir en columnas si el constructor lo ve mejor, siguiendo la regla del registro («lo que se filtra, ordena o enlaza vive en columnas»). Las etiquetas usan los tags que ya existen.

Estados del tipo (**decisión mía**): `guardado` (inicial) y `probado` («Lo he probado»), sin check ni avisos; `probado` no archiva.

La búsqueda (`search_text`) e índice por significado deben incluir resumen, ingredientes, pasos, descripción y transcripción (recortados donde haga falta). La migración `0021` actualiza `search_text` si los campos propios no entran ya.

### Categorías

Fijas al empezar: **Recetas, Fit, Trucos de cocina, Coche, Otros**. Marc puede añadir categorías desde Ajustes (lista guardada en `settings`); la IA elige siempre una de la lista y, si no encaja, «Otros». Etiquetas libres las pone la IA (#pollo, #airfryer, #sin horno), reutilizando las existentes cuando puede.

### Captura

- La captura (pipeline, Siri, extensión, compartir, barra) detecta enlaces de vídeo **sin IA**: `instagram.com/reel/…`, `instagram.com/p/…` (si es vídeo), `youtube.com/shorts/…`. Los vídeos normales de YouTube (`youtube.com/watch?v=…`, `youtu.be/…`) **no** son vídeo: siguen yendo a Enlaces como «Por ver», igual que hoy; si alguno interesa como receta o truco, se pasa desde su ficha con «Mover a → Vídeo» y se procesa igual. Normaliza la URL (sin parámetros de seguimiento) para detectar duplicados.
- Crea el elemento `video` al momento con `processing = pendiente` y lanza el procesado sin bloquear la respuesta (`after`).
- **Telegram:** hoy el webhook solo entiende botones. Se amplía para aceptar mensajes de texto del chat de Marc **que contengan un enlace de vídeo** (reel de Instagram o Short de YouTube) y responder como en «Guardar». Si llega un enlace normal de YouTube, no lo guarda y responde «Por Telegram solo guardo reels y Shorts». Otros textos siguen ignorándose (la captura general por Telegram es otra fase).

### Procesado

Un solo análisis en la app (`lib/videos/analyze`), con dos formas de darle el vídeo a Gemini:

- **YouTube:** directamente en Vercel. Gemini acepta la URL de YouTube como `fileData`. Título, canal y portada salen del oEmbed de YouTube (la portada `i.ytimg.com/vi/<id>/hqdefault.jpg` se copia al bucket `photos`).
- **Instagram:** la app lanza un workflow de GitHub Actions (`repository_dispatch` con el id del elemento y la URL). El workflow:
  1. Descarga el vídeo, la portada y los metadatos (descripción, autor, duración) con **yt-dlp** usando las cookies de **una cuenta secundaria de Instagram** (secreto del repo).
  2. Sube el vídeo a la **Files API de Gemini** (misma clave).
  3. Llama a un endpoint de la app (`POST /api/videos/ingest`, protegido con un secreto compartido) con el id, la URI del archivo en Gemini, los metadatos y la portada (pequeña, en el cuerpo).
  4. La app hace el mismo análisis que con YouTube y guarda.

  Así toda la lógica, validación y escritura en base de datos vive en la app; el workflow solo descarga y sube.

**El análisis** (una llamada, salida JSON validada con zod como el resto de `lib/ai`): Gemini ve el vídeo (audio **y** fotogramas, porque muchos reels de recetas no tienen voz, solo música y texto en pantalla) más la descripción del post, y devuelve título, categoría, etiquetas, resumen, si es receta, ingredientes, pasos y transcripción (lo dicho y el texto en pantalla). En español aunque el vídeo esté en otro idioma, salvo la transcripción, que va tal cual.

Al terminar: `processing = listo` y mensaje de Telegram «Guardado…». Si falla: `processing = error`, Telegram avisa, y la ficha ofrece **Reintentar**.

**Reintentos:** el cron horario existente (`/api/cron/morning`) reintenta los `pendiente` atascados más de 15 minutos y los `error` con menos de 3 intentos.

**Cookies de Instagram caducadas:** si yt-dlp falla por inicio de sesión, el workflow lo dice al ingest y la app avisa por Telegram una vez: «Instagram pide renovar la sesión: actualiza las cookies (docs/videos.md)».

### Documentación

`docs/videos.md`: crear la cuenta secundaria de Instagram, exportar sus cookies y guardarlas como secreto de GitHub; secretos y variables nuevas (token de GitHub para `repository_dispatch` en Vercel, secreto del ingest en ambos lados, `GEMINI_API_KEY` en GitHub); el atajo de la hoja de compartir del iPhone; y aplicar la migración.

## Objetivos

- Compartir un reel o short y tenerlo en la biblioteca, procesado, en ≈1 minuto, sin tocar nada más.
- Encontrar cualquier vídeo por texto, filtros o mirando portadas.
- Leer la receta o el truco entero sin ver el vídeo.

## No objetivos (por ahora)

- **Guardar copia del vídeo.** No cabe en el plan gratuito de Supabase (1 GB). Se guarda la portada y se incrusta el original. Si el creador lo borra, quedan el resumen, la receta y la transcripción. (Más adelante: copia de seguridad en un canal privado de Telegram).
- TikTok u otras plataformas; publicaciones de varias fotos de Instagram.
- Lista de la compra a partir de los ingredientes, planificador de menús, escalar raciones.
- Captura general de texto por Telegram (sigue siendo otra fase).

## Anti-objetivos

- Que guardar cueste más pasos que darle a «guardar» en Instagram.
- Fichas vacías o inútiles en reels sin voz (por eso Gemini ve los fotogramas y lee la descripción).
- Cualquier coste mensual.
- Usar la cuenta principal de Instagram de Marc para descargar.

## Queda para el constructor

- Columnas frente a `fields` para estado de procesado, categoría y fuente.
- Cómo incrustar Instagram (iframe `/embed` u oEmbed) dentro del diseño de vidrio.
- Prompt exacto y esquema JSON del análisis; modelo (el de la app, `gemini-3.5-flash-lite`, salvo que no entienda bien vídeo; entonces el Flash gratuito).
- Formato de la cuadrícula en escritorio y en móvil, dentro del sistema de diseño (`styles/tokens.css`, `components/ui`).
- Comprobar antes de construir que siguen vigentes: límites gratuitos de Gemini con vídeo y URLs de YouTube, Files API en la capa gratuita, y minutos gratis de GitHub Actions para repos privados.
