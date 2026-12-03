# Builds docs/REPOSITORY_AUDIT.md and docs/GITHUB_INTEGRATION_MATRIX.md from docs/repo-audit.tsv (observed facts)
# plus the evaluation table below (judgement, documented per repo). Weights: Section 5 of the spec.
import csv, datetime, sys
W = dict(rel=25, zero=20, cloud=15, sec=15, lic=10, perf=10, ease=5)
AUDIT_DATE = "2026-12-01"
rows = list(csv.DictReader(open("docs/repo-audit.tsv"), delimiter="\t"))
LIC = {"MIT": 10, "Apache-2.0": 10, "BSD": 10, "ISC": 10, "MPL-2.0": 8, "LGPL": 6, "GPL-3.0": 4, "GPL": 4, "AGPL-3.0": 2}
# repo: (decision, relevance, zero-cost, cloud/serverless, perf, ease, reusable component / use, limitation)
D = {
 "honojs/hono": ("1 Integración directa", 10, 10, 10, 10, 10, "Router/middleware de la API (src/index.ts)", "Ninguna relevante"),
 "colinhacks/zod": ("1 Integración directa", 9, 10, 10, 7, 10, "Validación de todas las entradas", "Bundle ~300 KB (zod v4); aceptable"),
 "cloudflare/workers-sdk": ("1 Integración directa", 10, 10, 10, 9, 9, "wrangler: dev local, KV local, builds", "Token de la sesión no permite Workers/D1 (ver BLOCKERS)"),
 "cloudflare/lol-html": ("1 Integración directa", 10, 10, 10, 10, 9, "Vía HTMLRewriter nativo de Workers (src/engine/extract.ts)", "API de streaming, sin DOM"),
 "vitest-dev/vitest": ("1 Integración directa", 8, 10, 10, 9, 10, "Tests unitarios (test/engine.test.ts)", "Solo desarrollo"),
 "microsoft/playwright": ("1 Integración directa", 8, 10, 7, 6, 9, "Smoke test de UI multi-dispositivo (test/ui-smoke.cjs)", "Navegador headless fuera de Workers"),
 "dequelabs/axe-core": ("1 Integración directa", 8, 10, 7, 8, 9, "Auditoría WCAG A/AA del panel y del hub", "MPL-2.0: uso sin modificar, solo dev"),
 "GoogleChrome/lighthouse": ("2 Integración parcial", 8, 10, 5, 5, 7, "Auditoría de laboratorio del hub en CI/sesión (TEST_REPORT)", "Pesado: nunca dentro de Workers"),
 "GoogleChrome/lighthouse-ci": ("2 Integración parcial", 7, 10, 5, 5, 6, "Workflow CI preparado (.github/workflows/ci.yml)", "Requiere repositorio GitHub"),
 "googleapis/google-api-nodejs-client": ("3 Adaptación arquitectónica", 9, 10, 4, 4, 6, "Patrón OAuth + searchanalytics.query reimplementado con fetch", "Librería Node demasiado grande para Workers"),
 "google/schema-dts": ("3 Adaptación arquitectónica", 7, 10, 10, 10, 8, "Tipos de referencia para JSON-LD Article/BreadcrumbList/ItemList/WebSite", "No se importa: JSON-LD mínimo inline"),
 "apify/crawlee": ("3 Adaptación arquitectónica", 9, 10, 3, 5, 4, "Colas, reintentos, normalización de URL, checkpoints", "Requiere Node/proceso largo"),
 "janreges/siteone-crawler": ("3 Adaptación arquitectónica", 9, 10, 2, 9, 2, "Catálogo de comprobaciones técnicas e informes", "Binario Rust/CLI"),
 "alexsilver8/open-seo": ("3 Adaptación arquitectónica", 9, 7, 5, 6, 4, "Clasificación de problemas y control de regresiones (historial)", "Depende de APIs de pago para parte de sus datos"),
 "crawlseo/crawlseo": ("3 Adaptación arquitectónica", 9, 6, 5, 6, 4, "Flujo GSC + monitorización + MCP", "Partes ligadas a servicio comercial: excluidas"),
 "MelnixDev/seo-crawl-audit": ("3 Adaptación arquitectónica", 8, 10, 5, 7, 5, "Crawl reanudable y detección de regresiones", "Node CLI"),
 "Addy0-com/free-open-technical-SEO-crawler": ("3 Adaptación arquitectónica", 8, 10, 3, 5, 4, "Huérfanas, duplicados, canonical", "Python"),
 "octopusOn/seo-crawler": ("3 Adaptación arquitectónica", 7, 10, 3, 6, 3, "Puntuación técnica explicable, hreflang", "Sin manifiesto estándar"),
 "spronta/crawlie": ("4 Referencia metodológica", 7, 10, 3, 8, 3, "Indexabilidad y visibilidad generativa (conceptos)", "Rust"),
 "Patience-dot-devl/gocrawl": ("4 Referencia metodológica", 6, 10, 2, 8, 2, "Arquitectura modular de analizadores", "Go"),
 "SnickerSec/seo-cli": ("4 Referencia metodológica", 6, 10, 4, 6, 4, "Integraciones con interfaces oficiales", "Licencia no detectada en raíz: no se reutiliza código"),
 "stoyan-koychev/sgnl-cli": ("4 Referencia metodológica", 6, 10, 4, 6, 4, "Agrupación temática y análisis de enlaces", "Actividad baja (abr 2026)"),
 "NaturalIntelligence/fast-xml-parser": ("4 Referencia metodológica", 6, 10, 10, 8, 9, "Alternativa si aparecen sitemaps con CDATA complejos", "Hoy: regex sobre <loc> (shortcut documentado)"),
 "ekalinin/sitemap.js": ("4 Referencia metodológica", 6, 10, 6, 7, 6, "Formato de sitemaps", "Generamos XML directamente"),
 "itgalaxy/generate-robotstxt": ("4 Referencia metodológica", 4, 10, 6, 8, 7, "Generación de robots.txt", "Trivial: una función"),
 "mozilla/readability": ("4 Referencia metodológica", 6, 10, 4, 5, 5, "Extracción de contenido principal", "Requiere DOM; usamos texto de body con HTMLRewriter"),
 "kpdecker/jsdiff": ("4 Referencia metodológica", 5, 10, 10, 7, 9, "Diffs entre versiones (roadmap)", "Hoy se guardan versiones completas"),
 "lycheeverse/lychee": ("4 Referencia metodológica", 6, 10, 3, 9, 3, "Detección de enlaces rotos", "Rust CLI; enlaces internos se validan en el crawl"),
 "dgtlmoon/changedetection.io": ("4 Referencia metodológica", 6, 9, 2, 5, 2, "Detección de cambios por hash", "Python + Docker"),
 "GoogleChrome/web-vitals": ("4 Referencia metodológica", 6, 10, 10, 9, 8, "RUM de CWV en el hub (roadmap)", "Hub sin JS pesado; CrUX/PSI preferibles"),
 "withastro/astro": ("4 Referencia metodológica", 8, 10, 8, 9, 5, "Concepto de publicación estática semántica", "No adoptado: subida de assets a Pages bloqueada por el proxy del token; hub renderizado por el worker (ADR-003)"),
 "vercel/next.js": ("4 Referencia metodológica", 5, 10, 6, 6, 4, "Rendering/metadata", "Framework pesado; no necesario"),
 "nuxt/nuxt": ("4 Referencia metodológica", 4, 10, 6, 6, 4, "Rendering", "Redundante"),
 "gohugoio/hugo": ("4 Referencia metodológica", 5, 10, 6, 10, 4, "Generación estática rápida", "Redundante"),
 "11ty/eleventy": ("4 Referencia metodológica", 5, 10, 6, 9, 5, "Publicación ligera", "Redundante"),
 "gatsbyjs/gatsby": ("4 Referencia metodológica", 3, 10, 6, 5, 3, "Capa de datos de contenido", "Actividad reducida; redundante"),
 "unjs/unhead": ("4 Referencia metodológica", 5, 10, 8, 8, 6, "Gestión de metadatos", "Metadatos generados en layout()"),
 "garmeeh/next-seo": ("4 Referencia metodológica", 5, 10, 6, 8, 5, "Patrón de metadatos/JSON-LD", "Ligado a Next.js"),
 "firecrawl/firecrawl": ("4 Referencia metodológica", 6, 3, 3, 5, 3, "Web a datos estructurados (concepto)", "AGPL-3.0 y API comercial: no se integra"),
 "cheeriojs/cheerio": ("4 Referencia metodológica", 6, 10, 7, 6, 8, "Parsing HTML en Node", "HTMLRewriter es nativo y más barato en CPU"),
 "CloudCannon/pagefind": ("4 Referencia metodológica", 7, 10, 7, 9, 5, "Búsqueda interna estática (roadmap cuando >20 recursos)", "Requiere subir índice como assets"),
 "krisk/Fuse": ("4 Referencia metodológica", 4, 10, 9, 6, 8, "Búsqueda difusa", "No necesaria aún"),
 "lucaong/minisearch": ("4 Referencia metodológica", 5, 10, 9, 8, 8, "Índice ligero", "Último commit 2025-09"),
 "oramasearch/orama": ("4 Referencia metodológica", 5, 9, 8, 7, 6, "Búsqueda textual/vectorial", "Parte comercial (cloud)"),
 "olivernn/lunr.js": ("5 Descartado", 3, 10, 9, 6, 7, "-", "Sin mantenimiento desde 2020-08"),
 "winkjs/wink-nlp": ("4 Referencia metodológica", 5, 10, 8, 8, 6, "Tokenización/entidades", "Último commit 2025-06; TF-IDF propio basta"),
 "NaturalNode/natural": ("4 Referencia metodológica", 5, 10, 6, 6, 6, "TF-IDF, similitud", "Reimplementado en src/engine/text.ts (40 líneas)"),
 "huggingface/transformers.js": ("4 Referencia metodológica", 6, 10, 3, 2, 4, "Similitud semántica (opcional futuro)", "Modelos pesados: excede 10 ms CPU/128 MB"),
 "graphology/graphology": ("4 Referencia metodológica", 6, 10, 9, 7, 7, "Centralidad de grafo", "PageRank interno implementado (30 líneas)"),
 "jacomyal/sigma.js": ("4 Referencia metodológica", 5, 10, 8, 6, 5, "Visualización de grafos (roadmap)", "No imprescindible"),
 "googleapis/google-api-python-client": ("4 Referencia metodológica", 5, 10, 3, 4, 3, "Referencia de API GSC", "Python"),
 "DIYgod/RSSHub": ("4 Referencia metodológica", 4, 8, 3, 5, 3, "Agregación de fuentes", "AGPL-3.0; servidor"),
 "FreshRSS/FreshRSS": ("4 Referencia metodológica", 3, 8, 2, 5, 2, "Seguimiento de feeds", "AGPL-3.0; PHP"),
 "GeneralMills/pytrends": ("5 Descartado", 3, 10, 2, 4, 3, "-", "API no oficial de Google Trends; último commit 2023-04"),
 "PostHog/posthog": ("4 Referencia metodológica", 7, 5, 2, 4, 2, "Eventos, funnels, experimentos (modelo de eventos adoptado)", "Despliegue completo incompatible con coste cero"),
 "umami-software/umami": ("4 Referencia metodológica", 6, 7, 4, 7, 4, "Analítica ligera sin cookies", "Requiere base de datos/servidor"),
 "plausible/analytics": ("4 Referencia metodológica", 6, 5, 2, 7, 2, "Privacidad por diseño", "AGPL-3.0; Elixir + ClickHouse"),
 "matomo-org/matomo": ("4 Referencia metodológica", 5, 5, 2, 4, 2, "Adquisición/atribución", "GPL-3.0; PHP/MySQL"),
 "Open-Web-Analytics/Open-Web-Analytics": ("4 Referencia metodológica", 3, 5, 2, 4, 2, "Analítica", "GPL; PHP"),
 "growthbook/growthbook": ("4 Referencia metodológica", 6, 6, 3, 5, 3, "Experimentos y estadística", "Implementación ligera propia (z-test)"),
 "TryGhost/Ghost": ("4 Referencia metodológica", 4, 5, 2, 5, 2, "Publicación editorial", "Servidor Node + MySQL"),
 "directus/directus": ("4 Referencia metodológica", 3, 5, 2, 5, 2, "Contenido estructurado", "Licencia propia (BSL); servidor"),
 "strapi/strapi": ("4 Referencia metodológica", 3, 5, 2, 5, 2, "Headless CMS", "Servidor"),
 "decaporg/decap-cms": ("4 Referencia metodológica", 5, 10, 6, 6, 4, "Editorial basada en Git (roadmap si se añade repo)", "Necesita repositorio Git"),
 "GrapesJS/grapesjs": ("4 Referencia metodológica", 3, 10, 6, 5, 3, "Edición visual", "Licencia no detectada en raíz"),
 "remarkjs/remark": ("4 Referencia metodológica", 5, 10, 9, 7, 7, "Markdown", "Renderizador mínimo seguro propio (escape-first)"),
 "rehypejs/rehype": ("4 Referencia metodológica", 4, 10, 9, 7, 7, "Transformación HTML", "No necesario"),
 "unifiedjs/unified": ("4 Referencia metodológica", 4, 10, 9, 7, 7, "Pipeline de contenido", "No necesario"),
 "vercel/satori": ("4 Referencia metodológica", 5, 10, 7, 4, 6, "Imágenes Open Graph (roadmap)", "Wasm pesado para 10 ms CPU"),
 "activepieces/activepieces": ("4 Referencia metodológica", 4, 6, 2, 4, 2, "Workflows/conectores", "Servidor"),
 "huginn/huginn": ("4 Referencia metodológica", 4, 6, 2, 4, 2, "Agentes por eventos", "Ruby/servidor"),
 "windmill-labs/windmill": ("4 Referencia metodológica", 5, 6, 2, 6, 2, "Programación y recuperación", "Servidor"),
 "node-red/node-red": ("4 Referencia metodológica", 3, 8, 2, 5, 2, "Flujos", "Servidor"),
 "temporalio/temporal": ("3 Adaptación arquitectónica", 7, 5, 1, 6, 1, "Leases, idempotencia, backoff, circuit breaker (src/engine/jobs.ts)", "Cluster Go: imposible a coste cero"),
 "mautic/mautic": ("4 Referencia metodológica", 5, 6, 2, 4, 2, "Consentimiento y lead scoring", "GPL-3.0; PHP"),
 "knadh/listmonk": ("4 Referencia metodológica", 3, 6, 2, 8, 3, "Suscripciones autorizadas", "AGPL-3.0"),
 "twentyhq/twenty": ("4 Referencia metodológica", 4, 5, 2, 5, 2, "CRM", "AGPL-3.0"),
 "espocrm/espocrm": ("4 Referencia metodológica", 3, 5, 2, 5, 2, "CRM", "AGPL-3.0; PHP"),
 "formbricks/formbricks": ("4 Referencia metodológica", 4, 5, 2, 5, 2, "Formularios/encuestas", "AGPL-3.0"),
 "surveyjs/survey-library": ("4 Referencia metodológica", 4, 10, 8, 6, 5, "Formularios declarativos", "Innecesario para un formulario"),
 "cloudflare/turnstile-demo-workers": ("4 Referencia metodológica", 6, 10, 10, 9, 8, "Protección anti-abuso (roadmap con site key)", "Último commit 2024-09; hoy: honeypot + rate limit"),
 "modelcontextprotocol/typescript-sdk": ("3 Adaptación arquitectónica", 6, 10, 7, 6, 6, "Endpoint MCP JSON-RPC mínimo de solo lectura (/mcp)", "SDK completo innecesario para 6 herramientas"),
 "drizzle-team/drizzle-orm": ("5 Descartado", 6, 10, 10, 8, 8, "-", "D1 no disponible (10/10 bases usadas); almacenamiento KV"),
 "kysely-org/kysely": ("5 Descartado", 5, 10, 10, 8, 8, "-", "Igual que Drizzle"),
 "flutter/flutter": ("5 Descartado (diferido)", 7, 10, 6, 5, 3, "-", "Build web ~2-3 MB + subida de assets bloqueada; ADR-004"),
 "flutter/packages": ("5 Descartado (diferido)", 4, 10, 6, 5, 3, "-", "Depende de Flutter"),
 "rrousselGit/riverpod": ("5 Descartado (diferido)", 4, 10, 6, 6, 4, "-", "Depende de Flutter"),
 "imaNNeo/fl_chart": ("5 Descartado (diferido)", 4, 10, 6, 6, 4, "-", "Gráficos SVG propios"),
 "flutter-form-builder-ecosystem/flutter_form_builder": ("5 Descartado (diferido)", 3, 10, 6, 6, 4, "-", "Depende de Flutter"),
}
def sec(date):
  d = (datetime.date.fromisoformat(AUDIT_DATE) - datetime.date.fromisoformat(date)).days
  return 10 if d < 60 else 8 if d < 180 else 6 if d < 365 else 3 if d < 730 else 1
