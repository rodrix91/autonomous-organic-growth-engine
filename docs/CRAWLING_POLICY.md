# Política de rastreo

- Solo sitios registrados con declaración de autorización (texto obligatorio, guardado con autor y fecha).
- User-Agent: `AOGE-Bot/2.0 (+authorized site audit; respects robots.txt)`.
- robots.txt respetado (grupo específico o `*`, Allow/Disallow con comodines). Sitemaps leídos desde robots y `/sitemap.xml`.
- Solo el host registrado (guardia SSRF: sin IPs privadas, localhost ni esquemas distintos de http/https).
- Límites por defecto: 150 páginas, profundidad 5 (configurables 5-500 y 1-10). Lotes por invocación limitados por el tope de 45 subrequests.
- Reanudable: el estado se guarda tras cada lote; un crawl se completa a lo largo de varios ticks.
- Peticiones condicionales (ETag/Last-Modified) en recrawls; se guarda el crawl anterior para comparar.
- Cadencia: crawl semanal, disponibilidad diaria; ambos se espacian ×3 si el guardián está en 85% o más.
