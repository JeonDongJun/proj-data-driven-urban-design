import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import {
  loadScenario,
  outputRoot,
  readJson,
  resolveFromRoot
} from "./lib/config.mjs";
import { proposedBuildings } from "./lib/proposal.mjs";
import { listen } from "./lib/static-server.mjs";
import { roadSettings } from "./lib/road-viewpoints.mjs";

const host = process.env.SERVER_HOST || process.env.CAPTURE_HOST || "127.0.0.1";
const port = Number(process.env.SERVER_PORT || 5174);
const vworldApiKey = process.env.VWORLD_API_KEY || "";
const vworldDomain = process.env.VWORLD_DOMAIN || host;
const publicDir = resolveFromRoot("public");
const outputsDir = outputRoot();
const jobs = new Map();
let activeJobId = null;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

const commandMap = {
  roads: { command: "npm", args: ["run", "roads"], label: "Generate road viewpoints" },
  "capture-baseline": {
    command: "npm",
    args: ["run", "capture:roads:baseline"],
    label: "Capture baseline/proposal road views"
  },
  analyze: { command: "npm", args: ["run", "analyze"], label: "Analyze latest capture" },
  streetview: {
    command: "npm",
    args: ["run", "streetview"],
    label: "Download Google Street View images"
  }
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${host}`);
    const pathname = decodeURIComponent(url.pathname);

    if (request.method === "GET" && pathname === "/") {
      servePublicFile(response, "dashboard.html");
      return;
    }

    if (request.method === "GET" && pathname === "/viewer") {
      serveViewer(response);
      return;
    }

    if (request.method === "GET" && pathname === "/scenario.json") {
      const { scenarioPath } = loadScenario();
      serveFile(response, scenarioPath);
      return;
    }

    if (request.method === "GET" && pathname.startsWith("/api/")) {
      await handleApiGet(pathname, response);
      return;
    }

    if (request.method === "POST" && pathname.startsWith("/api/run/")) {
      await handleRun(pathname.replace("/api/run/", ""), response);
      return;
    }

    if (request.method === "GET" && pathname.startsWith("/outputs/")) {
      const relativePath = pathname.replace(/^\/outputs\//, "");
      const filePath = path.resolve(outputsDir, relativePath);
      if (!filePath.startsWith(outputsDir)) {
        sendText(response, 403, "Forbidden");
        return;
      }
      serveFile(response, filePath);
      return;
    }

    if (request.method === "GET") {
      servePublicFile(response, pathname.slice(1));
      return;
    }

    sendJson(response, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(response, 500, { error: error.message });
  }
});

const baseUrl = await listen(server, host, port);
console.log(`Dashboard server: ${baseUrl}`);
console.log(`VWorld viewer: ${baseUrl}/viewer`);
console.log("Press Ctrl+C to stop.");

async function handleApiGet(pathname, response) {
  if (pathname === "/api/status") {
    const { scenario } = loadScenario();
    const latest = latestCapture();
    const generatedRoads = readOptionalJson(resolveFromRoot(roadSettings(scenario).outputPath));
    sendJson(response, 200, {
      projectName: scenario.projectName,
      site: scenario.site,
      proposedBuilding: scenario.proposedBuilding,
      proposedBuildings: proposedBuildings(scenario),
      hasVworldKey: Boolean(vworldApiKey),
      hasOpenRouterKey: Boolean(process.env.OPENROUTER_API_KEY),
      hasGoogleStreetViewKey: Boolean(
        process.env.GOOGLE_STREETVIEW_API_KEY || process.env.GOOGLE_MAPS_API_KEY
      ),
      roadViewpointCount: generatedRoads?.viewpoints?.length || 0,
      latestCapture: latest ? summarizeCapture(latest) : null,
      activeJobId
    });
    return;
  }

  if (pathname === "/api/scenario") {
    sendJson(response, 200, loadScenario().scenario);
    return;
  }

  if (pathname === "/api/road-viewpoints") {
    const { scenario } = loadScenario();
    sendJson(response, 200, readOptionalJson(resolveFromRoot(roadSettings(scenario).outputPath)) || {});
    return;
  }

  if (pathname === "/api/latest-capture") {
    const latest = latestCapture();
    sendJson(response, latest ? 200 : 404, latest ? latest.publicManifest : { error: "No latest capture" });
    return;
  }

  if (pathname === "/api/latest-analysis") {
    const latest = latestCapture();
    const analysis = latest ? latestAnalysis(latest.runDir) : null;
    sendJson(response, analysis ? 200 : 404, analysis || { error: "No latest analysis" });
    return;
  }

  if (pathname === "/api/jobs") {
    sendJson(response, 200, {
      activeJobId,
      jobs: [...jobs.values()].slice(-10).reverse()
    });
    return;
  }

  sendJson(response, 404, { error: "API not found" });
}

async function handleRun(commandName, response) {
  const commandConfig = commandMap[commandName];
  if (!commandConfig) {
    sendJson(response, 404, { error: `Unknown command: ${commandName}` });
    return;
  }

  if (activeJobId) {
    sendJson(response, 409, { error: "A job is already running", activeJobId });
    return;
  }

  const jobId = `${commandName}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const job = {
    id: jobId,
    commandName,
    label: commandConfig.label,
    status: "running",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    exitCode: null,
    output: []
  };
  jobs.set(jobId, job);
  activeJobId = jobId;

  const executable =
    process.platform === "win32" && commandConfig.command === "npm"
      ? "npm.cmd"
      : commandConfig.command;
  const child = spawn(executable, commandConfig.args, {
    cwd: process.cwd(),
    env: process.env,
    shell: false
  });

  child.stdout.on("data", (chunk) => appendJobOutput(job, chunk));
  child.stderr.on("data", (chunk) => appendJobOutput(job, chunk));
  child.on("close", (code) => {
    job.status = code === 0 ? "succeeded" : "failed";
    job.exitCode = code;
    job.finishedAt = new Date().toISOString();
    activeJobId = null;
  });

  sendJson(response, 202, job);
}

