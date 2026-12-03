# Autonomous Organic Growth Engine 2.0 (AOGE)

Plataforma cloud de crecimiento orgánico que opera sobre el plan gratuito de Cloudflare (Pages + Workers runtime + KV), con costo adicional USD 0.

- Producción: https://aoge-growth-engine.pages.dev
- Panel: https://aoge-growth-engine.pages.dev/admin
- Hub público: https://aoge-growth-engine.pages.dev/hub/
- Salud: https://aoge-growth-engine.pages.dev/healthz

## Qué hace (verificado en producción)

Perfiles de negocio (manual, CSV, JSON), gestión de múltiples sitios con verificación de propiedad, crawler reanudable con robots.txt y sitemaps, auditoría SEO técnica, integración OAuth con Google Search Console (solo lectura, requiere credenciales del usuario), quick wins, oportunidades con puntuación explicable 0-100, intención de búsqueda, clusters, brechas de contenido, briefs, guardián de calidad editorial bloqueante, hub de publicación con sitemap, RSS, JSON-LD e IndexNow, enlazado interno, canibalización, refresco, analítica sin cookies, leads con consentimiento separado, experimentos A/B de CTA, 32 agentes, planificador autónomo, Zero-Cost Guardian (70/85/95/100%), registro de cambios con rollback, endpoint MCP de solo lectura, reportes y exportaciones CSV.

## Inicio rápido

```bash
npm ci
npm run typecheck && npm test && npm run build
```

Desarrollo local: `npm run dev` (wrangler pages dev, KV local). Despliegue: `CF_ACCOUNT=<id> PROJECT=aoge-growth-engine bash scripts/deploy.sh`.

## Documentación

Ver `docs/`: ARCHITECTURE, ARCHITECTURE_DECISIONS, USER_GUIDE, API, DEPLOYMENT, ZERO_COST_POLICY, SECURITY, TEST_REPORT, BLOCKERS y el resto del índice en `docs/INDEX.md`.

## Estado

Ver `PROJECT_STATE.md`, `IMPLEMENTATION_STATUS.md`, `NEXT_ACTIONS.md`, `BLOCKERS.md`, `DECISIONS.md`.
