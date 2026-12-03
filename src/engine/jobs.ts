// Autonomous execution engine: persistent jobs, leases, retries with exponential backoff, circuit breakers, guardian gating.
import type { Store } from "../lib/store";
import { BudgetError } from "../lib/store";
import { cadenceFactor, allowed, type Priority } from "../lib/guardian";
import { repo, type Site, type Intel } from "../lib/repo";
import { newRun, step, type CrawlRun } from "./crawler";
import { auditRun } from "./audit";
import { buildOpportunities, buildClusters, contentCannibalization, keywordGroups, leadMagnetIdeas, type Profile } from "./intel";
import { accessToken, query, quickWins, cannibalization, windows, RevokedError, type GscData } from "./gsc";
import { unseal } from "../lib/auth";
import { buildReport } from "./reports";
import { uid } from "./text";

export type JobKind = "availability" | "crawl" | "analyze" | "gsc-sync" | "content-refresh" | "report-weekly" | "report-monthly";
export type Job = { key: string; kind: JobKind; siteId?: string; agent: string; everyH: number; priority: Priority; nextRun: number; lastRun?: number;
  lastStatus?: "ok" | "error" | "skipped" | "running"; lastNote?: string; failures: number; circuitUntil?: number; lease?: { until: number; id: string };
  runs: { at: string; status: string; ms: number; note: string; writes: number }[] };
export type Jobs = { jobs: Record<string, Job> };

const H = 3600_000;
const SPEC: Record<JobKind, { agent: string; everyH: number; priority: Priority }> = {
  availability: { agent: "Website Crawler Agent", everyH: 24, priority: 2 },
  "gsc-sync": { agent: "Search Console Intelligence Agent", everyH: 24, priority: 1 },
  crawl: { agent: "Technical SEO Agent", everyH: 24 * 7, priority: 1 },
  analyze: { agent: "Executive Growth Orchestrator Agent", everyH: 24 * 7, priority: 1 },
  "content-refresh": { agent: "Content Refresh Agent", everyH: 24 * 7, priority: 2 },
  "report-weekly": { agent: "Analytics Agent", everyH: 24 * 7, priority: 2 },
  "report-monthly": { agent: "Analytics Agent", everyH: 24 * 30, priority: 2 },
};

/** Ensure every site has its job set; remove jobs of deleted sites. */
export function syncJobs(j: Jobs, sites: Site[]) {
  const want = new Set<string>();
  for (const s of sites.filter(s => s.autonomous)) for (const k of ["availability", "crawl", "analyze", "gsc-sync", "content-refresh"] as JobKind[]) want.add(`${k}:${s.id}`);
  want.add("report-weekly:all"); want.add("report-monthly:all");
  for (const key of want) if (!j.jobs[key]) {
    const [kind, siteId] = key.split(":") as [JobKind, string];
    j.jobs[key] = { key, kind, siteId: siteId === "all" ? undefined : siteId, ...SPEC[kind], nextRun: Date.now() + (kind === "crawl" ? 0 : kind === "analyze" ? H : 5 * 60_000), failures: 0, runs: [] };
  }
  for (const k of Object.keys(j.jobs)) if (!want.has(k)) delete j.jobs[k];
  return j;
}

export function pickDue(j: Jobs, s: Store, now = Date.now()): Job | null {
  const due = Object.values(j.jobs).filter(x => x.nextRun <= now && (!x.circuitUntil || x.circuitUntil < now) && (!x.lease || x.lease.until < now) && allowed(s.total(), x.priority));
  due.sort((a, b) => a.priority - b.priority || a.nextRun - b.nextRun);
  return due[0] || null;
}

