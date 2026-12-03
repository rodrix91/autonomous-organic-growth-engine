# Auditoría de seguridad (2026-12-03)

| Área | Verificación | Resultado |
|---|---|---|
| Dependencias | `npm audit` | 0 vulnerabilidades |
| API sin sesión | E2E | 401 |
| Login incorrecto | E2E | 401 |
| Login y mutación sin cabecera CSRF | E2E | 403 |
| Cron con secreto incorrecto | E2E | 401 |
| XSS en título del hub | E2E | escapado |
| RBAC (viewer escribiendo) | Middleware `need()` | sin prueba E2E dedicada (pendiente) |
| SSRF (registro de host privado) | E2E | 400 |
| Cabecera CSP | E2E y curl | presente |
| Contenido con instrucciones ocultas | Test unitario | bloqueado |
| Secretos en el código | revisión de git | ninguno (`.gitignore` excluye `.env`, `.dev.vars`, `.wrangler`, `dist`) |

## Hallazgos abiertos
1. La contraseña inicial del owner de producción se generó en el entorno de construcción. Debe cambiarse en el primer acceso (`POST /api/auth/password` o panel). Severidad: alta hasta el cambio.
2. Rate limit basado en Cache API es por colo, no global. Aceptado para coste cero.
3. Sin 2FA. Planificado (ROADMAP).
4. Purga automática por `retentionDays` no implementada.
5. Smoke test de UI ignora errores 401 de consola esperados; podría ocultar fallos de auth en esa prueba concreta (la suite E2E sí los cubre).
