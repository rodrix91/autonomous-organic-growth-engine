# Decisiones

Resumen; detalle en docs/ARCHITECTURE_DECISIONS.md.

1. Pages + `_worker.js` (token sin permiso de Workers Scripts).
2. KV en lugar de D1 (cuenta en el límite de 10 bases).
3. Panel y hub servidos por el Worker (subida de assets bloqueada).
4. Autonomía por planificador perezoso + cron externo con secreto.
5. Sin Flutter ni Astro en esta versión.
6. Sin LLM obligatorio; contenido desde texto autorizado y plantillas.
7. Telemetría agregada en Cache API.
8. Sin scraping de SERPs ni compra de enlaces.
9. Presupuesto al 90% del límite gratuito; P0 sigue operando hasta 98% de escrituras.
