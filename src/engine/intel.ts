// Organic intelligence: intent classification, keyword grouping, content gaps, clusters, opportunities + explainable scoring.
import type { CrawlRun } from "./crawler";
import type { GscData, QuickWin } from "./gsc";
import type { Issue } from "./audit";
import { cosine, jaccard, shingles, tf, tfidf, tokens, uid } from "./text";

export type Profile = {
  id: string; workspaceId: string; name: string; website: string; industry: string; description: string;
  products: string[]; services: string[]; valueProp: string; advantages: string[]; problems: string[]; markets: string[]; countries: string[];
  languages: string[]; icp: string; segments: string[]; competitors: string[]; avgTicket?: string; salesCycle?: string; conversionChannels: string[];
  goals: string[]; tone: string; brandTerms: string[]; restrictions: string[]; faqs: string[]; updated: string;
};

// ---- Search intent (rule-based, ES/EN). Returns intent + recommended format.
const INTENT_RULES: [RegExp, string, string][] = [
  [/\b(precio|precios|cost[oe]s?|cotiza|comprar|contratar|presupuesto|price|pricing|buy|quote|hire)\b/, "transactional", "Página de servicio / producto"],
  [/\b(vs|versus|comparativa|comparar|mejor(es)?|alternativas?|best|compare|alternatives?|top)\b/, "comparative", "Comparativa"],
  [/\b(calcul|simulador|estim|calculator|simulator|estimate)\w*/, "commercial", "Calculadora / simulador"],
  [/\b(plantilla|template|checklist|lista de verificaci[oó]n|ejemplo|example|formato)\b/, "commercial", "Plantilla / checklist"],
  [/\b(cerca|near|en [a-z]+$|local)\b/, "local", "Página local justificada"],
  [/\b(error|falla|problema|no funciona|por qu[eé] mi|fix|troubleshoot|not working|diagn[oó]stico)\b/, "diagnostic", "Guía de diagnóstico"],
  [/\b(login|iniciar sesi[oó]n|contacto|telefono|contact|sign in)\b/, "navigational", "Página de contacto / acceso"],
  [/\b(c[oó]mo|qu[eé] es|que es|gu[ií]a|tutorial|how|what is|guide|why|cu[aá]ndo|when|pasos|steps)\b/, "informational", "Guía"],
  [/\b(curso|aprender|learn|course|clase)\b/, "educational", "Recurso educativo"],
  [/\b(garant[ií]a|devoluci[oó]n|soporte|support|warranty|return)\b/, "post-sale", "FAQ / documentación"],
];
export function classifyIntent(q: string, brandTerms: string[] = []) {
  const s = q.toLowerCase();
  if (brandTerms.some(b => b && s.includes(b.toLowerCase()))) return { intent: "navigational", format: "Página de marca / inicio", brand: true, rule: "brand term" };
  for (const [re, intent, format] of INTENT_RULES) if (re.test(s)) return { intent, format, brand: false, rule: re.source };
  return { intent: s.split(" ").length >= 4 ? "informational" : "commercial", format: "Guía / página de servicio (validar)", brand: false, rule: "default by length" };
}

