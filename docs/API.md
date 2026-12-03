# API

Base: `https://aoge-growth-engine.pages.dev`. JSON. Autenticación por cookie `aoge_s` (login). Toda petición que cambia estado requiere cabecera `x-aoge: 1`. Roles: V viewer, E editor, O owner. Errores: 400 validación (Zod), 401 sin sesión, 403 rol/CSRF, 429 presupuesto o rate limit.

## Auth y usuarios
| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | /api/auth/login | - | `{email,password}` |
| POST | /api/auth/logout | V | |
| GET | /api/me | V | sesión actual |
| POST | /api/auth/password | V | cambiar contraseña |
| GET/POST | /api/users | O | listar / crear |
| DELETE | /api/users/:id | O | |

## Perfiles y sitios
| Método | Ruta | Rol |
|---|---|---|
| GET/POST | /api/profiles | V/E |
| POST | /api/profiles/import | E (CSV o JSON) |
| POST | /api/profiles/suggest | E |
| DELETE | /api/profiles/:id | O |
| GET/POST | /api/sites | V/O (requiere `authorizationStatement`) |
| PUT/DELETE | /api/sites/:id | O |
| POST | /api/sites/:id/verify | O (meta tag o archivo con token) |
| POST/GET | /api/sites/:id/crawl | E/V |
| GET | /api/sites/:id/audit, /history, /intel | V |
| POST | /api/sites/:id/analyze | E |
| PATCH | /api/sites/:id/opportunities/:oid | E (estado) |
| POST | /api/sites/:id/briefs/:oid | E |
| POST | /api/intent | V |

## Search Console
Conectar, elegir propiedad y desconectar: O. Sincronizar: E. Lectura: V.
`GET /api/sites/:id/gsc`, `GET /api/sites/:id/gsc/connect` (redirige a Google), `GET /api/gsc/callback`, `POST /api/sites/:id/gsc/property`, `POST /api/sites/:id/gsc/sync`, `POST /api/sites/:id/gsc/disconnect`.

## Contenido y publicación
Crear, publicar, retirar, rollback: E. Lectura, check y preview: V.
`GET /api/work`, `POST /api/assets`, `GET /api/assets/:id`, `POST /api/assets/:id/check`, `GET /api/assets/:id/preview`, `POST /api/assets/:id/publish`, `POST /api/assets/:id/unpublish`, `POST /api/assets/:id/rollback/:v`, `PATCH /api/briefs/:id`.

## Público
`GET /hub/`, `/hub/:slug`, `/hub/b.js`, `/hub/rss.xml`, `/sitemap.xml`, `/robots.txt`, `/{INDEXNOW_KEY}.txt`, `POST /e` (beacon, 204), `POST /lead` (formulario), `GET /healthz`.

## Analítica, leads, experimentos
`GET /api/leads`, `PATCH|DELETE /api/leads/:month/:id`, `GET /api/analytics?days=N`, `POST /api/experiments`, `GET /api/experiments/:id/results`.

## Operación
`GET /api/jobs`, `POST /api/jobs/:key/run`, `POST /api/cron/tick` (Bearer CRON_SECRET), `GET /api/agents`, `GET /api/guardian`, `POST /api/reports`, `GET /api/reports/:id`, `GET /api/export/:siteId/{issues,opportunities,links,leads}.csv`, `GET /api/changes`, `GET|PUT /api/settings`, `POST /api/settings/weights/rollback/:v`.

## MCP (solo lectura)
`POST /mcp` JSON-RPC 2.0 con sesión. Métodos `initialize`, `tools/list`, `tools/call`. Herramientas: `get_growth_report`, `get_resource_usage`, `discover_organic_opportunities`, `audit_website`, `classify_search_intent`, `get_search_console_metrics`.

## Ejemplo
```bash
curl -c j -H 'content-type: application/json' -H 'x-aoge: 1' -d '{"email":"admin@aoge.local","password":"..."}' https://aoge-growth-engine.pages.dev/api/auth/login
```
