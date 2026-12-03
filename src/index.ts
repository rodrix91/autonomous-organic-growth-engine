// AUTONOMOUS ORGANIC GROWTH ENGINE 2.0: single Cloudflare Pages advanced-mode worker (API + admin + public hub).
import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import type { Env } from "./lib/env";
import { openStore, flushUsage, readTelemetry, BudgetError, type Store } from "./lib/store";
import { level, FREE_LIMITS, SAFETY, allowed } from "./lib/guardian";
import { repo, type Cfg, type Site, type Experiment } from "./lib/repo";
import { can, hashPassword, readSession, signSession, verifyPassword, seal, type Role, type Session } from "./lib/auth";
import { tick, crawlStep, analyze, gscSync, AGENTS, syncJobs, type Jobs } from "./engine/jobs";
import { newRun } from "./engine/crawler";
import { assertAllowed, normalizeUrl } from "./engine/url";
import { authUrl, exchangeCode, accessToken, listSites } from "./engine/gsc";
import { classifyIntent, DEFAULT_WEIGHTS, type Profile } from "./engine/intel";
import { makeBrief, qualityCheck, type Asset } from "./engine/content";
import { renderAsset, renderIndex, sitemapXml, rssXml, robotsTxt, BEACON, type HubIndex } from "./engine/publish";
import { buildReport, reportHtml, toCsv } from "./engine/reports";
import { twoProportion } from "./engine/stats";
import { extract } from "./engine/extract";
import { esc, sha256, uid, today } from "./engine/text";
import ADMIN_HTML from "./ui/admin.html";
import ADMIN_JS from "./ui/admin.js.txt";

type V = { store: Store; session: Session | null; events: Record<string, Record<string, number>> };
type C = Context<{ Bindings: Env; Variables: V }>;
const app = new Hono<{ Bindings: Env; Variables: V }>();

// ---------- middleware: store, security headers, usage flush, lazy scheduler ----------
let lastLazyTick = 0;
app.use("*", async (c, next) => {
  const colo = ((c.req.raw as Request & { cf?: { colo?: string } }).cf?.colo) || "XX";
  const store = await openStore(c.env, colo);
  c.set("store", store); c.set("events", {});
  c.set("session", await readSession(getCookie(c, "aoge_s"), c.env.SESSION_SECRET));
  await next();
  const h = c.res.headers;
  h.set("x-content-type-options", "nosniff"); h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("strict-transport-security", "max-age=31536000"); h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()");
  if (!h.has("content-security-policy")) h.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com");
  const origin = new URL(c.req.url).origin;
  c.executionCtx.waitUntil((async () => {
    // Lazy autonomy: any traffic may advance one due job (throttled per isolate). Real cron: POST /api/cron/tick.
    if (Date.now() - lastLazyTick > 120_000 && allowed(store.total(), 1) && !c.req.path.startsWith("/api/cron")) {
      lastLazyTick = Date.now();
      try { await tick(store, origin); } catch (e) { console.error("lazy tick", e); }
    }
    await flushUsage(store, c.get("events"));
  })());
});

app.onError((e, c) => {
  if (e instanceof BudgetError) return c.json({ error: e.message }, 429);
  if (e instanceof z.ZodError) return c.json({ error: "validation", issues: e.issues.slice(0, 10) }, 400);
  if (/^ssrf:/.test(e.message)) return c.json({ error: e.message }, 400);
  console.error(e); return c.json({ error: "internal error" }, 500);
});
const P = (c: C, k: string) => (c.req.param() as Record<string, string>)[k];
const S = (c: C) => c.get("store");
const R = (c: C) => repo(S(c));
const need = (role: Role) => async (c: C, next: () => Promise<void>) => {
  const s = c.get("session");
  if (!s) return c.json({ error: "unauthenticated" }, 401);
  if (!can(s.role, role)) return c.json({ error: "forbidden: requires " + role }, 403);
  // CSRF: state-changing API calls must carry a custom header (forces CORS preflight, which we never grant) + SameSite=Strict cookie.
  if (c.req.method !== "GET" && c.req.header("x-aoge") !== "1") return c.json({ error: "csrf check failed" }, 403);
  await next();
};
const body = async <T extends z.ZodTypeAny>(c: C, schema: T): Promise<z.infer<T>> => schema.parse(await c.req.json().catch(() => ({})));
const actor = (c: C) => c.get("session")?.uid || "system";
async function change(c: C, action: string, target: string, risk: "low" | "medium" | "high", reason: string, before?: unknown, after?: unknown, rollback = "restore 'before' snapshot") {
  await R(c).logChange({ id: uid(), at: new Date().toISOString(), actor: actor(c), agent: "admin", action, target, risk, reason, before, after, rollback });
}

