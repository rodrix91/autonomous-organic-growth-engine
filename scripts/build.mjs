import { build } from "esbuild";
await build({ entryPoints: ["src/index.ts"], bundle: true, format: "esm", platform: "neutral", target: "es2022", minify: true, sourcemap: false,
  outfile: "dist/_worker.js", loader: { ".html": "text", ".txt": "text" }, external: ["cloudflare:*", "node:*"], mainFields: ["module", "main"], conditions: ["worker", "browser"], legalComments: "none" });
console.log("built dist/_worker.js");