// ---- Keyword intelligence over observed GSC queries: normalize, group, map to pages.
export function keywordGroups(d: GscData | null, brandTerms: string[]) {
  if (!d) return [];
  const agg = new Map<string, { q: string; clicks: number; impressions: number; pos: number; pages: Set<string> }>();
  for (const r of d.current.rows) {
    const q = r.keys[0]; if (!q) continue;
    const a = agg.get(q) || { q, clicks: 0, impressions: 0, pos: 0, pages: new Set<string>() };
    a.pos = (a.pos * a.impressions + r.position * r.impressions) / Math.max(1, a.impressions + r.impressions);
    a.clicks += r.clicks; a.impressions += r.impressions; if (r.keys[1]) a.pages.add(r.keys[1]); agg.set(q, a);
  }
  const qs = [...agg.values()].sort((a, b) => b.impressions - a.impressions).slice(0, 400);
  const groups: { head: string; queries: typeof qs; vec: Map<string, number> }[] = [];
  for (const q of qs) {
    const v = tf(q.q);
    const g = groups.find(g => cosine(g.vec, v) >= 0.5);
    if (g) g.queries.push(q); else groups.push({ head: q.q, queries: [q], vec: v });
  }
  return groups.map(g => {
    const it = classifyIntent(g.head, brandTerms);
    return { head: g.head, intent: it.intent, format: it.format, brand: it.brand, queries: g.queries.length,
      impressions: g.queries.reduce((s, q) => s + q.impressions, 0), clicks: g.queries.reduce((s, q) => s + q.clicks, 0),
      questions: g.queries.filter(q => /^(c[oó]mo|qu[eé]|por qu[eé]|cu[aá]l|cu[aá]nto|how|what|why|which|can|does)\b/i.test(q.q)).map(q => q.q).slice(0, 5),
      pages: [...new Set(g.queries.flatMap(q => [...q.pages]))].slice(0, 5), sample: g.queries.slice(0, 6).map(q => q.q), source: "gsc (observed)" };
  });
}

// ---- Scoring (Section 15). Weights are versioned settings; every dimension carries its reason.
export const DEFAULT_WEIGHTS = { offerFit: 25, demand: 15, usefulness: 15, commercialIntent: 10, conversion: 10, organicOpportunity: 10, authority: 5, ease: 5, efficiency: 5 };
export type Weights = typeof DEFAULT_WEIGHTS;
export type Dim = { value: number; reason: string };
export type Opportunity = {
  id: string; siteId: string; type: string; topic: string; need: string; audience: string; intent: string; format: string; commercialLink: string;
  evidence: string[]; competition: string; resources: string; risk: "low" | "medium" | "high"; dims: Record<keyof Weights, Dim>;
  score: number; confidence: number; scores: Record<string, number>; priority: string; status: "open" | "accepted" | "done" | "dismissed";
  action: string; metric: string; success: string; created: string; dataKinds: string[];
};
export function score(dims: Record<keyof Weights, Dim>, w: Weights) {
  const tot = Object.values(w).reduce((a, b) => a + b, 0);
  return Math.round((Object.keys(w) as (keyof Weights)[]).reduce((s, k) => s + (dims[k]?.value ?? 0) * w[k], 0) / tot);
}
const prio = (score: number, conf: number, type: string) =>
  type === "technical-critical" ? "critical" : score >= 70 && conf >= 0.6 ? "very-high" : score >= 55 ? "high" : conf < 0.4 ? "experimental" : "pending";

function matchOffer(p: Profile, text: string) {
  const offer = [...p.services, ...p.products, ...p.problems];
  let best = { item: "", sim: 0 };
  const v = tf(text);
  for (const o of offer) { const sim = cosine(tf(o), v); if (sim > best.sim) best = { item: o, sim }; }
  return best;
}

