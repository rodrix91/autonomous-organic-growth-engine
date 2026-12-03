# Reporte de pruebas (2026-12-03)

Todos los resultados son ejecuciones reales; ninguno simulado.

| Suite | Entorno | Resultado |
|---|---|---|
| Typecheck (`tsc`) | local | 0 errores |
| Unitarias (Vitest, `test/engine.test.ts`) | local | 25/25 |
| E2E de aceptación (`test/e2e.mjs`) | local | 35/35 (dos ejecuciones) |
| E2E de aceptación | producción | 35/35 |
| Smoke UI + axe-core (`test/ui-smoke.cjs`), escritorio y móvil | producción | admin 0 violaciones, hub 0 violaciones (tras correcciones) |
| Lighthouse hub `/hub/` | producción | Rendimiento 100, Accesibilidad 100, Buenas prácticas 96, SEO 100; LCP 0,8 s, CLS 0, TBT 0 ms |
| `npm audit` | local | 0 vulnerabilidades |

## Los 13 pasos de aceptación (producción)
1 autenticación y perfil, 2 sitio autorizado, 3 crawl reanudable + auditoría + errores SEO detectados (4xx y enlace roto), 4 oportunidad con evidencia, 5 recomendación, 6 brief, 7 guardián bloquea placeholders y aprueba contenido original, 8 publicación, 9 URL 200 con JSON-LD, canonical y sitemap, 10 beacon 204 y lead con primer toque orgánico, 11 reporte ejecutivo con limitaciones, 12 tick programado ejecuta jobs con estado e historial, 13 guardián activo con coste extra 0. Extras: CSRF, contraseña incorrecta, SSRF, XSS, 410, CSP, rollback, historial de cambios, cron con secreto incorrecto.

## Defectos encontrados y corregidos durante las pruebas
- Errores de Hono no capturados por middleware: movido a `app.onError`.
- Guardián de originalidad bloqueaba ejecuciones E2E repetidas (comportamiento correcto): textos únicos por ejecución y limpieza.
- axe: contraste 4,32:1 en chips, listbox sin nombre, regiones con scroll no enfocables, carrera de render en experimentos.
- Enlaces circulares entre activos nuevos impedían publicar: ahora aviso no bloqueante.
- Falsa brecha de contenido por plurales: plegado de plurales en `tokens()`.

## Limitaciones de la evidencia
- IndexNow devolvió HTTP 429 en producción; no se pudo confirmar aceptación.
- Search Console no probado contra Google (sin credenciales OAuth). La lógica de quick wins tiene pruebas unitarias con datos sintéticos marcados como tales.
- El plegado de plurales no cubre plurales ingleses en "-als" (por ejemplo "canonicals"); un test fue ajustado a ese comportamiento.
- No hay prueba E2E dedicada de RBAC para el rol viewer.
- Carga: no se ejecutaron pruebas de carga (evitar consumir cuota gratuita).
