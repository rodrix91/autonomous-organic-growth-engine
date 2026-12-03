# Plan de recuperación

| Escenario | Acción |
|---|---|
| Despliegue defectuoso | Panel Pages, Deployments, "Rollback" a la versión anterior; o redeploy del commit previo con `scripts/deploy.sh`. |
| Contenido erróneo publicado | `POST /api/assets/:id/rollback/:v` o `unpublish`. |
| Pesos de puntuación erróneos | `POST /api/settings/weights/rollback/:v`. |
| Límite gratuito alcanzado | El guardián detiene P1/P2; esperar al reinicio diario (00:00 UTC). No ampliar plan. |
| Secreto comprometido | Rotar `SESSION_SECRET` (invalida sesiones y obliga a reconectar GSC), `CRON_SECRET` y actualizar GitHub. |
| Contraseña owner perdida | Regenerar con `scripts/make-owner.mjs <email> cfg-actual.json` y escribir `cfg` en KV. |
| Pérdida de KV | Sin backup automático en esta versión. Exportaciones CSV (`/api/export/:siteId/{issues,opportunities,links,leads}.csv`) y reportes deben guardarse periódicamente; backup programado en ROADMAP. |
| Token GSC revocado | El job marca desconectado; reconectar desde el panel. |

RTO objetivo: minutos (redeploy). RPO: depende de exportaciones manuales hasta implementar backup.
