// Sitemap / sitemap-index parsing. shortcut: regex over <loc>, fine for spec-valid XML; switch to fast-xml-parser if CDATA-heavy sitemaps appear.
export function parseSitemap(xml: string): { kind: "index" | "urlset" | "invalid"; locs: { loc: string; lastmod?: string }[] } {
  const kind = /<sitemapindex[\s>]/i.test(xml) ? "index" : /<urlset[\s>]/i.test(xml) ? "urlset" : "invalid";
  const locs: { loc: string; lastmod?: string }[] = [];
  const block = kind === "index" ? /<sitemap>([\s\S]*?)<\/sitemap>/gi : /<url>([\s\S]*?)<\/url>/gi;
  for (const m of xml.matchAll(block)) {
    const loc = m[1].match(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/i)?.[1]?.trim();
    const lastmod = m[1].match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/i)?.[1];
    if (loc) locs.push({ loc: loc.replace(/&amp;/g, "&"), lastmod });
  }
  return { kind, locs };
}
