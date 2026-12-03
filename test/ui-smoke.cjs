// Browser smoke test of the admin across all modules + axe-core on hub/admin. Usage: node test/ui-smoke.cjs BASE EMAIL PASSWORD OUTDIR
const { chromium, devices } = require("playwright"); const fs = require("fs");
const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const [BASE, EMAIL, PW, OUT] = process.argv.slice(2);
const MODS = ["dash", "profiles", "sites", "gsc", "keywords", "opps", "clusters", "cannibal", "crawler", "technical", "indexation", "linking", "content", "refresh", "leadmagnets", "analytics", "leads", "experiments", "agents", "reports", "guardian", "security", "settings"];
(async () => {
  const b = await chromium.launch(); let fails = 0;
  for (const [name, ctxOpt] of [["desktop", { viewport: { width: 1366, height: 900 } }], ["mobile", devices["Pixel 7"]]]) {
    const ctx = await b.newContext({ ...ctxOpt, bypassCSP: true }); /* test-only: axe injection; production CSP unchanged */ const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type() === "error" && !/401/.test(m.text()) && errs.push(m.text()) /* 401 = expected /api/me probe before login */);
    await p.goto(BASE + "/admin"); await p.fill("input[name=email]", EMAIL); await p.fill("input[name=password]", PW); await p.click("form button");
    await p.waitForSelector("nav#side a");
    for (const m of MODS) { await p.goto(`${BASE}/admin#/${m}`); await p.waitForFunction(() => !document.querySelector("main").textContent.startsWith("Cargando"), null, { timeout: 15000 });
      const bad = await p.$("main .card.critical"); if (bad) { errs.push(`${m}: ${await bad.textContent()}`); } }
    await p.goto(`${BASE}/admin#/dash`); await p.waitForTimeout(1500); await p.screenshot({ path: `${OUT}/admin-${name}.png`, fullPage: false });
    await p.keyboard.press("Control+k"); const pal = await p.isVisible("#pal.on"); if (!pal) errs.push("palette did not open");
    for (const url of ["/admin#/dash", "/hub/"]) { await p.goto(BASE + url); await p.waitForFunction(() => !document.querySelector("main")?.textContent.startsWith("Cargando")); await p.waitForTimeout(1500); await p.addScriptTag({ content: axe });
      const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] })).violations.map(v => `${v.impact}:${v.id}(${v.nodes.length})`));
      console.log(`${name} axe ${url}: ${r.join(" ") || "0 violations"}`); }
    console.log(`${name}: ${MODS.length} modules, errors: ${errs.length ? errs.join(" | ") : "none"}`); fails += errs.length; await ctx.close();
  }
  await b.close(); process.exit(fails ? 1 : 0);
})();
