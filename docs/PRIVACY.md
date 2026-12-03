# Privacidad

## Datos que se tratan
| Dato | Dónde | Base | Retención |
|---|---|---|---|
| Usuarios del panel (email, hash PBKDF2, rol) | `cfg` | Necesario para el servicio | Hasta borrado del usuario |
| Leads (email, nombre opcional, activo, primer toque, consentimientos con fecha) | `leads:{yyyy-mm}` | Consentimiento explícito | Hasta borrado; `retentionDays` (395 por defecto) es configuración, la purga automática está pendiente (ROADMAP) |
| Eventos de analítica | `tel:{fecha}` | Agregados, sin datos personales | Igual que arriba |
| Tokens OAuth de GSC | `site:{id}:gsc:token` | Cifrados AES-GCM | Hasta desconexión |

## Lo que no se recoge
Sin cookies de analítica, sin IP almacenada (el rate limit usa hash diario de IP en caché efímera de 15 min), sin fingerprinting, sin terceros de tracking.

## Derechos
Borrado de un lead: `DELETE /api/leads/:month/:id` (owner). Exportación: `GET /api/export/:siteId/leads.csv?month=YYYY-MM` (editor u owner). Cada borrado queda en el registro de cambios sin copiar los datos borrados.

## Pendiente del propietario
Texto legal de política de privacidad y aviso en el hub con identidad del responsable (no se inventa información de la empresa).