// ---------- admin UI ----------
app.get("/", c => c.redirect("/hub/"));
app.get("/admin", c => c.html(ADMIN_HTML));
app.get("/admin.js", c => c.body(ADMIN_JS, 200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" }));
app.get("/healthz", c => c.json({ ok: true, at: new Date().toISOString() }));

// ---------- auth ----------
async function rateLimited(c: C, bucket: string, max: number) {
  const ip = c.req.header("cf-connecting-ip") || "0";
  const key = new Request(`https://aoge.internal/rl/${bucket}/${(await sha256(ip + today())).slice(0, 20)}`);
  const hit = await caches.default.match(key); const n = hit ? Number(await hit.text()) + 1 : 1;
  await caches.default.put(key, new Response(String(n), { headers: { "cache-control": "max-age=900" } }));
  return n > max;
}
app.post("/api/auth/login", async c => {
  if (c.req.header("x-aoge") !== "1") return c.json({ error: "csrf check failed" }, 403);
  if (await rateLimited(c, "login", 10)) return c.json({ error: "too many attempts, wait 15 min" }, 429);
  const { email, password } = await body(c, z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) }));
  const cfg = await R(c).cfg();
  const u = cfg.users.find(x => x.email.toLowerCase() === email.toLowerCase());
  if (!u || !(await verifyPassword(password, u))) return c.json({ error: "invalid credentials" }, 401);
  const tok = await signSession({ uid: u.id, role: u.role, exp: Date.now() + 12 * 3600_000 }, c.env.SESSION_SECRET);
  setCookie(c, "aoge_s", tok, { httpOnly: true, secure: true, sameSite: "Strict", path: "/", maxAge: 12 * 3600 });
  return c.json({ ok: true, user: { id: u.id, email: u.email, role: u.role } });
});
app.post("/api/auth/logout", c => { deleteCookie(c, "aoge_s", { path: "/" }); return c.json({ ok: true }); });
app.get("/api/me", need("viewer"), async c => {
  const u = (await R(c).cfg()).users.find(x => x.id === c.get("session")!.uid);
  return u ? c.json({ id: u.id, email: u.email, role: u.role }) : c.json({ error: "user removed" }, 401);
});
app.post("/api/auth/password", need("viewer"), async c => {
  const { current, next } = await body(c, z.object({ current: z.string(), next: z.string().min(14).max(200) }));
  const cfg = await R(c).cfg(); const u = cfg.users.find(x => x.id === c.get("session")!.uid)!;
  if (!(await verifyPassword(current, u))) return c.json({ error: "wrong current password" }, 400);
  Object.assign(u, await hashPassword(next)); await R(c).saveCfg(cfg); await change(c, "password.change", u.id, "low", "user changed password");
  return c.json({ ok: true });
});
app.get("/api/users", need("owner"), async c => c.json((await R(c).cfg()).users.map(u => ({ id: u.id, email: u.email, role: u.role, created: u.created }))));
app.post("/api/users", need("owner"), async c => {
  const b = await body(c, z.object({ email: z.string().email(), role: z.enum(["owner", "editor", "viewer"]), password: z.string().min(14).max(200) }));
  const cfg = await R(c).cfg();
  if (cfg.users.some(u => u.email.toLowerCase() === b.email.toLowerCase())) return c.json({ error: "exists" }, 409);
  cfg.users.push({ id: uid(), email: b.email, role: b.role, created: new Date().toISOString(), ...(await hashPassword(b.password)) });
  await R(c).saveCfg(cfg); await change(c, "user.create", b.email, "medium", "new user " + b.role);
  return c.json({ ok: true });
});
app.delete("/api/users/:id", need("owner"), async c => {
  const cfg = await R(c).cfg(); const id = P(c, "id");
  if (id === c.get("session")!.uid) return c.json({ error: "cannot delete yourself" }, 400);
  cfg.users = cfg.users.filter(u => u.id !== id); await R(c).saveCfg(cfg); await change(c, "user.delete", id, "high", "user removed");
  return c.json({ ok: true });
});

// ---------- business profiles ----------
const list = z.array(z.string().max(300)).max(200).default([]);
const ProfileIn = z.object({ name: z.string().min(1).max(200), website: z.string().max(300).default(""), industry: z.string().max(200).default(""), description: z.string().max(4000).default(""),
  products: list, services: list, valueProp: z.string().max(2000).default(""), advantages: list, problems: list, markets: list, countries: list, languages: list,
  icp: z.string().max(2000).default(""), segments: list, competitors: list, avgTicket: z.string().max(100).optional(), salesCycle: z.string().max(100).optional(),
  conversionChannels: list, goals: list, tone: z.string().max(500).default(""), brandTerms: list, restrictions: list, faqs: list });
app.get("/api/profiles", need("viewer"), async c => c.json((await R(c).cfg()).profiles));
app.post("/api/profiles", need("editor"), async c => {
  const b = await body(c, ProfileIn.extend({ id: z.string().optional() }));
  const cfg = await R(c).cfg();
  const ex = cfg.profiles.find(p => p.id === b.id);
  const p: Profile = { ...(ex || { id: uid(), workspaceId: "default" }), ...b, id: ex?.id || uid(), workspaceId: ex?.workspaceId || "default", updated: new Date().toISOString() } as Profile;
  cfg.profiles = [...cfg.profiles.filter(x => x.id !== p.id), p];
  await R(c).saveCfg(cfg); await change(c, ex ? "profile.update" : "profile.create", p.id, "low", "business profile edit", ex, p);
  return c.json(p);
});
app.post("/api/profiles/import", need("editor"), async c => {
  // Accepts JSON array of profiles, or CSV with header row; list fields separated by '|'.
  const { format, data } = await body(c, z.object({ format: z.enum(["json", "csv"]), data: z.string().max(500_000) }));
  let rows: Record<string, unknown>[] = [];
  if (format === "json") rows = z.array(z.record(z.string(), z.unknown())).max(100).parse(JSON.parse(data));
  else {
    const lines = data.trim().split(/\r?\n/); const head = splitCsv(lines[0]);
    rows = lines.slice(1).map(l => Object.fromEntries(splitCsv(l).map((v, i) => [head[i], v])));
  }
  const cfg = await R(c).cfg(); const listKeys = Object.entries(ProfileIn.shape).filter(([, v]) => v instanceof z.ZodDefault && v._def.innerType instanceof z.ZodArray).map(([k]) => k);
  const created: string[] = [];
  for (const r of rows) {
    for (const k of listKeys) if (typeof r[k] === "string") r[k] = (r[k] as string).split("|").map(s => s.trim()).filter(Boolean);
    const p = ProfileIn.parse(r);
    const prof = { ...p, id: uid(), workspaceId: "default", updated: new Date().toISOString() } as Profile;
    cfg.profiles.push(prof); created.push(prof.id);
  }
  await R(c).saveCfg(cfg); await change(c, "profile.import", created.join(","), "low", `${created.length} profiles imported (${format})`);
  return c.json({ created });
});
function splitCsv(line: string) { const out: string[] = []; let cur = "", q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; }
app.post("/api/profiles/suggest", need("editor"), async c => {
  // Reads only the authorized site's homepage and returns observed facts as suggestions (never invented).
  const { siteId } = await body(c, z.object({ siteId: z.string() }));
  const site = (await R(c).cfg()).sites.find(s => s.id === siteId); if (!site) return c.json({ error: "site not found" }, 404);
  assertAllowed(site.url, site.host);
  const res = await S(c).fetch(site.url, { headers: { "user-agent": "AOGE-Bot/2.0 profile suggestion" } });
  const d = await extract(res);
  return c.json({ source: site.url, observed: { name: d.ogTitle || d.title, description: d.metaDescription, headings: d.headings.slice(0, 15), language: d.lang,
    navigation: d.links.filter(l => l.text && l.text.length < 40).map(l => l.text).slice(0, 25) }, note: "Suggestions extracted from the homepage. Review before saving; nothing is inferred beyond the page." });
});
app.delete("/api/profiles/:id", need("owner"), async c => {
  const cfg = await R(c).cfg(); const id = P(c, "id");
  if (cfg.sites.some(s => s.profileId === id)) return c.json({ error: "profile has sites" }, 409);
  const before = cfg.profiles.find(p => p.id === id);
  cfg.profiles = cfg.profiles.filter(p => p.id !== id); await R(c).saveCfg(cfg); await change(c, "profile.delete", id, "high", "deleted", before);
  return c.json({ ok: true });
});

