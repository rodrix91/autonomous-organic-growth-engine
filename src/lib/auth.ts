// Auth: PBKDF2-SHA256 password hashes, stateless HMAC-signed session cookies (no KV write per login), RBAC.
export type Role = "owner" | "editor" | "viewer";
export type User = { id: string; email: string; role: Role; hash: string; salt: string; iter: number; created: string };
export type Session = { uid: string; role: Role; exp: number };

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

// shortcut: 60k iterations keeps login inside the 10 ms free CPU budget; owner password is a 24-char random string, so entropy carries the weight.
export const PBKDF2_ITER = 60_000;
export async function hashPassword(pw: string, salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = PBKDF2_ITER) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter }, k, 256);
  return { hash: b64(bits), salt, iter };
}
export async function verifyPassword(pw: string, u: Pick<User, "hash" | "salt" | "iter">) {
  const { hash } = await hashPassword(pw, u.salt, u.iter);
  return timingSafeEq(hash, u.hash);
}
function timingSafeEq(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

async function hmacKey(secret: string) { return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
export async function signSession(s: Session, secret: string) {
  const body = b64(enc.encode(JSON.stringify(s)));
  return body + "." + b64(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body)));
}
export async function readSession(tok: string | undefined, secret: string): Promise<Session | null> {
  if (!tok || !tok.includes(".")) return null;
  const [body, sig] = tok.split(".");
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64(sig), enc.encode(body)))) return null;
    const s = JSON.parse(new TextDecoder().decode(unb64(body))) as Session;
    return s.exp > Date.now() ? s : null;
  } catch { return null; }
}
const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };
export const can = (r: Role, need: Role) => RANK[r] >= RANK[need];

// AES-GCM for secrets at rest (Search Console refresh tokens). Key derived from SESSION_SECRET via HKDF.
async function aesKey(secret: string) {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode("aoge-secrets-v1"), info: enc.encode("aes") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function seal(plain: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return b64(iv) + "." + b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(plain)));
}
export async function unseal(box: string, secret: string) {
  const [iv, ct] = box.split(".");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(secret), unb64(ct)));
}
