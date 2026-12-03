# Seguridad

## Controles
- Autenticación: PBKDF2-SHA256 60.000 iteraciones con sal de 16 bytes; sesión firmada HMAC en cookie `aoge_s` httpOnly, Secure, SameSite=Strict, 12 h.
- Autorización: RBAC owner > editor > viewer en cada ruta.
- CSRF: toda petición que cambia estado exige cabecera `x-aoge: 1` (fuerza preflight CORS que nunca se concede) además de SameSite=Strict.
- Rate limit: login 10 intentos/15 min por IP (hash), leads 5.
- SSRF: el crawler solo accede al host registrado; rechaza IPs privadas, localhost y esquemas no http(s).
- Cabeceras: CSP sin `unsafe-inline` en scripts, `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy, Permissions-Policy.
- Secretos: `SESSION_SECRET`, `CRON_SECRET`, `INDEXNOW_KEY`, `GOOGLE_CLIENT_*` solo como secretos de Cloudflare, nunca en el repositorio.
- Tokens OAuth cifrados AES-GCM con clave HKDF.
- Markdown renderizado con escape estricto; sin HTML crudo.
- CSV con protección contra inyección de fórmulas.
- Registro de cambios con actor, riesgo y reversión.
- MCP: solo lectura y autenticado.

## Reporte de vulnerabilidades
Contactar al propietario del despliegue. No abrir issues públicos con detalles explotables.
