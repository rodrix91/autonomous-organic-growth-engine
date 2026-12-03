// Resumable, budgeted crawler. State lives in one KV doc per run; each step processes a small batch and checkpoints.
import type { Store } from "../lib/store";
import { assertAllowed, isInternal, normalizeUrl } from "./url";
import { parseRobots, isAllowed, type Robots } from "./robots";
import { parseSitemap } from "./sitemap";
import { extract } from "./extract";
import { sha256 } from "./text";

export const UA = "AOGE-Bot/2.0 (+authorized site audit; respects robots.txt)";

export type PageRec = {
  url: string; status: number; finalUrl?: string; redirects: string[]; loop?: boolean; depth: number; ctype: string;
  title: string; metaDescription: string; robotsMeta: string; xRobots: string; canonical: string; lang: string; viewport: boolean;
  h1: string[]; headings: string[]; links: { to: string; text: string; nofollow: boolean }[]; externalLinks: number;
  hreflang: { lang: string; href: string }[]; imgNoAlt: number; imgCount: number; jsonLdTypes: string[]; forms: number;
  words: number; hash: string; sample: string; etag?: string; lastModified?: string; ms: number; error?: string; notModified?: boolean;
};
export type CrawlRun = {
  id: string; siteId: string; host: string; start: string; status: "running" | "done" | "failed" | "paused";
  maxPages: number; maxDepth: number; started: string; updated: string; steps: number;
  robotsTxt: { found: boolean; status: number; sitemaps: string[]; raw?: string };
  sitemap: { urls: string[]; files: { url: string; status: number; kind: string; count: number }[] };
  queue: { url: string; depth: number }[]; seen: Record<string, 1>; pages: Record<string, PageRec>;
  blocked: string[]; log: string[];
};

export function newRun(id: string, siteId: string, start: string, maxPages = 150, maxDepth = 5): CrawlRun {
  const u = new URL(start);
  return { id, siteId, host: u.hostname, start: normalizeUrl(start)!, status: "running", maxPages, maxDepth, started: new Date().toISOString(),
    updated: new Date().toISOString(), steps: 0, robotsTxt: { found: false, status: 0, sitemaps: [] }, sitemap: { urls: [], files: [] },
    queue: [], seen: {}, pages: {}, blocked: [], log: [] };
}

type Ctx = { store: Store; allowLocal?: boolean; prev?: Record<string, PageRec> };

function guard(ctx: Ctx, url: string, host: string) {
  if (ctx.allowLocal && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url)) return;
  assertAllowed(url, host);
}

