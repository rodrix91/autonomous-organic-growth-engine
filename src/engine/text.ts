// Deterministic text utilities: tokenization, TF-IDF, cosine, shingles. No ML dependency.
const STOP = new Set(("a al ante bajo con contra de del desde el en entre es la las lo los para por que se sin sobre su sus un una y o u " +
  "the a an and or of to in on for with by is are be as at from this that it its your you we our how what why").split(" "));

export function tokens(s: string): string[] {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9ñ]+/).filter(t => t.length > 2 && !STOP.has(t))
    .map(t => (t.length > 4 && !/ss$/.test(t) ? t.replace(/(?<=[aeiou])s$|(?<=[^aeiou])es$/, "") : t)); // light ES/EN plural folding
}

export type Vec = Map<string, number>;
export function tf(s: string): Vec {
  const v: Vec = new Map();
  for (const t of tokens(s)) v.set(t, (v.get(t) || 0) + 1);
  return v;
}
export function tfidf(docs: string[]): Vec[] {
  const tfs = docs.map(tf), df = new Map<string, number>();
  for (const v of tfs) for (const k of v.keys()) df.set(k, (df.get(k) || 0) + 1);
  const n = docs.length;
  return tfs.map(v => { const o: Vec = new Map(); for (const [k, c] of v) o.set(k, c * Math.log(1 + n / (df.get(k) || 1))); return o; });
}
export function cosine(a: Vec, b: Vec): number {
  let dot = 0, na = 0, nb = 0;
  for (const [k, x] of a) { na += x * x; const y = b.get(k); if (y) dot += x * y; }
  for (const y of b.values()) nb += y * y;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
export function shingles(s: string, k = 5): Set<string> {
  const t = tokens(s), out = new Set<string>();
  for (let i = 0; i + k <= t.length; i++) out.add(t.slice(i, i + k).join(" "));
  return out;
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let i = 0; for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
}
export async function sha256(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const uid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
export const today = () => new Date().toISOString().slice(0, 10);
