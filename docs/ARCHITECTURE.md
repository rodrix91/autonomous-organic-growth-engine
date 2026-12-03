# Arquitectura

## Vista general

Un único Worker (modo avanzado de Cloudflare Pages, `dist/_worker.js`, ~650 KB) sirve todo: API, panel de administración, hub público, sitemap, robots, beacon de analítica y endpoint MCP. Persistencia en Workers KV. Sin servidores propios, sin base de datos de pago.

```
Navegador admin ──> /admin (SPA vanilla JS) ──> /api/* (Hono + Zod)
Visitantes      ──> /hub/*, /sitemap.xml, /robots.txt, /e (beacon), /lead
Cron externo    ──> POST /api/cron/tick (Bearer CRON_SECRET)
Asistentes MCP  ──> POST /mcp (JSON-RPC, solo lectura, autenticado)
                        │
                 src/index.ts (rutas, auth, CSRF, CSP, onError)
                        │
     src/engine/*  (crawler, audit, gsc, intel, content, publish, stats, jobs, reports)
                        │
     src/lib/store.ts (contador de uso + BudgetError) ──> Workers KV
     src/lib/guardian.ts (niveles 70/85/95/100%)
     Cache API (buffer de telemetría por colo, volcado cada 30 min)
```

## Módulos

| Ruta | Responsabilidad |
|---|---|
| src/lib/env.ts | Bindings y secretos |
| src/lib/auth.ts | PBKDF2 (60k), cookies HMAC, RBAC owner/editor/viewer, AES-GCM con HKDF para tokens OAuth |
| src/lib/store.ts | Envoltura de KV que cuenta lecturas/escrituras/listados/subrequests y aplica el presupuesto |
| src/lib/guardian.ts | Límites gratuitos, margen 90%, prioridades P0/P1/P2 |
| src/lib/repo.ts | Tipos y claves KV |
| src/engine/crawler.ts | Crawl reanudable por pasos, robots, sitemaps, peticiones condicionales, guardia SSRF |
| src/engine/extract.ts | Extracción con HTMLRewriter |
| src/engine/audit.ts | Incidencias técnicas, PageRank interno, sugerencias de enlaces |
| src/engine/gsc.ts | OAuth, sincronización paginada, quick wins |
| src/engine/intel.ts | Intención, grupos de keywords, oportunidades, clusters, canibalización |
| src/engine/content.ts | Briefs, render Markdown seguro, guardián de calidad |
| src/engine/publish.ts | Render del hub, JSON-LD, RSS, sitemap, IndexNow |
| src/engine/stats.ts | Test z de dos proporciones |
| src/engine/jobs.ts | Planificador con leases, backoff, circuit breaker, registro de 32 agentes |
| src/engine/reports.ts | Reportes HTML/CSV con protección contra inyección de fórmulas |

## Modelo de datos (KV)

`cfg`, `work`, `site:{id}:crawl`, `site:{id}:crawl:prev`, `site:{id}:audit`, `site:{id}:history`, `site:{id}:gsc`, `site:{id}:gsc:token` (cifrado), `site:{id}:intel`, `asset:{id}`, `hub:index`, `changes:{yyyy-mm}`, `leads:{yyyy-mm}`, `jobs`, `report:{id}`, `tel:{date}` (uso diario y eventos agregados), `exp:{id}:{variante}:{métrica}`, `analyze:{siteId}`.

Diseño orientado a documentos: pocas claves grandes para respetar 1.000 escrituras/día. Cada clave se escribe como máximo 1 vez por segundo (límite de KV).

## Autonomía

Cloudflare Pages no admite Cron Triggers y el token disponible no permite crear Workers con cron (ver BLOCKERS.md). La autonomía es:
1. Planificador perezoso: cualquier petición dispara `tick()` como máximo cada 2 minutos por isolate, en `waitUntil`.
2. `POST /api/cron/tick` con `Authorization: Bearer CRON_SECRET`, invocable por el workflow `.github/workflows/cron.yml` (gratis) cuando exista repositorio.
