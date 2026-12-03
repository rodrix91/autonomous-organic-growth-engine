// Executive reports. Every number comes from stored observations; coverage and limitations are stated.
import type { Store } from "../lib/store";
import { repo } from "../lib/repo";
import { level } from "../lib/guardian";
import { esc, uid } from "./text";

export async function buildReport(s: Store, kind: "daily" | "weekly" | "monthly", origin: string) {
  const r = repo(s);
  const [cfg, work] = await Promise.all([r.cfg(), r.work()]);
  const days = kind === "daily" ? 1 : kind === "weekly" ? 7 : 30;
  const end = new Date(), start = new Date(end.getTime() - days * 864e5);
  const tel: Record<string, Record<string, number>> = {};
  const usage = s.total();
  for (let i = 0; i < Math.min(days, 7); i++) { // shortcut: telemetry read for last ≤7 days to cap KV reads; monthly report says so
    const d = new Date(end.getTime() - i * 864e5).toISOString().slice(0, 10);
    const t = await s.get<{ events: Record<string, Record<string, number>> }>(`tel:${d}`, { events: {} });
    for (const [site, ev] of Object.entries(t.events || {})) for (const [k, v] of Object.entries(ev)) (tel[site] ||= {})[k] = (tel[site][k] || 0) + v;
  }
  const months = [...new Set([start.toISOString().slice(0, 7), end.toISOString().slice(0, 7)])];
  const leads = (await Promise.all(months.map(m => r.leads(m)))).flat().filter(l => String(l.at) >= start.toISOString());
  const sites = [];
  for (const site of cfg.sites) {
    const [audit, intel, gsc, hist] = await Promise.all([r.audit(site.id), r.intel(site.id), r.gsc(site.id), r.history(site.id)]);
    const prevH = hist.length > 1 ? hist[hist.length - 2] : null;
    const gscTot = gsc?.status === "ok" ? gsc.current.rows.reduce((a, x) => ({ clicks: a.clicks + x.clicks, impressions: a.impressions + x.impressions }), { clicks: 0, impressions: 0 }) : null;
    sites.push({ id: site.id, url: site.url, health: audit?.healthScore ?? null, healthPrev: prevH?.health ?? null, counts: audit?.counts ?? null,
      topIssues: (audit?.issues || []).slice(0, 5).map(i => ({ title: i.title, severity: i.severity, urls: i.urls.length, action: i.action })),
      topOpportunities: (intel?.opportunities || []).filter(o => o.status === "open").slice(0, 7).map(o => ({ topic: o.topic, type: o.type, score: o.score, confidence: o.confidence, priority: o.priority, action: o.action })),
      clusters: (intel?.clusters || []).length,
      search: gscTot ? { ...gscTot, period: `${gsc!.current.start}..${gsc!.current.end}`, note: "Search Console sample of top rows (query×page)." } : { note: gsc ? `Search Console ${gsc.status}: ${gsc.error || ""}` : "Search Console not connected: no search metrics available." },
      events: tel[site.id] || {} });
  }
  const jobs = await s.get<{ jobs: Record<string, { key: string; lastStatus?: string; lastNote?: string; failures: number }> }>("jobs", { jobs: {} });
  const rep = { id: uid(), kind, at: end.toISOString(), period: `${start.toISOString().slice(0, 10)}..${end.toISOString().slice(0, 10)}`,
    northStar: { metric: cfg.settings.northStar, qualifiedLeads: leads.filter(l => l.qualified).length, leads: leads.length, note: "Leads are voluntary form submissions on authorized hub pages; 'qualified' is set manually." },
    sites, hubEvents: tel["hub"] || {}, published: work.assets.filter(a => a.status === "published").length,
    publishedInPeriod: work.assets.filter(a => a.status === "published" && a.updated >= start.toISOString()).map(a => a.title),
    experiments: work.experiments.map(e => ({ name: e.name, status: e.status, decision: e.decision || null })),
    agents: Object.values(jobs.jobs).map(j => ({ job: j.key, status: j.lastStatus || "never", note: j.lastNote || "", failures: j.failures })),
    budget: { level: level(usage), usageToday: usage, extraCostUSD: 0 },
    limitations: ["Telemetry is aggregated per Cloudflare location and flushed every 30 min; the most recent events may be missing.",
      kind === "monthly" ? "Event totals cover the last 7 days only (read-budget cap)." : "",
      "No rankings, traffic or conversions are estimated: missing sources are reported as unavailable.",
      "Indexation status is 'unknown' unless Search Console URL Inspection data is available."].filter(Boolean),
    next: sites.flatMap(si => si.topOpportunities.slice(0, 2).map(o => `${si.url}: ${o.action}`)).slice(0, 8) };
  await s.put(`report:${rep.id}`, rep, 2, { expirationTtl: 400 * 86400 });
  const w = await r.work(); w.reports = [{ id: rep.id, kind, at: rep.at, period: rep.period }, ...w.reports].slice(0, 100); await r.saveWork(w, 2);
  return rep;
}

export function reportHtml(rep: Awaited<ReturnType<typeof buildReport>>) {
  const t = (rows: unknown[][], head: string[]) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Informe ${esc(rep.kind)} ${esc(rep.period)}</title><style>body{font:15px system-ui;max-width:960px;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse;width:100%;margin:.5rem 0 1.5rem}td,th{border:1px solid #ccc;padding:.3rem .5rem;text-align:left;vertical-align:top}</style>
<h1>Informe ${esc(rep.kind)}: ${esc(rep.period)}</h1><p>Generado ${esc(rep.at)}. North Star: <b>${esc(rep.northStar.metric)}</b>: ${rep.northStar.qualifiedLeads} cualificados / ${rep.northStar.leads} leads. ${esc(rep.northStar.note)}</p>
${rep.sites.map(s => `<h2>${esc(s.url)}</h2><p>Salud técnica: ${s.health ?? "sin auditoría"}${s.healthPrev != null ? ` (anterior ${s.healthPrev})` : ""}. Búsqueda: ${esc(JSON.stringify(s.search))}</p>
<h3>Problemas principales</h3>${t(s.topIssues.map(i => [i.severity, i.title, i.urls, i.action]), ["Severidad", "Problema", "URLs", "Acción"])}
<h3>Oportunidades</h3>${t(s.topOpportunities.map(o => [o.priority, o.score, o.confidence, o.topic, o.action]), ["Prioridad", "Score", "Confianza", "Tema", "Acción"])}
<h3>Eventos</h3>${t(Object.entries(s.events), ["Evento", "Total"])}`).join("")}
<h2>Agentes</h2>${t(rep.agents.map(a => [a.job, a.status, a.failures, a.note]), ["Job", "Estado", "Fallos", "Nota"])}
<h2>Presupuesto</h2><p>Nivel ${esc(rep.budget.level.level)} (${rep.budget.level.pct}% de ${esc(rep.budget.level.metric)}). Coste adicional: USD 0,00.</p>
<h2>Siguientes acciones</h2><ul>${rep.next.map(n => `<li>${esc(n)}</li>`).join("")}</ul><h2>Limitaciones</h2><ul>${rep.limitations.map(n => `<li>${esc(n)}</li>`).join("")}</ul></html>`;
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => { let s = typeof v === "object" ? JSON.stringify(v) : String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // CSV formula-injection guard
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map(r => cols.map(c => cell(r[c])).join(","))].join("\n");
}
