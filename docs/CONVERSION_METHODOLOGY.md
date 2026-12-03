# Metodología de conversión

## Leads
`POST /lead` desde el hub: email, nombre opcional, activo de origen y primer toque de la pestaña. Consentimiento para recibir el recurso obligatorio y consentimiento de marketing separado y opcional, guardados con fecha y versión del texto. Honeypot, validación Zod y límite de 5 envíos por ventana de rate limit. Guardado en `leads:{yyyy-mm}`. Estados editables, borrado por solicitud (`DELETE /api/leads/:month/:id`).

## CTAs y experimentos
Cada activo puede tener `cta` y `ctaB`. Un experimento define hipótesis, métrica primaria, secundarias, criterio de éxito, duración, condiciones de parada y limitaciones. Asignación aleatoria por vista, sin cloaking (el bot ve el mismo HTML que el usuario).

Resultados: test z de dos proporciones (`src/engine/stats.ts`), con p-valor; significación solo con muestra suficiente. Se informa "sin significación" cuando no la hay; con muestras pequeñas el panel lo advierte.

## Atribución
Last-touch por página de aterrizaje dentro de la sesión de la pestaña. No hay identidad entre sesiones.