/** One scheduler tick: run at most one job step. Safe to call from cron, admin traffic or public traffic. */
export async function tick(s: Store, origin: string, force?: string): Promise<{ ran?: string; status?: string; note?: string }> {
  const r = repo(s);
  const cfg = await r.cfg();
  const j = syncJobs(await s.get<Jobs>("jobs", { jobs: {} }), cfg.sites);
  const job = force ? j.jobs[force] : pickDue(j, s);
  if (!job) return { note: "nothing due" };
  const leaseId = uid();
  job.lease = { until: Date.now() + 10 * 60_000, id: leaseId }; job.lastStatus = "running";
  await s.put("jobs", j, job.priority);
  const t0 = Date.now(), w0 = s.usage.kvWrites; s.agent = job.agent;
  let status: "ok" | "error" | "skipped" = "ok", note = "", again = false;
  try {
    const site = cfg.sites.find(x => x.id === job.siteId);
    const prof = cfg.profiles.find(p => p.id === site?.profileId);
    switch (job.kind) {
      case "availability": { const res = await s.fetch(site!.url, { method: "GET", headers: { "user-agent": "AOGE-Bot/2.0 availability" }, redirect: "manual" }); await res.body?.cancel(); note = `HTTP ${res.status}`; if (res.status >= 500) status = "error"; break; }
      case "crawl": ({ again, note } = await crawlStep(s, site!)); break;
      case "analyze": note = await analyze(s, site!, prof!); break;
      case "gsc-sync": note = await gscSync(s, site!); if (note.startsWith("skipped")) status = "skipped"; break;
      case "content-refresh": note = await contentRefresh(s, site!); break;
      case "report-weekly": case "report-monthly": note = (await buildReport(s, job.kind === "report-weekly" ? "weekly" : "monthly", origin)).id; break;
    }
  } catch (e) {
    status = e instanceof BudgetError ? "skipped" : "error"; note = (e as Error).message.slice(0, 300);
  }
  const fresh = (await s.get<Jobs>("jobs", { jobs: {} })); // re-read in case of concurrent edits (memo returns our copy in-invocation)
  const jj = fresh.jobs[job.key] || job;
  jj.lease = undefined; jj.lastRun = Date.now(); jj.lastStatus = status; jj.lastNote = note;
  if (status === "error") {
    jj.failures++;
    jj.nextRun = Date.now() + Math.min(24 * H, 2 ** jj.failures * 5 * 60_000); // 10m, 20m, 40m ... capped 24h
    if (jj.failures >= 5) { jj.circuitUntil = Date.now() + 24 * H; jj.lastNote = "circuit open 24h: " + note; }
  } else {
    jj.failures = 0; jj.circuitUntil = undefined;
    jj.nextRun = again ? Date.now() + 60_000 : Date.now() + jj.everyH * H * cadenceFactor(s.total());
  }
  jj.runs = [{ at: new Date().toISOString(), status, ms: Date.now() - t0, note, writes: s.usage.kvWrites - w0 + 1 }, ...jj.runs].slice(0, 15);
  fresh.jobs[job.key] = jj;
  try { await s.put("jobs", fresh, 0); } catch { /* lease expires on its own */ }
  return { ran: job.key, status, note };
}

export async function crawlStep(s: Store, site: Site) {
  const r = repo(s);
  let run = await r.crawl(site.id);
  if (!run || run.status !== "running") {
    if (run) await s.put(`site:${site.id}:crawl:prev`, run, 1);
    run = newRun(uid(), site.id, site.url, site.crawl.maxPages, site.crawl.maxDepth);
  }
  const prev = (await r.prevCrawl(site.id))?.pages;
  const done = await step(run, { store: s, allowLocal: s.env.DEV_ALLOW_LOCAL === "1", prev }, site.crawl.batch);
  await r.saveCrawl(run);
  if (done) await finishCrawl(s, site, run);
  return { again: !done, note: `${Object.keys(run.pages).length} pages, queue ${run.queue.length}${done ? " (done)" : ""}` };
}

export async function finishCrawl(s: Store, site: Site, run: CrawlRun) {
  const a = auditRun(run);
  await s.put(`site:${site.id}:audit`, a, 1);
  const h = await repo(s).history(site.id);
  h.push({ at: a.at, runId: run.id, counts: a.counts, health: a.healthScore, issues: Object.fromEntries(a.issues.map(i => [i.code, i.urls.length])) });
  await s.put(`site:${site.id}:history`, h.slice(-60), 1);
  const j = await s.get<Jobs>("jobs", { jobs: {} });
  const an = j.jobs[`analyze:${site.id}`]; if (an) { an.nextRun = Date.now(); await s.put("jobs", j, 1); }
}

