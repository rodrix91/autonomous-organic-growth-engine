# Metodología de puntuación

## Oportunidades (0-100)
`score = Σ(dimensión_i × peso_i) / Σ pesos`, cada dimensión 0-100 con su razón textual.

| Dimensión | Peso por defecto |
|---|--:|
| offerFit (encaje con la oferta) | 25 |
| demand (demanda observada) | 15 |
| usefulness (utilidad) | 15 |
| commercialIntent | 10 |
| conversion | 10 |
| organicOpportunity | 10 |
| authority | 5 |
| ease | 5 |
| efficiency | 5 |

Confianza 0-1 según tipos de dato (observado > calculado > declarado > estimado). Prioridad: `critical` si es técnica crítica; `very-high` si score ≥ 70 y confianza ≥ 0,6; `high` si score ≥ 55; `experimental` si confianza < 0,4; si no, `pending`.

Los pesos son configuración versionada (`/api/settings`), con historial y rollback (`/api/settings/weights/rollback/:v`). Cambiarlos requiere rol owner.

## Salud técnica (0-100)
Heurística a partir de incidencias del crawl ponderadas por severidad. No es una medida de ranking ni de impacto de negocio, y así se rotula en el panel.

## Calidad editorial (0-100)
Porcentaje de comprobaciones superadas; la aprobación depende solo de las bloqueantes.

## Repositorios
Ver GITHUB_INTEGRATION_MATRIX.md (pesos: relevancia 25, coste cero 20, cloud 15, seguridad/mantenimiento 15, licencia 10, rendimiento 10, facilidad 5).
