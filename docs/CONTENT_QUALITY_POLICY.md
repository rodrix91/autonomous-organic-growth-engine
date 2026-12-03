# Política de calidad de contenido

El Editorial Quality Guardian (`src/engine/content.ts`, `qualityCheck`) ejecuta estas comprobaciones antes de publicar. Una comprobación bloqueante fallida impide la publicación.

| Id | Bloquea | Regla |
|---|---|---|
| title | Sí | 10 a 90 caracteres |
| meta_description | No | 50 a 170 caracteres |
| slug | Sí | minúsculas con guiones |
| no_placeholders | Sí | sin lorem, TODO, [insert], {{ }} |
| substance | Sí | al menos 3 bloques de cuerpo (mínimo estructural, no proxy de calidad) |
| headings | No | jerarquía sin saltos, sin H1 en el cuerpo |
| sourced_figures | Sí | cifras o estadísticas requieren al menos una fuente |
| sources_valid | Sí | cada fuente con título y URL http(s) |
| no_fake_social_proof | Sí | testimonios o valoraciones sin fuente se bloquean |
| internal_links | Sí | enlaces internos deben existir (publicados o pendientes) |
| links_to_unpublished | No | aviso si enlaza a activos aún no publicados |
| has_internal_link | No | al menos un enlace o recurso relacionado |
| originality_internal | Sí | solapamiento de 5-gramas con otro activo menor a 35% |
| cta | No | CTA definido |
| author | Sí | autor o responsable |
| image_alt | No | imágenes con texto alternativo |
| no_hidden_instructions | Sí | sin instrucciones ocultas dirigidas a asistentes de IA |
| ymyl_review | Sí | salud, finanzas o legal requieren `reviewedBy` |

Reglas editoriales adicionales: no inventar datos, testimonios, clientes, premios ni certificaciones; citar fuentes primarias; fecha de revisión visible; sin contenido masivo de baja calidad ni cloaking.
