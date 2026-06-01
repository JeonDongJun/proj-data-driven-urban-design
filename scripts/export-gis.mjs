import path from "node:path";
import {
  ensureDir,
  loadScenario,
  outputRoot,
  projectRoot,
  writeJson
} from "./lib/config.mjs";
import {
  captureManifestToFeatures,
  featureCollection,
  latestCaptureManifest,
  scenarioToGisFeatures
} from "./lib/gis.mjs";

const { scenario } = loadScenario();
const gisDir = ensureDir(path.join(projectRoot(), "gis"));
const scenarioPath = path.join(gisDir, "scenario.geojson");
const capturePath = path.join(gisDir, "latest-capture.geojson");

writeJson(scenarioPath, featureCollection(scenarioToGisFeatures(scenario)));

const latest = latestCaptureManifest(outputRoot());
if (latest) {
  writeJson(
    capturePath,
    featureCollection(captureManifestToFeatures(latest.manifest, latest.runDir))
  );
}

console.log(`Wrote: ${scenarioPath}`);
if (latest) {
  console.log(`Wrote: ${capturePath}`);
} else {
  console.log("No latest capture manifest found. Skipped latest-capture.geojson.");
}
