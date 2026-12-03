// Public organic hub: semantic HTML, JSON-LD matching visible content, sitemap, RSS, robots, IndexNow.
import type { Asset } from "./content";
import { md } from "./content";
import { esc } from "./text";

export type HubIndex = { items: { slug: string; id: string; title: string; description: string; published: string; updated: string; type: string; cluster?: string }[] };
export type HubConfig = { name: string; description: string; orgName: string; orgUrl: string; lang: string };

const CSS = `:root{color-scheme:light dark;--fg:#1b1f24;--bg:#fff;--mut:#5b6470;--acc:#0b5cad;--card:#f4f6f8}@media(prefers-color-scheme:dark){:root{--fg:#e8eaed;--bg:#111418;--mut:#a3acb7;--acc:#7cb6ff;--card:#1b2027}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--fg);background:var(--bg)}a{color:var(--acc)}
header,main,footer{max-width:760px;margin:auto;padding:1rem 1.25rem}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--card)}
header a{text-decoration:none;font-weight:700;color:var(--fg)}h1{line-height:1.2;font-size:2rem;margin:.5rem 0}.meta{color:var(--mut);font-size:.9rem}
.card{background:var(--card);border-radius:10px;padding:1rem 1.2rem;margin:1rem 0}.cta{display:inline-block;background:var(--acc);color:var(--bg);padding:.6rem 1rem;border-radius:8px;text-decoration:none;font-weight:600}
form label{display:block;margin:.4rem 0}input[type=email],input[type=text]{width:100%;padding:.55rem;border:1px solid var(--mut);border-radius:6px;background:var(--bg);color:var(--fg)}
pre{overflow:auto;background:var(--card);padding:1rem;border-radius:8px}blockquote{border-left:4px solid var(--acc);margin:1rem 0;padding:.2rem 1rem;color:var(--mut)}
nav[aria-label=breadcrumb] ol{list-style:none;padding:0;display:flex;gap:.4rem;font-size:.9rem;color:var(--mut)}nav[aria-label=breadcrumb] li+li:before{content:"/ "}
.hp{position:absolute;left:-9999px}footer{color:var(--mut);font-size:.85rem;border-top:1px solid var(--card)}:focus-visible{outline:3px solid var(--acc);outline-offset:2px}`;

// Privacy-first beacon: no cookies, no fingerprinting; first-touch context kept only in this tab's sessionStorage.
export const BEACON = `(()=>{const s=sessionStorage,L=location,R=document.referrer;let ft=s.getItem('aoge_ft');if(!ft){ft=JSON.stringify({l:L.pathname,r:R?new URL(R).hostname:'',u:L.search});s.setItem('aoge_ft',ft)}
const send=(e,x)=>{try{navigator.sendBeacon('/e',JSON.stringify(Object.assign({e,p:L.pathname,r:R?new URL(R).hostname:'',q:L.search},x||{})))}catch(_){}};window.aoge=send;send('page_view');
let sent=0;addEventListener('scroll',()=>{if(!sent&&scrollY+innerHeight>document.body.scrollHeight*.6){sent=1;send('content_engagement')}},{passive:true});
document.addEventListener('click',ev=>{const a=ev.target.closest('a');if(!a)return;if(a.dataset.cta)send('cta_clicked',{v:a.dataset.cta});else if(a.closest('[data-related]'))send('related_resource_clicked')});
const f=document.querySelector('form[data-lead]');if(f){f.ft.value=ft;f.addEventListener('submit',()=>send('lead_submitted'))}})();`;

export function layout(cfg: HubConfig, o: { title: string; description: string; canonical: string; body: string; jsonld: object[]; noindex?: boolean }) {
  return `<!doctype html><html lang="${esc(cfg.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.description)}"><link rel="canonical" href="${esc(o.canonical)}">
${o.noindex ? '<meta name="robots" content="noindex">' : ""}<meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:type" content="article">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.name)}" href="/hub/rss.xml"><style>${CSS}</style>
${o.jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("")}</head>
<body><a class="hp" href="#main">Saltar al contenido</a><header><a href="/hub/">${esc(cfg.name)}</a><a href="/hub/rss.xml">RSS</a></header><main id="main">${o.body}</main>
<footer><p>${esc(cfg.orgName)} · <a href="${esc(cfg.orgUrl)}">${esc(cfg.orgUrl)}</a> · Analítica sin cookies ni huellas digitales.</p></footer><script src="/hub/b.js" defer></script></body></html>`;
}

export function renderAsset(cfg: HubConfig, origin: string, a: Asset, related: { slug: string; title: string }[], variant?: { cta: string }) {
  const url = `${origin}/hub/${a.slug}`;
  const cta = a.cta ? `<p><a class="cta" data-cta="${esc(variant?.cta || "A")}" href="${esc(a.cta.href)}">${esc(variant?.cta === "B" && a.ctaB ? a.ctaB : a.cta.text)}</a></p>` : "";
  const sources = a.sources.length ? `<section class="card"><h2>Fuentes</h2><ol>${a.sources.map(s => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a></li>`).join("")}</ol></section>` : "";
  const rel = related.length ? `<section class="card" data-related><h2>Recursos relacionados</h2><ul>${related.map(r => `<li><a href="/hub/${esc(r.slug)}">${esc(r.title)}</a></li>`).join("")}</ul></section>` : "";
  const lead = `<section class="card"><h2>¿Quieres recibir este recurso o hablar con nosotros?</h2>