export async function analyze(s: Store, site: Site, prof: Profile) {
  const r = repo(s);
  const [run, audit, gsc, cfg] = await Promise.all([r.crawl(site.id), r.audit(site.id), r.gsc(site.id), r.cfg()]);
  const wins = gsc && gsc.status === "ok" ? quickWins(gsc, prof.brandTerms) : [];
  const opps = buildOpportunities(site.id, prof, run, audit?.issues || [], gsc, wins, cfg.settings.weights);
  const prev = await r.intel(site.id);
  for (const o of opps) { const old = prev?.opportunities.find(p => p.type === o.type && p.topic === o.topic); if (old) { o.id = old.id; o.status = old.status; } }
  const intel: Intel = { at: new Date().toISOString(), opportunities: opps, clusters: buildClusters(prof, run, opps, audit?.inlinks || {}),
    cannibalization: [...(gsc?.status === "ok" ? cannibalization(gsc) : []), ...contentCannibalization(run)], keywordGroups: keywordGroups(gsc?.status === "ok" ? gsc : null, prof.brandTerms),
    quickWins: wins, leadMagnets: leadMagnetIdeas(prof), refresh: prev?.refresh || [] };
  await s.put(`site:${site.id}:intel`, intel, 1);
  return `${opps.length} opportunities, ${intel.clusters.length} clusters`;
}

export async function gscSync(s: Store, site: Site) {
  const env = s.env;
  if (!site.gsc.connected || !site.gsc.property) return "skipped: Search Console not connected";
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return "skipped: GOOGLE_CLIENT_ID/SECRET not configured";
  const box = await s.get<string | null>(`site:${site.id}:gsc:token`, null);
  if (!box) return "skipped: no token";
  const prev = await repo(s).gsc(site.id);
  const w = windows();
  if (prev?.status === "ok" && prev.current.end === w.cur[1]) return "up to date for " + w.cur[1];
  const data: GscData = { property: site.gsc.property, syncedAt: new Date().toISOString(), status: "ok", current: { start: w.cur[0], end: w.cur[1], rows: [] },
    previous: { start: w.prev[0], end: w.prev[1], rows: [] }, note: "Search Console returns top rows only; anonymized queries are omitted. Missing rows are unknown, not zero." };
  try {
    const tok = await accessToken(s, await unseal(box, env.SESSION_SECRET), env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);
    data.current.rows = await query(s, tok, site.gsc.property, w.cur[0], w.cur[1], ["query", "page"]);
    data.previous.rows = await query(s, tok, site.gsc.property, w.prev[0], w.prev[1], ["query", "page"], 1);
  } catch (e) {
    data.status = e instanceof RevokedError ? "revoked" : "error"; data.error = (e as Error).message;
    if (prev) { prev.status = data.status; prev.error = data.error; await s.put(`site:${site.id}:gsc`, prev, 1); }
    else await s.put(`site:${site.id}:gsc`, data, 1);
    throw e;
  }
  await s.put(`site:${site.id}:gsc`, data, 1);
  return `${data.current.rows.length} rows ${w.cur[0]}..${w.cur[1]}`;
}

/** Content refresh/decay: review dates passed, GSC click drops, broken links found on published assets. */
export async function contentRefresh(s: Store, site: Site) {
  const r = repo(s);
  const work = await r.work();
  const [gsc, audit] = await Promise.all([r.gsc(site.id), r.audit(site.id)]);
  const today = new Date().toISOString().slice(0, 10);
  const items: { asset?: string; url?: string; verdict: string; evidence: string }[] = [];
  for (const a of work.assets.filter(a => a.siteId === site.id && a.status === "published")) {
    const full = await r.asset(a.id);
    if (full && full.reviewDate <= today) items.push({ asset: a.id, verdict: "update", evidence: `review date ${full.reviewDate} reached` });
  }
  if (gsc?.status === "ok") for (const q of quickWins(gsc).filter(q => q.kind === "click_drop").slice(0, 10)) items.push({ url: q.page, verdict: "investigate", evidence: q.evidence });
  for (const i of (audit?.issues || []).filter(i => i.code === "broken_internal_links")) for (const u of i.urls.slice(0, 10)) items.push({ url: u, verdict: "update", evidence: "contains broken internal links" });
  const intel = await r.intel(site.id);
  if (intel) { intel.refresh = items; await s.put(`site:${site.id}:intel`, intel, 2); }
  return `${items.length} refresh candidates`;
}

