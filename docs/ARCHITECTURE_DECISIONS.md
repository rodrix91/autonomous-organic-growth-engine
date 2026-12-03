# Decisiones de arquitectura (ADR)

## ADR-001 Cloudflare Pages en modo avanzado en lugar de Worker independiente
Contexto: el token de Cloudflare disponible devuelve "No access" al publicar scripts de Workers. Pages sí está permitido.
Decisión: desplegar `_worker.js` como proyecto Pages mediante la API de Direct Upload.
Consecuencia: sin Cron Triggers nativos (ADR-004).

## ADR-002 Workers KV en lugar de D1
Contexto: la cuenta tiene 10/10 bases D1 ("System limit reached: databases per account (10)"). Crear una nueva exigiría borrar otro proyecto, lo cual no está autorizado.
Decisión: modelo de documentos en KV.
Consecuencia: límite de 1.000 escrituras/día gobierna la cadencia; sin consultas SQL; agregación en memoria.

## ADR-003 Despliegue solo con Worker, sin assets estáticos
Contexto: la subida de assets de Pages falla ("Authorization failed [code: 8000013]") porque el proxy sustituye el JWT de subida.
Decisión: todo el HTML/JS del panel y del hub se sirve desde el Worker (embebido en el bundle).

## ADR-004 Planificador perezoso + endpoint de cron externo
Decisión: `tick()` en peticiones (máx. cada 2 min por isolate) y `/api/cron/tick` protegido por secreto para cron gratuito de GitHub Actions.

## ADR-005 SPA vanilla en lugar de Flutter
Contexto: Flutter Web genera varios MB y requiere subida de assets (bloqueada, ADR-003).
Decisión: SPA vanilla JS accesible (axe: 0 violaciones). Flutter queda como referencia diferida.

## ADR-006 Hub renderizado por el Worker en lugar de Astro/Hugo
Mismo motivo que ADR-003. El hub obtiene Lighthouse 100/100/96/100.

## ADR-007 Sin modelo generativo obligatorio
Los briefs y borradores se generan con plantillas y texto autorizado por el usuario. Evita costo, alucinaciones y contenido masivo de baja calidad.

## ADR-008 Telemetría en Cache API
Los beacons se agregan en Cache API por colo y se vuelcan a KV cada 30 min para no consumir escrituras por evento. Pérdida aceptada: eventos de un colo si se desaloja la caché antes del volcado.

## ADR-009 Hono + Zod
Mejor puntuación de la matriz (100 y 94,5), cero dependencias transitivas relevantes, licencia MIT.

## ADR-010 Sin scraping de SERPs
Prohibido por términos de servicio y por la política de cuota. La competencia se registra manualmente.
