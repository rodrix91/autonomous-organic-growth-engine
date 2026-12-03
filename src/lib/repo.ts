// Typed access to KV documents. Key layout documented in ARCHITECTURE.md.
import type { Store } from "./store";
import type { User } from "./auth";
import type { Profile, Weights, Opportunity } from "../engine/intel";
import { DEFAULT_WEIGHTS } from "../engine/intel";
import type { HubConfig, HubIndex } from "../engine/publish";
import type { Asset, Brief } from "../engine/content";
import type { CrawlRun } from "../engine/crawler";
import type { GscData } from "../engine/gsc";
import type { Priority } from "./guardian";

export type Site = { id: string; workspaceId: string; profileId: string; url: string; host: string; mode: "existing" | "new";
  authorization: { by: string; at: string; statement: string }; verification: { token: string; ok: boolean; at?: string; method?: string };
  crawl: { maxPages: number; maxDepth: number; batch: number }; gsc: { property?: string; connected: boolean; lastSync?: string; status?: string };
  markets: string[]; languages: string[]; created: string; autonomous: boolean };
export type Settings = { weights: Weights; weightsHistory: { v: number; at: string; by: string; weights: Weights; note: string }[]; hub: HubConfig;
  northStar: string; retentionDays: number; publishRequiresApproval: boolean };
export type Cfg = { version: number; users: User[]; workspaces: { id: string; name: string }[]; profiles: Profile[]; sites: Site[]; settings: Settings };
export type Experiment = { id: string; siteId: string; name: string; kind: "ui" | "seo"; target: string; hypothesis: string; baseline: string; primaryMetric: string;
  secondary: string[]; success: string; durationDays: number; stopConditions: string; limitations: string; status: "draft" | "running" | "stopped" | "concluded";
  started?: string; result?: unknown; decision?: string; variants: string[] };
export type Work = { briefs: Brief[]; assets: { id: string; slug: string; title: string; status: string; siteId: string; updated: string }[];
  experiments: Experiment[]; reports: { id: string; kind: string; at: string; period: string }[]; tasks: { id: string; siteId: string; title: string; source: string; status: string; created: string }[] };
export type Intel = { at: string; opportunities: Opportunity[]; clusters: unknown[]; cannibalization: unknown[]; keywordGroups: unknown[]; quickWins: unknown[]; leadMagnets: unknown[]; refresh: unknown[] };
export type Change = { id: string; at: string; actor: string; agent: string; action: string; target: string; risk: "low" | "medium" | "high"; reason: string; before?: unknown; after?: unknown; rollback: string };

export const defaultCfg = (): Cfg => ({ version: 1, users: [], workspaces: [{ id: "default", name: "Default" }], profiles: [], sites: [],
  settings: { weights: { ...DEFAULT_WEIGHTS }, weightsHistory: [], northStar: "Qualified organic leads per month", retentionDays: 395, publishRequiresApproval: false,
    hub: { name: "Organic Growth Hub", description: "Recursos originales y útiles.", orgName: "Organización", orgUrl: "https://example.org", lang: "es" } } });

export const repo = (s: Store) => ({
  cfg: () => s.get<Cfg>("cfg", defaultCfg()),
  saveCfg: (c: Cfg, p: Priority = 0) => { c.version++; return s.put("cfg", c, p); },
  work: () => s.get<Work>("work", { briefs: [], assets: [], experiments: [], reports: [], tasks: [] }),
  saveWork: (w: Work, p: Priority = 1) => s.put("work", w, p),
  crawl: (siteId: string) => s.get<CrawlRun | null>(`site:${siteId}:crawl`, null),
  saveCrawl: (r: CrawlRun, p: Priority = 1) => s.put(`site:${r.siteId}:crawl`, r, p),
  prevCrawl: (siteId: string) => s.get<CrawlRun | null>(`site:${siteId}:crawl:prev`, null),
  audit: (siteId: string) => s.get<ReturnType<typeof import("../engine/audit").auditRun> | null>(`site:${siteId}:audit`, null),
  history: (siteId: string) => s.get<{ at: string; runId: string; counts: Record<string, number>; health: number; issues: Record<string, number> }[]>(`site:${siteId}:history`, []),
  gsc: (siteId: string) => s.get<GscData | null>(`site:${siteId}:gsc`, null),
  intel: (siteId: string) => s.get<Intel | null>(`site:${siteId}:intel`, null),
  asset: (id: string) => s.get<Asset | null>(`asset:${id}`, null),
  saveAsset: (a: Asset, p: Priority = 0) => s.put(`asset:${a.id}`, a, p),
  hubIndex: () => s.get<HubIndex>("hub:index", { items: [] }),
  changes: (month: string) => s.get<Change[]>(`changes:${month}`, []),
  async logChange(c: Change, p: Priority = 0) { const m = c.at.slice(0, 7); const l = await this.changes(m); l.push(c); await s.put(`changes:${m}`, l.slice(-2000), p); },
  leads: (month: string) => s.get<Record<string, unknown>[]>(`leads:${month}`, []),
});