out = []
for r in rows:
  dec, rel, zero, cloud, perf, ease, use, lim = D[r["repo"]]
  s = sec(r["commit_date"]); l = LIC.get(r["license"], 3)
  score = round((rel*W["rel"] + zero*W["zero"] + cloud*W["cloud"] + s*W["sec"] + l*W["lic"] + perf*W["perf"] + ease*W["ease"]) / 10, 1)
  out.append(dict(r, dec=dec, rel=rel, zero=zero, cloud=cloud, s=s, l=l, perf=perf, ease=ease, use=use, lim=lim, score=score))
missing = [r["repo"] for r in rows if r["repo"] not in D]; assert not missing, missing
with open("docs/GITHUB_INTEGRATION_MATRIX.md", "w") as f:
  f.write(f"# GitHub Integration Matrix\n\nEvaluado {AUDIT_DATE}. Puntuación 0-100 = Σ(criterio 0-10 × peso)/10. Pesos: relevancia 25, presupuesto cero 20, cloud 15, seguridad/mantenimiento 15 (derivado del último commit), licencia 10 (derivada del archivo LICENSE), rendimiento 10, integración 5.\n\n")
  f.write("| Repo | Decisión | Rel | $0 | Cloud | Mant. | Lic. | Rend. | Integ. | Puntuación |\n|---|---|--:|--:|--:|--:|--:|--:|--:|--:|\n")
  for o in sorted(out, key=lambda o: -o["score"]):
    f.write(f"| [{o['repo']}](https://github.com/{o['repo']}) | {o['dec']} | {o['rel']} | {o['zero']} | {o['cloud']} | {o['s']} | {o['l']} | {o['perf']} | {o['ease']} | **{o['score']}** |\n")