// ---------- websites ----------
const SiteIn = z.object({ profileId: z.string(), url: z.string().url().max(300), mode: z.enum(["existing", "new"]).default("existing"),
  authorizationStatement: z.string().min(10).max(500), maxPages: z.number().int().min(5).max(500).default(150), maxDepth: z.number().int().min(1).max(10).default(5),
  batch: z.number().int().min(2).max(15).default(8), markets: list, languages: list, autonomous: z.boolean().default(true) });
app.get("/api/sites", need("viewer"), async c => c.json((await R(c).cfg()).sites));
app.post("/api/sites", need("owner"), async c => {
  const b = await body(c, SiteIn);
  const url = normalizeUrl(b.url); if (!url) return c.json({ error: "bad url" }, 400);
  const host = new URL(url).hostname;
  if (!(c.env.DEV_ALLOW_LOCAL === "1" && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))) assertAllowed(url, host);
  const cfg = await R(c).cfg();
  if (!cfg.profiles.some(p => p.id === b.profileId)) return c.json({ error: "profile not found" }, 404);
  const site: Site = { id: uid(), workspaceId: "default", profileId: b.profileId, url, host, mode: b.mode,
    authorization: { by: actor(c), at: new Date().toISOString(), statement: b.authorizationStatement }, verification: { token: "aoge-" + uid(), ok: false },
    crawl: { maxPages: b.maxPages, maxDepth: b.maxDepth, batch: b.batch }, gsc: { connected: false }, markets: b.markets, languages: b.languages, created: new Date().toISOString(), autonomous: b.autonomous };
  cfg.sites.push(site); await R(c).saveCfg(cfg); await change(c, "site.create", site.id, "medium", `registered ${url} with authorization statement`, undefined, site);
  return c.json(site);
});
app.put("/api/sites/:id", need("owner"), async c => {
  const b = await body(c, SiteIn.partial().omit({ url: true, profileId: true }));
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  const before = structuredClone(s);
  if (b.maxPages) s.crawl.maxPages = b.maxPages; if (b.maxDepth) s.crawl.maxDepth = b.maxDepth; if (b.batch) s.crawl.batch = b.batch;
  if (b.markets) s.markets = b.markets; if (b.languages) s.languages = b.languages; if (b.autonomous !== undefined) s.autonomous = b.autonomous;
  await R(c).saveCfg(cfg); await change(c, "site.update", s.id, "low", "site settings", before, s);
  return c.json(s);
});
app.delete("/api/sites/:id", need("owner"), async c => {
  const cfg = await R(c).cfg(); const id = P(c, "id"); const before = cfg.sites.find(s => s.id === id);
  cfg.sites = cfg.sites.filter(s => s.id !== id); await R(c).saveCfg(cfg);
  await change(c, "site.delete", id, "high", "site unregistered (KV data kept until retention cleanup)", before);
  return c.json({ ok: true });
});
app.post("/api/sites/:id/verify", need("owner"), async c => {
  // Ownership proof: <meta name="aoge-verification" content="TOKEN"> on the homepage, or /TOKEN.txt containing TOKEN.
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  const origin = new URL(s.url).origin; let method = "";
  assertAllowed(origin + "/", s.host);
  const f = await S(c).fetch(`${origin}/${s.verification.token}.txt`, { redirect: "manual" });
  if (f.ok && (await f.text()).includes(s.verification.token)) method = "file";
  else { const h = await S(c).fetch(s.url, { redirect: "manual" }); if (h.ok && (await h.text()).includes(`content="${s.verification.token}"`)) method = "meta"; }
  s.verification = { ...s.verification, ok: !!method, at: new Date().toISOString(), method: method || undefined };
  await R(c).saveCfg(cfg);
  return c.json(s.verification);
});

// crawl + audit
app.post("/api/sites/:id/crawl", need("editor"), async c => {
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  const { restart } = await body(c, z.object({ restart: z.boolean().default(false) }));
  if (restart) { const cur = await R(c).crawl(s.id); if (cur) await S(c).put(`site:${s.id}:crawl:prev`, cur, 1); await R(c).saveCrawl(newRun(uid(), s.id, s.url, s.crawl.maxPages, s.crawl.maxDepth)); }
  S(c).agent = "Website Crawler Agent";
  return c.json(await crawlStep(S(c), s));
});
app.get("/api/sites/:id/crawl", need("viewer"), async c => {
  const r = await R(c).crawl(P(c, "id")); if (!r) return c.json(null);
  const pages = Object.values(r.pages).map(p => ({ url: p.url, status: p.status, depth: p.depth, title: p.title, words: p.words, links: p.links.length, ms: p.ms, error: p.error, canonical: p.canonical, notModified: p.notModified }));
  return c.json({ id: r.id, status: r.status, started: r.started, updated: r.updated, steps: r.steps, queue: r.queue.length, robots: { ...r.robotsTxt, raw: undefined }, sitemap: r.sitemap.files, sitemapUrls: r.sitemap.urls.length, blocked: r.blocked, log: r.log, pages });
});
app.get("/api/sites/:id/audit", need("viewer"), async c => c.json(await R(c).audit(P(c, "id"))));
app.get("/api/sites/:id/history", need("viewer"), async c => c.json(await R(c).history(P(c, "id"))));
app.post("/api/sites/:id/analyze", need("editor"), async c => {
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  const p = cfg.profiles.find(x => x.id === s.profileId)!;
  S(c).agent = "Organic Opportunity Discovery Agent";
  return c.json({ note: await analyze(S(c), s, p) });
});
app.get("/api/sites/:id/intel", need("viewer"), async c => c.json(await R(c).intel(P(c, "id"))));
app.patch("/api/sites/:id/opportunities/:oid", need("editor"), async c => {
  const { status } = await body(c, z.object({ status: z.enum(["open", "accepted", "done", "dismissed"]) }));
  const intel = await R(c).intel(P(c, "id")); const o = intel?.opportunities.find(x => x.id === P(c, "oid")); if (!intel || !o) return c.json({ error: "not found" }, 404);
  const before = o.status; o.status = status; await S(c).put(`site:${P(c, "id")}:intel`, intel, 0);
  await change(c, "opportunity.status", o.id, "low", `${before} → ${status}`, before, status);
  return c.json(o);
});
app.post("/api/sites/:id/briefs/:oid", need("editor"), async c => {
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); const p = cfg.profiles.find(x => x.id === s?.profileId);
  const intel = await R(c).intel(P(c, "id")); const o = intel?.opportunities.find(x => x.id === P(c, "oid"));
  if (!s || !p || !o) return c.json({ error: "not found" }, 404);
  const audit = await R(c).audit(s.id);
  const targets = Object.entries(audit?.pagerank || {}).sort((a, b) => b[1] - a[1]).map(([u]) => u).slice(0, 5);
  const b = makeBrief(o, p, targets);
  const w = await R(c).work(); w.briefs.unshift(b); await R(c).saveWork(w, 0);
  o.status = "accepted"; await S(c).put(`site:${s.id}:intel`, intel, 1);
  return c.json(b);
});
app.post("/api/intent", need("viewer"), async c => {
  const { queries, brandTerms } = await body(c, z.object({ queries: z.array(z.string().max(300)).max(500), brandTerms: list }));
  return c.json(queries.map(q => ({ query: q, ...classifyIntent(q, brandTerms) })));
});

