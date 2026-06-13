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
  const buildings =
    Array.isArray(scenario?.proposedBuildings) && scenario.proposedBuildings.length
      ? scenario.proposedBuildings
      : scenario?.proposedBuilding
        ? [scenario.proposedBuilding]
        : [];

  if (!buildings.length) {
    errors.push("proposedBuildings or proposedBuilding is required.");
  }

  for (const [index, building] of buildings.entries()) {
    const prefix = buildings.length > 1 ? `proposedBuildings[${index}]` : "proposedBuilding";
    if (!Array.isArray(building?.footprint)) {
      errors.push(`${prefix}.footprint must be an array.`);
    }
    if (building?.footprint?.length < 3) {
      errors.push(`${prefix}.footprint needs at least 3 lon/lat points.`);
    }
    if (!Number.isFinite(building?.heightMeters)) {
      errors.push(`${prefix}.heightMeters is required.`);
    }
  }

  if (errors.length) {
    throw new Error(`Invalid scenario at ${scenarioPath}:\n- ${errors.join("\n- ")}`);
  }
}
