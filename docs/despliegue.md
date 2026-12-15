# Guía de despliegue

Agente Personal se despliega en Vercel (plan Hobby), con Supabase (base de datos, autenticación y RLS), inicio de sesión con Google y Google Calendar, y Gemini como IA interna. Es de un solo usuario. Esta guía asume que sabes programar pero que nunca has configurado estos servicios.

**Aviso de coste:** todo el stack está pensado para coste 0 €. No se activa facturación en Google Cloud ni en Google AI Studio. Ningún paso de esta guía exige pagar. Google ha anunciado que la API de Google Calendar empezará a cobrar "más adelante en 2026" ("later in 2026") por encima de 1.000.000 de peticiones al día por proyecto, avisando con al menos 90 días de antelación. Para un solo usuario es irrelevante: no se acerca a ese umbral.

**Aviso de privacidad (Gemini):** el nivel gratuito de la API de Gemini puede usar lo que envías para mejorar los productos de Google, y revisores humanos pueden leerlo. Google pide no enviar información personal o confidencial al nivel gratuito. El diseño de la app no envía contenido de Trabajo a la IA, pero sí enviará tareas, ideas y nombres personales. Es una decisión tomada por Marc; revisarla antes de usar la IA con datos reales (fase 3).

Orden recomendado: Supabase (1), Google Cloud (2), Supabase Auth (3), Vercel (4) y desarrollo local (5). El paso 3 necesita la URL de Vercel del paso 4, así que puedes dejar el Site URL para después, pero el orden de los pasos 1 a 3 no se puede cambiar.

---

## 1. Supabase

1. Entra en https://supabase.com y crea una cuenta.
2. Pulsa **New project**. Elige la organización, un nombre (por ejemplo `agente-personal`), una contraseña para la base de datos (guárdala) y una región UE: **West EU (Paris)** (`eu-west-3`) o **Central EU (Frankfurt)** (`eu-central-1`). Plan: **Free**.
3. Espera a que el proyecto termine de crearse.
4. Aplica el esquema: las catorce migraciones de `supabase/migrations/` **en este orden**. Si ya aplicaste algunas, aplica solo las que falten (de la 0004 en adelante se pueden ejecutar otra vez sin problema):

   | # | Archivo | Qué hace | Sección |
   |---|---|---|---|
   | 1 | `0001_init.sql` | Tablas `items`, `people`, `api_tokens`, `google_credentials`, `settings`, `push_subscriptions` con RLS | — |
   | 2 | `0002_single_user.sql` | Usuario único: `private.app_config`, trigger en `auth.users`, RLS con el correo permitido | 1.5 |
   | 3 | `0003_source_text.sql` | `items.source_text` (texto original de cada captura) | — |
   | 4 | `0004_cron.sql` | Trabajo horario de `pg_cron` + `pg_net` y caché del titular del resumen | 7 |
   | 5 | `0005_photos.sql` | Bucket privado `photos` y tabla `item_photos` | 8 |
   | 6 | `0006_person_dates.sql` | Tabla `person_dates` (fechas especiales) | 9 |
   | 7 | `0007_weekly.sql` | Resumen semanal en `settings` | 10 |
   | 8 | `0008_libros.sql` | Tipo `libro` y columnas `author`, `reading_state`, `link` | 11 |
   | 9 | `0009_link_preview.sql` | Vista previa de enlaces y columnas de búsqueda sin acentos | 12 |
   | 10 | `0010_ubicacion_y_clasificacion_diferida.sql` | `items.location` (va al campo Ubicación de Calendar) y `items.ai_state` (ya sin uso: la captura es síncrona; la columna se puede dejar). Sin la migración, la app funciona: no escribe la ubicación mientras valga null | — |
   | 11 | `0011_segundo_cerebro.sql` | Tablas `stores`, `item_links` y `tags`; columnas nuevas en `items` y `people`; quita los CHECK de `type` y `status`. **Aplícala antes de desplegar el código de la fase 1.** Después, ver `docs/migracion.md` para migrar tus datos | — |
   | 12 | `0012_captura.sql` | `items.suggestion` (lo que la IA cree de un item dudoso) y la tabla `capture_log` (texto original, salida del modelo, items creados y tus correcciones). Solo añade; sin ella la app funciona (el registro falla en silencio y no hay sugerencias) | — |
   | 13 | `0013_resurfacing.sql` | Fase 4: `items.updated_at` (con un trigger que solo mueve el contenido), `items.snoozed_until` y `snooze_count`, la tabla `resurfacing_events` (cada aviso enviado y qué hiciste), los ajustes de avisos en `settings` y el trabajo de `pg_cron`, que pasa a correr **cada 30 minutos**. Solo añade y se puede repetir. **Aplícala antes de desplegar el código de la fase 4**: hasta entonces el resurfacing y Telegram no envían nada | 7 y 14 |
   | 14 | `0014_proyectos.sql` | Reformulación: la tabla `projects` (nombre, área, estado activo / en pausa / terminado, notas, fecha límite) y `items.project_id` (se suelta, nunca se borra el item, al borrar un proyecto). Solo añade y se puede repetir. Sin ella la app funciona igual y la pantalla **Proyectos** avisa de que falta | 7 |

   Hay dos formas de aplicarlas:
   - **Editor SQL (sin CLI):** abre **SQL Editor → New query**, pega el contenido completo de `supabase/migrations/0001_init.sql` y pulsa **Run**. Repite con cada archivo siguiente, en orden, cada uno en una consulta nueva.
   - **Con CLI:** `npx supabase login`, luego `npx supabase link --project-ref <ref>` (el `ref` está en la URL del proyecto, `https://supabase.com/dashboard/project/<ref>`), y por último `npx supabase db push`.