// ---------- Search Console ----------
app.get("/api/sites/:id/gsc", need("viewer"), async c => {
  const d = await R(c).gsc(P(c, "id"));
  return c.json(d ? { ...d, current: { ...d.current, rows: d.current.rows.slice(0, 500) }, previous: { ...d.previous, rows: [] }, configured: !!c.env.GOOGLE_CLIENT_ID } : { configured: !!c.env.GOOGLE_CLIENT_ID, status: "never" });
});
app.get("/api/sites/:id/gsc/connect", need("owner"), async c => {
  if (!c.env.GOOGLE_CLIENT_ID) return c.json({ error: "GOOGLE_CLIENT_ID not configured: see SEARCH_CONSOLE_INTEGRATION.md" }, 400);
  const state = uid();
  setCookie(c, "aoge_oauth", `${state}.${P(c, "id")}`, { httpOnly: true, secure: true, sameSite: "Lax", path: "/api/gsc", maxAge: 600 });
  return c.redirect(authUrl(c.env.GOOGLE_CLIENT_ID, new URL(c.req.url).origin + "/api/gsc/callback", state));
});
app.get("/api/gsc/callback", async c => {
  const s = c.get("session"); if (!s || !can(s.role, "owner")) return c.text("owner session required", 401);
  const [state, siteId] = (getCookie(c, "aoge_oauth") || ".").split(".");
  if (!state || state !== c.req.query("state")) return c.text("oauth state mismatch", 400);
  const refresh = await exchangeCode(S(c), c.req.query("code") || "", c.env.GOOGLE_CLIENT_ID!, c.env.GOOGLE_CLIENT_SECRET!, new URL(c.req.url).origin + "/api/gsc/callback");
  await S(c).put(`site:${siteId}:gsc:token`, await seal(refresh, c.env.SESSION_SECRET), 0);
  const cfg = await R(c).cfg(); const site = cfg.sites.find(x => x.id === siteId)!;
  const props = await listSites(S(c), await accessToken(S(c), refresh, c.env.GOOGLE_CLIENT_ID!, c.env.GOOGLE_CLIENT_SECRET!));
  const match = props.find(p => p.siteUrl.includes(site.host.replace(/^www\./, "")));
  site.gsc = { connected: true, property: match?.siteUrl, status: match ? "connected" : "connected: choose property" };
  await R(c).saveCfg(cfg); await change(c, "gsc.connect", siteId, "medium", "OAuth webmasters.readonly granted");
  return c.redirect("/admin#/gsc");
});
app.post("/api/sites/:id/gsc/property", need("owner"), async c => {
  const { property } = await body(c, z.object({ property: z.string().max(300) }));
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  s.gsc.property = property; await R(c).saveCfg(cfg); return c.json(s.gsc);
});
app.post("/api/sites/:id/gsc/sync", need("editor"), async c => {
  const s = (await R(c).cfg()).sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  S(c).agent = "Search Console Intelligence Agent";
  return c.json({ note: await gscSync(S(c), s) });
});
app.post("/api/sites/:id/gsc/disconnect", need("owner"), async c => {
  const cfg = await R(c).cfg(); const s = cfg.sites.find(x => x.id === P(c, "id")); if (!s) return c.json({ error: "not found" }, 404);
  await S(c).del(`site:${s.id}:gsc:token`); s.gsc = { connected: false }; await R(c).saveCfg(cfg); await change(c, "gsc.disconnect", s.id, "medium", "token deleted");
  return c.json({ ok: true });
});

// ---------- content: briefs, assets, quality, publishing, rollback ----------
app.get("/api/work", need("viewer"), async c => c.json(await R(c).work()));
const AssetIn = z.object({ siteId: z.string(), slug: z.string().max(120), title: z.string().max(200), metaDescription: z.string().max(300).default(""), type: z.string().max(80).default("Guía"),
  audience: z.string().max(500).default(""), intent: z.string().max(50).default("informational"), body: z.string().max(200_000).default(""),
  sources: z.array(z.object({ title: z.string().max(300), url: z.string().max(1000) })).max(100).default([]), author: z.string().max(200).default(""),
  cta: z.object({ text: z.string().max(120), href: z.string().max(500) }).nullable().default(null), ctaB: z.string().max(120).optional(), related: z.array(z.string()).max(20).default([]),
  reviewedBy: z.string().max(200).optional(), reviewDate: z.string().max(10).optional(), briefId: z.string().optional(), cluster: z.string().max(200).optional(), lang: z.string().max(10).default("es"),
  note: z.string().max(300).default("edit") });
