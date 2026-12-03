// Google Search Console: OAuth (webmasters.readonly), incremental Search Analytics sync, quick-win analysis.
import type { Store } from "../lib/store";

export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export type Row = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
export type GscData = {
  property: string; syncedAt: string; status: "ok" | "revoked" | "error" | "never"; error?: string;
  current: { start: string; end: string; rows: Row[] }; previous: { start: string; end: string; rows: Row[] };
  note: string;
};

export function authUrl(clientId: string, redirect: string, state: string) {
  const p = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", scope: GSC_SCOPE, access_type: "offline", prompt: "consent", state });
  return "https://accounts.google.com/o/oauth2/v2/auth?" + p;
}
export async function exchangeCode(s: Store, code: string, clientId: string, secret: string, redirect: string) {
  const r = await s.fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }) });
  const j = await r.json() as { refresh_token?: string; error?: string };
  if (!j.refresh_token) throw new Error("oauth: no refresh_token (" + (j.error || r.status) + ")");
  return j.refresh_token;
}
export class RevokedError extends Error {}
export async function accessToken(s: Store, refresh: string, clientId: string, secret: string) {
  const r = await s.fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refresh, client_id: clientId, client_secret: secret, grant_type: "refresh_token" }) });
  const j = await r.json() as { access_token?: string; error?: string };
  if (j.error === "invalid_grant") throw new RevokedError("Search Console authorization was revoked or expired; reconnect.");
  if (!j.access_token) throw new Error("oauth refresh failed: " + (j.error || r.status));
  return j.access_token;
}
export async function listSites(s: Store, token: string) {
  const r = await s.fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { authorization: "Bearer " + token } });
  if (!r.ok) throw new Error("sites.list " + r.status);
  return ((await r.json()) as { siteEntry?: { siteUrl: string; permissionLevel: string }[] }).siteEntry || [];
}

/** Paginated query (rowLimit 25000 max per call). Stops on budget: maxPages calls. */
export async function query(s: Store, token: string, property: string, start: string, end: string, dims: string[], maxPages = 2): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 0; page < maxPages; page++) {
    const r = await s.fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ startDate: start, endDate: end, dimensions: dims, rowLimit: 5000, startRow: page * 5000, dataState: "final" }) });
    if (r.status === 429) throw new Error("gsc quota exceeded (429); will retry later");
    if (!r.ok) throw new Error("searchAnalytics " + r.status + " " + (await r.text()).slice(0, 200));
    const j = (await r.json()) as { rows?: Row[] };
    rows.push(...(j.rows || []));
    if (!j.rows || j.rows.length < 5000) break;
  }
  return rows;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Two equivalent 28-day windows ending 3 days ago (final data lag). */
export function windows(now = new Date()) {
  const end = new Date(now.getTime() - 3 * 864e5), start = new Date(end.getTime() - 27 * 864e5);
  const pEnd = new Date(start.getTime() - 864e5), pStart = new Date(pEnd.getTime() - 27 * 864e5);
  return { cur: [iso(start), iso(end)], prev: [iso(pStart), iso(pEnd)] };
}

// Heuristic organic CTR by position, used only to flag "below expected" for review. Not a Google figure.
const EXPECTED_CTR = [0, 0.28, 0.16, 0.11, 0.08, 0.06, 0.045, 0.035, 0.03, 0.025, 0.02];
export const expectedCtr = (pos: number) => EXPECTED_CTR[Math.min(10, Math.max(1, Math.round(pos)))] ?? 0.01;

export type QuickWin = { kind: string; query?: string; page?: string; evidence: string; hypothesis: string; action: string; metric: string; success: string; impressions: number; confidence: number };

export function quickWins(d: GscData, brandTerms: string[] = []): QuickWin[] {
  const out: QuickWin[] = [];
  const isBrand = (q: string) => brandTerms.some(b => b && q.toLowerCase().includes(b.toLowerCase()));
  const prevMap = new Map(d.previous.rows.map(r => [r.keys.join("|"), r]));
  const conf = (imp: number) => Math.min(0.9, Math.round((0.3 + Math.log10(Math.max(1, imp)) / 6) * 100) / 100);
  for (const r of d.current.rows) {
    const [q, page] = r.keys; if (!q || !page) continue;
    const exp = expectedCtr(r.position);
    if (r.impressions >= 100 && r.position <= 10 && r.ctr < exp * 0.5 && !isBrand(q))
      out.push({ kind: "low_ctr", query: q, page, impressions: r.impressions, confidence: conf(r.impressions),
        evidence: `${r.impressions} impressions, CTR ${(r.ctr * 100).toFixed(1)}% at avg position ${r.position.toFixed(1)} (heuristic expectation ~${(exp * 100).toFixed(0)}%) — ${d.current.start}..${d.current.end}`,
        hypothesis: "Title/snippet may not match the query intent.", action: "Rewrite title and meta description to answer this query explicitly; verify the page content matches.",
        metric: "CTR for this query/page (same 28-day window length)", success: "CTR increases at a comparable average position" });
    if (r.impressions >= 50 && r.position > 4 && r.position <= 20)
      out.push({ kind: "striking_distance", query: q, page, impressions: r.impressions, confidence: conf(r.impressions) * 0.8,
        evidence: `avg position ${r.position.toFixed(1)} with ${r.impressions} impressions`,
        hypothesis: "Page is relevant but may under-serve the query; improving depth/internal links could help.", action: "Expand the section answering this query, add internal links from related pages using descriptive anchors.",
        metric: "Avg position + clicks for query/page", success: "Clicks increase over two comparable windows" });
    const p = prevMap.get(r.keys.join("|"));
    if (p && p.clicks >= 10 && r.clicks < p.clicks * 0.6)
      out.push({ kind: "click_drop", query: q, page, impressions: r.impressions, confidence: conf(p.impressions),
        evidence: `clicks ${p.clicks} → ${r.clicks} (${d.previous.start}..${d.previous.end} vs ${d.current.start}..${d.current.end}); position ${p.position.toFixed(1)} → ${r.position.toFixed(1)}`,
        hypothesis: "Content decay, SERP change, seasonality or competitor movement (check seasonality before acting).", action: "Review freshness/accuracy of the page and compare SERP intent; refresh if content is outdated.",
        metric: "Clicks query/page", success: "Clicks recover vs previous window" });
  }
  return out.sort((a, b) => b.impressions * b.confidence - a.impressions * a.confidence).slice(0, 100);
}

/** Queries where ≥2 pages earn impressions: candidate cannibalization, to be confirmed by intent review. */
export function cannibalization(d: GscData) {
  const by: Record<string, Row[]> = {};
  for (const r of d.current.rows) if (r.keys[0] && r.keys[1]) (by[r.keys[0]] ||= []).push(r);
  return Object.entries(by).filter(([, rs]) => rs.length >= 2 && rs.reduce((s, r) => s + r.impressions, 0) >= 50)
    .map(([q, rs]) => {
      rs.sort((a, b) => b.impressions - a.impressions);
      const share = rs[1].impressions / (rs[0].impressions + rs[1].impressions);
      return { query: q, pages: rs.map(r => ({ page: r.keys[1], impressions: r.impressions, clicks: r.clicks, position: Math.round(r.position * 10) / 10 })), split: Math.round(share * 100) / 100,
        verdict: share > 0.3 ? "possible conflict: review intent; differentiate, consolidate or link" : "secondary page minor: likely complementary",
        source: "gsc" };
    }).sort((a, b) => b.split - a.split).slice(0, 50);
}
