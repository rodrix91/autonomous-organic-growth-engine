// Minimal RFC 9309 robots.txt: groups by user-agent, longest-match Allow/Disallow, * and $ wildcards.
export type Robots = { rules: { allow: boolean; path: string }[]; sitemaps: string[]; crawlDelay?: number };

export function parseRobots(txt: string, agent = "aoge-bot"): Robots {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[]; delay?: number }[] = [];
  const sitemaps: string[] = [];
  let cur: (typeof groups)[0] | null = null, lastWasAgent = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = line.replace(/#.*/, "").trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue;
    }
    lastWasAgent = false;
    if (k === "sitemap") sitemaps.push(v);
    else if (cur && (k === "allow" || k === "disallow") && v) cur.rules.push({ allow: k === "allow", path: v });
    else if (cur && k === "crawl-delay") cur.delay = Number(v) || undefined;
  }
  const a = agent.toLowerCase();
  const g = groups.find(g => g.agents.some(x => x !== "*" && a.includes(x))) || groups.find(g => g.agents.includes("*"));
  return { rules: g?.rules || [], sitemaps, crawlDelay: g?.delay };
}

function toRe(p: string) {
  return new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\\\$$/, "$").replace(/\*/g, ".*"));
}
export function isAllowed(r: Robots, path: string): boolean {
  let best: { allow: boolean; len: number } | null = null;
  for (const rule of r.rules) {
    if (toRe(rule.path).test(path) && (!best || rule.path.length > best.len || (rule.path.length === best.len && rule.allow)))
      best = { allow: rule.allow, len: rule.path.length };
  }
  return best ? best.allow : true;
}
