# Despliegue

## Producción actual
- Proyecto Cloudflare Pages: `aoge-growth-engine` (rama `main`), URL `https://aoge-growth-engine.pages.dev`.
- Binding KV: `KV` -> namespace `0d2a20feb9fd4bf1bf4f539cafd4f7a8`.
- Secretos configurados: `SESSION_SECRET`, `CRON_SECRET`, `INDEXNOW_KEY`. Pendientes: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## Desde cero
1. `npm ci && npm run typecheck && npm test`.
2. Crear namespace KV (API o panel) y proyecto Pages; añadir binding `KV` (fecha de compatibilidad 2026-11-01; no requiere `nodejs_compat`).
3. Secretos del proyecto: `SESSION_SECRET` (32+ bytes aleatorios), `CRON_SECRET`, `INDEXNOW_KEY` (8-128 hex), opcionalmente `GOOGLE_CLIENT_ID/SECRET`.
4. Owner inicial: `node scripts/make-owner.mjs tu@email` imprime `{cfg, password}`; escribir `cfg` en la clave KV `cfg` y guardar la contraseña en un gestor.
5. `CF_ACCOUNT=<id> CF_API_TOKEN=<token> bash scripts/deploy.sh` (Direct Upload solo con `_worker.js`).
6. Verificar `GET /healthz` y entrar en `/admin`.

## Cron gratuito
Con el código en GitHub: secretos de repositorio `AOGE_URL` y `AOGE_CRON_SECRET`; `.github/workflows/cron.yml` llama a `/api/cron/tick` cada 6 h. Sin él, el planificador avanza con el tráfico.

## Desarrollo local
`npm run dev` (wrangler pages dev con KV local). Para registrar sitios en localhost: `DEV_ALLOW_LOCAL=1` en `.dev.vars` (nunca en producción).
