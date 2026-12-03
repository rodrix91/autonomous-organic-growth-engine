// Technical SEO audit + internal link graph over a finished crawl. Pure functions: testable, deterministic, explainable.
import type { CrawlRun, PageRec } from "./crawler";
import { cosine, tfidf, tokens } from "./text";

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type Issue = { code: string; title: string; severity: Severity; category: string; urls: string[]; evidence: string; action: string; effort: "low" | "medium" | "high"; risk: "low" | "medium" | "high" };
export type IndexState = { url: string; accessible: boolean; crawlable: boolean; indexable: boolean; reasons: string[]; indexed: "unknown" };
export type LinkSuggestion = { from: string; to: string; anchor: string; context: string; relevance: number; why: string; impact: string; risk: string };

const SEV_W: Record<Severity, number> = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

export function indexability(p: PageRec, run: CrawlRun): IndexState {
  const reasons: string[] = [];
  const accessible = p.status >= 200 && p.status < 300 && !p.error;
  if (!accessible) reasons.push(p.error || `HTTP ${p.status}`);
  const crawlable = !run.blocked.includes(p.url);
  if (!crawlable) reasons.push("blocked by robots.txt");
  const noindex = /noindex|none/.test(p.robotsMeta) || /noindex|none/.test(p.xRobots);
  if (noindex) reasons.push("noindex directive");
  const canonOther = !!p.canonical && p.canonical !== p.url && p.canonical !== p.finalUrl;
  if (canonOther) reasons.push("canonical points to " + p.canonical);
  const html = /html/i.test(p.ctype);
  return { url: p.url, accessible, crawlable, indexable: accessible && crawlable && html && !noindex && !canonOther, reasons, indexed: "unknown" };
}

export function inlinks(run: CrawlRun) {
  const m: Record<string, { from: string; text: string }[]> = {};
  for (const p of Object.values(run.pages)) for (const l of p.links) (m[l.to] ||= []).push({ from: p.url, text: l.text });
  return m;
}

/** Internal PageRank (architecture indicator only, NOT a Google ranking signal). */
export function pagerank(run: CrawlRun, iters = 25, d = 0.85): Record<string, number> {
  const urls = Object.keys(run.pages), n = urls.length || 1, pr: Record<string, number> = {};
  for (const u of urls) pr[u] = 1 / n;
  for (let i = 0; i < iters; i++) {
    const nx: Record<string, number> = {}; for (const u of urls) nx[u] = (1 - d) / n;
    for (const u of urls) {
      const out = run.pages[u].links.filter(l => run.pages[l.to] && !l.nofollow).map(l => l.to);
      if (!out.length) { for (const v of urls) nx[v] += d * pr[u] / n; continue; }
      for (const v of out) nx[v] += d * pr[u] / out.length;
    }
    Object.assign(pr, nx);
  }
  return pr;
}

