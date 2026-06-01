import path from "node:path";
import {
  loadScenario,
  projectRoot,
  readJson,
  writeJson
} from "./lib/config.mjs";
import { importScenarioFromGeoJson } from "./lib/gis.mjs";

const inputPath = path.resolve(projectRoot(), process.argv[2] || "gis/scenario.geojson");
const { scenario, scenarioPath } = loadScenario();
const geojson = readJson(inputPath);
const nextScenario = importScenarioFromGeoJson(scenario, geojson);

writeJson(scenarioPath, nextScenario);

console.log(`Imported GIS edits from: ${inputPath}`);
console.log(`Updated scenario: ${scenarioPath}`);
