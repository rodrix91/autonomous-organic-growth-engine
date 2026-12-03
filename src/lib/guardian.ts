// Zero-Cost Resource Guardian. Counts our own KV/subrequest/request usage per UTC day and gates work by priority.
// Provider free limits (verified 2026-12-01, docs in ZERO_COST_POLICY.md). Budget = 90% of each limit to absorb delayed/lost counts.
export const FREE_LIMITS = { requests: 100_000, kvReads: 100_000, kvWrites: 1_000, kvDeletes: 1_000, kvLists: 1_000 } as const;
export const SAFETY = 0.9;
export const SUBREQ_PER_INVOCATION = 45; // provider: 50
export type Metric = keyof typeof FREE_LIMITS;
export type Usage = Record<Metric, number> & { subrequests: number; byAgent: Record<string, number> };
export const emptyUsage = (): Usage => ({ requests: 0, kvReads: 0, kvWrites: 0, kvDeletes: 0, kvLists: 0, subrequests: 0, byAgent: {} });

/** P0: user-initiated critical (auth, lead capture, manual publish). P1: core autonomous work (crawl, GSC sync). P2: background/optional. */
export type Priority = 0 | 1 | 2;

export function level(total: Usage): { pct: number; metric: Metric; level: "ok" | "warn70" | "reduce85" | "critical95" | "stop100" } {
  let pct = 0, metric: Metric = "kvWrites";
  for (const m of Object.keys(FREE_LIMITS) as Metric[]) {
    const p = total[m] / (FREE_LIMITS[m] * SAFETY);
    if (p > pct) { pct = p; metric = m; }
  }
  const lv = pct >= 1 ? "stop100" : pct >= 0.95 ? "critical95" : pct >= 0.85 ? "reduce85" : pct >= 0.7 ? "warn70" : "ok";
  return { pct: Math.round(pct * 1000) / 10, metric, level: lv };
}

/** Whether an operation of this priority may run at the current level. P0 still stops at the real provider limit. */
export function allowed(total: Usage, p: Priority): boolean {
  const l = level(total).level;
  if (l === "stop100") return p === 0 && total.kvWrites < FREE_LIMITS.kvWrites * 0.98;
  if (l === "critical95") return p === 0;
  if (l === "reduce85") return p <= 1;
  return true;
}
/** At reduce85 the scheduler stretches background cadences by this factor. */
export const cadenceFactor = (total: Usage) => (level(total).level === "ok" || level(total).level === "warn70" ? 1 : 3);

export function add(a: Usage, b: Usage): Usage {
  const o = emptyUsage();
  for (const k of ["requests", "kvReads", "kvWrites", "kvDeletes", "kvLists", "subrequests"] as const) o[k] = (a[k] || 0) + (b[k] || 0);
  for (const s of [a.byAgent || {}, b.byAgent || {}]) for (const [k, v] of Object.entries(s)) o.byAgent[k] = (o.byAgent[k] || 0) + v;
  return o;
}
