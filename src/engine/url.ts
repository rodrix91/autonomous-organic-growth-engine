// URL normalization + SSRF guard. Only the registered site host (and its www twin) may be fetched.
const TRACKING = /^(utm_|gclid$|fbclid$|msclkid$|mc_)/i;

export function normalizeUrl(raw: string, base?: string): string | null {
  let u: URL;
  try { u = new URL(raw, base); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  if ((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443")) u.port = "";
  const keep = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  u.search = keep.length ? "?" + new URLSearchParams(keep).toString() : "";
  u.pathname = u.pathname.replace(/\/{2,}/g, "/");
  return u.toString();
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost|metadata\.google\.internal)$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export function bareHost(h: string) { return h.toLowerCase().replace(/^www\./, ""); }

/** Throws unless url is http(s), default port, a DNS name (no IP literal), and belongs to allowedHost. */
export function assertAllowed(url: string, allowedHost: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("ssrf: scheme");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("ssrf: port");
  if (u.username || u.password) throw new Error("ssrf: credentials in url");
  const h = u.hostname.toLowerCase();
  if (IPV4.test(h) || h.includes(":") || h.startsWith("[")) throw new Error("ssrf: ip literal");
  if (PRIVATE_HOST.test(h)) throw new Error("ssrf: private host");
  if (bareHost(h) !== bareHost(allowedHost)) throw new Error("ssrf: off-site host " + h);
  return u;
}

export function isInternal(url: string, host: string) {
  try { return bareHost(new URL(url).hostname) === bareHost(host); } catch { return false; }
}
