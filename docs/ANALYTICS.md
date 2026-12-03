# Analítica

- Beacon `/hub/b.js` (script externo, compatible con CSP estricta) envía eventos a `POST /e`: pageview, scroll, clic en CTA, envío de formulario, variante de experimento.
- Sin cookies, sin identificadores persistentes, sin IP almacenada. Primer toque guardado solo en `sessionStorage` de la pestaña.
- Agregación por sitio, evento y día en Cache API por colo; volcado a `tel:{fecha}` cada 30 minutos. Pérdida posible si la caché se desaloja antes del volcado (documentado en ADR-008).
- Clasificación de origen: buscadores por referrer (google, bing, duckduckgo, yahoo, yandex, ecosia, baidu, naver, brave).
- `GET /api/analytics?days=N` (máx. 31): eventos por día y atribución last-touch por página. Leads sin atribución se cuentan como tales.
- Uso del guardián también vive en `tel:{fecha}`; es contabilidad propia, el panel de Cloudflare es la fuente de verdad.