export function buildOpportunities(siteId: string, p: Profile, run: CrawlRun | null, issues: Issue[], gsc: GscData | null, wins: QuickWin[], w: Weights): Opportunity[] {
  const out: Opportunity[] = [];
  const now = new Date().toISOString();
  const mk = (o: Omit<Opportunity, "id" | "siteId" | "score" | "priority" | "status" | "created" | "scores">) => {
    const sc = score(o.dims, w);
    const scores = { evidenceConfidence: Math.round(o.confidence * 100), technicalImpact: o.type.startsWith("technical") ? o.dims.organicOpportunity.value : 0,
      commercialRelevance: Math.round((o.dims.offerFit.value + o.dims.commercialIntent.value) / 2), contentQuality: o.type === "content-gap" ? 0 : o.dims.usefulness.value,
      conversionOpportunity: o.dims.conversion.value, implementationEffort: 100 - o.dims.ease.value, resourceEfficiency: o.dims.efficiency.value };
    out.push({ ...o, id: uid(), siteId, score: sc, scores, priority: prio(sc, o.confidence, o.type), status: "open", created: now });
  };
  const pagesText = run ? Object.values(run.pages).filter(x => x.status === 200 && /html/.test(x.ctype)) : [];

  // 1) Technical blockers first (Section 39: fix discovery before producing content).
  for (const i of issues.filter(i => ["critical", "high"].includes(i.severity)).slice(0, 8)) {
    const crit = i.severity === "critical";
    mk({ type: crit ? "technical-critical" : "technical", topic: i.title, need: "Search engines and users must reach and understand pages", audience: "All visitors / crawlers",
      intent: "n/a", format: "Technical fix", commercialLink: "Affects every page incl. commercial ones", evidence: [i.evidence, ...i.urls.slice(0, 5)], competition: "n/a",
      resources: `effort ${i.effort}`, risk: i.risk, confidence: 0.9, dataKinds: ["observed: crawl"],
      dims: { offerFit: { value: 60, reason: "Site-wide technical health supports all offers" }, demand: { value: 50, reason: "No query data; impact via discoverability" },
        usefulness: { value: 70, reason: "Removes user-facing errors" }, commercialIntent: { value: 40, reason: "Indirect" }, conversion: { value: 40, reason: "Indirect" },
        organicOpportunity: { value: crit ? 95 : 75, reason: `${i.severity} severity, ${i.urls.length} URLs` }, authority: { value: 30, reason: "Indirect" },
        ease: { value: i.effort === "low" ? 80 : i.effort === "medium" ? 55 : 30, reason: `effort ${i.effort}` }, efficiency: { value: 80, reason: "No content production needed" } },
      action: i.action, metric: "Issue URL count on next crawl", success: "Issue resolved (0 URLs) on re-crawl" });
  }
  // 2) Search Console quick wins (observed data).
  for (const q of wins.slice(0, 15)) {
    const m = matchOffer(p, q.query || "");
    const it = classifyIntent(q.query || "", p.brandTerms);
    mk({ type: "quick-win:" + q.kind, topic: q.query || q.page || "", need: q.hypothesis, audience: p.icp || "(define ICP in profile)", intent: it.intent, format: "Optimize existing page",
      commercialLink: m.sim > 0.15 ? `Related to offer: ${m.item}` : "No clear offer match (review)", evidence: [q.evidence, "page: " + q.page], competition: "not measured (no SERP scraping)",
      resources: "1 page edit", risk: "low", confidence: q.confidence, dataKinds: ["observed: search console"],
      dims: { offerFit: { value: Math.round(Math.min(1, m.sim * 2.5) * 100), reason: m.item ? `cosine ${m.sim.toFixed(2)} with "${m.item}"` : "no offer match" },
        demand: { value: Math.min(100, Math.round(Math.log10(q.impressions + 1) * 30)), reason: `${q.impressions} observed impressions` },
        usefulness: { value: 60, reason: "Existing page already relevant per GSC" }, commercialIntent: { value: ["transactional", "commercial", "comparative"].includes(it.intent) ? 80 : 40, reason: `intent ${it.intent} (${it.rule})` },
        conversion: { value: ["transactional", "commercial"].includes(it.intent) ? 70 : 35, reason: "derived from intent" }, organicOpportunity: { value: q.kind === "low_ctr" ? 85 : 70, reason: q.kind },
        authority: { value: 40, reason: "Strengthens existing ranking page" }, ease: { value: 85, reason: "Edit metadata/section" }, efficiency: { value: 90, reason: "Reuses existing asset" } },
      action: q.action, metric: q.metric, success: q.success });
  }
  // 3) Content gaps: offer items without a page that covers them (title/H1/sample similarity).
  const docs = pagesText.map(x => [x.title, x.h1.join(" "), x.headings.join(" "), x.sample.slice(0, 400)].join(" "));
  const vecs = docs.map(tf);
  const gscQueries = gsc ? gsc.current.rows.map(r => r.keys[0]) : [];
  for (const item of [...p.services, ...p.products]) {
    const v = tf(item);
    const best = vecs.reduce((b, pv, i) => { const s = cosine(v, pv); return s > b.s ? { s, i } : b; }, { s: 0, i: -1 });
    const related = gscQueries.filter(q => cosine(tf(q), v) >= 0.4);
    if (best.s >= 0.35) continue;
    const conf = related.length ? 0.7 : 0.45;
    mk({ type: "content-gap", topic: item, need: `Visitors searching for "${item}" find no dedicated page`, audience: p.icp || "(define ICP)", intent: "transactional", format: "Página de servicio / producto",
      commercialLink: `Core offer: ${item}`, evidence: [`Closest crawled page similarity ${best.s.toFixed(2)}${best.i >= 0 ? " (" + pagesText[best.i].url + ")" : ""}`, related.length ? `${related.length} observed GSC queries match: ${related.slice(0, 3).join(", ")}` : "No GSC query evidence yet (unknown demand)"],
      competition: "not measured", resources: "1 new page + brief", risk: "low", confidence: conf, dataKinds: related.length ? ["observed: crawl", "observed: search console"] : ["observed: crawl", "hypothesis: profile offer"],
      dims: { offerFit: { value: 95, reason: "Listed as a service/product in the business profile" }, demand: { value: related.length ? 70 : 30, reason: related.length ? "observed queries" : "unknown (not invented)" },
        usefulness: { value: 75, reason: "Answers a direct buyer need" }, commercialIntent: { value: 85, reason: "Service page intent" }, conversion: { value: 75, reason: "Direct CTA possible" },
        organicOpportunity: { value: 60, reason: "No competing internal page" }, authority: { value: 50, reason: "Adds an entity page to the cluster" }, ease: { value: 55, reason: "Needs original content" }, efficiency: { value: 60, reason: "One page" } },
      action: `Create a dedicated page for "${item}" from a content brief.`, metric: "Impressions/clicks for the new URL; leads from it", success: "Indexed and receiving impressions within 2 months; leads attributed" });
  }
  // 4) Unanswered FAQs / problems from the profile.
  for (const f of [...p.faqs, ...p.problems].slice(0, 12)) {
    const v = tf(f);
    if (vecs.some(pv => cosine(v, pv) >= 0.3)) continue;
    const it = classifyIntent(f, p.brandTerms);
    mk({ type: "content-gap:question", topic: f, need: "Question/problem from the business profile without an answer on site", audience: p.icp || "(define ICP)", intent: it.intent, format: it.format,
      commercialLink: "Problem the business solves", evidence: ["Declared in business profile", "No crawled page with similarity ≥ 0.30"], competition: "not measured", resources: "brief + 1 asset",
      risk: "low", confidence: 0.4, dataKinds: ["hypothesis: profile"],
      dims: { offerFit: { value: 75, reason: "Problem stated by the business" }, demand: { value: 25, reason: "unknown, no observed data" }, usefulness: { value: 80, reason: "Direct answer to customer question" },
        commercialIntent: { value: it.intent === "informational" ? 35 : 60, reason: `intent ${it.intent}` }, conversion: { value: 45, reason: "Contextual CTA" }, organicOpportunity: { value: 50, reason: "Uncovered topic" },
        authority: { value: 65, reason: "Builds topical coverage" }, ease: { value: 65, reason: "Single guide/FAQ" }, efficiency: { value: 65, reason: "Moderate" } },
      action: "Generate a brief; publish only with an authorized, original answer.", metric: "Impressions for the new asset", success: "Asset receives impressions and engaged visits" });
  }
  return out.sort((a, b) => (a.priority === "critical" ? -1 : 0) - (b.priority === "critical" ? -1 : 0) || b.score - a.score);
}

