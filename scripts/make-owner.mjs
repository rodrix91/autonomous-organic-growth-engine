// Creates the initial cfg document with one owner. Prints {cfg, password}. Password shown once; store it in a password manager.
// Usage: node scripts/make-owner.mjs owner@example.com [existing-cfg.json]
import { webcrypto as crypto } from "node:crypto";
import { readFileSync } from "node:fs";
const email = process.argv[2]; if (!email) { console.error("email required"); process.exit(1); }
const b64 = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ITER = 60000;
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const password = Array.from(crypto.getRandomValues(new Uint8Array(24)), x => alphabet[x % alphabet.length]).join("");
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const hash = b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, key, 256));
const cfg = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : { version: 1, users: [], workspaces: [{ id: "default", name: "Default" }], profiles: [], sites: [],
  settings: { weights: { offerFit: 25, demand: 15, usefulness: 15, commercialIntent: 10, conversion: 10, organicOpportunity: 10, authority: 5, ease: 5, efficiency: 5 }, weightsHistory: [],
    northStar: "Qualified organic leads per month", retentionDays: 395, publishRequiresApproval: false,
    hub: { name: "Organic Growth Hub", description: "Recursos originales y útiles.", orgName: "Organización", orgUrl: "https://example.org", lang: "es" } } };
cfg.users = cfg.users.filter(u => u.email !== email);
cfg.users.push({ id: b64(crypto.getRandomValues(new Uint8Array(9))), email, role: "owner", hash, salt: b64(salt), iter: ITER, created: new Date().toISOString() });
console.log(JSON.stringify({ cfg, password }));