app.post("/api/assets", need("editor"), async c => {
  const b = await body(c, AssetIn.extend({ id: z.string().optional() }));
  const r = R(c); const w = await r.work();
  const ex = b.id ? await r.asset(b.id) : null;
  if (!ex && w.assets.some(a => a.slug === b.slug)) return c.json({ error: "slug exists" }, 409);
  const now = new Date().toISOString(); const rd = new Date(); rd.setMonth(rd.getMonth() + 6);
  const { note, id: _i, ...fields } = b;
  const a: Asset = { ...(ex || { id: uid(), status: "draft", version: 0, versions: [], ymyl: false }), ...fields, reviewDate: b.reviewDate || ex?.reviewDate || rd.toISOString().slice(0, 10), updated: now } as Asset;
  if (ex?.status === "published" && ex.slug !== a.slug) return c.json({ error: "cannot change slug of a published asset (would break URL); retire and redirect instead" }, 400);
  a.version = (ex?.version || 0) + 1;
  a.versions = [{ v: a.version, at: now, by: actor(c), title: a.title, body: a.body, note }, ...(ex?.versions || [])].slice(0, 30);
  if (a.status === "published") a.status = "review"; // edits of live pages need re-approval; live copy stays in hub index until republished
  await r.saveAsset(a);
  w.assets = [...w.assets.filter(x => x.id !== a.id), { id: a.id, slug: a.slug, title: a.title, status: a.status, siteId: a.siteId, updated: now }];
  if (b.briefId) { const br = w.briefs.find(x => x.id === b.briefId); if (br) br.status = "in-progress"; }
  await r.saveWork(w, 0);
  return c.json(a);
});
app.get("/api/assets/:id", need("viewer"), async c => c.json(await R(c).asset(P(c, "id"))));
async function knownPaths(c: C) { const idx = await R(c).hubIndex(); return new Set(["/hub/", ...idx.items.map(i => "/hub/" + i.slug)]); }
async function pendingPaths(c: C) { const w = await R(c).work(); return new Set(w.assets.filter(a => a.status === "draft" || a.status === "review").map(a => "/hub/" + a.slug)); }
app.post("/api/assets/:id/check", need("viewer"), async c => {
  const a = await R(c).asset(P(c, "id")); if (!a) return c.json({ error: "not found" }, 404);
  const others = await otherAssets(c, a.id);
  return c.json(qualityCheck(a, others, await knownPaths(c), await pendingPaths(c)));
});
async function otherAssets(c: C, id: string) { const w = await R(c).work(); return (await Promise.all(w.assets.filter(x => x.id !== id && x.status !== "retired").slice(0, 40).map(x => R(c).asset(x.id)))).filter(Boolean) as Asset[]; }
app.get("/api/assets/:id/preview", need("viewer"), async c => {
  const a = await R(c).asset(P(c, "id")); if (!a) return c.text("not found", 404);
  const cfg = await R(c).cfg();
  return c.html(renderAsset(cfg.settings.hub, new URL(c.req.url).origin, { ...a, published: a.published || new Date().toISOString() }, []).replace("<head>", '<head><meta name="robots" content="noindex">'));
});
app.post("/api/assets/:id/publish", need("editor"), async c => {
  S(c).agent = "Publishing Agent";
  const r = R(c); const a = await r.asset(P(c, "id")); if (!a) return c.json({ error: "not found" }, 404);
  const qc = qualityCheck(a, await otherAssets(c, a.id), await knownPaths(c), await pendingPaths(c));
  if (!qc.pass) return c.json({ error: "quality guardian blocked publication", checks: qc.checks.filter(x => !x.ok) }, 422);
  const cfg = await r.cfg();
  if (cfg.settings.publishRequiresApproval && c.get("session")!.role !== "owner") return c.json({ error: "owner approval required by settings" }, 403);
  const idx = await r.hubIndex(); const before = idx.items.find(i => i.id === a.id);
  const now = new Date().toISOString();
  a.status = "published"; a.published = a.published || now; a.updated = now; await r.saveAsset(a);
  idx.items = [...idx.items.filter(i => i.id !== a.id), { slug: a.slug, id: a.id, title: a.title, description: a.metaDescription, published: a.published, updated: now, type: a.type, cluster: a.cluster }];
  await S(c).put("hub:index", idx, 0);
  const w = await r.work(); const wa = w.assets.find(x => x.id === a.id); if (wa) { wa.status = "published"; wa.updated = now; } await r.saveWork(w, 0);
  await change(c, before ? "asset.republish" : "asset.publish", a.id, "medium", `published /hub/${a.slug} v${a.version}`, before, { slug: a.slug, v: a.version }, "POST /api/assets/:id/rollback/:v or /unpublish");
  const origin = new URL(c.req.url).origin;
  const ping = c.env.INDEXNOW_KEY ? await indexNow(c, origin, [`${origin}/hub/${a.slug}`]) : "IndexNow not configured";
  return c.json({ ok: true, url: `${origin}/hub/${a.slug}`, version: a.version, quality: qc.score, indexnow: ping, note: "Published ≠ indexed. Track indexation via Search Console." });
});
async function indexNow(c: C, origin: string, urls: string[]) {
  try {
    const r = await S(c).fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ host: new URL(origin).host, key: c.env.INDEXNOW_KEY, keyLocation: `${origin}/${c.env.INDEXNOW_KEY}.txt`, urlList: urls }) });
    return `IndexNow HTTP ${r.status}`;
  } catch (e) { return "IndexNow failed: " + (e as Error).message; }
}
app.post("/api/assets/:id/unpublish", need("editor"), async c => {
  const r = R(c); const a = await r.asset(P(c, "id")); if (!a) return c.json({ error: "not found" }, 404);
  const idx = await r.hubIndex(); const before = idx.items.find(i => i.id === a.id);
  idx.items = idx.items.filter(i => i.id !== a.id); await S(c).put("hub:index", idx, 0);
  a.status = "retired"; await r.saveAsset(a);
  const w = await r.work(); const wa = w.assets.find(x => x.id === a.id); if (wa) wa.status = "retired"; await r.saveWork(w, 0);
  await change(c, "asset.unpublish", a.id, "high", "removed from hub (URL now 410)", before, null, "republish via /publish");
  return c.json({ ok: true });
});
app.post("/api/assets/:id/rollback/:v", need("editor"), async c => {
  const r = R(c); const a = await r.asset(P(c, "id")); if (!a) return c.json({ error: "not found" }, 404);
  const v = a.versions.find(x => x.v === Number(P(c, "v"))); if (!v) return c.json({ error: "version not found" }, 404);
  const before = { title: a.title, body: a.body, v: a.version };
  a.version++; a.title = v.title; a.body = v.body; a.updated = new Date().toISOString();
  a.versions = [{ v: a.version, at: a.updated, by: actor(c), title: a.title, body: a.body, note: `rollback to v${v.v}` }, ...a.versions].slice(0, 30);
  await r.saveAsset(a);
  if (a.status === "published") { const idx = await r.hubIndex(); const it = idx.items.find(i => i.id === a.id); if (it) { it.title = a.title; it.updated = a.updated; await S(c).put("hub:index", idx, 0); } }
  await change(c, "asset.rollback", a.id, "medium", `rollback to v${v.v}`, before, { v: a.version });
  return c.json(a);
});
app.patch("/api/briefs/:id", need("editor"), async c => {
  const { status } = await body(c, z.object({ status: z.enum(["pending", "in-progress", "done"]) }));
  const w = await R(c).work(); const b = w.briefs.find(x => x.id === P(c, "id")); if (!b) return c.json({ error: "not found" }, 404);
  b.status = status; await R(c).saveWork(w, 0); return c.json(b);
});

