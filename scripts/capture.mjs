import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright";
import {
  ensureDir,
  loadScenario,
  outputRoot,
  projectRoot,
  resolveFromRoot,
  runId,
  writeJson
} from "./lib/config.mjs";
import { buildViewpoints } from "./lib/geo.mjs";
import { proposedBuildings } from "./lib/proposal.mjs";
import { loadGeneratedRoadViewpoints, roadSettings } from "./lib/road-viewpoints.mjs";
import { startStaticServer } from "./lib/static-server.mjs";

const host = process.env.CAPTURE_HOST || "127.0.0.1";
const port = Number(process.env.CAPTURE_PORT || 5173);
const vworldApiKey = process.env.VWORLD_API_KEY;
const vworldDomain = process.env.VWORLD_DOMAIN || host;

if (!vworldApiKey) {
  throw new Error("VWORLD_API_KEY is required. Copy .env.example to .env and add your key.");
}

const { scenario, scenarioPath } = loadScenario();
const roadsOnly = process.argv.includes("--roads-only");
const limit = readNumberArg("limit");
const captureBaseline =
  process.argv.includes("--baseline") || process.env.CAPTURE_BASELINE === "true";
const roadViewpoints = loadGeneratedRoadViewpoints(scenario, projectRoot());
const roadConfig = roadSettings(scenario);
const allViewpoints = buildViewpoints(scenario, {
  extraViewpoints: roadViewpoints,
  includeManual: !roadsOnly,
  includeRing: !roadsOnly
});
const viewpoints = limit ? allViewpoints.slice(0, limit) : allViewpoints;

if (!viewpoints.length) {
  const roadsHint = roadsOnly
    ? ` Run npm run roads first. Expected ${roadConfig.outputPath}.`
    : "";
  throw new Error(`No viewpoints configured or generated.${roadsHint}`);
}

if (roadConfig.enabled && !roadViewpoints.length) {
  console.log(`No generated road viewpoints loaded. Run npm run roads to create ${roadConfig.outputPath}.`);
}

const id = runId("capture");
const runDir = ensureDir(path.join(outputRoot(), id));
const imageDir = ensureDir(path.join(runDir, "images"));
const metadataPath = path.join(runDir, "capture-manifest.json");

const { server, baseUrl } = await startStaticServer({
  publicDir: resolveFromRoot("public"),
  scenarioPath,
  host,
  port,
  runtimeConfig: {
    vworldApiKey,
    vworldDomain
  }
});
const viewerUrl = new URL(baseUrl);

const browser = await chromium.launch({
  headless: true
});

const page = await browser.newPage({
  viewport: scenario.capture?.viewport || { width: 1440, height: 900 },
  deviceScaleFactor: 1
});

page.on("console", (message) => {
  if (["error", "warning"].includes(message.type())) {
    console.log(`[browser:${message.type()}] ${maskSecret(message.text(), vworldApiKey)}`);
  }
});

const manifest = {
  runId: id,
  createdAt: new Date().toISOString(),
  scenarioPath,
  viewerUrl: viewerUrl.toString().replace(vworldApiKey, "[VWORLD_API_KEY]"),
  projectName: scenario.projectName,
  site: scenario.site,
  proposedBuilding: scenario.proposedBuilding,
  proposedBuildings: proposedBuildings(scenario),
  viewport: scenario.capture?.viewport,
  roadsOnly,
  captureBaseline,
  roadViewpointsPath: roadConfig.outputPath,
  images: []
};

try {
  await page.goto(viewerUrl.toString(), {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });

  await page.waitForFunction(
    () => window.__captureReady === true || window.__captureError,
    null,
    { timeout: 90000 }
  );

  const setupError = await page.evaluate(() => window.__captureError || null);
  if (setupError) {
    throw new Error(setupError);
  }

  for (const [index, viewpoint] of viewpoints.entries()) {
    console.log(`Capturing ${index + 1}/${viewpoints.length}: ${viewpoint.id}`);
    let baselineImagePath = null;
    let cameraState = null;

    if (captureBaseline) {
      await page.evaluate(() => window.__setProposalVisible(false));
      cameraState = await page.evaluate((vp) => window.__captureViewpoint(vp), viewpoint);
      const baselineName = `${String(index + 1).padStart(2, "0")}_${safeFileName(
        viewpoint.id
      )}_baseline.png`;
      baselineImagePath = path.join(imageDir, baselineName);
      await page.screenshot({ path: baselineImagePath, fullPage: false });

      await page.evaluate(() => window.__setProposalVisible(true));
      await page.waitForTimeout(scenario.capture?.visibilitySettleMs ?? 1200);
    } else {
      await page.evaluate(() => window.__setProposalVisible(true));
      cameraState = await page.evaluate((vp) => window.__captureViewpoint(vp), viewpoint);
    }

    const imageName = `${String(index + 1).padStart(2, "0")}_${safeFileName(
      viewpoint.id
    )}${captureBaseline ? "_proposal" : ""}.png`;
    const imagePath = path.join(imageDir, imageName);
    await page.screenshot({ path: imagePath, fullPage: false });

    manifest.images.push({
      index: index + 1,
      id: viewpoint.id,
      note: viewpoint.note,
      generated: Boolean(viewpoint.generated),
      viewpoint,
      cameraState,
      baselineImagePath: baselineImagePath
        ? path.relative(runDir, baselineImagePath).replaceAll("\\", "/")
        : null,
      imagePath: path.relative(runDir, imagePath).replaceAll("\\", "/")
    });
  }

  writeJson(metadataPath, manifest);
  fs.writeFileSync(path.join(outputRoot(), "latest-capture.txt"), `${runDir}\n`);
  console.log(`Capture complete: ${runDir}`);
} finally {
  await browser.close();
  server.close();
}

function safeFileName(value) {
  return String(value)
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

function maskSecret(value, secret) {
  if (!secret) {
    return value;
  }

  return value.split(secret).join("[VWORLD_API_KEY]");
}

function readNumberArg(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  const rawValue = inline
    ? inline.slice(prefix.length)
    : process.argv.includes(`--${name}`)
      ? process.argv[process.argv.indexOf(`--${name}`) + 1]
      : null;
  const value = Number(rawValue);
  return Number.isInteger(value) && value > 0 ? value : null;
}
