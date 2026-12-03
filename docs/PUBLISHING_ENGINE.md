# Motor de publicación

Flujo: `POST /api/assets` (borrador) -> `POST /api/assets/:id/check` (guardián) -> `GET /api/assets/:id/preview` -> `POST /api/assets/:id/publish`.

- Publicar exige rol editor u owner y que el guardián pase. Si `publishRequiresApproval` está activo, un editor deja el activo en revisión y publica un owner.
- Cada publicación incrementa la versión y guarda la anterior; `POST /api/assets/:id/rollback/:v` restaura.
- `POST /api/assets/:id/unpublish` retira del hub (410) y del sitemap.
- Tras publicar: actualización de `hub:index`, sitemap, RSS y ping IndexNow (si `INDEXNOW_KEY`).
- Toda acción queda en `changes:{yyyy-mm}` con actor, riesgo, antes/después e instrucción de reversión.
- Alcance: solo el hub propio. El motor no publica en sitios externos ni en redes sociales (el Organic Distribution Agent prepara borradores, no publica).
