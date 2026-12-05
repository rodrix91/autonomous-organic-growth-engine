# Bloqueos

| # | Bloqueo | Evidencia | Impacto | Resolución |
|---|---|---|---|---|
| 1 | Token Cloudflare sin permiso de Workers Scripts | `wrangler deploy`: "No access" | Sin Cron Triggers nativos | Autonomía por tráfico + `/api/cron/tick` con GitHub Actions; o conceder permiso al token |
| 2 | D1 en el límite de la cuenta | "System limit reached: databases per account (10)" | Persistencia en KV | Liberar una base (requiere autorización, afecta a otros proyectos) |
| 3 | Subida de assets de Pages | "Authorization failed [code: 8000013]" | Todo servido por el Worker | Ninguna necesaria |
| 4 | Sin credenciales OAuth de Google | Secretos `GOOGLE_CLIENT_*` ausentes | Sin datos observados de búsqueda | Propietario crea cliente OAuth gratuito |
| 5 | Resuelto 2026-12-05 | Código en rodrix91/autonomous-organic-growth-engine, CI en verde | Cron de GitHub requiere secretos `AOGE_URL` y `AOGE_CRON_SECRET` | Propietario añade los secretos |
| 6 | IndexNow 429 | Respuesta de `api.indexnow.org` al publicar | Sin confirmación de notificación | Reintento natural en próximas publicaciones; sitemap cubre el descubrimiento |