// ---------- public hub ----------
async function hub(c: C) { return { cfg: (await R(c).cfg()).settings.hub, idx: await R(c).hubIndex(), origin: new URL(c.req.url).origin }; }
const htmlCache = { "cache-control": "public, max-age=300" };
app.get("/hub", c => c.redirect("/hub/", 301));
app.get("/hub/", async c => { const h = await hub(c); return c.html(renderIndex(h.cfg, h.origin, h.idx), 200, htmlCache); });
app.get("/hub/b.js", c => c.body(BEACON, 200, { "content-type": "text/javascript", "cache-control": "public, max-age=3600" }));
app.get("/hub/rss.xml", async c => { const h = await hub(c); return c.body(rssXml(h.cfg, h.origin, h.idx), 200, { "content-type": "application/rss+xml; charset=utf-8", ...htmlCache }); });
app.get("/sitemap.xml", async c => { const h = await hub(c); return c.body(sitemapXml(h.origin, h.idx), 200, { "content-type": "application/xml; charset=utf-8", ...htmlCache }); });
app.get("/robots.txt", c => c.text(robotsTxt(new URL(c.req.url).origin)));
app.get("/hub/:slug", async c => {
  const h = await hub(c); const it = h.idx.items.find(i => i.slug === P(c, "slug"));
  if (!it) return c.html(`<!doctype html><meta name="robots" content="noindex"><title>No encontrado</title><p>Recurso no disponible. <a href="/hub/">Volver</a></p>`, 410);
  const a = await R(c).asset(it.id); if (!a) return c.text("missing", 404);
  const related = h.idx.items.filter(i => i.id !== a.id && (a.related.includes(i.slug) || (a.cluster && i.cluster === a.cluster))).slice(0, 5);
  // UI experiment on CTA (same HTML for bots and users except CTA label: not cloaking; assignment is random per request).
  const exp = (await R(c).work()).experiments.find(e => e.status === "running" && e.target === a.slug);
  const variant = exp ? (Math.random() < 0.5 ? "A" : "B") : "A";
  if (exp) bump(c, "hub", `exp:${exp.id}:${variant}:exposure`);
  return c.html(renderAsset(h.cfg, h.origin, a, related, { cta: exp ? `${exp.id}:${variant}` : "A" }), 200, exp ? { "cache-control": "no-store" } : htmlCache);
});
app.get("/:file", c => (c.env.INDEXNOW_KEY && P(c, "file") === c.env.INDEXNOW_KEY + ".txt" ? c.text(c.env.INDEXNOW_KEY) : c.json({ error: "not found" }, 404)));