async function get(ctx: Ctx, url: string, host: string, headers: Record<string, string> = {}) {
  guard(ctx, url, host);
  return ctx.store.fetch(url, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5", ...headers } });
}

/** Step 0: robots.txt + sitemaps, seed queue. */
async function init(run: CrawlRun, ctx: Ctx) {
  const origin = new URL(run.start).origin;
  let robots: Robots = { rules: [], sitemaps: [] };
  try {
    const r = await get(ctx, origin + "/robots.txt", run.host);
    run.robotsTxt.status = r.status;
    if (r.ok) { const raw = (await r.text()).slice(0, 50_000); robots = parseRobots(raw); run.robotsTxt = { found: true, status: r.status, sitemaps: robots.sitemaps, raw }; }
  } catch (e) { run.log.push("robots.txt: " + (e as Error).message); }
  const smQueue = [...new Set([...robots.sitemaps, origin + "/sitemap.xml"])].slice(0, 4);
  for (let i = 0; i < smQueue.length && i < 6; i++) {
    const sm = smQueue[i];
    try {
      const r = await get(ctx, sm, run.host);
      if (!r.ok) { run.sitemap.files.push({ url: sm, status: r.status, kind: "missing", count: 0 }); await r.body?.cancel(); continue; }
      const p = parseSitemap((await r.text()).slice(0, 5_000_000));
      run.sitemap.files.push({ url: sm, status: r.status, kind: p.kind, count: p.locs.length });
      if (p.kind === "index") smQueue.push(...p.locs.map(l => l.loc).slice(0, 3));
      else for (const l of p.locs) { const n = normalizeUrl(l.loc); if (n && isInternal(n, run.host)) run.sitemap.urls.push(n); }
    } catch (e) { run.log.push(`sitemap ${sm}: ${(e as Error).message}`); }
  }
  run.sitemap.urls = [...new Set(run.sitemap.urls)];
  enqueue(run, run.start, 0);
  for (const u of run.sitemap.urls) enqueue(run, u, 1);
  (run as CrawlRun & { _robots?: Robots })._robots = robots;
}

function enqueue(run: CrawlRun, url: string, depth: number) {
  if (run.seen[url] || Object.keys(run.seen).length >= run.maxPages || depth > run.maxDepth) return;
  run.seen[url] = 1; run.queue.push({ url, depth });
}

async function crawlOne(run: CrawlRun, ctx: Ctx, url: string, depth: number, robots: Robots): Promise<PageRec> {
  const t0 = Date.now();
  const rec: PageRec = { url, status: 0, redirects: [], depth, ctype: "", title: "", metaDescription: "", robotsMeta: "", xRobots: "", canonical: "",
    lang: "", viewport: false, h1: [], headings: [], links: [], externalLinks: 0, hreflang: [], imgNoAlt: 0, imgCount: 0, jsonLdTypes: [], forms: 0,
    words: 0, hash: "", sample: "", ms: 0 };
  const prev = ctx.prev?.[url];
  let cur = url; const visited = new Set([url]);
  try {
    for (let hop = 0; hop < 6; hop++) {
      const cond: Record<string, string> = {};
      if (hop === 0 && prev?.etag) cond["if-none-match"] = prev.etag;
      if (hop === 0 && prev?.lastModified) cond["if-modified-since"] = prev.lastModified;
      const r = await get(ctx, cur, run.host, cond);
      rec.status = r.status;
      if (r.status === 304 && prev) { await r.body?.cancel(); return { ...prev, depth, notModified: true, ms: Date.now() - t0 }; }
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        await r.body?.cancel();
        const next = normalizeUrl(r.headers.get("location")!, cur);
        rec.redirects.push(cur);
        if (!next) { rec.error = "invalid redirect location"; break; }
        if (visited.has(next)) { rec.loop = true; rec.error = "redirect loop"; break; }
        visited.add(next);
        if (!isInternal(next, run.host)) { rec.finalUrl = next; rec.error = "redirects off-site (not followed)"; break; }
        cur = next; continue;
      }
      rec.finalUrl = cur !== url ? cur : undefined;
      rec.ctype = r.headers.get("content-type") || "";
      rec.xRobots = (r.headers.get("x-robots-tag") || "").toLowerCase();
      rec.etag = r.headers.get("etag") || undefined; rec.lastModified = r.headers.get("last-modified") || undefined;
      if (!/html/i.test(rec.ctype)) { await r.body?.cancel(); break; }
      const d = await extract(r);
      Object.assign(rec, { title: d.title, metaDescription: d.metaDescription, robotsMeta: d.robotsMeta, lang: d.lang, viewport: d.viewport,
        h1: d.h1.slice(0, 5), headings: d.headings.slice(0, 15), hreflang: d.hreflang.slice(0, 30), imgNoAlt: d.imgNoAlt, imgCount: d.imgCount,
        jsonLdTypes: [...new Set(d.jsonLdTypes)], forms: d.forms });
      rec.canonical = d.canonical ? normalizeUrl(d.canonical, cur) || d.canonical : "";
      rec.words = d.text ? d.text.split(" ").length : 0;
      rec.hash = (await sha256(d.text)).slice(0, 16);
      rec.sample = d.text.slice(0, 1200);
      const nofollowAll = /nofollow/.test(rec.robotsMeta);
      const seenLinks = new Set<string>();
      for (const l of d.links) {
        const n = normalizeUrl(l.href, cur);
        if (!n) continue;
        if (!isInternal(n, run.host)) { rec.externalLinks++; continue; }
        if (seenLinks.has(n)) continue; seenLinks.add(n);
        rec.links.push({ to: n, text: l.text.slice(0, 120), nofollow: l.nofollow });
        if (!l.nofollow && !nofollowAll) {
          const path = new URL(n).pathname + new URL(n).search;
          if (isAllowed(robots, path)) enqueue(run, n, depth + 1);
          else if (!run.blocked.includes(n)) run.blocked.push(n);
        }
      }
      break;
    }
  } catch (e) { rec.error = (e as Error).message; }
  rec.ms = Date.now() - t0;
  return rec;
}

/** One budgeted step. Returns true when the run finished. */
export async function step(run: CrawlRun, ctx: Ctx, batch = 10): Promise<boolean> {
  if (run.status !== "running") return true;
  run.steps++;
  if (run.steps === 1) await init(run, ctx);
  const robots = (run as CrawlRun & { _robots?: Robots })._robots ?? (run.robotsTxt.raw ? parseRobots(run.robotsTxt.raw) : { rules: [], sitemaps: [] });
  const take = run.queue.splice(0, batch);
  for (let i = 0; i < take.length; i += 5) { // ≤6 simultaneous connections on Free
    const chunk = take.slice(i, i + 5);
    const recs = await Promise.all(chunk.map(q => {
      const path = new URL(q.url).pathname;
      if (!isAllowed(robots, path)) { run.blocked.push(q.url); return null; }
      return crawlOne(run, ctx, q.url, q.depth, robots);
    }));
    for (const r of recs) if (r) run.pages[r.url] = r;
  }
  delete (run as CrawlRun & { _robots?: Robots })._robots;
  run.updated = new Date().toISOString();
  if (!run.queue.length) { run.status = "done"; return true; }
  return false;
}
