# Relaciones entre elementos y un detalle más cómodo (bloque 4 de la hoja de ruta v2)

Fecha: 2026-12-07 · Origen: `2026-11-16-segundo-cerebro-v2-hoja-de-ruta.md`, ideas 4 y 9. Escrito sin ronda de preguntas, como el bloque 3 (Marc pidió seguir con las mejoras); lo que no viene de la hoja de ruta es **decisión mía**.

## Para qué

Las cosas se recuerdan por asociación («el enlace que inspiró la idea del blog»). Hoy solo los proyectos agrupan; fuera de un proyecto no hay forma de decir que dos elementos van juntos, ni de ver desde un elemento dónde se le nombra.

## Objetivos

- En la hoja de cualquier elemento, un bloque **Relacionado**: lo que Marc ha enlazado a mano, en los dos sentidos.
- Un bloque **Dónde se menciona**: elementos cuyo texto nombra a este y aún no están relacionados, con un botón para confirmarlos (patrón de Capacities: relación confirmada frente a mención sin enlazar).
- Abrir un elemento relacionado sin salir de la hoja, y volver con **Atrás**.
- Un detalle algo más útil: **Creado** y **Última actividad** al pie de la hoja.

## No objetivos

- Tipos de relación («me lo recomendó», «inspiró», «es opción para»). Una relación es solo «va con». Si se echa en falta, se añade una columna `kind` después.
- Relaciones con personas (las personas ya tienen su ficha y los regalos/libros su persona o `recommendedBy`).
- Historial de cambios de un elemento (necesita tabla de auditoría: va con la idea 10).
- Grafo o pantalla de relaciones.
- IA: nada de esto llama a Gemini.

## Restricciones

- Migración nueva `0015_relaciones.sql`, idempotente; **la aplica Marc** desde el SQL Editor. Sin ella la app funciona igual y la hoja no enseña los bloques (ni da error).
- Trabajo: no hay IA ni Telegram implicados; las relaciones pueden cruzar áreas y la fila dice «Trabajo» como ya hace la búsqueda con «Todo».
- Lo que hay en la papelera no sale en ningún bloque.

## Enfoques considerados

1. **Tabla `item_relations`** (elegido). Una fila por par, simétrica. Encaja con la regla del registro de tipos («lo que se enlaza vive en columnas o tablas hijas, no en `data`»), se borra sola con el elemento (FK `on delete cascade`) y se puede consultar en los dos sentidos.
2. Lista de ids en `items.data`: sin migración, pero rompe esa regla, obliga a escribir en los dos elementos para que sea simétrica y deja ids colgando al borrar.
3. Solo menciones por texto, sin relaciones guardadas: cero esquema, pero no permite enlazar cosas cuyo texto no se nombra, que es justo el caso útil.

## Diseño

### Datos

`item_relations (id, user_id, a_id, b_id, created_at)` con `a_id < b_id` (check) para que el par sea único sin importar el orden, índice único `(a_id, b_id)`, índices por `a_id` y `b_id`, FK a `items` con `on delete cascade`, RLS como `projects`.

Repositorio `lib/db/relations.ts`: `listRelated(itemId)` (ids), `relate(x, y)` (idempotente; relacionarse consigo mismo es error), `unrelate(x, y)`, `available()`. Lectura vacía si falta la tabla (`emptyIfTableMissing`). La copia de seguridad JSON incluye `relations` (vacío antes de 0015).

### Hoja de un elemento (solo al editar)

- **Relacionado**: filas con icono del tipo, título y su lista («Idea», «Compra», «Tarea · Trabajo»…); los cerrados con su estado («Hecha»). Tocar una fila abre ese elemento en la misma hoja; «Quitar» la deshace. Al final, **Relacionar con…**: un buscador (la búsqueda de siempre, sin papelera, sin el propio elemento ni los ya relacionados) y tocar un resultado lo relaciona.
- **Dónde se menciona**: hasta 5 elementos cuyo título o notas contienen todas las palabras del título de este (búsqueda normal), cuando el título tiene al menos 4 letras. Cada uno con **Relacionar**. Si no hay ninguno, el bloque no aparece.
- Abrir uno relacionado: la hoja pasa a ese elemento (su formulario completo, guardar/completar/archivar/eliminar funcionan igual porque las acciones reciben el elemento), con **Atrás** en lugar de Cancelar. Las fotos solo se muestran del elemento con el que se abrió la hoja (no las tenemos cargadas de los demás). Al guardar, cerrar o Atrás se vuelve a la lista.
- Al pie: «Creado el 3 nov · Última actividad hace 2 semanas» (la actividad es `updatedAt`, que solo mueve el contenido).
- La hoja de libros (`LibroSheet`) no cambia en esta iteración.

## Qué se deja al implementador

Textos exactos, aspecto de las filas, cuántos resultados enseña el buscador y el orden de la lista de relacionados (por defecto, los abiertos primero y luego por título).

## Pasos

1. Migración 0015 + repositorio + tests (memoria) + exportación.
2. Acciones de servidor: leer relacionados y menciones, relacionar, quitar.
3. UI en `ItemSheet`: bloques, buscador, abrir relacionado con Atrás, pie con fechas.
4. CHANGELOG.
