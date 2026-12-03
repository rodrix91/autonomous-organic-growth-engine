// Content briefs, safe Markdown rendering and the Editorial Quality Guardian.
import type { Opportunity, Profile } from "./intel";
import { esc, jaccard, shingles, uid } from "./text";

export type Brief = { id: string; siteId: string; opportunityId?: string; title: string; objective: string; audience: string; intent: string; format: string;
  outline: string[]; questions: string[]; internalLinks: string[]; cta: string; sourcesRequired: string[]; reviewBy: string; limitations: string; status: "pending" | "in-progress" | "done"; created: string };

export type Asset = { id: string; siteId: string; slug: string; title: string; metaDescription: string; type: string; audience: string; intent: string;
  body: string; sources: { title: string; url: string }[]; author: string; cta: { text: string; href: string } | null; related: string[];
  status: "draft" | "review" | "published" | "retired"; ymyl: boolean; reviewedBy?: string; reviewDate: string; published?: string; updated: string;
  version: number; versions: { v: number; at: string; by: string; title: string; body: string; note: string }[]; briefId?: string; cluster?: string; lang: string; ctaB?: string };

const OUTLINES: Record<string, string[]> = {
  "Página de servicio / producto": ["Qué problema resuelve y para quién", "Cómo funciona (proceso concreto)", "Qué incluye y qué no", "Casos de uso reales (solo autorizados)", "Preguntas frecuentes", "Siguiente paso (CTA)"],
  "Comparativa": ["Criterios de comparación explícitos y metodología", "Tabla comparativa con fuentes", "Cuándo conviene cada opción", "Limitaciones de la comparación", "Recomendación según caso"],
  "Guía": ["Respuesta directa en el primer párrafo", "Contexto y definiciones", "Pasos o método", "Errores frecuentes", "Ejemplo verificable", "Recursos relacionados"],
  "Calculadora / simulador": ["Qué calcula y supuestos", "Entradas y unidades", "Resultado e interpretación", "Limitaciones", "Cómo seguir"],
  "Plantilla / checklist": ["Para qué sirve", "La plantilla/checklist", "Cómo usarla", "Ejemplo", "Descarga (acceso libre)"],
};
export function makeBrief(o: Opportunity, p: Profile, linkTargets: string[]): Brief {
  const outline = OUTLINES[o.format] || OUTLINES["Guía"];
  const d = new Date(); d.setMonth(d.getMonth() + 6);
  return { id: uid(), siteId: o.siteId, opportunityId: o.id, title: o.topic, objective: o.action, audience: o.audience || p.icp, intent: o.intent, format: o.format,
    outline, questions: p.faqs.filter(f => f.toLowerCase().split(" ").some(w => w.length > 4 && o.topic.toLowerCase().includes(w))).slice(0, 5),
    internalLinks: linkTargets.slice(0, 5), cta: p.conversionChannels[0] ? `Invitar a: ${p.conversionChannels[0]}` : "Definir CTA según canal de conversión",
    sourcesRequired: ["Información autorizada por la empresa", "Fuentes primarias para cualquier dato o cifra"],
    reviewBy: d.toISOString().slice(0, 10), limitations: "El brief no contiene texto final. No publicar sin contenido original y fuentes verificables.", status: "pending", created: new Date().toISOString() };
}

