# Política de coste cero

## Plataforma
Cloudflare Free: Pages (proyecto `aoge-growth-engine`), runtime de Workers, Workers KV (namespace propio). Sin plan de pago, sin método de facturación añadido por este proyecto, sin productos con cobro por uso.

## Límites gratuitos verificados (documentación oficial, 2026-12-01)
| Recurso | Límite diario/por invocación |
|---|---|
| Peticiones Workers | 100.000/día |
| CPU | 10 ms por invocación |
| Subrequests | 50 por invocación (el motor usa máx. 45) |
| Memoria | 128 MB |
| Conexiones simultáneas | 6 |
| KV lecturas | 100.000/día |
| KV escrituras / borrados / listados | 1.000/día cada uno |
| KV valor máximo | 25 MiB; 1 escritura/s por clave |

Al superar un límite Free, Cloudflare devuelve error; no factura.

## Zero-Cost Guardian
Presupuesto = 90% de cada límite. Nivel = métrica más consumida.
| Nivel | Umbral | Efecto |
|---|---|---|
| ok | < 70% | todo permitido |
| warn70 | 70% | aviso |
| reduce85 | 85% | solo P0 y P1; cadencias ×3 |
| critical95 | 95% | solo P0 |
| stop100 | 100% | solo P0 y solo hasta 98% de escrituras reales |

P0: autenticación, captura de leads, publicación manual. P1: crawl, sincronización GSC, análisis. P2: segundo plano.

Uso real observado el 2026-12-03 tras pruebas E2E, smoke y programa inicial: 132 escrituras KV (14,7% del presupuesto), 1.259 lecturas, 507 peticiones, nivel ok.

## Otros servicios
Google Search Console API: gratuita. IndexNow: gratuito. GitHub Actions (cron): gratis en repos públicos; en privados ~240 de 2.000 min/mes.
