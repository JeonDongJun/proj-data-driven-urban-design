import { execFileSync } from "node:child_process";
import path from "node:path";
import { resolveFromRoot } from "./lib/config.mjs";

const files = [
  "scripts/capture.mjs",
  "scripts/analyze.mjs",
  "scripts/analyze-streetview.mjs",
  "scripts/server.mjs",
  "scripts/capture-streetview.mjs",
  "scripts/compare-alternatives.mjs",
  "scripts/create-mia-idea-presentation.mjs",
  "scripts/export-gis.mjs",
  "scripts/import-gis.mjs",
  "scripts/generate-road-viewpoints.mjs",
  "scripts/preview.mjs",
  "scripts/check.mjs",
  "scripts/lib/config.mjs",
  "scripts/lib/cv-metrics.mjs",
  "scripts/lib/gis.mjs",
  "scripts/lib/geo.mjs",
  "scripts/lib/proposal.mjs",
  "scripts/lib/road-viewpoints.mjs",
  "scripts/lib/static-server.mjs"
];

for (const file of files) {
  execFileSync(process.execPath, ["--check", resolveFromRoot(file)], {
    stdio: "inherit",
    cwd: path.dirname(resolveFromRoot(file))
  });
}

console.log("Syntax check passed.");
