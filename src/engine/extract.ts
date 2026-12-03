// Streaming HTML extraction with the Workers-native HTMLRewriter (lol-html). No DOM, low CPU.
export type PageData = {
  title: string; metaDescription: string; robotsMeta: string; canonical: string; lang: string; viewport: boolean;
  h1: string[]; headings: string[]; links: { href: string; text: string; nofollow: boolean }[];
  hreflang: { lang: string; href: string }[]; imgNoAlt: number; imgCount: number; jsonLdTypes: string[];
  text: string; ogTitle: string; forms: number;
};

export async function extract(res: Response): Promise<PageData> {
  const d: PageData = { title: "", metaDescription: "", robotsMeta: "", canonical: "", lang: "", viewport: false, h1: [], headings: [],
    links: [], hreflang: [], imgNoAlt: 0, imgCount: 0, jsonLdTypes: [], text: "", ogTitle: "", forms: 0 };
  let inTitle = false, curH: { buf: string; h1: boolean } | null = null, curA: { href: string; text: string; nofollow: boolean } | null = null;
  let ld = "", skip = 0; const textParts: string[] = [];
  const rw = new HTMLRewriter()
    .on("html", { element(e) { d.lang = e.getAttribute("lang") || ""; } })
    .on("title", { element(e) { inTitle = true; e.onEndTag(() => { inTitle = false; }); }, text(t) { if (inTitle) d.title += t.text; } })
    .on("meta", { element(e) {
      const n = (e.getAttribute("name") || "").toLowerCase(), p = (e.getAttribute("property") || "").toLowerCase(), c = e.getAttribute("content") || "";
      if (n === "description") d.metaDescription = c; else if (n === "robots" || n === "googlebot") d.robotsMeta += (d.robotsMeta ? "," : "") + c.toLowerCase();
      else if (n === "viewport") d.viewport = true; else if (p === "og:title") d.ogTitle = c; } })
    .on("link", { element(e) {
      const rel = (e.getAttribute("rel") || "").toLowerCase(), href = e.getAttribute("href") || "";
      if (rel === "canonical") d.canonical = href;
      else if (rel === "alternate" && e.getAttribute("hreflang")) d.hreflang.push({ lang: e.getAttribute("hreflang")!, href }); } })
    .on("h1,h2,h3", { element(e) { curH = { buf: "", h1: e.tagName === "h1" }; e.onEndTag(() => { const t = curH!.buf.trim().replace(/\s+/g, " "); if (curH!.h1) d.h1.push(t); d.headings.push(t); curH = null; }); },
      text(t) { if (curH) curH.buf += t.text; } })
    .on("a[href]", { element(e) {
      curA = { href: e.getAttribute("href")!, text: "", nofollow: /nofollow/i.test(e.getAttribute("rel") || "") };
      const a = curA; d.links.push(a); e.onEndTag(() => { a.text = a.text.trim().replace(/\s+/g, " "); curA = null; }); },
      text(t) { if (curA) curA.text += t.text; } })
    .on("img", { element(e) { d.imgCount++; if (!e.hasAttribute("alt")) d.imgNoAlt++; } })
    .on("form", { element() { d.forms++; } })
    .on('script[type="application/ld+json"]', { element(e) { ld = ""; e.onEndTag(() => {
        for (const m of ld.matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]+")/g)) d.jsonLdTypes.push(...m[1].replace(/[\[\]"]/g, "").split(",").map(s => s.trim()).filter(Boolean)); }); },
      text(t) { ld += t.text; } })
    .on("script,style,noscript,template", { element(e) { skip++; e.onEndTag(() => { skip--; }); } })
    .on("body", { text(t) { if (!skip && textParts.length < 4000) textParts.push(t.text); } });
  await rw.transform(res).arrayBuffer();
  d.title = d.title.trim().replace(/\s+/g, " ");
  d.text = textParts.join(" ").replace(/\s+/g, " ").trim().slice(0, 20000);
  return d;
}