// ---- Topic clusters: seeds = offer items; members = crawled pages + opportunities by similarity.
export function buildClusters(p: Profile, run: CrawlRun | null, opps: Opportunity[], inlinks: Record<string, number>) {
  const pages = run ? Object.values(run.pages).filter(x => x.status === 200 && /html/.test(x.ctype)) : [];
  const seeds = [...new Set([...p.services, ...p.products])].slice(0, 12);
  return seeds.map(seed => {
    const v = tf(seed + " " + seed);
    const members = pages.map(x => ({ url: x.url, title: x.title, sim: cosine(v, tf([x.title, x.h1.join(" "), x.headings.join(" "), x.sample.slice(0, 500)].join(" "))) }))
      .filter(m => m.sim >= 0.15).sort((a, b) => b.sim - a.sim).slice(0, 15);
    const pillar = members[0];
    const memberSet = new Set(members.map(m => m.url));
    let intra = 0; for (const m of members) intra += (run?.pages[m.url]?.links || []).filter(l => memberSet.has(l.to)).length;
    const possible = members.length * (members.length - 1);
    const gaps = opps.filter(o => o.type.startsWith("content-gap") && cosine(tf(o.topic), v) >= 0.2).map(o => o.topic);
    return { id: uid(), seed, objective: `Win qualified demand for "${seed}"`, audience: p.icp, pillar: pillar?.url || null,
      members: members.map(m => ({ ...m, sim: Math.round(m.sim * 100) / 100, inlinks: inlinks[m.url] || 0 })), gaps,
      connectivity: possible ? Math.round((intra / possible) * 100) / 100 : 0,
      linkPlan: pillar ? members.slice(1).filter(m => !(run?.pages[m.url]?.links || []).some(l => l.to === pillar.url)).map(m => `${m.url} → pillar ${pillar.url}`) : ["Create a pillar page first"],
      quality: ["Original, verifiable content", "Each page answers a distinct intent", "Pillar links to all members and back"],
      metrics: ["Cluster impressions/clicks (GSC)", "Leads from cluster pages", "Intra-cluster connectivity"],
      note: "Connectivity/centrality are internal architecture indicators, not official ranking factors." };
  });
}

