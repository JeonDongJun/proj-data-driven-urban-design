import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import dotenv from "dotenv";

dotenv.config();

export function projectRoot() {
  return process.cwd();
}

export function resolveFromRoot(...segments) {
  return path.resolve(projectRoot(), ...segments);
}

export function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function loadScenario() {
  const scenarioPath = path.resolve(
    projectRoot(),
    process.env.SCENARIO_PATH || "config/scenario.json"
  );
  const scenario = readJson(scenarioPath);
  validateScenario(scenario, scenarioPath);
  return { scenario, scenarioPath };
}

export function outputRoot() {
  return path.resolve(projectRoot(), process.env.OUTPUT_DIR || "outputs");
}

export function runId(prefix = "run") {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${prefix}-${stamp}`;
}

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

export function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function validateScenario(scenario, scenarioPath) {
  const errors = [];
  if (
    !Number.isFinite(scenario?.site?.center?.lon) ||
    !Number.isFinite(scenario?.site?.center?.lat)
  ) {
    errors.push("site.center.lon and site.center.lat are required.");
  }
  if (!Array.isArray(scenario?.proposedBuilding?.footprint)) {
    errors.push("proposedBuilding.footprint must be an array.");
  }
  if (scenario?.proposedBuilding?.footprint?.length < 3) {
    errors.push("proposedBuilding.footprint needs at least 3 lon/lat points.");
  }
  if (!Number.isFinite(scenario?.proposedBuilding?.heightMeters)) {
    errors.push("proposedBuilding.heightMeters is required.");
  }

  if (errors.length) {
    throw new Error(`Invalid scenario at ${scenarioPath}:\n- ${errors.join("\n- ")}`);
  }
}
