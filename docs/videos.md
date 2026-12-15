# Vídeos: puesta en marcha

Biblioteca → **Vídeos** guarda reels de Instagram y Shorts de YouTube con su portada, un resumen para no tener que verlos y, si es una receta, los ingredientes y los pasos. Todo es gratis: la IA es la clave gratuita de Gemini que ya usa la app y los reels de Instagram se descargan con los minutos gratis de GitHub Actions (2.000 al mes en un repositorio privado; un reel gasta 1 o 2).

Los vídeos normales de YouTube (`youtube.com/watch`, `youtu.be`) **no** van a Vídeos: siguen en Enlaces, como «Por ver». Si uno te interesa como receta o truco, ábrelo y en **Mover a** elige **Vídeos**: se procesa igual.

## 1. Migración 0021

En el SQL Editor de Supabase, ejecuta `supabase/migrations/0021_videos.sql`. Solo añade las categorías que tú crees en **Ajustes → Vídeos**; sin ella todo funciona con las categorías fijas (Recetas, Fit, Trucos de cocina, Coche, Otros).

## 2. YouTube

No hace falta nada más. Un Short se analiza en el propio servidor en cuanto lo guardas (≈ 1 minuto).

## 3. Instagram (GitHub Actions)

Instagram no deja descargar sin una sesión, y la app no puede ejecutar `yt-dlp` en Vercel. Por eso un workflow de GitHub (`.github/workflows/video.yml`) descarga el reel, lo sube a Gemini y le devuelve a la app el vídeo para analizarlo.

**Usa una cuenta secundaria de Instagram, nunca la tuya.** Instagram puede bloquear una cuenta que descarga vídeos.

1. Crea una cuenta nueva de Instagram (otro correo). Entra con ella en un navegador de escritorio.
2. Exporta sus cookies en formato Netscape (`cookies.txt`) con una extensión como «Get cookies.txt LOCALLY». Solo las de `instagram.com`.
3. En GitHub, repositorio `nx-marcgarcia/MiniMarc` → **Settings → Secrets and variables → Actions**:
   - Secreto `INSTAGRAM_COOKIES`: el contenido entero de `cookies.txt`.
   - Secreto `GEMINI_API_KEY`: la misma clave de Gemini que tienes en Vercel.
   - Secreto `VIDEO_INGEST_SECRET`: un texto largo inventado (`openssl rand -hex 32`).
   - Variable (pestaña *Variables*) `APP_URL`: `https://mini-marc-personal.vercel.app`.
4. Crea un token para que la app pueda lanzar el workflow: GitHub → **Settings → Developer settings → Fine-grained tokens** → *Generate new token*, solo el repositorio `MiniMarc`, permiso **Contents: Read and write** (es el que pide `repository_dispatch`). Caducidad corta (90 días) y apúntate cuándo vence. **Ojo:** GitHub no tiene un permiso solo para lanzar workflows, así que este token también puede escribir código en el repositorio; por eso vive solo en Vercel y caduca pronto. Si algún día quieres quitar ese riesgo, el workflow puede ir en un repositorio aparte, sin el código de la app.
5. En Vercel → **Settings → Environment Variables** añade y vuelve a desplegar:
   - `GITHUB_DISPATCH_TOKEN`: el token del paso 4.
   - `VIDEO_INGEST_SECRET`: el mismo texto del paso 3.
   - `GITHUB_REPO` solo si el repositorio deja de ser `nx-marcgarcia/MiniMarc`.
   - `GEMINI_VIDEO_MODEL` (opcional): otro modelo para los vídeos si el de la app los entiende mal (por ejemplo el Flash gratuito).
6. Prueba: GitHub → **Actions → Vídeo de Instagram → Run workflow** con el id de un vídeo pendiente (está en la URL de su ficha, `/videos?item=<id>`) y su URL (`https://www.instagram.com/reel/<código>/`).

**Cuando caducan las cookies** (Instagram cierra la sesión cada cierto tiempo), Telegram te dice «Instagram pide renovar la sesión: actualiza las cookies». Repite los pasos 1-3 con la misma cuenta secundaria (entra otra vez, exporta y sustituye `INSTAGRAM_COOKIES`) y dale a **Reintentar** en la ficha de los reels que quedaron en error.

## 4. Cómo guardar un vídeo

- **Telegram** (lo más rápido): en Instagram o YouTube, **Compartir → Telegram → tu bot**. Responde «Procesando el vídeo…» y, al terminar, «Guardado: *título* · categoría» con el enlace a la ficha. Si ya lo tenías: «Ya lo tenías». Un vídeo normal de YouTube no lo guarda: «Por Telegram solo guardo reels y Shorts». El webhook de Telegram tiene que tener `message` en `allowed_updates` (ya lo tiene si seguiste `docs/despliegue.md`, sección 14).
- **Hoja de compartir del iPhone**: duplica el atajo **Apunta** de `docs/siri.md`, llámalo «Guardar vídeo», quita **Dictar texto**, activa **Mostrar en la hoja de compartir** (entrada: URL) y en el cuerpo usa `text` = **Entrada del atajo**. Desde Instagram: Compartir → Más → Guardar vídeo.
- **La barra de captura, Siri o la extensión**: pega el enlace solo y se guarda como vídeo.

## 5. Si algo falla

- Un vídeo en error enseña el motivo en su ficha y el botón **Reintentar**. El cron también reintenta solo (cada 30 minutos, hasta 3 intentos) los que fallaron o se quedaron atascados más de 15 minutos.
- Cada análisis gasta una llamada del tope diario de Gemini (`GEMINI_DAILY_CAP`, 200). Gratis entran hasta 8 horas de vídeo de YouTube al día.
- En GitHub → Actions ves cada descarga de Instagram; el registro nunca muestra cookies ni claves.