export function auditRun(run: CrawlRun) {
  const pages = Object.values(run.pages);
  const html = pages.filter(p => /html/i.test(p.ctype) && p.status >= 200 && p.status < 300);
  const issues: Issue[] = [];
  const add = (code: string, title: string, severity: Severity, category: string, urls: string[], evidence: string, action: string, effort: Issue["effort"] = "low", risk: Issue["risk"] = "low") => {
    if (urls.length) issues.push({ code, title, severity, category, urls: urls.slice(0, 200), evidence: evidence.replace("{n}", String(urls.length)), action, effort, risk });
  };
  const inl = inlinks(run);
  const idx = pages.map(p => indexability(p, run));
  const idxMap = Object.fromEntries(idx.map(i => [i.url, i]));

  add("http_5xx", "Server errors (5xx)", "critical", "http", pages.filter(p => p.status >= 500).map(p => p.url), "{n} URLs returned 5xx during crawl", "Fix server/application error; re-crawl to confirm.", "medium", "low");
  add("http_4xx", "Client errors (4xx)", "high", "http", pages.filter(p => p.status >= 400 && p.status < 500).map(p => p.url), "{n} URLs returned 4xx", "Restore the page, redirect (301) to the best equivalent, or remove internal links pointing to it.", "low", "medium");
  add("fetch_error", "Fetch failures", "high", "http", pages.filter(p => p.error && !p.loop && !p.error.startsWith("redirects off-site")).map(p => p.url), "{n} URLs failed: " + [...new Set(pages.filter(p => p.error).map(p => p.error))].slice(0, 3).join("; "), "Check DNS/TLS/timeouts for these URLs.", "medium");
  add("redirect_loop", "Redirect loops", "critical", "redirects", pages.filter(p => p.loop).map(p => p.url), "{n} URLs redirect in a loop", "Break the loop: point each URL to one final 200 destination.", "low", "medium");
  add("redirect_chain", "Redirect chains (2+ hops)", "medium", "redirects", pages.filter(p => p.redirects.length >= 2).map(p => p.url), "{n} URLs need 2+ hops to resolve", "Redirect directly to the final URL and update internal links.", "low", "low");
  const brokenTargets = new Set(pages.filter(p => p.status >= 400 || p.error).map(p => p.url));
  const brokenSources = pages.filter(p => p.links.some(l => brokenTargets.has(l.to))).map(p => p.url);
  add("broken_internal_links", "Pages linking to broken internal URLs", "high", "links", brokenSources, "{n} pages contain links to URLs that returned 4xx/5xx/error", "Update or remove the broken links (see evidence per page in link report).", "low", "low");
  const redirTargets = new Set(pages.filter(p => p.redirects.length).map(p => p.url));
  add("links_to_redirects", "Internal links pointing to redirects", "low", "links", pages.filter(p => p.links.some(l => redirTargets.has(l.to))).map(p => p.url), "{n} pages link to URLs that redirect", "Link directly to the final destination.", "low");

  add("missing_title", "Missing <title>", "high", "metadata", html.filter(p => !p.title).map(p => p.url), "{n} HTML pages have no title", "Write a unique, descriptive title matching page intent.");
  add("title_length", "Title outside ~15–65 chars", "low", "metadata", html.filter(p => p.title && (p.title.length < 15 || p.title.length > 65)).map(p => p.url), "{n} titles are very short or likely truncated in results", "Rewrite to state the topic clearly; length is a heuristic, not a rule.");
  add("missing_meta_description", "Missing meta description", "medium", "metadata", html.filter(p => !p.metaDescription).map(p => p.url), "{n} pages lack a meta description (search engines may generate a snippet)", "Write a specific summary of the page's value (~70–160 chars).");
  const dup = (key: (p: PageRec) => string) => {
    const g: Record<string, string[]> = {}; for (const p of html) { const k = key(p); if (k) (g[k] ||= []).push(p.url); }
    return Object.values(g).filter(v => v.length > 1).flat();
  };
  add("duplicate_title", "Duplicate titles", "medium", "metadata", dup(p => p.title.toLowerCase()), "{n} pages share a title with another page", "Differentiate titles by each page's distinct intent.");
  add("duplicate_meta_description", "Duplicate meta descriptions", "low", "metadata", dup(p => p.metaDescription.toLowerCase()), "{n} pages share a meta description", "Write page-specific descriptions.");
  add("duplicate_content", "Exact duplicate body text", "high", "content", dup(p => (p.words > 30 ? p.hash : "")), "{n} pages have byte-identical main text", "Consolidate (301 or canonical) or differentiate; review before acting.", "medium", "medium");
  add("missing_h1", "Missing H1", "medium", "headings", html.filter(p => !p.h1.length).map(p => p.url), "{n} pages have no H1", "Add one H1 describing the page's main topic.");
  add("multiple_h1", "Multiple H1", "info", "headings", html.filter(p => p.h1.length > 1).map(p => p.url), "{n} pages have several H1s (not an error per se)", "Check heading hierarchy reflects content structure.");
  add("noindex", "Pages with noindex", "info", "indexability", html.filter(p => /noindex|none/.test(p.robotsMeta + p.xRobots)).map(p => p.url), "{n} crawled pages are noindex", "Confirm these should be excluded from search; remove noindex if not.", "low", "medium");
  add("noindex_in_sitemap", "noindex pages listed in sitemap", "high", "indexability", html.filter(p => /noindex/.test(p.robotsMeta + p.xRobots) && run.sitemap.urls.includes(p.url)).map(p => p.url), "{n} sitemap URLs carry noindex (conflicting signals)", "Remove from sitemap or drop noindex.");
  add("canonical_missing", "Missing canonical", "low", "canonical", html.filter(p => !p.canonical).map(p => p.url), "{n} pages declare no canonical", "Add a self-referencing canonical on indexable pages.");
  add("canonical_to_non200", "Canonical points to non-200 URL", "high", "canonical", html.filter(p => p.canonical && run.pages[p.canonical] && (run.pages[p.canonical].status !== 200)).map(p => p.url), "{n} canonicals target redirecting/broken URLs", "Point canonical to the final 200 URL.");
  add("canonical_cross", "Canonicalized to another URL", "info", "canonical", html.filter(p => p.canonical && p.canonical !== p.url && p.canonical !== p.finalUrl).map(p => p.url), "{n} pages defer to another canonical URL", "Verify each is an intended duplicate.");
  add("missing_lang", "Missing <html lang>", "low", "i18n", html.filter(p => !p.lang).map(p => p.url), "{n} pages lack a lang attribute", "Declare the document language (accessibility + i18n).");
  add("missing_viewport", "Missing mobile viewport", "medium", "mobile", html.filter(p => !p.viewport).map(p => p.url), "{n} pages have no meta viewport", "Add <meta name=viewport content='width=device-width, initial-scale=1'>.");
  add("img_missing_alt", "Images without alt", "low", "accessibility", html.filter(p => p.imgNoAlt > 0).map(p => p.url), "{n} pages contain images with no alt attribute", "Add descriptive alt (or alt='' for decorative images).");
  add("hreflang_no_return", "hreflang without return link", "medium", "i18n", html.filter(p => p.hreflang.some(h => run.pages[h.href] && !run.pages[h.href].hreflang.some(b => b.href === p.url))).map(p => p.url), "{n} pages reference alternates that don't link back", "Make hreflang annotations reciprocal.");
  const sitemapSet = new Set(run.sitemap.urls);
  add("indexable_not_in_sitemap", "Indexable pages missing from sitemap", "low", "sitemap", idx.filter(i => i.indexable && !sitemapSet.has(i.url)).map(i => i.url), "{n} indexable pages were found via links but not in any sitemap", "Add them to the XML sitemap.");
  add("sitemap_non200", "Sitemap lists non-200 URLs", "medium", "sitemap", run.sitemap.urls.filter(u => run.pages[u] && run.pages[u].status !== 200), "{n} sitemap URLs don't return 200", "List only final, indexable URLs.");
  if (!run.sitemap.files.some(f => f.kind === "urlset" || f.kind === "index")) add("no_sitemap", "No valid XML sitemap found", "medium", "sitemap", [run.start], "Checked: " + (run.sitemap.files.map(f => `${f.url} (${f.status}, ${f.kind})`).join(", ") || "none"), "Publish /sitemap.xml and reference it in robots.txt.");
  if (!run.robotsTxt.found) add("no_robots", "robots.txt not found", "low", "robots", [run.start], `robots.txt status ${run.robotsTxt.status}`, "Publish a robots.txt (optional, but lets you declare sitemaps).");
  const orphans = run.sitemap.urls.filter(u => run.pages[u] && !(inl[u] || []).some(l => l.from !== u));
  add("orphan_pages", "Orphan pages (in sitemap, no internal inlinks)", "medium", "links", orphans, "{n} sitemap pages receive no internal links from crawled pages", "Link them from relevant hub/pillar pages, or retire them.", "low");
  add("deep_pages", "Deep pages (depth ≥ 4)", "low", "architecture", html.filter(p => p.depth >= 4).map(p => p.url), "{n} pages need 4+ clicks from the start URL", "Surface important pages via hubs/navigation.");
  add("low_text", "Very little text (review usefulness)", "info", "content", html.filter(p => p.words < 80 && !p.forms).map(p => p.url), "{n} pages have < 80 words of body text. Word count is NOT a quality score; this only flags pages to review.", "Check the page satisfies its intent; expand, merge or leave as is.");
  add("weak_anchors", "Non-descriptive internal anchors", "low", "links", pages.filter(p => p.links.some(l => /^(click here|here|aqu[ií]|leer m[aá]s|read more|more|ver m[aá]s|link)$/i.test(l.text))).map(p => p.url), "{n} pages use generic anchors like 'click here'", "Use anchors that describe the destination.");

  issues.sort((a, b) => SEV_W[b.severity] - SEV_W[a.severity] || b.urls.length - a.urls.length);
  const pr = pagerank(run);
  const counts = { pages: pages.length, html: html.length, indexable: idx.filter(i => i.indexable).length, sitemapUrls: run.sitemap.urls.length,
    blocked: run.blocked.length, issues: issues.length, critical: issues.filter(i => i.severity === "critical").reduce((s, i) => s + i.urls.length, 0),
    brokenLinks: brokenSources.length, orphans: orphans.length };
  const healthScore = Math.max(0, Math.round(100 - issues.reduce((s, i) => s + SEV_W[i.severity] * Math.min(i.urls.length, 10) * (i.severity === "info" ? 0 : 0.6), 0) / Math.max(1, html.length) * 10));
  return { runId: run.id, at: new Date().toISOString(), counts, healthScore, healthNote: "Heuristic technical score from crawl evidence; not a ranking or business-impact measure.",
    issues, indexability: idx, pagerank: pr, inlinks: Object.fromEntries(Object.entries(inl).map(([k, v]) => [k, v.length])),
    linkSuggestions: suggestLinks(run, pr, inl) };
}

