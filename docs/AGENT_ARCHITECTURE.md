# Arquitectura de agentes

Los "agentes" son módulos deterministas con responsabilidades, entradas, salidas y permisos explícitos (`AGENTS` en `src/engine/jobs.ts`, visibles en `GET /api/agents`). No dependen de un LLM. Cada escritura en KV se atribuye al agente activo, y el guardián muestra el consumo por agente.

## Registro (32)
Executive Growth Orchestrator, Business Intelligence, Search Console Intelligence, Search Intent, Keyword Intelligence, Organic Opportunity Discovery, Quick-Win, Competitive Intelligence (manual), Content Gap, Topic Cluster, Content Strategy, Content Production, Editorial Quality Guardian, Technical SEO, Website Crawler, Internal Linking, Cannibalization Detection, Structured Data, Indexation Intelligence, Content Refresh, AEO and GEO, Digital Authority, Lead Magnet Intelligence, Localization, Publishing, Organic Distribution (solo borradores), Conversion Intelligence, Analytics, Experimentation, Learning, Security Guardian, Zero-Cost Guardian.

## Planificador
| Job | Agente | Cada | Prioridad |
|---|---|---|---|
| availability | Website Crawler | 24 h | P2 |
| gsc-sync | Search Console Intelligence | 24 h | P1 |
| crawl | Technical SEO | 7 días | P1 |
| analyze | Executive Growth Orchestrator | 7 días | P1 |
| content-refresh | Content Refresh | 7 días | P2 |
| report-weekly | Analytics | 7 días | P2 |
| report-monthly | Analytics | 30 días | P2 |

- Un tick ejecuta como máximo un paso de un job. Lease de 10 min evita ejecuciones concurrentes.
- Reintentos con backoff exponencial; circuit breaker tras fallos repetidos.
- Falta de presupuesto (`BudgetError`) se registra como "skipped", no como error.
- Cadencia ×3 con el guardián en 85% o más.
- Disparo: peticiones (máx. cada 2 min por isolate), `POST /api/cron/tick`, o manual `POST /api/jobs/:key/run`.

## Estado en producción (2026-12-03)
availability ok, crawl ok, analyze ok, content-refresh ok, report-weekly ok, report-monthly ok, gsc-sync skipped (GSC no conectado).