5. **Escribe tu correo permitido en la base de datos.** Es obligatorio y va antes del primer inicio de sesión. La base de datos no ve las variables de Vercel, así que el correo de `ALLOWED_EMAIL` se guarda también aquí, en la tabla `private.app_config`. En **SQL Editor → New query** ejecuta (con tu correo de Google, en minúsculas):

   ```sql
   insert into private.app_config (allowed_email) values ('tu-correo@gmail.com')
   on conflict (id) do update set allowed_email = excluded.allowed_email;
   ```

   - Debe ser **exactamente el mismo correo** que pondrás en `ALLOWED_EMAIL` (paso 4).
   - Qué hace `0002_single_user.sql`:
     - Un trigger en `auth.users` impide crear cualquier usuario con otro correo, venga del flujo que venga. Si la tabla está vacía, no deja crear ninguno.
     - Las políticas RLS exigen además que el correo de la sesión sea ese.
     - La tabla `google_credentials` (el refresh token de Google) solo es accesible desde el servidor.
   - No hay que activar nada en el panel para esto (no usa **Auth Hooks**).
   - Para comprobarlo: `select allowed_email from private.app_config;` debe devolver tu correo.
   - Si el primer inicio de sesión falla con "Database error saving new user", el correo de esta tabla no coincide con tu cuenta de Google: corrígelo con el mismo `insert` y vuelve a entrar.
6. Anota las claves en **Settings → API Keys** (en el panel antiguo, **Settings → API**):
   - **Project URL** (`https://<proyecto>.supabase.co`), en **Settings → API**.
   - **Publishable key** (`sb_publishable_...`). Equivale a la antigua clave `anon`. Es pública.
   - **Secret key** (`sb_secret_...`). Equivale a la antigua `service_role`. Salta RLS: **nunca** la pongas en una variable `NEXT_PUBLIC_*` ni en el cliente.
   - Las claves antiguas `anon` y `service_role` siguen funcionando, pero Supabase las retirará a finales de 2026. Si la app falla con las nuevas claves, usa las antiguas y avísame.
7. Comprueba que las extensiones `pg_cron` y `pg_net` aparecen en **Database → Extensions**. Las necesita la fase 4. Si no aparecen en el plan Free, no sigas: hay que cambiar el diseño de los avisos.

## 2. Google Cloud

1. Entra en https://console.cloud.google.com y crea un proyecto (por ejemplo `agente-personal`). **No vincules ninguna cuenta de facturación.**
2. Activa la API: **APIs y servicios → Biblioteca → Google Calendar API → Habilitar**.
3. Configura la pantalla de consentimiento (en la consola nueva, **Google Auth Platform**):
   1. **Branding:** nombre de la app y tu correo de contacto.
   2. **Audience:** tipo **External**.
   3. **Data Access → Add or remove scopes:** añade `https://www.googleapis.com/auth/calendar` y guarda.
   4. **Audience → Publish app → Confirm** para pasar a **In production**.
      - Si la app se queda en *Testing*, los refresh tokens caducan a los 7 días y Calendar dejará de sincronizar.
      - Al iniciar sesión, Google mostrará "Google no ha verificado esta aplicación". Acepta la advertencia una vez. Es esperado en una app personal sin verificar.