<form method="post" action="/lead" data-lead><input type="hidden" name="asset" value="${esc(a.slug)}"><input type="hidden" name="ft" value="">
<label>Email <input type="email" name="email" required autocomplete="email"></label><label>Nombre (opcional) <input type="text" name="name" autocomplete="name"></label>
<label><input type="checkbox" name="consent_resource" value="1" required> Acepto recibir este recurso y una respuesta a mi solicitud.</label>
<label><input type="checkbox" name="consent_marketing" value="1"> (Opcional) Acepto recibir comunicaciones comerciales. Puedo darme de baja cuando quiera.</label>
<label class="hp" aria-hidden="true">No rellenar <input type="text" name="website" tabindex="-1" autocomplete="off"></label><button class="cta" type="submit">Enviar</button></form>
<p class="meta">El contenido de esta página es de acceso libre; el formulario es opcional.</p></section>`;
  const jsonld = [
    { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.metaDescription, datePublished: a.published, dateModified: a.updated,
      author: { "@type": "Person", name: a.author }, publisher: { "@type": "Organization", name: cfg.orgName, url: cfg.orgUrl }, mainEntityOfPage: url, inLanguage: a.lang },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: cfg.name, item: origin + "/hub/" }, { "@type": "ListItem", position: 2, name: a.title, item: url }] },
  ];
  const body = `<nav aria-label="breadcrumb"><ol><li><a href="/hub/">${esc(cfg.name)}</a></li><li aria-current="page">${esc(a.title)}</li></ol></nav>
<article><h1>${esc(a.title)}</h1><p class="meta">Por ${esc(a.author)} · Publicado <time datetime="${esc(a.published)}">${esc((a.published || "").slice(0, 10))}</time>${a.updated && a.version > 1 ? ` · Actualizado <time datetime="${esc(a.updated)}">${esc(a.updated.slice(0, 10))}</time>` : ""}${a.reviewedBy ? ` · Revisado por ${esc(a.reviewedBy)}` : ""}</p>
${md(a.body)}${cta}</article>${sources}${rel}${lead}`;
  return layout(cfg, { title: a.title, description: a.metaDescription, canonical: url, body, jsonld });
}

export function renderIndex(cfg: HubConfig, origin: string, idx: HubIndex) {
  const items = idx.items.slice().sort((a, b) => b.published.localeCompare(a.published));
  const body = `<h1>${esc(cfg.name)}</h1><p>${esc(cfg.description)}</p>${items.length ? `<ul>${items.map(i => `<li><a href="/hub/${esc(i.slug)}">${esc(i.title)}</a><br><span class="meta">${esc(i.description)}</span></li>`).join("")}</ul>` : "<p>Aún no hay recursos publicados.</p>"}`;
  return layout(cfg, { title: cfg.name, description: cfg.description, canonical: origin + "/hub/", body,
    jsonld: [{ "@context": "https://schema.org", "@type": "WebSite", name: cfg.name, url: origin + "/hub/" }, { "@context": "https://schema.org", "@type": "Organization", name: cfg.orgName, url: cfg.orgUrl },
      { "@context": "https://schema.org", "@type": "ItemList", itemListElement: items.map((i, n) => ({ "@type": "ListItem", position: n + 1, url: `${origin}/hub/${i.slug}`, name: i.title })) }] });
}

export function sitemapXml(origin: string, idx: HubIndex) {
  const u = [`<url><loc>${origin}/hub/</loc></url>`, ...idx.items.map(i => `<url><loc>${esc(`${origin}/hub/${i.slug}`)}</loc><lastmod>${esc(i.updated.slice(0, 10))}</lastmod></url>`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.join("")}</urlset>`;
}
export function rssXml(cfg: HubConfig, origin: string, idx: HubIndex) {
  const items = idx.items.slice().sort((a, b) => b.published.localeCompare(a.published)).slice(0, 30);
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(cfg.name)}</title><link>${origin}/hub/</link><description>${esc(cfg.description)}</description>${items.map(i =>
    `<item><title>${esc(i.title)}</title><link>${origin}/hub/${esc(i.slug)}</link><guid>${origin}/hub/${esc(i.slug)}</guid><pubDate>${new Date(i.published).toUTCString()}</pubDate><description>${esc(i.description)}</description></item>`).join("")}</channel></rss>`;
}
export function robotsTxt(origin: string) {
  return `User-agent: *\nAllow: /hub/\nDisallow: /api/\nDisallow: /admin\nDisallow: /e\nDisallow: /lead\n\nSitemap: ${origin}/sitemap.xml\n`;
}