// ---------- analytics + leads ----------
function bump(c: C, site: string, ev: string, n = 1) { const e = c.get("events"); (e[site] ||= {})[ev] = (e[site][ev] || 0) + n; }
const SEARCH_REF = /(^|\.)(google|bing|duckduckgo|yahoo|yandex|ecosia|baidu|naver|search\.brave)\./i;
const ALLOWED_EVENTS = new Set(["page_view", "content_engagement", "related_resource_clicked", "cta_clicked", "lead_submitted", "internal_search", "tool_started", "tool_completed", "resource_downloaded", "contact_requested", "demo_requested"]);
app.post("/e", async c => {
  const t = await c.req.text(); if (t.length > 2000) return c.body(null, 204);
  let e: { e?: string; p?: string; r?: string; q?: string; v?: string };
  try { e = JSON.parse(t); } catch { return c.body(null, 204); }
  if (!e.e || !ALLOWED_EVENTS.has(e.e)) return c.body(null, 204);
  const path = String(e.p || "").slice(0, 200);
  bump(c, "hub", e.e); bump(c, "hub", `${e.e}@${path}`);
  if (e.e === "page_view") {
    const ref = String(e.r || "");
    const organic = SEARCH_REF.test(ref) && !/utm_medium=(cpc|paid)/.test(String(e.q || ""));
    bump(c, "hub", organic ? "organic_landing" : ref ? "referral_landing" : "direct_or_unknown_landing");
    if (organic) bump(c, "hub", `organic_landing@${path}`);
  }
  if (e.e === "cta_clicked" && e.v && e.v.includes(":")) bump(c, "hub", `exp:${e.v.slice(0, 40)}:conversion`);
  return c.body(null, 204);
});
app.post("/lead", async c => {
  if (await rateLimited(c, "lead", 5)) return c.text("Demasiadas solicitudes. Intenta más tarde.", 429);
  const f = await c.req.parseBody();
  if (f.website) return c.redirect("/hub/?ok=1", 303); // honeypot
  const p = z.object({ email: z.string().email().max(200), name: z.string().max(120).optional(), asset: z.string().max(120), ft: z.string().max(600).optional(),
    consent_resource: z.literal("1"), consent_marketing: z.literal("1").optional() }).safeParse(f);
  if (!p.success) return c.text("Datos no válidos. Vuelve atrás y revisa el formulario.", 400);
  let ft: { l?: string; r?: string; u?: string } = {}; try { ft = JSON.parse(p.data.ft || "{}"); } catch { /* ignore */ }
  const at = new Date().toISOString(), m = at.slice(0, 7);
  const lead = { id: uid(), at, email: p.data.email, name: p.data.name || "", asset: p.data.asset, lastTouch: "/hub/" + p.data.asset,
    firstTouch: { landing: String(ft.l || "").slice(0, 200), referrerHost: String(ft.r || "").slice(0, 100), query: String(ft.u || "").slice(0, 200),
      organic: SEARCH_REF.test(String(ft.r || "")) }, consent: { resource: true, marketing: !!p.data.consent_marketing, at, text: "v1 hub form" }, qualified: false, status: "new" };
  const S_ = S(c); S_.agent = "Conversion Intelligence Agent";
  const l = await repo(S_).leads(m); l.push(lead); await S_.put(`leads:${m}`, l, 0);
  bump(c, "hub", "lead_stored");
  return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Gracias</title><p style="font:18px system-ui;max-width:600px;margin:3rem auto">Gracias. Hemos recibido tu solicitud. <a href="/hub/${esc(p.data.asset)}">Volver al recurso</a></p>`);
});
app.get("/api/leads", need("editor"), async c => c.json(await R(c).leads(c.req.query("month") || today().slice(0, 7))));
app.patch("/api/leads/:month/:id", need("editor"), async c => {
  const b = await body(c, z.object({ qualified: z.boolean().optional(), status: z.enum(["new", "contacted", "meeting", "won", "lost"]).optional(), value: z.number().optional() }));
  const m = P(c, "month"); const l = await R(c).leads(m); const x = l.find(y => y.id === P(c, "id")); if (!x) return c.json({ error: "not found" }, 404);
  Object.assign(x, b, { updated: new Date().toISOString() }); await S(c).put(`leads:${m}`, l, 0); await change(c, "lead.update", String(x.id), "low", JSON.stringify(b));
  return c.json(x);
});
app.delete("/api/leads/:month/:id", need("owner"), async c => { // privacy erasure
  const m = P(c, "month"); const l = await R(c).leads(m);
  await S(c).put(`leads:${m}`, l.filter(y => y.id !== P(c, "id")), 0); await change(c, "lead.erase", P(c, "id"), "high", "personal data erased on request");
  return c.json({ ok: true });
});
app.get("/api/analytics", need("viewer"), async c => {
  const days = Math.min(31, Number(c.req.query("days") || 7)); const out: Record<string, Record<string, Record<string, number>>> = {};
  for (let i = 0; i < days; i++) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); const t = await readTelemetry(S(c), d); if (Object.keys(t.events || {}).length) out[d] = t.events; }
  const leads = await R(c).leads(today().slice(0, 7));
  const byPage: Record<string, { leads: number; organicFirstTouch: number }> = {};
  for (const l of leads as { lastTouch: string; firstTouch: { organic: boolean; landing: string } }[]) {
    const k = l.lastTouch; byPage[k] ||= { leads: 0, organicFirstTouch: 0 }; byPage[k].leads++; if (l.firstTouch?.organic) byPage[k].organicFirstTouch++; }
  return c.json({ days: out, attribution: { lastTouchByPage: byPage, note: "First touch = landing stored in the visitor's tab (sessionStorage) only; no cross-session identity. Unattributed leads are counted as such." },
    funnel: ["organic_landing", "content_engagement", "cta_clicked", "lead_submitted", "lead_stored"], note: "Aggregated counts; flushed to storage every ~30 min per location." });
});

// ---------- experiments ----------
app.post("/api/experiments", need("editor"), async c => {
  const b = await body(c, z.object({ id: z.string().optional(), siteId: z.string().default("hub"), name: z.string().max(200), kind: z.enum(["ui", "seo"]), target: z.string().max(200), hypothesis: z.string().max(1000),
    baseline: z.string().max(500), primaryMetric: z.string().max(200), secondary: list, success: z.string().max(500), durationDays: z.number().int().min(7).max(120),
    stopConditions: z.string().max(500), limitations: z.string().max(1000).default(""), status: z.enum(["draft", "running", "stopped", "concluded"]).default("draft"), decision: z.string().max(500).optional() }));
  const w = await R(c).work(); const ex = w.experiments.find(e => e.id === b.id);
  const e: Experiment = { ...(ex || {}), ...b, id: ex?.id || uid(), variants: ["A", "B"], started: b.status === "running" ? ex?.started || new Date().toISOString() : ex?.started } as Experiment;
  w.experiments = [...w.experiments.filter(x => x.id !== e.id), e]; await R(c).saveWork(w, 0); await change(c, "experiment.save", e.id, "low", e.status);
  return c.json(e);
});
app.get("/api/experiments/:id/results", need("viewer"), async c => {
  const e = (await R(c).work()).experiments.find(x => x.id === P(c, "id")); if (!e) return c.json({ error: "not found" }, 404);
  const tot: Record<string, number> = {};
  for (let i = 0; i < e.durationDays && i < 31; i++) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); const t = await readTelemetry(S(c), d);
    for (const [k, v] of Object.entries(t.events?.hub || {})) if (k.startsWith(`exp:${e.id}:`)) tot[k] = (tot[k] || 0) + v; }
  const g = (v: string, k: string) => tot[`exp:${e.id}:${v}:${k}`] || 0;
  return c.json({ counts: tot, test: twoProportion(g("A", "conversion"), g("A", "exposure"), g("B", "conversion"), g("B", "exposure")),
    note: "UI experiment (CTA label). SEO experiments are tracked as before/after with Search Console and never vary content by user agent." });
});

// ---------- jobs, agents, guardian, reports, changes, settings ----------
app.get("/api/jobs", need("viewer"), async c => { const cfg = await R(c).cfg(); return c.json(syncJobs(await S(c).get<Jobs>("jobs", { jobs: {} }), cfg.sites)); });
app.post("/api/jobs/:key/run", need("editor"), async c => c.json(await tick(S(c), new URL(c.req.url).origin, P(c, "key"))));
app.post("/api/cron/tick", async c => {
  const auth = c.req.header("authorization") || "";
  if (!c.env.CRON_SECRET || auth !== "Bearer " + c.env.CRON_SECRET) return c.json({ error: "unauthorized" }, 401);
  const res = []; for (let i = 0; i < 3; i++) { const r = await tick(S(c), new URL(c.req.url).origin); res.push(r); if (!r.ran) break; }
  return c.json(res);
});
app.get("/api/agents", need("viewer"), async c => {
  const j = await S(c).get<Jobs>("jobs", { jobs: {} }); const t = await readTelemetry(S(c));
  const writes: Record<string, number> = {}; for (const u of Object.values(t.colos)) for (const [k, v] of Object.entries(u.byAgent || {})) writes[k] = (writes[k] || 0) + v;
  return c.json(AGENTS.map(a => { const jobs = Object.values(j.jobs).filter(x => x.agent === a.name);
    return { ...a, jobs: jobs.map(x => ({ key: x.key, lastStatus: x.lastStatus, lastNote: x.lastNote, nextRun: x.nextRun, failures: x.failures, circuitUntil: x.circuitUntil })), kvWritesToday: writes[a.name] || 0,
      recovery: "Stateless step; state checkpointed in KV; failed jobs retry with exponential backoff; 5 failures open a 24h circuit." }; }));
});
app.get("/api/guardian", need("viewer"), async c => {
  const t = S(c).total();
  return c.json({ level: level(t), usageToday: t, limits: FREE_LIMITS, safetyMargin: SAFETY, thresholds: { warn: 70, reduce: 85, critical: 95, stop: 100 },
    extraCostUSD: 0, billing: "No paid features are configured; KV/Workers Free limits fail closed (operations error) instead of billing.",
    note: "Counts are this app's own accounting (aggregated per location, ±delay). Provider dashboards remain the source of truth." });
});
app.post("/api/reports", need("editor"), async c => { const { kind } = await body(c, z.object({ kind: z.enum(["daily", "weekly", "monthly"]) })); return c.json(await buildReport(S(c), kind, new URL(c.req.url).origin)); });
app.get("/api/reports/:id", need("viewer"), async c => {
  const id = P(c, "id").replace(/\.(html|json)$/, "");
  const rep = await S(c).get<Awaited<ReturnType<typeof buildReport>> | null>(`report:${id}`, null); if (!rep) return c.json({ error: "not found" }, 404);
  return P(c, "id").endsWith(".html") ? c.html(reportHtml(rep)) : c.json(rep);
});
app.get("/api/export/:siteId/:what", need("viewer"), async c => {
  const id = P(c, "siteId"), what = P(c, "what");
  let rows: Record<string, unknown>[] = [];
  if (what === "issues.csv") rows = ((await R(c).audit(id))?.issues || []).map(i => ({ severity: i.severity, code: i.code, title: i.title, urls: i.urls.length, evidence: i.evidence, action: i.action, sample: i.urls.slice(0, 5).join(" ") }));
  else if (what === "opportunities.csv") rows = ((await R(c).intel(id))?.opportunities || []).map(o => ({ priority: o.priority, score: o.score, confidence: o.confidence, type: o.type, topic: o.topic, action: o.action, evidence: o.evidence.join(" | "), status: o.status }));
  else if (what === "links.csv") rows = ((await R(c).audit(id))?.linkSuggestions || []).map(l => ({ ...l }));
  else if (what === "leads.csv") { if (!can(c.get("session")!.role, "editor")) return c.json({ error: "forbidden" }, 403); rows = (await R(c).leads(c.req.query("month") || today().slice(0, 7))).map(l => ({ ...l })); }
  else return c.json({ error: "unknown export" }, 404);
  return c.body(toCsv(rows), 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${id}-${what}"` });
});
app.get("/api/changes", need("viewer"), async c => c.json(await R(c).changes(c.req.query("month") || today().slice(0, 7))));
app.get("/api/settings", need("viewer"), async c => { const s = (await R(c).cfg()).settings; return c.json({ ...s, defaults: DEFAULT_WEIGHTS, integrations: { gsc: !!c.env.GOOGLE_CLIENT_ID, indexnow: !!c.env.INDEXNOW_KEY, cron: !!c.env.CRON_SECRET } }); });
app.put("/api/settings", need("owner"), async c => {
  const b = await body(c, z.object({ weights: z.record(z.string(), z.number().min(0).max(100)).optional(), note: z.string().max(300).default(""),
    hub: z.object({ name: z.string().max(120), description: z.string().max(300), orgName: z.string().max(120), orgUrl: z.string().url(), lang: z.string().max(10) }).optional(),
    northStar: z.string().max(200).optional(), publishRequiresApproval: z.boolean().optional(), retentionDays: z.number().int().min(30).max(3650).optional() }));
  const cfg = await R(c).cfg(); const before = structuredClone(cfg.settings);
  if (b.weights) {
    const keys = Object.keys(DEFAULT_WEIGHTS); if (Object.keys(b.weights).some(k => !keys.includes(k))) return c.json({ error: "unknown weight" }, 400);
    cfg.settings.weightsHistory.push({ v: cfg.settings.weightsHistory.length + 1, at: new Date().toISOString(), by: actor(c), weights: before.weights, note: b.note || "before change" });
    cfg.settings.weights = { ...cfg.settings.weights, ...b.weights };
  }
  if (b.hub) cfg.settings.hub = b.hub; if (b.northStar) cfg.settings.northStar = b.northStar;
  if (b.publishRequiresApproval !== undefined) cfg.settings.publishRequiresApproval = b.publishRequiresApproval; if (b.retentionDays) cfg.settings.retentionDays = b.retentionDays;
  await R(c).saveCfg(cfg); await change(c, "settings.update", "settings", "medium", b.note || "settings", before, cfg.settings);
  return c.json(cfg.settings);
});
app.post("/api/settings/weights/rollback/:v", need("owner"), async c => {
  const cfg = await R(c).cfg(); const h = cfg.settings.weightsHistory.find(x => x.v === Number(P(c, "v"))); if (!h) return c.json({ error: "not found" }, 404);
  cfg.settings.weightsHistory.push({ v: cfg.settings.weightsHistory.length + 1, at: new Date().toISOString(), by: actor(c), weights: cfg.settings.weights, note: `before rollback to v${h.v}` });
  cfg.settings.weights = h.weights; await R(c).saveCfg(cfg); await change(c, "weights.rollback", String(h.v), "medium", "weights rollback");
  return c.json(cfg.settings.weights);
});