/** Near-duplicate/overlapping pages from crawl (no GSC needed): title+H1 similarity and body shingles. */
export function contentCannibalization(run: CrawlRun | null) {
  if (!run) return [];
  const pages = Object.values(run.pages).filter(x => x.status === 200 && /html/.test(x.ctype) && x.words > 50 && !/noindex/.test(x.robotsMeta));
  const vec = tfidf(pages.map(x => x.title + " " + x.h1.join(" ")));
  const sh = pages.map(x => shingles(x.sample));
  const out = [];
  for (let i = 0; i < pages.length; i++) for (let j = i + 1; j < pages.length; j++) {
    const t = cosine(vec[i], vec[j]); if (t < 0.6) continue;
    const b = jaccard(sh[i], sh[j]);
    out.push({ a: pages[i].url, b: pages[j].url, titleSimilarity: Math.round(t * 100) / 100, bodyOverlap: Math.round(b * 100) / 100,
      verdict: b > 0.5 ? "high overlap: consider consolidating (requires approval)" : "similar targeting: differentiate intent or interlink", source: "crawl" });
    if (out.length >= 50) return out;
  }
  return out;
}

/** Lead magnet ideas only from declared problems with calculable/checklist nature; always flagged as hypotheses. */
export function leadMagnetIdeas(p: Profile) {
  return p.problems.map(pr => {
    const s = pr.toLowerCase();
    const tool = /cost|costo|precio|ahorro|roi|tiempo|presupuesto|cu[aá]nto/.test(s) ? "Calculadora" : /cumpl|requisit|norma|auditor|riesgo|seguridad|checklist/.test(s) ? "Checklist / diagnóstico" : /plan|estrategia|proceso/.test(s) ? "Plantilla" : "Evaluación guiada";
    return { need: pr, audience: p.icp, tool, relatedOffer: matchOffer(p, pr).item || "(review)", intent: "commercial", evidence: "Declared problem in business profile (no observed demand yet)",
      publishing: "Free access, optional email to receive results (separate marketing consent)", potential: "unknown until measured", resources: "1 interactive page", status: "hypothesis",
      factoryBrief: { kind: tool, title: `${tool}: ${pr}`, inputs: "define with business", outputs: "result + next step CTA" } };
  });
}
export { tokens };
