import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import OpenAI from "openai";
import { loadScenario, outputRoot, readJson, writeJson } from "./lib/config.mjs";

const openaiApiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";

if (!openaiApiKey) {
  throw new Error("OPENAI_API_KEY is required for analysis.");
}

const explicitManifest = process.argv[2];
const manifestPath = explicitManifest
  ? path.resolve(explicitManifest)
  : latestManifestPath();

const manifest = readJson(manifestPath);
const runDir = path.dirname(manifestPath);
const analysisDir = path.join(runDir, "analysis");
fs.mkdirSync(analysisDir, { recursive: true });

const { scenario } = loadScenario();
const client = new OpenAI({ apiKey: openaiApiKey });

const perImageResults = [];
const jsonlPath = path.join(analysisDir, "image-analyses.jsonl");
fs.writeFileSync(jsonlPath, "");

for (const image of manifest.images) {
  console.log(`Analyzing ${image.index}/${manifest.images.length}: ${image.id}`);
  const imagePath = path.join(runDir, image.imagePath);
  const result = await analyzeImage(image, imagePath);
  perImageResults.push(result);
  fs.appendFileSync(jsonlPath, `${JSON.stringify(result)}\n`);
}

const summary = await summarizeResults(perImageResults);
const reportPath = path.join(analysisDir, "report.md");
const summaryPath = path.join(analysisDir, "summary.json");
fs.writeFileSync(reportPath, summary.reportMarkdown);
writeJson(summaryPath, {
  model,
  manifestPath,
  generatedAt: new Date().toISOString(),
  summary: summary.summaryJson,
  perImageResults
});

console.log(`Analysis complete: ${reportPath}`);

async function analyzeImage(image, imagePath) {
  const dataUrl = imageToDataUrl(imagePath);
  const prompt = [
    "You are helping an urban design studio evaluate a proposed building near Namsan, Seoul.",
    "Analyze only what is visible in this simulated eye-level image.",
    "Return compact JSON with these keys: viewpoint_id, visible_conditions, skyline_or_ridgeline_risk, scale_harmony, pedestrian_visual_pressure, landscape_cultural_sensitivity, feasibility_implication, design_mitigations, confidence.",
    "Use Korean for all narrative values. Use risk scores from 1 low to 5 high where useful.",
    `Project: ${scenario.projectName}`,
    `Site: ${scenario.site.name}`,
    `Proposed building: ${scenario.proposedBuilding.name}, height ${scenario.proposedBuilding.heightMeters}m`,
    `Viewpoint: ${image.id}. Note: ${image.note || "none"}`
  ].join("\n");

  const response = await client.responses.create({
    model,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: prompt },
          { type: "input_image", image_url: dataUrl }
        ]
      }
    ],
    temperature: 0.2
  });

  return {
    imageId: image.id,
    imagePath: image.imagePath,
    model,
    rawText: response.output_text
  };
}

async function summarizeResults(results) {
  const prompt = [
    "You are preparing a concise Korean urban-design feasibility memo for a Namsan-area project.",
    "Synthesize the per-view image analyses into a decision-oriented report.",
    "Return Markdown with sections: Executive judgment, Key visual risks, Design recommendations, Data limitations, Next data to collect.",
    "Also include a compact JSON object after a line containing exactly ---JSON--- with keys: overall_risk_1_to_5, go_no_go_signal, priority_mitigations, missing_evidence.",
    JSON.stringify(results, null, 2)
  ].join("\n\n");

  const response = await client.responses.create({
    model,
    input: prompt,
    temperature: 0.2
  });

  const raw = response.output_text;
  const [reportMarkdown, jsonText] = raw.split("---JSON---");

  return {
    reportMarkdown: `${reportMarkdown.trim()}\n`,
    summaryJson: parseLooseJson(jsonText)
  };
}

function imageToDataUrl(imagePath) {
  const buffer = fs.readFileSync(imagePath);
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

function latestManifestPath() {
  const latestPath = path.join(outputRoot(), "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    throw new Error(
      "No latest capture found. Run npm run capture first or pass a manifest path."
    );
  }

  const runDir = fs.readFileSync(latestPath, "utf8").trim();
  return path.join(runDir, "capture-manifest.json");
}

function parseLooseJson(value) {
  if (!value) {
    return null;
  }

  const firstBrace = value.indexOf("{");
  const lastBrace = value.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    return null;
  }

  try {
    return JSON.parse(value.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
}
