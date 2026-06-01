import path from "node:path";
import { ensureDir, loadScenario, projectRoot, writeJson } from "./lib/config.mjs";
import { generateRoadViewpoints, roadSettings } from "./lib/road-viewpoints.mjs";

const { scenario } = loadScenario();
const settings = roadSettings(scenario);

if (!settings.enabled) {
  throw new Error("capture.roadViewpoints.enabled is false.");
}

console.log(
  `Fetching walkable OSM roads within ${settings.radiusMeters}m of ${scenario.site.center.lat}, ${scenario.site.center.lon}.`
);

const result = await generateRoadViewpoints(scenario);
const outputPath = path.resolve(projectRoot(), settings.outputPath);
ensureDir(path.dirname(outputPath));
writeJson(outputPath, result);

console.log(
  `Generated ${result.viewpoints.length} road viewpoints from ${result.candidateCount} candidate road samples.`
);
console.log(`Saved: ${outputPath}`);