// ---- Markdown subset → HTML. Escape first, then format. Links restricted to http(s), relative and mailto.
export function md(src: string): string {
  const inline = (s: string) => esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => /^(https?:\/\/|\/|#|mailto:)/i.test(h.replace(/&amp;/g, "&")) ? `<a href="${h}">${t}</a>` : t);
  const out: string[] = []; let list: "ul" | "ol" | null = null; let para: string[] = []; let code: string[] | null = null;
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of src.replace(/\r/g, "").split("\n")) {
    if (code) { if (/^```/.test(line)) { out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`); code = null; } else code.push(line); continue; }
    if (/^```/.test(line)) { flush(); code = []; continue; }
    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) { flush(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    const li = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    if (li) { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } const t = /\d/.test(li[1]) ? "ol" : "ul"; if (list !== t) { if (list) out.push(`</${list}>`); out.push(`<${t}>`); list = t; } out.push(`<li>${inline(li[2])}</li>`); continue; }
    const bq = line.match(/^>\s?(.*)$/);
    if (bq) { flush(); out.push(`<blockquote>${inline(bq[1])}</blockquote>`); continue; }
    if (!line.trim()) { flush(); continue; }
    if (list) { out.push(`</${list}>`); list = null; }
    para.push(line.trim());
  }
  if (code) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
  flush();
  return out.join("\n");
}

// ---- Editorial Quality Guardian. Each check is explainable; blocking checks stop publication.
export type Check = { id: string; ok: boolean; blocking: boolean; detail: string };
const YMYL = /\b(salud|m[eé]dic|diagn[oó]stic(o|ar) (m[eé]dic|cl[ií]nic)|enfermedad|tratamiento|medicamento|f[aá]rmaco|inversi[oó]n|invertir|pr[eé]stamo|cr[eé]dito|impuesto|tributari|legal|abogad|demanda judicial|jur[ií]dic|seguro de vida|pensi[oó]n|health|medical|disease|treatment|investment|loan|tax|lawyer|legal advice)/i;
const PLACEHOLDER = /(lorem ipsum|\bTODO\b|\bTBD\b|\[insert|\[insertar|xxx+|<placeholder>|\{\{.*\}\})/i;
const FAKE_SOCIAL = /(testimoni|rese[nñ]a de cliente|\b\d(\.\d)? ?(estrellas|stars)\b|clientes satisfechos)/i;

export function qualityCheck(a: Asset, others: Asset[], knownPaths: Set<string>, pendingPaths: Set<string> = new Set()): { pass: boolean; score: number; checks: Check[]; needsHumanReview: boolean } {
  const text = a.body;
  const c: Check[] = [];
  const add = (id: string, ok: boolean, blocking: boolean, detail: string) => c.push({ id, ok, blocking, detail });
  add("title", a.title.trim().length >= 10 && a.title.length <= 90, true, `Title length ${a.title.length} (10–90 expected)`);
  add("meta_description", a.metaDescription.length >= 50 && a.metaDescription.length <= 170, false, `Meta description ${a.metaDescription.length} chars (50–170 recommended)`);
  add("slug", /^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug), true, `Slug "${a.slug}" must be lowercase-hyphenated`);
  add("no_placeholders", !PLACEHOLDER.test(text + a.title), true, PLACEHOLDER.test(text + a.title) ? "Placeholder text found (lorem/TODO/[insert]/{{}})" : "No placeholder text");
  const paras = text.split(/\n\s*\n/).filter(p => p.trim() && !/^#/.test(p.trim()));
  add("substance", paras.length >= 3, true, `${paras.length} body paragraphs/blocks (≥3 required; this is a minimum structure check, not a quality proxy)`);
  const heads = [...text.matchAll(/^(#{2,4})\s/gm)].map(m => m[1].length);
  const jump = heads.some((h, i) => i > 0 && h - heads[i - 1] > 1);
  add("headings", heads.length >= 1 && !jump && !/^#\s/m.test(text), false, `${heads.length} headings; ${jump ? "level jump found" : "hierarchy ok"}; H1 is the title (no '# ' in body)`);
  // Claims with figures must be backed by at least one source.
  const figures = text.match(/\b\d+([.,]\d+)?\s?(%|por ciento|percent|millones|million|USD|US\$|€|\$)/gi) || [];
  add("sourced_figures", !figures.length || a.sources.length > 0, true, figures.length ? `${figures.length} figures/statistics found; ${a.sources.length} sources listed` : "No statistical claims detected");
  add("sources_valid", a.sources.every(s => /^https?:\/\//.test(s.url) && s.title.trim().length > 2), true, `${a.sources.length} sources; each needs a title and http(s) URL`);
  add("no_fake_social_proof", !FAKE_SOCIAL.test(text) || a.sources.length > 0, true, FAKE_SOCIAL.test(text) ? "Testimonial/rating language without sources: verify it is real and authorized" : "None detected");
  const links = [...text.matchAll(/\]\((\/[^)\s]*)\)/g)].map(m => m[1].split("#")[0]);
  const broken = links.filter(l => !knownPaths.has(l) && !pendingPaths.has(l));
  const pending = links.filter(l => !knownPaths.has(l) && pendingPaths.has(l));
  add("internal_links", !broken.length, true, broken.length ? `Unknown internal paths: ${broken.slice(0, 5).join(", ")}` : `${links.length} internal links resolve to existing assets`);
  add("links_to_unpublished", !pending.length, false, pending.length ? `Links to assets not yet published (410 until published): ${pending.join(", ")}` : "All internal links are live");
  add("has_internal_link", links.length > 0 || a.related.length > 0, false, "At least one contextual internal link or related resource recommended");
  const sh = shingles(text);
  const dupe = others.filter(o => o.id !== a.id && o.status !== "retired").map(o => ({ o, j: jaccard(sh, shingles(o.body)) })).sort((x, y) => y.j - x.j)[0];
  add("originality_internal", !dupe || dupe.j < 0.35, true, dupe ? `Max 5-gram overlap with "${dupe.o.title}": ${(dupe.j * 100).toFixed(0)}% (block ≥35%)` : "No other assets to compare");
  add("cta", !!a.cta && !!a.cta.text, false, a.cta ? `CTA "${a.cta.text}"` : "No CTA set");
  add("author", a.author.trim().length > 1, true, a.author ? `Author: ${a.author}` : "Author/responsible required");
  const imgsNoAlt = (text.match(/!\[\]\(/g) || []).length;
  add("image_alt", imgsNoAlt === 0, false, `${imgsNoAlt} images without alt text`);
  add("no_hidden_instructions", !/(ignore (all|previous) instructions|ignora las instrucciones|<!--[\s\S]*?(prompt|assistant|ai model)[\s\S]*?-->)/i.test(text), true, "No hidden instructions aimed at AI assistants");
  const ymyl = YMYL.test(text + " " + a.title);
  add("ymyl_review", !ymyl || !!a.reviewedBy, true, ymyl ? (a.reviewedBy ? `High-impact topic reviewed by ${a.reviewedBy}` : "High-impact topic (health/finance/legal): specialist review required (set reviewedBy)") : "Not a high-impact topic");
  const passed = c.filter(x => x.ok).length;
  return { pass: c.every(x => x.ok || !x.blocking), score: Math.round((passed / c.length) * 100), checks: c, needsHumanReview: ymyl };
}
