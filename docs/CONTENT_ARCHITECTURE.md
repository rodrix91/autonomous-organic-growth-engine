# Arquitectura de contenido

## Hub
- `/hub/` índice con ItemList JSON-LD; `/hub/{slug}` artículo con Article y BreadcrumbList; `/hub/rss.xml`; `/sitemap.xml` incluye solo activos publicados.
- Slugs retirados devuelven 410 (Gone); desconocidos, 410 también, para no generar soft 404.
- Cada artículo: H1 = título, autor, fecha de publicación y de revisión, fuentes, recursos relacionados, CTA con variante A/B opcional, formulario de lead con consentimiento separado.

## Clusters
Semillas desde el catálogo de ofertas del perfil. Cada cluster muestra pilar, miembros y conectividad (enlaces internos entre miembros). El agente de enlazado interno sugiere enlaces con PageRank interno.

## Plantillas de formato
Guía, Comparativa, Checklist/plantilla, FAQ, Caso, Herramienta (lead magnet). Cada una define secciones mínimas que el brief propone.

## Ciclo de vida
draft -> review (opcional, si `publishRequiresApproval`) -> published -> (unpublish | retired). Cada publicación crea una versión; rollback a cualquier versión anterior.
