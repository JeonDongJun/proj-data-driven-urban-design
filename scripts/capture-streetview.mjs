import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  ensureDir,
  loadScenario,
  outputRoot,
  projectRoot,
  readJson,
  runId,
  writeJson
} from "./lib/config.mjs";
import { buildViewpoints } from "./lib/geo.mjs";
import { loadGeneratedRoadViewpoints } from "./lib/road-viewpoints.mjs";

const apiKey =
  process.env.GOOGLE_STREETVIEW_API_KEY ||
  process.env.GOOGLE_MAPS_API_KEY ||
  process.env.GOOGLE_API_KEY;
const metadataOnly = process.argv.includes("--metadata-only");
const useScenario = process.argv.includes("--from-scenario");
const oneImage = process.argv.includes("--one");
const firstOk = process.argv.includes("--first-ok") || oneImage;
const limit = clampInteger(readArg("limit"), oneImage ? 1 : null, 1, 1000);
const size = clampSize(process.env.GOOGLE_STREETVIEW_SIZE || "640x640");
const fov = clampNumber(process.env.GOOGLE_STREETVIEW_FOV, 90, 10, 120);
const pitch = clampNumber(process.env.GOOGLE_STREETVIEW_PITCH, 0, -90, 90);
const radius = clampNumber(process.env.GOOGLE_STREETVIEW_RADIUS, 75, 1, 1000);
const source = process.env.GOOGLE_STREETVIEW_SOURCE || "outdoor";

if (!apiKey) {
  throw new Error(
    "GOOGLE_STREETVIEW_API_KEY is required. Enable Street View Static API and billing in Google Cloud, then add the key to .env."
  );
}

const { scenario } = loadScenario();
const sourceData = useScenario ? viewpointsFromScenario(scenario) : viewpointsFromLatestCapture(scenario);
const id = runId("streetview");
const runDir = ensureDir(path.join(outputRoot(), id));
const imageDir = ensureDir(path.join(runDir, "images"));
const manifestPath = path.join(runDir, "streetview-manifest.json");
const manifest = {
  runId: id,
  createdAt: new Date().toISOString(),
  provider: "google-street-view-static-api",
  metadataOnly,
  sourceCaptureRun: sourceData.sourceCaptureRun || null,
  requestDefaults: {
    size,
    fov,
    pitch,
    radius,
    source
  },
  site: scenario.site,
  images: []
};

let processedCount = 0;
let okCount = 0;
let downloadedCount = 0;

for (const [index, viewpoint] of sourceData.viewpoints.entries()) {
  if (limit && !firstOk && processedCount >= limit) {
    break;
  }

  processedCount += 1;
  console.log(`Street View ${index + 1}/${sourceData.viewpoints.length}: ${viewpoint.id}`);
  const request = requestParams(viewpoint);
  const metadata = await fetchStreetViewMetadata(request);
  const output = {
    index: index + 1,
    id: viewpoint.id,
    viewpoint,
    request: {
      ...request,
      key: "[GOOGLE_STREETVIEW_API_KEY]"
    },
    metadata,
    status: metadata.status,
    imagePath: null
  };

  if (metadata.status === "OK") {
    okCount += 1;
  }

  if (metadata.status === "OK" && !metadataOnly && (!limit || downloadedCount < limit)) {
    const imageName = `${String(index + 1).padStart(2, "0")}_${safeFileName(
      viewpoint.id
    )}_google_streetview.jpg`;
    const imagePath = path.join(imageDir, imageName);
    await downloadStreetViewImage(request, imagePath);
    output.imagePath = path.relative(runDir, imagePath).replaceAll("\\", "/");
    downloadedCount += 1;
  }

  manifest.images.push(output);

  if (limit && firstOk) {
    const countToCheck = metadataOnly ? okCount : downloadedCount;
    if (countToCheck >= limit) {
      break;
    }
  }
}

writeJson(manifestPath, manifest);
fs.writeFileSync(path.join(outputRoot(), "latest-streetview.txt"), `${runDir}\n`);
console.log(
  `Street View capture complete: ${runDir} (${downloadedCount} images downloaded, ${okCount} available panoramas)`
);

function viewpointsFromLatestCapture(scenario) {
  const latestPath = path.join(outputRoot(), "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    return viewpointsFromScenario(scenario);
  }

  const runDir = fs.readFileSync(latestPath, "utf8").trim();
  const manifestPath = path.join(runDir, "capture-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    return viewpointsFromScenario(scenario);
  }

  const manifest = readJson(manifestPath);
  return {
    sourceCaptureRun: manifest.runId || path.basename(runDir),
    viewpoints: (manifest.images || [])
      .map((image) => ({
        ...(image.viewpoint || {}),
        id: image.id,
        note: image.note || image.viewpoint?.note || null
      }))
      .filter((viewpoint) => Number.isFinite(viewpoint.lon) && Number.isFinite(viewpoint.lat))
  };
}

function viewpointsFromScenario(scenario) {
  const roadViewpoints = loadGeneratedRoadViewpoints(scenario, projectRoot());
  return {
    sourceCaptureRun: null,
    viewpoints: buildViewpoints(scenario, {
      extraViewpoints: roadViewpoints,
      includeManual: true,
      includeRing: false
    })
  };
}

function requestParams(viewpoint) {
  const viewpointPitch = clampNumber(
    viewpoint.streetViewPitchDegrees ?? viewpoint.streetViewPitch,
    pitch,
    -90,
    90
  );
  const viewpointFov = clampNumber(
    viewpoint.streetViewFov ?? viewpoint.streetViewFovDegrees,
    fov,
    10,
    120
  );

  return {
    size,
    location: `${viewpoint.lat},${viewpoint.lon}`,
    heading: Math.round(viewpoint.headingDegrees ?? 0),
    pitch: viewpointPitch,
    fov: viewpointFov,
    radius,
    source,
    return_error_code: "true",
    key: apiKey
  };
}

async function fetchStreetViewMetadata(params) {
  const url = new URL("https://maps.googleapis.com/maps/api/streetview/metadata");
  appendParams(url, params);
  const response = await fetch(url);
  const body = await response.text();

  if (!response.ok) {
    throw new Error(
      `Street View metadata failed: ${response.status} ${response.statusText}. ${body.slice(0, 240)}`
    );
  }

  return JSON.parse(body);
}

async function downloadStreetViewImage(params, imagePath) {
  const url = new URL("https://maps.googleapis.com/maps/api/streetview");
  appendParams(url, params);
  const response = await fetch(url);

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `Street View image failed: ${response.status} ${response.statusText}. ${detail.slice(0, 240)}`
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(imagePath, buffer);
}

function appendParams(url, params) {
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, number));
}

function clampInteger(value, fallback, min, max) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, number));
}

function readArg(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) {
    return inline.slice(prefix.length);
  }

  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : null;
}

function clampSize(value) {
  const match = String(value).match(/^(\d{2,4})x(\d{2,4})$/);
  if (!match) {
    return "640x640";
  }

  const width = Math.max(100, Math.min(640, Number(match[1])));
  const height = Math.max(100, Math.min(640, Number(match[2])));
  return `${width}x${height}`;
}

function safeFileName(value) {
  return String(value)
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}
