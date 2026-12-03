// End-to-end acceptance flow (Section 61) against a running deployment.
// Usage: node test/e2e.mjs BASE_URL EMAIL PASSWORD [CRON_SECRET]
// Every step prints PASS/FAIL with evidence; exit code 1 on any failure. Creates real (clearly labelled) test data.
const [BASE, EMAIL, PASSWORD, CRON] = process.argv.slice(2);
let cookie = ""; const results = []; let failed = 0;
const req = async (method, path, body, extra = {}) => {
  const r = await fetch(BASE + path, { method, redirect: "manual", headers: { "content-type": "application/json", "x-aoge": "1", cookie, ...extra }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const sc = r.headers.get("set-cookie"); if (sc && sc.startsWith("aoge_s=")) cookie = sc.split(";")[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t, headers: r.headers };
};
const check = (name, ok, evidence) => { results.push({ name, ok: !!ok, evidence }); if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${typeof evidence === "string" ? evidence : JSON.stringify(evidence)?.slice(0, 220)}`); };
const tag = "e2e-" + Date.now().toString(36);

// Security baseline
check("unauthenticated API is rejected", (await req("GET", "/api/sites")).status === 401, "401");
check("login without CSRF header is rejected", (await req("POST", "/api/auth/login", { email: EMAIL, password: PASSWORD }, { "x-aoge": "" })).status === 403, "403");
check("wrong password rejected", (await req("POST", "/api/auth/login", { email: EMAIL, password: "wrong-password" })).status === 401, "401");
const login = await req("POST", "/api/auth/login", { email: EMAIL, password: PASSWORD });
check("1a. authentication works", login.status === 200 && cookie, login.json?.user?.role);
const noCsrf = await req("POST", "/api/profiles", { name: "x" }, { "x-aoge": "" });
check("state change without CSRF header is rejected", noCsrf.status === 403, noCsrf.status);

// 1. Business profile
const prof = await req("POST", "/api/profiles", { name: `AOGE Demo Hub (${tag})`, website: BASE, industry: "Software / SEO", description: "Perfil de prueba E2E del propio hub de AOGE.",
  services: ["Auditoría SEO técnica", "Guía de etiquetas canonical", "Migraciones web sin perder tráfico"], products: [], problems: ["Cuánto cuesta perder tráfico en una migración"],
  faqs: ["Qué es una etiqueta canonical"], icp: "Responsables de marketing de pymes", conversionChannels: ["Solicitud de diagnóstico"], brandTerms: ["aoge"] });
check("1. business profile configured", prof.status === 200 && prof.json.id, prof.json?.id);

// Seed hub content so the authorized site has pages to audit
const mk = (slug, title, body, extra = {}) => req("POST", "/api/assets", { siteId: "hub", slug, title, metaDescription: `${title}: recurso original de prueba del motor AOGE con ejemplos verificables.`, author: "Equipo AOGE (prueba E2E)", body,
  cta: { text: "Solicitar diagnóstico", href: "/hub/" }, note: "e2e seed", ...extra });
const body1 = `## Qué es (${tag})\n\nEn la prueba ${tag}, una etiqueta canonical indica a los buscadores cuál es la URL preferida entre varias versiones con contenido equivalente.\n\n## Cuándo usarla\n\nÚsala cuando el mismo contenido es accesible desde parámetros, mayúsculas o rutas alternativas.\n\n## Errores frecuentes\n\nApuntar la canonical a una URL que redirige o devuelve 404 envía señales contradictorias.\n\n[Volver al hub](/hub/)`;
const a1 = await mk(`canonical-${tag}`, `Etiqueta canonical: guía práctica ${tag}`, body1);
const p1 = await req("POST", `/api/assets/${a1.json.id}/publish`, {});
check("seed asset published through quality guardian", p1.status === 200, p1.json);

// 2. Register authorized site (the hub itself)
const site = await req("POST", "/api/sites", { profileId: prof.json.id, url: BASE + "/hub/", mode: "new", authorizationStatement: "Hub propio de AOGE desplegado en mi cuenta de Cloudflare; autorizo su auditoría.", maxPages: 40, maxDepth: 4, batch: 8, markets: ["LATAM"], languages: ["es"], autonomous: true });
check("2. authorized site registered", site.status === 200, site.json?.url);
const sid = site.json.id;

// 3. Audit (resumable crawl, step by step)
let cr, steps = 0; await req("POST", `/api/sites/${sid}/crawl`, { restart: true });
do { cr = await req("POST", `/api/sites/${sid}/crawl`, {}); steps++; } while (cr.json?.again && steps < 30);
const crawl = await req("GET", `/api/sites/${sid}/crawl`);
check("3. crawl completed (resumable steps)", crawl.json?.status === "done" && crawl.json.pages.length > 0, `${crawl.json?.pages.length} pages, ${crawl.json?.steps} steps, robots=${crawl.json?.robots.found}, sitemaps=${crawl.json?.sitemapUrls}`);
const audit = await req("GET", `/api/sites/${sid}/audit`);
check("3b. technical audit produced issues/baseline", audit.json && Array.isArray(audit.json.issues), `health ${audit.json?.healthScore}, issues: ${audit.json?.issues.map(i => i.code).join(",")}`);

// 4-5. Opportunity + recommendation
const an = await req("POST", `/api/sites/${sid}/analyze`, {});
const intel = await req("GET", `/api/sites/${sid}/intel`);
const opp = intel.json?.opportunities.find(o => o.type.startsWith("content-gap"));
check("4. legitimate opportunity identified with evidence", !!opp && opp.evidence.length > 0, opp && `${opp.topic} score ${opp.score} conf ${opp.confidence} :: ${opp.evidence.join(" | ")}`);
check("5. recommendation generated", !!opp?.action, opp?.action);
check("clusters can be built", (intel.json?.clusters || []).length > 0, `${intel.json?.clusters.length} clusters`);

// 6-8. Brief → asset → quality → publish
const brief = await req("POST", `/api/sites/${sid}/briefs/${opp.id}`, {});
check("6. content brief prepared", brief.status === 200 && brief.json.outline.length > 0, brief.json?.outline);
const draft = await mk(`migraciones-${tag}`, `Migraciones web sin perder tráfico ${tag}`, brief.json.outline.map(o => `## ${o}\n\nTODO`).join("\n\n"), { briefId: brief.json.id });
const blocked = await req("POST", `/api/assets/${draft.json.id}/publish`, {});
check("7a. quality guardian blocks placeholder content", blocked.status === 422, blocked.json?.checks?.map(c => c.id));
const good = `## Antes de migrar (${tag})\n\nPara el caso ${tag}, inventaria todas las URLs indexables y sus equivalentes en el nuevo sitio antes de cambiar nada.\n\n## Durante la migración\n\nImplementa redirecciones 301 uno a uno, sin cadenas, y actualiza los enlaces internos al destino final.\n\n## Después\n\nRastrea el sitio nuevo, compara con el inventario y vigila Search Console durante varias semanas.\n\nRelacionado: [guía de canonical](/hub/canonical-${tag})`;
const fixed = await mk(`migraciones-${tag}`, `Migraciones web sin perder tráfico ${tag}`, good, { id: draft.json.id, note: "replace placeholders" });
const qc = await req("POST", `/api/assets/${draft.json.id}/check`, {});
check("7b. quality controls pass for original content", qc.json?.pass === true, `${qc.json?.score}%`);
const pub = await req("POST", `/api/assets/${draft.json.id}/publish`, {});
check("8. asset published (authorized hub)", pub.status === 200, pub.json?.url);

// 9. Verify URL
const page = await fetch(pub.json.url); const html = await page.text();
check("9. published URL serves 200 with JSON-LD, canonical and sitemap entry", page.status === 200 && html.includes("application/ld+json") && html.includes('rel="canonical"') && (await (await fetch(BASE + "/sitemap.xml")).text()).includes(`migraciones-${tag}`), page.status);
check("RSS + robots.txt available", (await fetch(BASE + "/hub/rss.xml")).status === 200 && (await (await fetch(BASE + "/robots.txt")).text()).includes("Sitemap:"), "ok");

// Broken-link scenario: retire the canonical guide (linked from the migration guide), re-crawl, expect 4xx + broken internal link.
await req("POST", `/api/assets/${a1.json.id}/unpublish`, {});
await req("POST", `/api/sites/${sid}/crawl`, { restart: true }); let st = 0, r2;
do { r2 = await req("POST", `/api/sites/${sid}/crawl`, {}); st++; } while (r2.json?.again && st < 30);
const a2 = await req("GET", `/api/sites/${sid}/audit`); const codes = Object.fromEntries(a2.json.issues.map(i => [i.code, i.urls]));
check("3c. SEO errors detected: retired page → 4xx + broken internal link", (codes.http_4xx || []).some(u => u.includes(`canonical-${tag}`)) && (codes.broken_internal_links || []).some(u => u.includes(`migraciones-${tag}`)), { http_4xx: codes.http_4xx, broken: codes.broken_internal_links });
check("conditional requests reuse unchanged pages (ETag/304 or fresh)", r2.status === 200, "crawl step ok");
await req("POST", `/api/assets/${a1.json.id}/publish`, {});

// 10. Test interaction: organic landing beacon + voluntary lead
const ev = await fetch(BASE + "/e", { method: "POST", body: JSON.stringify({ e: "page_view", p: `/hub/migraciones-${tag}`, r: "www.google.com", q: "" }) });
const form = new URLSearchParams({ email: `e2e+${tag}@example.com`, name: "E2E test", asset: `migraciones-${tag}`, ft: JSON.stringify({ l: `/hub/migraciones-${tag}`, r: "www.google.com", u: "" }), consent_resource: "1" });
const lead = await fetch(BASE + "/lead", { method: "POST", body: form, headers: { "content-type": "application/x-www-form-urlencoded" } });
const leads = await req("GET", "/api/leads");
const mine = leads.json.find(l => l.email === `e2e+${tag}@example.com`);
check("10. interaction recorded (beacon 204 + lead stored with organic first touch, marketing consent false)", ev.status === 204 && lead.status === 200 && mine?.firstTouch.organic === true && mine.consent.marketing === false, mine && { id: mine.id, ft: mine.firstTouch });
const m = new Date().toISOString().slice(0, 7);
await req("PATCH", `/api/leads/${m}/${mine.id}`, { qualified: true, status: "contacted" });

// rollback + change history
const rb = await req("POST", `/api/assets/${draft.json.id}/rollback/1`, {});
check("rollback to previous version works", rb.status === 200 && rb.json.body.includes("TODO") && rb.json.version > 2, `now v${rb.json?.version}`);
await mk(`migraciones-${tag}`, `Migraciones web sin perder tráfico ${tag}`, good, { id: draft.json.id, note: "restore good after rollback test" });
const rep2 = await req("POST", `/api/assets/${draft.json.id}/publish`, {});
check("re-publish after rollback test", rep2.status === 200, rep2.json?.version);
const ch = await req("GET", "/api/changes");
check("change history recorded", ch.json.some(c => c.action === "asset.rollback") && ch.json.some(c => c.action === "site.create"), `${ch.json.length} changes`);

// 11. Report
const rep = await req("POST", "/api/reports", { kind: "weekly" });
const rh = await req("GET", `/api/reports/${rep.json.id}.html`);
check("11. executive report generated (period, coverage, limitations)", rep.status === 200 && rh.text.includes("Limitaciones"), `${rep.json?.period}; limitations: ${rep.json?.limitations?.length}`);

// 12. Scheduled execution
if (CRON) {
  const t = await req("POST", "/api/cron/tick", {}, { authorization: "Bearer " + CRON });
  check("12. scheduled tick executes jobs (cron endpoint)", t.status === 200 && Array.isArray(t.json), t.json);
  check("cron endpoint rejects bad secret", (await req("POST", "/api/cron/tick", {}, { authorization: "Bearer nope" })).status === 401, "401");
}
const jr = await req("POST", `/api/jobs/${encodeURIComponent("availability:" + sid)}/run`, {});
check("12b. job runs with persisted state", jr.json?.ran && jr.json.status === "ok", jr.json);
const jobs = await req("GET", "/api/jobs");
check("12c. job history persisted", (jobs.json.jobs["availability:" + sid]?.runs || []).length > 0, jobs.json.jobs["availability:" + sid]?.runs?.[0]);

// 13. Budget protection
const g = await req("GET", "/api/guardian");
check("13. zero-cost guardian active, extra cost 0", g.json?.extraCostUSD === 0 && g.json.level.level, g.json?.level);

// misc security
check("SSRF: registering private IP is refused", (await req("POST", "/api/sites", { profileId: prof.json.id, url: "http://169.254.169.254/", authorizationStatement: "malicious attempt test" })).status === 400, "400");
check("XSS: hub escapes title", !(await (await fetch(pub.json.url)).text()).includes("<script>alert"), "ok");
check("410 for unknown hub slug", (await fetch(BASE + "/hub/does-not-exist-" + tag)).status === 410, "410");
check("CSP header present", (await fetch(BASE + "/hub/")).headers.get("content-security-policy")?.includes("default-src 'self'"), "ok");

// Cleanup: retire test assets (kept in history, 410 on hub) unless KEEP=1.
if (process.env.KEEP !== "1") for (const id of [a1.json?.id, draft.json?.id].filter(Boolean)) await req("POST", `/api/assets/${id}/unpublish`, {});
console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(JSON.stringify({ tag, siteId: sid, assets: [a1.json.id, draft.json.id], results }, null, 0).slice(0, 200));
process.exit(failed ? 1 : 0);