/** Agent registry (Section 41): lightweight modules, not separate processes. */
export const AGENTS = [
  ["Executive Growth Orchestrator Agent", "Schedules jobs, orders analysis after crawls, prioritizes opportunities", "jobs, guardian level", "job runs, opportunity queue", "read all, write intel/jobs"],
  ["Business Intelligence Agent", "Business profiles, offer catalog, CSV/JSON import", "user input, CSV/JSON", "profiles", "owner/editor writes"],
  ["Search Console Intelligence Agent", "OAuth + incremental Search Analytics sync", "OAuth token (encrypted)", "site:{id}:gsc", "webmasters.readonly only"],
  ["Search Intent Agent", "Rule-based intent classification ES/EN", "queries, topics", "intent + format", "pure function"],
  ["Keyword Intelligence Agent", "Groups observed queries, brand vs non-brand, questions", "GSC rows", "keyword groups", "pure function"],
  ["Organic Opportunity Discovery Agent", "Builds explainable opportunities from all evidence", "crawl, audit, GSC, profile", "opportunities", "write intel"],
  ["Quick-Win Agent", "Low CTR, striking distance, click drops", "GSC windows", "quick wins", "pure function"],
  ["Competitive Intelligence Agent", "Manual observations of public competitor pages (no scraping of SERPs)", "user-entered observations", "gaps", "planned: see ROADMAP"],
  ["Content Gap Agent", "Offer items/FAQs without covering pages", "profile, crawl", "content-gap opportunities", "pure function"],
  ["Topic Cluster Agent", "Seeds clusters from offers, connectivity metrics", "crawl, opportunities", "clusters", "pure function"],
  ["Content Strategy Agent", "Generates content briefs", "opportunity", "brief", "editor"],
  ["Content Production Agent", "Template-based assets from authorized input (no generative model required)", "brief + authorized text", "asset drafts", "editor"],
  ["Editorial Quality Guardian Agent", "Blocking quality/compliance checks before publish", "asset", "check report", "blocks publish"],
  ["Technical SEO Agent", "Technical issue detection on crawl", "crawl run", "issues", "pure function"],
  ["Website Crawler Agent", "Resumable crawl, robots, sitemaps, conditional requests, availability", "authorized site", "crawl run", "fetch only registered host (SSRF guard)"],
  ["Internal Linking Agent", "Orphans, under-linked pages, link suggestions", "crawl graph", "suggestions", "recommendations only"],
  ["Cannibalization Detection Agent", "GSC shared queries + content overlap", "GSC, crawl", "conflicts", "recommendations only"],
  ["Structured Data Agent", "Detects JSON-LD types; emits Article/Breadcrumb/WebSite/ItemList on hub", "crawl, assets", "JSON-LD", "hub only"],
  ["Indexation Intelligence Agent", "Accessible/crawlable/indexable states, sitemaps, IndexNow", "crawl, hub", "states, pings", "IndexNow for hub only"],
  ["Content Refresh Agent", "Review dates, click drops, broken links", "assets, GSC, audit", "refresh queue", "recommendations only"],
  ["AEO and GEO Agent", "Answer-first structure, sources, entities, semantic HTML checks", "assets", "readiness checks", "no visibility metrics invented"],
  ["Digital Authority Agent", "Ideas for original studies/tools; never buys links", "profile", "ideas", "recommendations only"],
  ["Lead Magnet Intelligence Agent", "Tool ideas from declared problems; Lead Magnet Factory briefs", "profile", "ideas/briefs", "recommendations only"],
  ["Localization Agent", "Markets/languages, hreflang reciprocity", "profile, crawl", "issues", "pure function"],
  ["Publishing Agent", "Publishes approved assets to hub, versions, rollback", "asset", "hub pages", "editor/owner; guardian-gated"],
  ["Organic Distribution Agent", "Prepares distribution drafts (no auto-posting)", "asset", "drafts", "no external posting"],
  ["Conversion Intelligence Agent", "Lead forms, consent separation, CTAs", "events, leads", "conversion stats", "P0 writes"],
  ["Analytics Agent", "Cookie-less aggregated events, reports", "beacons", "aggregates, reports", "aggregates only"],
  ["Experimentation Agent", "CTA A/B tests with z-test", "events", "results", "no cloaking"],
  ["Learning Agent", "Versioned weight changes with rollback", "results", "weights history", "owner approval"],
  ["Security Guardian Agent", "Auth, RBAC, CSRF/SSRF guards, audit log", "requests", "security events", "enforced in middleware"],
  ["Zero-Cost Guardian Agent", "Usage accounting and 70/85/95/100% gating", "usage", "levels", "blocks work"],
].map(([name, does, inputs, outputs, permissions]) => ({ name, does, inputs, outputs, permissions }));
