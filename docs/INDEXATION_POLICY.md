# Política de indexación

Estados por URL: accesible (2xx), rastreable (no bloqueada por robots), indexable (sin noindex, canonical propio o ausente). "Indexado" solo se afirma con datos de Search Console.

- Sitemap `/sitemap.xml`: solo activos publicados del hub, con `lastmod`.
- robots.txt del hub: permite `/hub/`, bloquea `/api/`, `/admin`, `/e` y `/lead`, declara sitemap.
- IndexNow: ping a `api.indexnow.org` al publicar, solo URLs del hub, con clave servida en `/{INDEXNOW_KEY}.txt`. Resultado real en producción: HTTP 429 (limitación del endpoint, ver BLOCKERS.md). No se reintenta agresivamente.
- Retirados y desconocidos: 410.
- Sin envío a Google por API de indexación (reservada por Google a tipos concretos de contenido).