function appendJobOutput(job, chunk) {
  const text = maskSecret(chunk.toString(), vworldApiKey)
    .split(/\r?\n/)
    .filter(Boolean);
  job.output.push(...text);
  if (job.output.length > 250) {
    job.output.splice(0, job.output.length - 250);
  }
}

function latestCapture() {
  const latestPath = path.join(outputsDir, "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    return null;
  }

  const runDir = fs.readFileSync(latestPath, "utf8").trim();
  const manifestPath = path.join(runDir, "capture-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    return null;
  }

  const manifest = readJson(manifestPath);
  const runName = path.basename(runDir);
  const publicManifest = {
    ...manifest,
    runName,
    images: (manifest.images || []).map((image) => ({
      ...image,
      imageUrl: `/outputs/${runName}/${image.imagePath}`,
      baselineImageUrl: image.baselineImagePath
        ? `/outputs/${runName}/${image.baselineImagePath}`
        : null
    }))
  };

  return { runDir, runName, manifest, publicManifest };
}

function latestAnalysis(runDir) {
  const reportPath = path.join(runDir, "analysis", "report.md");
  const summaryPath = path.join(runDir, "analysis", "summary.json");

  if (!fs.existsSync(reportPath) && !fs.existsSync(summaryPath)) {
    return null;
  }

  return {
    reportMarkdown: fs.existsSync(reportPath)
      ? fs.readFileSync(reportPath, "utf8")
      : null,
    summary: fs.existsSync(summaryPath) ? readJson(summaryPath) : null
  };
}

function summarizeCapture(latest) {
  return {
    runName: latest.runName,
    createdAt: latest.manifest.createdAt,
    captureBaseline: Boolean(latest.manifest.captureBaseline),
    roadsOnly: Boolean(latest.manifest.roadsOnly),
    imageCount: latest.manifest.images?.length || 0
  };
}

function serveViewer(response) {
  const filePath = path.join(publicDir, "index.html");
  const runtimeJson = JSON.stringify({
    apiKey: vworldApiKey,
    domain: vworldDomain
  });
  const html = fs
    .readFileSync(filePath, "utf8")
    .replace('{"apiKey":"","domain":""}', runtimeJson);
  send(response, 200, html, "text/html; charset=utf-8");
}

function servePublicFile(response, relativePath) {
  const filePath = path.resolve(publicDir, relativePath || "dashboard.html");
  if (!filePath.startsWith(publicDir)) {
    sendText(response, 403, "Forbidden");
    return;
  }
  serveFile(response, filePath);
}

function serveFile(response, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendText(response, 404, "Not found");
    return;
  }

  const extension = path.extname(filePath);
  send(
    response,
    200,
    fs.readFileSync(filePath),
    MIME_TYPES[extension] || "application/octet-stream"
  );
}

function sendJson(response, statusCode, value) {
  send(response, statusCode, JSON.stringify(value, null, 2), "application/json; charset=utf-8");
}

function sendText(response, statusCode, value) {
  send(response, statusCode, value, "text/plain; charset=utf-8");
}

function send(response, statusCode, body, contentType) {
  response.writeHead(statusCode, {
    "content-type": contentType,
    "cache-control": "no-store"
  });
  response.end(body);
}

function readOptionalJson(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return readJson(filePath);
}

function maskSecret(value, secret) {
  if (!secret) {
    return value;
  }

  return value.split(secret).join("[VWORLD_API_KEY]");
}