4. Crea el cliente OAuth: **Clients → Create client**.
   - Tipo de aplicación: **Aplicación web**.
   - **Authorized redirect URIs:** `https://<proyecto>.supabase.co/auth/v1/callback` (sustituye `<proyecto>` por la referencia de tu proyecto Supabase).
   - Guarda el **Client ID** y el **Client secret**. Son `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

## 3. Supabase Auth: proveedor Google

1. En Supabase: **Authentication → Sign In / Providers → Google**. Activa el proveedor y pega el **Client ID** y el **Client secret** del paso 2.
2. En **Authentication → URL Configuration**:
   - **Site URL:** `https://<app>.vercel.app` (sustituye `<app>` por el nombre del proyecto en Vercel; ver paso 4).
   - **Redirect URLs:** añade `https://<app>.vercel.app/auth/callback`.
   - Para desarrollo local, añade también `http://localhost:3000/auth/callback`.
3. Si todavía no tienes la URL de Vercel, deja el Site URL con la URL que aparezca tras el primer despliegue y vuelve a este paso. Vercel puede añadir un sufijo si el nombre está ocupado; usa la URL exacta que te muestre.
4. **Cierra los registros después de tu primer inicio de sesión.** Cuando hayas entrado una vez en la app desplegada (paso 4) con tu cuenta:
   1. Comprueba en **Authentication → Users** que aparece un único usuario, con tu correo.
   2. Ve a **Authentication → Sign In / Providers**. En la sección **User Signups**, desactiva **Allow new users to sign up** y pulsa **Save changes**.
   3. Tu usuario ya existe, así que podrás seguir entrando. Nadie más podrá crear una cuenta, ni siquiera llamando a Supabase directamente con la clave pública. El trigger de `0002_single_user.sql` ya lo impedía; esto es una segunda barrera.
   4. Si algún día borras tu usuario, vuelve a activar esa opción, entra una vez y desactívala de nuevo.

## 4. Vercel

1. Entra en https://vercel.com, crea una cuenta y elige el plan **Hobby**. Hobby es gratuito y solo para uso personal no comercial, que es el caso.
2. **Add New → Project → Import Git Repository**. Autoriza a Vercel sobre GitHub e importa `marcgarciaball/MiniMarc`. Rama: `main` (o `feat/agente-personal` si aún no has fusionado).
3. Nombre del proyecto: el que quieras. Determina el dominio `<app>.vercel.app`.
   - **En este despliegue:** el proyecto enlazado en local (`.vercel/project.json`, ignorado por git) se llama `mini-marc`, y el dominio de producción que usa el resto de esta guía es `mini-marc-personal.vercel.app`. El nombre del proyecto y el dominio no tienen por qué coincidir (un proyecto puede tener varios dominios o alias). Para ver cuál es cuál: **Vercel → proyecto → Settings → Domains**. Si cambias de dominio, actualiza `app_url` en Supabase Vault (sección 7) y el Site URL de Supabase Auth (paso 3).
