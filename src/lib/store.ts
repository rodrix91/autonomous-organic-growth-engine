// KV document store with usage accounting. Every KV op goes through here so the guardian sees it.
import type { Env } from "./env";
import { add, allowed, emptyUsage, level, type Priority, type Usage } from "./guardian";
import { today } from "../engine/text";

export class BudgetError extends Error { status = 429; }

export class Store {
  usage = emptyUsage();
  agent = "api";
  private memo = new Map<string, unknown>();
  constructor(public env: Env, public colo = "XX", private dayTotal: Usage = emptyUsage()) {}

  total(): Usage { return add(this.dayTotal, this.usage); }
  gate(p: Priority) { if (!allowed(this.total(), p)) throw new BudgetError(`zero-cost guardian: ${level(this.total()).level} blocks priority P${p}`); }

  async get<T>(key: string, fallback: T): Promise<T> {
    if (this.memo.has(key)) return this.memo.get(key) as T;
    this.usage.kvReads++;
    const v = (await this.env.KV.get(key, "json")) as T | null;
    const r = v ?? fallback; this.memo.set(key, r); return r;
  }
  async put(key: string, val: unknown, p: Priority = 1, opts?: KVNamespacePutOptions) {
    this.gate(p);
    this.usage.kvWrites++; this.usage.byAgent[this.agent] = (this.usage.byAgent[this.agent] || 0) + 1;
    this.memo.set(key, val);
    await this.env.KV.put(key, JSON.stringify(val), opts);
  }
  async del(key: string) { this.gate(0); this.usage.kvDeletes++; this.memo.delete(key); await this.env.KV.delete(key); }

  /** Counted, budget-checked outbound fetch. Callers enforce SSRF rules before calling. */
  subrequests = 0;
  async fetch(url: string, init?: RequestInit) {
    if (++this.subrequests > 45) throw new BudgetError("subrequest cap per invocation reached");
    this.usage.subrequests++;
    return fetch(url, init);
  }
}

// Usage telemetry: per-colo delta buffered in Cache API, flushed to KV `tel:{date}` at most every FLUSH_MS per colo.
const FLUSH_MS = 30 * 60_000;
const cacheKey = (d: string, colo: string) => new Request(`https://aoge.internal/tel/${d}/${colo}`);

type Tel = { colos: Record<string, Usage>; events: Record<string, Record<string, number>> };
type Buf = { usage: Usage; events: Record<string, Record<string, number>>; lastFlush: number };

export async function openStore(env: Env, colo: string): Promise<Store> {
  const d = today();
  const kvTel = ((await env.KV.get(`tel:${d}`, "json")) as Tel | null) ?? { colos: {}, events: {} };
  let total = emptyUsage(); for (const u of Object.values(kvTel.colos)) total = add(total, u);
  const buf = await readBuf(d, colo);
  if (buf) total = add(total, buf.usage);
  total.kvReads += 1; // the tel read above
  return new Store(env, colo, total);
}

async function readBuf(d: string, colo: string): Promise<Buf | null> {
  const r = await caches.default.match(cacheKey(d, colo));
  return r ? ((await r.json()) as Buf) : null;
}

/** Called once per invocation (waitUntil). events: site -> eventName -> count, aggregated analytics. */
export async function flushUsage(s: Store, events: Record<string, Record<string, number>> = {}) {
  const d = today();
  s.usage.requests++;
  const buf = (await readBuf(d, s.colo)) ?? { usage: emptyUsage(), events: {}, lastFlush: Date.now() };
  buf.usage = add(buf.usage, s.usage);
  for (const [site, ev] of Object.entries(events)) for (const [k, v] of Object.entries(ev)) {
    (buf.events[site] ||= {})[k] = (buf.events[site][k] || 0) + v; }
  if (Date.now() - buf.lastFlush > FLUSH_MS && allowed(s.total(), 2)) {
    const tel = ((await s.env.KV.get(`tel:${d}`, "json")) as Tel | null) ?? { colos: {}, events: {} };
    buf.usage.kvReads++; buf.usage.kvWrites++;
    tel.colos[s.colo] = add(tel.colos[s.colo] || emptyUsage(), buf.usage);
    for (const [site, ev] of Object.entries(buf.events)) for (const [k, v] of Object.entries(ev)) {
      (tel.events[site] ||= {})[k] = (tel.events[site][k] || 0) + v; }
    await s.env.KV.put(`tel:${d}`, JSON.stringify(tel), { expirationTtl: 400 * 86400 });
    buf.usage = emptyUsage(); buf.events = {}; buf.lastFlush = Date.now();
  }
  await caches.default.put(cacheKey(d, s.colo), new Response(JSON.stringify(buf), { headers: { "cache-control": "max-age=172800" } }));
}

export async function readTelemetry(s: Store, date = today()): Promise<Tel> {
  return s.get<Tel>(`tel:${date}`, { colos: {}, events: {} });
}
