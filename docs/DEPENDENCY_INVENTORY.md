# Inventario de dependencias

## Runtime (incluidas en el bundle)

| Paquete | Versión | Licencia | Uso |
|---|---|---|---|
| hono | 4.13.23 | MIT | Router HTTP, middleware |
| zod | 4.6.7 | MIT | Validación de entradas |

APIs de plataforma usadas sin dependencia: HTMLRewriter, Web Crypto (PBKDF2, HMAC, AES-GCM, HKDF), Cache API, Workers KV, fetch.

## Desarrollo (no se despliegan)

| Paquete | Uso |
|---|---|
| typescript | Comprobación de tipos |
| esbuild | Bundle de `_worker.js` |
| vitest | Pruebas unitarias |
| wrangler | Desarrollo local con KV simulado |
| @cloudflare/workers-types | Tipos |
| axe-core | Auditoría de accesibilidad en `test/ui-smoke.cjs` |

Playwright y Chromium se usaron preinstalados en el entorno (no figuran en package.json). Lighthouse se ejecutó con `npx`.

## Auditoría

`npm audit` (2026-12-03): 0 vulnerabilidades (runtime y dev). SBOM CycloneDX en `SBOM.json`.
