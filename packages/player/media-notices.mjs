import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

// Preserve license and NOTICE files when the PowerPoint runtimes are bundled
// into a Mac app, a static website, or a single offline HTML document.
const included = new Set();
const lines = [];
function collect(name, from) {
  const paths = createRequire(from).resolve.paths(name + "/package.json");
  const folder = paths?.map(p => join(p, name)).find(p => existsSync(join(p, "package.json")));
  if (!folder) throw new Error("Missing media dependency " + name);
  const pkg = realpathSync(join(folder, "package.json"));
  if (included.has(pkg)) return;
  included.add(pkg);
  const { version, dependencies } = JSON.parse(readFileSync(pkg, "utf8"));
  lines.push(name + " " + version);
  for (const file of readdirSync(folder).filter(f => /^(licen[sc]e|notice)(\.|$)/i.test(f))) {
    lines.push(readFileSync(join(folder, file), "utf8").trim());
  }
  for (const dep of Object.keys(dependencies ?? {})) collect(dep, pkg);
}
for (const name of ["@file-viewer/ppt", "pptxviewjs", "jszip", "chart.js", "fflate"]) {
  collect(name, import.meta.url);
}
writeFileSync(new URL("dist/MediaNotices.txt", import.meta.url), lines.join("\n\n") + "\n");