4. Antes de desplegar, abre **Environment Variables** y crea las siguientes (todas para Production; añade Preview si quieres probar ramas). Todas son obligatorias salvo las marcadas como opcionales:

   | Variable | Qué es y de dónde sale |
   |---|---|
   | `ALLOWED_EMAIL` | Tu correo de Google. Único correo que puede entrar; cualquier otro se rechaza. Debe coincidir con el de `private.app_config` (paso 1.5). |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase (paso 1.6). Es pública. |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable key de Supabase (paso 1.6). Es pública. |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret key de Supabase (paso 1.6). Solo servidor. Hace falta desde el primer inicio de sesión: es la única vía para guardar el acceso a Google Calendar. |
   | `GOOGLE_CLIENT_ID` | Client ID del cliente OAuth (paso 2.4). |
   | `GOOGLE_CLIENT_SECRET` | Client secret del cliente OAuth (paso 2.4). Solo servidor. |
   | `GEMINI_API_KEY` | Clave de Google AI Studio creada en un proyecto **sin facturación** (https://aistudio.google.com/apikey). Sin ella la app funciona, pero todo lo capturado queda en la Bandeja (Por revisar) y el resumen sale sin frase de la IA. |
   | `VAPID_PUBLIC_KEY` | Clave pública para notificaciones web push. Generar con `npx web-push generate-vapid-keys` (en tu ordenador). |
   | `VAPID_PRIVATE_KEY` | Clave privada de la misma pareja VAPID. Solo servidor. |
   | `CRON_SECRET` | Secreto que protege las rutas que llama el cron. Generar con `openssl rand -hex 32`. Solo servidor. |
   | `APP_TZ` | Valor fijo `Europe/Madrid`. Zona horaria de la app. |
   | `TELEGRAM_BOT_TOKEN` | **Opcional** (sección 14). Token del bot que te da @BotFather. Solo servidor. Sin él (o sin `TELEGRAM_CHAT_ID`) Telegram queda apagado y los avisos salen solo por notificaciones del navegador. |
   | `TELEGRAM_CHAT_ID` | **Opcional** (sección 14). El número de tu chat con el bot: es el único chat al que contesta y al que escribe. |
   | `TELEGRAM_WEBHOOK_SECRET` | **Opcional** (sección 14). Texto largo y aleatorio (`openssl rand -hex 32`) que Telegram repite en cada llamada al webhook; sin él, el webhook rechaza todo. Solo servidor. |
   | `APP_URL` | **Opcional.** Dirección pública de la app para los botones «Abrir» de Telegram. Si falta se usa el dominio de producción de Vercel. |
   | `GEMINI_MODEL` | **Opcional.** Modelo de Gemini. Si falta, `gemini-3.5-flash-lite`. Cámbialo solo si Google retira ese modelo del nivel gratuito. |
   | `GEMINI_DAILY_CAP` | **Opcional.** Tope de llamadas a Gemini al día (entero positivo). Si falta, 200. Al llegar al tope, las capturas van a la Bandeja (Por revisar). |

5. Pulsa **Deploy**. Cuando termine, la URL será `https://<app>.vercel.app`. Vuelve al paso 3 y pon esa URL en Site URL y en Redirect URLs.
6. Cada vez que cambies una variable, vuelve a desplegar: **Deployments → ⋯ → Redeploy**. Las variables no se aplican a despliegues ya hechos.
7. La región de las funciones está fijada en `vercel.json` a `cdg1` (París). Hobby solo permite una región.

## 5. Desarrollo local

Requisitos: Node.js 20.9 o superior (requisito de Next.js 16) y npm.

1. Clona el repositorio y ejecuta `npm install`.
2. Crea `.env.local` en la raíz con las mismas variables del paso 4 (con los mismos valores). Este archivo está ignorado por Git y no debe subirse.
3. La forma rápida: `cp .env.example .env.local` y rellena los valores. `GEMINI_MODEL` y `GEMINI_DAILY_CAP` son opcionales y no aparecen en la plantilla.

4. Arranca el servidor de desarrollo con `npm run dev` y abre http://localhost:3000. Comprueba que el inicio de sesión funciona (requiere el redirect `http://localhost:3000/auth/callback` del paso 3).
5. Comprueba la build de producción con `npm run build`. **Esta build nunca se ha ejecutado fuera del entorno de desarrollo automatizado**, así que puede fallar. Si falla, copia el error completo y revisa primero las variables de entorno, que deben estar definidas para que la build compile.
6. Ejecuta los tests con `npm test`.

## 6. Límites de los planes gratuitos

Verificados el 2026-10-21 contra la documentación oficial. Los límites cambian; revísalos si algo deja de funcionar.

| Servicio | Límite | Valor | Fuente | Verificación |
|---|---|---|---|---|
| Vercel Hobby | Uso | Solo personal, no comercial | https://vercel.com/docs/plans/hobby | verificado el 2026-10-21 |
| Vercel Hobby | Invocaciones de funciones | 1.000.000 al mes | https://vercel.com/docs/plans/hobby | verificado el 2026-10-21 |
| Vercel Hobby | Duración máxima de función | 300 s | https://vercel.com/docs/plans/hobby | verificado el 2026-10-21 |
| Vercel Hobby | CPU activa / memoria | 4 h CPU / 360 GB-h al mes | https://vercel.com/docs/plans/hobby | verificado el 2026-10-21 |
| Vercel Hobby | Cron | Máximo una vez al día (no se usa; el cron va en Supabase) | https://vercel.com/docs/cron-jobs/usage-and-pricing | verificado el 2026-10-21 |
| Vercel Hobby | Regiones de funciones | Una sola (`cdg1` en `vercel.json`) | https://vercel.com/docs/functions/configuring-functions/region | verificado el 2026-10-21 |
| Supabase Free | Base de datos | 500 MB por proyecto | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase Free | Usuarios activos mensuales | 50.000 | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase Free | Egress | 5 GB (más 5 GB de egress en caché) | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase Free | Almacenamiento de archivos | 1 GB | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase Free | Proyectos activos | 2 | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase Free | Pausa por inactividad | Tras 1 semana sin actividad; se reactiva desde el panel | https://supabase.com/pricing | verificado el 2026-10-21 |
| Supabase | `pg_cron` y `pg_net` en Free | **No confirmado** en la documentación consultada; comprobar en Database → Extensions | https://supabase.com/docs/guides/database/extensions/pg_cron | pendiente |
| Supabase | `pg_net` (si está disponible) | 200 peticiones/s; timeout por defecto 2.000 ms; respuestas guardadas 6 h | https://supabase.com/docs/guides/database/extensions/pg_net | verificado el 2026-10-21 |
| Gemini API (nivel gratuito) | Modelo recomendado | `gemini-3.5-flash-lite` (GA), con nivel gratuito; 0,30 $ / 2,50 $ por 1M tokens de entrada/salida en pago. Sustituye a `gemini-2.5-flash-lite`, que Google retiró para proyectos nuevos y devuelve 404 | https://ai.google.dev/gemini-api/docs/pricing | verificado el 2026-10-22 |
| Gemini API | Retirada de modelos | Un modelo retirado devuelve `404 NOT_FOUND` al instante, no un error de cuota. `npx tsx scripts/probe-classify.ts "…"` lo enseña | https://ai.google.dev/gemini-api/docs/models | verificado el 2026-10-22 |
| Gemini API (nivel gratuito) | Peticiones por minuto y día | **No verificado** en fuentes oficiales; una fuente secundaria indica 15 RPM y 1.000 RPD. Confirmar en AI Studio | https://aistudio.google.com/rate-limit | pendiente |
| Gemini API (nivel gratuito) | Ámbito y reinicio | Por proyecto (no por clave); el RPD se reinicia a medianoche hora del Pacífico | https://ai.google.dev/gemini-api/docs/rate-limits | verificado el 2026-10-21 |
| Gemini API (nivel gratuito) | Uso de datos | Google usa el contenido para mejorar sus productos; revisores humanos pueden leerlo. No enviar datos personales o confidenciales | https://ai.google.dev/gemini-api/terms | verificado el 2026-10-21 |
| Gemini API | UE (EEE) | Las condiciones piden usar solo servicios de pago al poner clientes de API a disposición de usuarios del EEE. Para una app de uso propio de un solo usuario no está claro que aplique; revisar | https://ai.google.dev/gemini-api/terms | verificado el 2026-10-21 |
| Google Calendar API | Por usuario y proyecto | 600 peticiones por minuto | https://developers.google.com/calendar/api/guides/quota | verificado el 2026-10-21 |
| Google Calendar API | Por proyecto | 10.000 peticiones por minuto | https://developers.google.com/calendar/api/guides/quota | verificado el 2026-10-21 |
| Google Calendar API | Umbral diario de facturación | 1.000.000 peticiones al día por proyecto; sin cargo por debajo. Google anunció cargos "later in 2026" por encima de ese umbral, con ≥90 días de aviso; irrelevante para un solo usuario (ver aviso inicial) | https://developers.google.com/calendar/pricing | verificado el 2026-10-21 |

## 7. Resumen de la mañana

Cada 30 minutos, Supabase llama a `POST /api/cron/morning` con `pg_cron` + `pg_net` (la migración `0004_cron.sql` lo creó cada hora; `0013_resurfacing.sql` lo pasa a cada 30 minutos). **El servidor decide con la hora de Madrid** si toca enviar algo; las horas no están fijadas en UTC, así que el cambio de hora no lo rompe. Envía el resumen una vez al día laborable, a la hora elegida en **Ajustes → Resumen de la mañana** (de 9:00 a 11:00), manda los recordatorios del día (sección 14) y aprovecha cada llamada para reintentar la sincronización con Calendar y purgar la papelera (más de 30 días). **De lunes a viernes, de 9:00 a 16:00 y nada más** (salvo una tarea con hora exacta): fin de semana, noches y, si lo dejas activado, festivos no se envía nada.

1. Aplica las migraciones pendientes (`npx supabase db push`, o pega `0004_cron.sql` en el SQL Editor).
2. Guarda la URL de la app y el secreto del cron en Supabase Vault. En **SQL Editor → New query** (el secreto, el mismo valor que `CRON_SECRET` en Vercel):

   ```sql
   select vault.create_secret('https://mini-marc-personal.vercel.app', 'app_url');
   select vault.create_secret('EL_MISMO_VALOR_QUE_CRON_SECRET', 'cron_secret');
   ```

   Para cambiar uno después: `select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), 'NUEVO_VALOR');`. No guardes estos valores en git.
3. Comprueba el trabajo y sus últimas ejecuciones:

   ```sql
   select jobname, schedule, active from cron.job;
   select * from cron.job_run_details order by start_time desc limit 5;
   select id, status_code, created from net._http_response order by created desc limit 5;
   ```

   `status_code` 200 es correcto; 401 indica que `cron_secret` no coincide con `CRON_SECRET`.
4. Prueba manual (desde tu ordenador): `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://mini-marc-personal.vercel.app/api/cron/morning`. Devuelve solo recuentos, por ejemplo `{"digest":"not_due","pushed":0,...}`.

**Si `pg_cron` o `pg_net` no están disponibles en el plan Free:** la migración se aplica igual, sin el trabajo, y muestra un aviso. Usa un cron externo gratuito, por ejemplo https://cron-job.org: crea un trabajo que llame cada 30 minutos (minutos 0 y 30) a `https://mini-marc-personal.vercel.app/api/cron/morning`, método `POST` (vale también `GET`), con la cabecera `Authorization: Bearer <CRON_SECRET>`.

## 8. Fotos y "Compartir" en Android

1. Aplica la migración `0005_photos.sql` (`npx supabase db push`, o pégala en el SQL Editor). Crea el bucket privado `photos` (máximo 8 MB por imagen; JPEG, PNG, WebP o HEIC), sus políticas (cada usuario solo su carpeta y solo el correo permitido) y la tabla `item_photos`. Compruébalo en **Storage**: el bucket `photos` debe aparecer como **Private**.
2. Las fotos se reducen en el navegador antes de subirlas (1600 px, WebP o JPEG), para que el 1 GB gratuito dure. Al purgar la papelera (30 días) el cron borra también sus imágenes; mientras un elemento está en la papelera, sus fotos se conservan.
3. **Compartir en Android:** "Agente" aparece en el menú **Compartir** de Android (texto, enlaces e imágenes) solo después de **reinstalar o actualizar la PWA** en el Pixel: Chrome lee el `share_target` del manifiesto al instalarla. Si no aparece, desinstala la app de la pantalla de inicio y vuelve a instalarla desde Chrome (**⋮ → Instalar aplicación**). Al compartir se abre la pantalla **Compartido** con una vista previa (texto, enlace y fotos); no se guarda nada hasta pulsar **Guardar** (**Descartar** lo borra del móvil). Tras guardar, vas a **Bandeja → Últimas 24 h** con un aviso de dónde se ha guardado: texto y enlaces pasan por la captura automática; las imágenes crean una idea con la foto.
4. **iPhone:** iOS no admite `share_target` en las PWA, así que "Agente" no saldrá en la hoja de Compartir de Safari. Más adelante lo cubrirá un atajo de Siri (ver `docs/siri.md`).

## 9. Personas y fechas especiales

1. Aplica la migración `0006_person_dates.sql` (`npx supabase db push`, o pégala en el SQL Editor). Crea la tabla `person_dates` (aniversario, santo, el día que os conocisteis…) con RLS como las demás (propietario y correo permitido). Hasta aplicarla, **Personas**, **Hoy** y el resumen de la mañana fallan al leer fechas.
2. **Biblioteca → Personas y regalos** muestra una tarjeta por persona, ordenadas por la fecha más cercana. `/regalos/<id>` lleva ahora a `/personas/<id>`.
3. El día de una fecha, el aviso de la mañana se titula con ella, por ejemplo «Hoy: aniversario con Ainhoa (5 años)». A la IA solo llegan nombres y etiquetas, nunca notas.

## 10. Resumen semanal

1. Aplica la migración `0007_weekly.sql` (`npx supabase db push`, o pégala en el SQL Editor). Añade a `settings` la opción del resumen semanal (por defecto **Lunes**), la última semana enviada y la frase de la IA de la semana; RLS como las demás. Se puede ejecutar otra vez sin problema. Hasta aplicarla, todo lo demás funciona y el aviso semanal queda desactivado.
2. Compruébalo en el SQL Editor: `select weekly_digest, last_weekly_date from public.settings;` debe devolver `lunes` y vacío.
3. Elige en **Ajustes → Resumen semanal**: **Lunes** (la semana que empieza) o **Desactivado**. El domingo por la noche queda fuera del horario de avisos (lunes a viernes, de 9:00 a 16:00), así que la antigua opción «Domingo 20:00» ya no existe: quien la tenía recibe el resumen el lunes. Sale el primer día laborable de la semana (el martes si el lunes es festivo), con el mismo cron de la sección 7; no hace falta programar nada más. Ese día llegan dos avisos: el de la mañana («Hoy») y el semanal («Tu semana»). Este abre **/semana**, también accesible desde **Hoy → Ver la semana**.

## 11. Libros

1. Aplica la migración `0008_libros.sql` (`npx supabase db push`, o pégala en el SQL Editor). Amplía la restricción de `items.type` con `libro` y añade a `items` las columnas `author`, `reading_state` (`por_leer`, `leyendo` o `leido`) y `link`. RLS no cambia. Se puede ejecutar otra vez sin problema. Hasta aplicarla, todo lo demás funciona; solo falla guardar un libro.
2. Compruébalo en el SQL Editor: `select pg_get_constraintdef(oid) from pg_constraint where conname = 'items_type_check';` debe incluir `'libro'`.
3. **Biblioteca → Libros** tiene tres pestañas: **Por leer · Leyendo · Leídos**. Desliza a la derecha (o pulsa «Empezar», «Terminado», «Releer») para pasar el libro al siguiente estado; a la izquierda, para archivarlo. La primera foto es la portada. Un libro leído cuenta como hecho.
4. **Extensión de Chrome:** recárgala en `chrome://extensions` para ver el chip **Libro** con su campo «Autor».

## 12. Enlaces, vista previa y buscador

1. Aplica la migración `0009_link_preview.sql` (`npx supabase db push`, o pégala en el SQL Editor). Añade a `items` las columnas `link_title`, `link_image` y `link_site` (la vista previa del enlace), la función `public.search_normalize` y las columnas generadas `items.search_text` y `people.search_text` (texto en minúsculas y sin acentos, para buscar). No necesita ninguna extensión: se usa `lower()` + `translate()` en lugar de `unaccent`, porque `unaccent` no es IMMUTABLE y no puede ir en una columna generada sin un envoltorio frágil; la app normaliza lo que buscas con la misma tabla. RLS no cambia. Se puede ejecutar otra vez sin problema. Hasta aplicarla, la app funciona: no hay vistas previas y el buscador no ignora los acentos.
2. Compruébalo en el SQL Editor: `select public.search_normalize('Café ÁRBOL Ñandú');` debe devolver `cafe arbol nandu`.
3. **Enlaces:** las URL (http/https) de títulos y notas se pueden pulsar y se ven acortadas («amazon.es/…»). Si un elemento no tiene enlace propio, al guardarlo toma la primera URL del título o de las notas. Tras guardarlo, el servidor descarga la vista previa (título, imagen y sitio) sin retrasar el guardado; si falla, el trabajo horario lo reintenta. Las imágenes se cargan directamente desde la web de origen.
4. **Buscar:** la lupa de la barra superior (iPhone) o **Buscar** en la barra lateral (ordenador), o las teclas `/` y `⌘K`. Busca en títulos, notas, texto original, autores, títulos de enlaces y personas, sin distinguir mayúsculas ni acentos. Lo eliminado solo aparece con el interruptor **Papelera**.

## 13. Exportar tus datos

**Ajustes → Tus datos** descarga una copia (`agente-personal-AAAA-MM-DD.json` o `.csv`). Necesita la sesión iniciada; la ruta es `GET /api/export?fmt=json|csv`.

- **JSON:** todo. Elementos (también los de la papelera, con `deletedAt`), personas, fechas especiales, fotos (solo la ruta en el bucket `photos`, no la imagen), ajustes (hora del resumen, zona, resumen semanal) y los tokens de API (solo nombre y fechas, nunca el hash).
- **CSV:** solo los elementos, una fila cada uno, con las columnas siempre en el mismo orden. Se abre en Numbers o Excel.

## 14. Avisos y Telegram (resurfacing)

El cerebro te trae cosas olvidadas sin que las busques. **Siempre de lunes a viernes, de 9:00 a 16:00, hora de Madrid.** Fuera de ese horario no se envía nada, salvo una tarea con hora exacta que hayas puesto (por ejemplo «llamar el sábado a las 11»), que avisa a su hora. Lo que toque en fin de semana o festivo espera: el lunes a las 9:00 llega el resumen con lo pendiente.

**Qué envía**
- **9:00, resumen del día**, también por Telegram: tareas y citas de hoy, fechas próximas (con «sin regalo comprado» si falta), cuántas cosas hay en la Bandeja y una cosa rescatada. Un día sin nada es una sola línea.
- **Tres recordatorios** a las 11:00, 13:30 y 15:30 (se cambian en **Ajustes → Avisos**; deben estar dentro del horario). Cada uno trae **una** cosa, la más urgente primero: tareas atrasadas o de hoy, cumpleaños y fechas de los próximos 10 días sin regalo «comprado», garantías que caducan en un mes, compras urgentes que llevan 2 semanas en «quiero», y después lo olvidado (ideas sin tocar en 30 días, enlaces sin ver de hace más de 2 meses, libros por leer de hace 2 meses). Mezcla tipos: no repite el tipo del aviso anterior si hay otra cosa.
- **No repite el mismo elemento en 7 días.** Cada aviso queda en la tabla `resurfacing_events` (qué, cuándo, por qué canal y qué hiciste). Si pospones un elemento 3 veces, el aviso pregunta si lo archivas.
- **Candidaturas de trabajo** llegarán con su tipo (fase 9). **Lo de Trabajo no sale nunca por Telegram**: ni tareas ni personas de Trabajo (solo aparece el recuento en el resumen).

**Botones** (Telegram y el bloque **Para hoy** de Hoy): **Hecho**, **Posponer 1 semana** (una tarea con fecha pasa a dentro de 7 días a la misma hora; lo demás se esconde 7 días), **Archivar** y **Abrir**. Un cumpleaños sin regalo solo se puede posponer o abrir. Si el aviso llega por Telegram, el mensaje se actualiza con lo que hiciste.

**Canales** (se activan o desactivan en **Ajustes → Avisos**; conviven): notificaciones del navegador (las de siempre) y Telegram. Hay además una opción para saltar festivos (nacionales y de la Comunidad Valenciana; no conoce los festivos de tu municipio).

**Activar Telegram**
1. En Telegram, abre **@BotFather** → `/newbot` → pon un nombre y un usuario que acabe en `bot`. Te da el **token**.
2. Escríbele un mensaje cualquiera a tu bot (por ejemplo «hola») y abre en el navegador `https://api.telegram.org/bot<TOKEN>/getUpdates`. En el JSON, `message.chat.id` es tu **chat id** (un número).
3. En Vercel añade `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `TELEGRAM_WEBHOOK_SECRET` (inventa un texto largo, `openssl rand -hex 32`), y vuelve a desplegar.
4. Registra el webhook (una sola vez, desde tu ordenador; no dejes el token en el historial compartido):

   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d url="https://mini-marc-personal.vercel.app/api/telegram/webhook" \
     -d secret_token="$TELEGRAM_WEBHOOK_SECRET" \
     -d 'allowed_updates=["message","callback_query"]'
   ```

   Debe responder `{"ok":true,...}`. Para comprobarlo: `curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"` (sin errores y con `pending_update_count` en 0).
5. **Ajustes → Avisos** debe mostrar Telegram activo. Prueba manual del cron (solo envía algo dentro del horario y si hay algo que avisar): `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://mini-marc-personal.vercel.app/api/cron/morning`. La respuesta incluye `resurfaced` con los avisos con hora enviados y qué pasó con el recordatorio de esa franja.

**Seguridad.** El webhook rechaza (401) cualquier llamada sin `TELEGRAM_WEBHOOK_SECRET`, y solo obedece a **tu** chat y a tu cuenta: cualquier otro chat se ignora en silencio. Los botones solo pueden hacer Hecho, Posponer y Archivar sobre un aviso que la app envió. **Privacidad:** los títulos de tus elementos personales pasan por los servidores de Telegram (los mensajes no están cifrados de extremo a extremo con los bots); si no quieres eso, apaga Telegram en Ajustes y quédate con las notificaciones del navegador.

**Si algo no llega:** el cron corre cada 30 minutos (`select jobname, schedule from cron.job;` debe mostrar `*/30 * * * *`); comprueba que has aplicado la migración 0013 (sin ella no se envía ningún recordatorio, porque no habría dónde apuntar lo enviado); mira `select kind, channel, sent_at, action from resurfacing_events order by sent_at desc limit 10;`.

## 15. Vídeos (reels y Shorts)

Migración `0021_videos.sql`, la cuenta secundaria de Instagram, los secretos de GitHub (`INSTAGRAM_COOKIES`, `GEMINI_API_KEY`, `VIDEO_INGEST_SECRET`, variable `APP_URL`) y los de Vercel (`GITHUB_DISPATCH_TOKEN`, `VIDEO_INGEST_SECRET`): todo en [videos.md](videos.md).

## Verificación

Marc ejecuta esta lista cuando la guía esté terminada. Todas las casillas deben estar marcadas.

- [ ] Inicio de sesión con el correo de Marc (`ALLOWED_EMAIL`) completa el flujo de Google y entra en la app.
- [ ] Inicio de sesión con otra cuenta de Google es rechazado.
- [ ] Otra cuenta de Google no puede crear un usuario: tras intentarlo, **Authentication → Users** sigue mostrando solo tu usuario.
- [ ] `select allowed_email from private.app_config;` devuelve tu correo, y **Allow new users to sign up** está desactivado (paso 3.4).
- [ ] La PWA se instala en el iPhone desde Safari: **Compartir → Añadir a pantalla de inicio** (iOS 16.4 o superior).

## Copias de seguridad locales

Antes de cualquier migración de datos, descarga una copia desde **Ajustes → Tus datos → JSON** y guárdala en `backups/` (carpeta en la raíz del repositorio, **ignorada por git**: comprobado con `git check-ignore backups/x.json`). No subas nunca esos archivos: contienen todo lo tuyo.