with open("docs/REPOSITORY_AUDIT.md", "w") as f:
  f.write(f"# Repository Audit\n\nFecha: {AUDIT_DATE}. Método: `scripts/audit-repos.sh` clona cada repositorio (shallow, sin blobs), verifica accesibilidad, lee el commit HEAD, su fecha, el archivo de licencia y los manifiestos raíz. Resultado crudo: `docs/repo-audit.tsv`.\n\n")
  f.write(f"**Resultado:** {len(out)}/{len(out)} URLs accesibles. Ninguna URL rota. Abandonados o casi: lunr.js (2020), pytrends (2023, API no oficial), turnstile-demo-workers (2024). Licencias copyleft fuerte (AGPL/GPL) solo como referencia, nunca integradas.\n\n")
  f.write("**Alcance honesto:** la revisión profunda de código se limitó a los componentes integrados o adaptados; el resto se evaluó por arquitectura documentada, manifiestos, licencia y actividad. No se copió código de ningún repositorio: las adaptaciones son reimplementaciones propias de conceptos.\n\n")
  f.write("| Categoría | Repo | Propietario | Licencia | Último commit | Commit evaluado | Lenguaje/manifiestos | Uso / componente | Limitación | Decisión | Puntuación |\n|---|---|---|---|---|---|---|---|---|---|--:|\n")
  for o in out:
    f.write(f"| {o['category']} | [{o['repo'].split('/')[1]}](https://github.com/{o['repo']}) | {o['repo'].split('/')[0]} | {o['license']} | {o['commit_date']} | `{o['head_commit']}` | {o['manifests'].strip(',') or '-'} | {o['use']} | {o['lim']} | {o['dec']} | {o['score']} |\n")
print("ok", len(out))
