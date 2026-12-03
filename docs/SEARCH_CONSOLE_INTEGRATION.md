# Integración con Google Search Console

## Estado
Implementada y probada a nivel de código. No conectada en producción: faltan `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (ver BLOCKERS.md).

## Configuración (gratuita)
1. Google Cloud Console, proyecto sin facturación. Habilitar "Google Search Console API".
2. Pantalla de consentimiento OAuth en modo Testing, con tu cuenta como usuario de prueba. Alcance: `https://www.googleapis.com/auth/webmasters.readonly`.
3. Credencial "Aplicación web". URI de redirección: `https://aoge-growth-engine.pages.dev/api/gsc/callback`.
4. Guardar como secretos del proyecto Pages: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
5. Panel, Sitio, "Conectar Search Console", elegir propiedad.

Nota: en modo Testing Google caduca los refresh tokens a los 7 días; hay que reconectar o publicar la app (verificación de Google, gratuita para alcance de solo lectura según la política vigente que el propietario debe confirmar).

## Funcionamiento
- Flujo OAuth con `state` aleatorio guardado en cookie httpOnly `aoge_oauth` (10 min, ruta `/api/gsc`) y comparado en el callback.
- Refresh token cifrado con AES-GCM (clave derivada por HKDF de `SESSION_SECRET`) en `site:{id}:gsc:token`.
- Sincronización: dos ventanas de 28 días terminadas 3 días atrás, `dataState: final`, `rowLimit` 5.000, máximo 2 páginas por consulta por ejecución.
- Job `gsc-sync` diario (P1). Token revocado: se marca desconectado y se detiene.
- Derivados: quick wins (CTR bajo, posiciones 4-20, caídas de clics), grupos de keywords, canibalización por consultas compartidas.

## Cuotas
La API de Search Analytics tiene cuotas gratuitas por proyecto y por propiedad publicadas por Google. El motor hace como máximo unas pocas llamadas diarias por sitio, muy por debajo.
