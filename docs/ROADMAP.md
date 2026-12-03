# Roadmap

## Próximo (sin coste)
1. Repositorio GitHub y activación de `cron.yml` y `ci.yml`.
2. Conexión de Search Console con credenciales OAuth del propietario.
3. Registro de los sitios reales del propietario (con autorización).
4. Purga automática según `retentionDays`.
5. Backup semanal de KV a un artefacto (GitHub Actions) o exportación descargable.
6. Prueba E2E de RBAC viewer; 2FA TOTP para owner.
7. Plegado de plurales ingleses "-als".

## Después
- Migrar a D1 si se libera una base (hoy la cuenta está en 10/10).
- Worker con Cron Triggers nativos si se concede permiso de Workers Scripts al token.
- Bing Webmaster Tools API (gratuita) como segunda fuente observada.
- Registro manual de observaciones de competencia en la UI.
- Exportación de borradores de distribución a formatos de redes (sin publicación automática).