// ---------- optional MCP (JSON-RPC over HTTP), read-only tools, session auth (owner/editor/viewer) ----------
const MCP_TOOLS: Record<string, { description: string; run: (c: C, a: Record<string, string>) => Promise<unknown> }> = {
  get_growth_report: { description: "Latest stored executive report", run: async c => { const w = await R(c).work(); return w.reports[0] ? S(c).get(`report:${w.reports[0].id}`, null) : null; } },
  get_resource_usage: { description: "Zero-cost guardian usage and level", run: async c => ({ level: level(S(c).total()), usage: S(c).total() }) },
  discover_organic_opportunities: { description: "Stored opportunities for siteId", run: async (c, a) => (await R(c).intel(a.siteId))?.opportunities.slice(0, 30) ?? [] },
  audit_website: { description: "Stored technical audit for siteId", run: async (c, a) => { const x = await R(c).audit(a.siteId); return x && { counts: x.counts, health: x.healthScore, issues: x.issues.slice(0, 20) }; } },
  classify_search_intent: { description: "Classify a query", run: async (_c, a) => classifyIntent(a.query || "") },
  get_search_console_metrics: { description: "Top GSC rows for siteId", run: async (c, a) => (await R(c).gsc(a.siteId))?.current.rows.slice(0, 100) ?? null },
};
app.post("/mcp", need("viewer"), async c => {
  const m = await c.req.json() as { id?: unknown; method: string; params?: { name?: string; arguments?: Record<string, string> } };
  const ok = (result: unknown) => c.json({ jsonrpc: "2.0", id: m.id ?? null, result });
  if (m.method === "initialize") return ok({ protocolVersion: "2025-06-18", serverInfo: { name: "aoge", version: "2.0.0" }, capabilities: { tools: {} } });
  if (m.method === "tools/list") return ok({ tools: Object.entries(MCP_TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: { type: "object", properties: { siteId: { type: "string" }, query: { type: "string" } } } })) });
  if (m.method === "tools/call" && m.params?.name && MCP_TOOLS[m.params.name]) return ok({ content: [{ type: "text", text: JSON.stringify(await MCP_TOOLS[m.params.name].run(c, m.params.arguments || {})) }] });
  return c.json({ jsonrpc: "2.0", id: m.id ?? null, error: { code: -32601, message: "method not found" } });
});

app.notFound(c => c.json({ error: "not found" }, 404));
export default { fetch: app.fetch };
export type { Cfg };
