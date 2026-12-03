# Manual de usuario

## 1. Acceso
Abre `https://aoge-growth-engine.pages.dev/admin` e inicia sesión con el owner. Cambia la contraseña inicial en "Ajustes" o con `POST /api/auth/password`. Atajo: `Ctrl/Cmd + K` abre la paleta de comandos.

## 2. Perfil de negocio
Módulo "Perfiles": nombre, sector, mercados, idiomas, ofertas (con problemas que resuelven), audiencias, FAQs, términos de marca. También importación CSV o JSON. "Leer página de inicio" propone campos a partir del sitio; tú confirmas antes de guardar.

## 3. Sitios
"Sitios", "Registrar": URL, declaración de autorización (obligatoria; solo sitios propios o con permiso), límites de crawl y si el sitio es autónomo. "Verificar" comprueba el token de propiedad (meta tag o archivo).

## 4. Crawl y auditoría
"Nuevo rastreo" inicia un crawl reanudable; "Continuar (1 paso)" o "Ejecutar hasta terminar" lo avanzan. "Auditoría" muestra salud técnica (heurística), incidencias por severidad con evidencia y acción, huérfanas y sugerencias de enlaces. Exportable a CSV.

## 5. Search Console
Requiere credenciales OAuth (ver SEARCH_CONSOLE_INTEGRATION.md). "Conectar (solo lectura)", "Guardar propiedad", "Sincronizar". Aparecen quick wins, grupos de keywords y canibalización.

## 6. Oportunidades
"Recalcular análisis" genera oportunidades con puntuación 0-100, confianza, evidencia y desglose por dimensión. "Hecha", "Descartar" o "Reabrir" cambian su estado. "Generar brief" crea un brief con secciones del formato recomendado.

## 7. Contenido y publicación
"Contenido", "Nuevo activo": título, slug, cuerpo Markdown (texto tuyo o autorizado), fuentes, autor, CTA (y variante B). "Verificar calidad" ejecuta el guardián; corrige los bloqueos. "Vista previa" y "Publicar" lo envían al hub. "Restaurar" vuelve a una versión anterior; "Retirar" devuelve 410.

## 8. Analítica, leads y experimentos
"Analítica": eventos diarios y atribución. "Leads": estado, cualificación, borrado por solicitud. "Experimentos": hipótesis, métrica, duración y resultados con test z.

## 9. Operación
"Jobs": estado, historial, "Ejecutar". "Agentes": los 32 módulos. "Guardián": uso del día frente a límites gratuitos. "Cambios": historial con reversión. "Reportes": semanal y mensual, HTML y CSV.

## 10. Ajustes
Pesos de puntuación (versionados, con rollback), North Star, retención, aprobación previa a publicación, estado de integraciones (GSC, IndexNow, cron).

## Limitaciones conocidas
Ver BLOCKERS.md y la sección de limitaciones de TEST_REPORT.md.