/** Topic-relevance link suggestions: weakly linked targets ← similar pages that don't link yet. */
export function suggestLinks(run: CrawlRun, pr: Record<string, number>, inl: Record<string, { from: string }[]>, max = 25): LinkSuggestion[] {
  const html = Object.values(run.pages).filter(p => /html/i.test(p.ctype) && p.status === 200 && !/noindex/.test(p.robotsMeta));
  if (html.length < 3) return [];
  const vec = tfidf(html.map(p => [p.title, p.h1.join(" "), p.headings.join(" "), p.sample].join(" ")));
  const idx = new Map(html.map((p, i) => [p.url, i]));
  const median = [...html.map(p => (inl[p.url] || []).length)].sort((a, b) => a - b)[Math.floor(html.length / 2)];
  const targets = html.filter(p => (inl[p.url] || []).length <= Math.max(1, median - 1));
  const out: LinkSuggestion[] = [];
  for (const t of targets) {
    const ti = idx.get(t.url)!;
    const cands = html.filter(s => s.url !== t.url && !s.links.some(l => l.to === t.url) && s.links.length < 150)
      .map(s => ({ s, sim: cosine(vec[idx.get(s.url)!], vec[ti]) })).filter(c => c.sim >= 0.12).sort((a, b) => b.sim - a.sim).slice(0, 2);
    for (const { s, sim } of cands) {
      const shared = tokens(t.title + " " + t.h1.join(" ")).filter(w => s.sample.toLowerCase().includes(w)).slice(0, 4);
      out.push({ from: s.url, to: t.url, anchor: (t.h1[0] || t.title).slice(0, 70), relevance: Math.round(sim * 100) / 100,
        context: shared.length ? `Source text mentions: ${shared.join(", ")}` : "Topical similarity of titles/headings/body",
        why: `Target has ${(inl[t.url] || []).length} internal inlinks (median ${median}); source is topically similar (cosine ${sim.toFixed(2)}) and does not link to it yet.`,
        impact: "Improves discoverability and internal context of an under-linked page (hypothesis; measure via crawl depth/inlinks and GSC impressions).",
        risk: s.links.length > 100 ? "medium: source already has many links" : "low" });
    }
  }
  return out.sort((a, b) => b.relevance - a.relevance).slice(0, max);
}
