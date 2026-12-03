# Fuentes de datos

Cada dato en el panel lleva su naturaleza: observado, calculado, estimado o declarado.

| Fuente | Naturaleza | Acceso | Coste |
|---|---|---|---|
| Crawl propio de sitios autorizados | Observado | fetch con UA `AOGE-Bot/2.0`, robots.txt | 0 |
| Google Search Console (Search Analytics API) | Observado (agregado por Google, retraso ~3 días) | OAuth `webmasters.readonly` | 0 (cuota gratuita) |
| Perfil de negocio | Declarado por el usuario | Formulario, CSV, JSON | 0 |
| Beacons del hub | Observado, agregado, sin cookies | `/e` | 0 |
| Leads | Declarado por el visitante con consentimiento | `/lead` | 0 |
| Oportunidades, puntuaciones, clusters | Calculado | Motor interno | 0 |
| Competencia | Declarado manualmente | Formulario | 0 |

No se usan: scraping de SERPs, APIs de keywords de pago, volúmenes de búsqueda estimados por terceros. Sin GSC conectado, la demanda se marca como "sin evidencia" y la confianza baja.
