import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { calculateVisualMetrics } from "./lib/cv-metrics.mjs";
import { ensureDir, loadScenario, outputRoot, readJson, writeJson } from "./lib/config.mjs";

const openRouterApiKey = process.env.OPENROUTER_API_KEY;
const model = process.env.OPENROUTER_MODEL || "google/gemini-3.1-flash-lite";
const openRouterBaseUrl =
  process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
const appTitle = process.env.OPENROUTER_APP_TITLE || "Urban View Feasibility Pipeline";
const httpReferer =
  process.env.OPENROUTER_HTTP_REFERER ||
  "https://github.com/JeonDongJun/proj-data-driven-urban-design";
const manifestPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : latestStreetViewManifestPath();

if (!openRouterApiKey) {
  throw new Error("OPENROUTER_API_KEY is required for Street View image analysis.");
}

const manifest = readJson(manifestPath);
const runDir = path.dirname(manifestPath);
const { scenario } = loadScenario();
const targetMountainName = scenario.analysis?.targetMountainName || "Bukhansan";
const targetVisibilityMetricKey =
  scenario.analysis?.targetVisibilityMetricKey || inferVisibilityMetricKey(targetMountainName);
const analysisDir = ensureDir(path.join(runDir, "analysis-streetview"));
const jsonlPath = path.join(analysisDir, "image-analyses.jsonl");
fs.writeFileSync(jsonlPath, "");

const perImageResults = [];

for (const image of manifest.images || []) {
  if (!image.imagePath) {
    continue;
  }

  console.log(`Analyzing Street View ${image.index}: ${image.id}`);
  const imagePath = path.join(runDir, image.imagePath);
  const metrics = calculateVisualMetrics(imagePath, scenario);
  const result = await analyzeStreetViewImage(image, imagePath, metrics);
  perImageResults.push(result);
  fs.appendFileSync(jsonlPath, `${JSON.stringify(result)}\n`);
}

const summary = await summarizeResults(perImageResults);
const summaryPath = path.join(analysisDir, "summary.json");
const reportPath = path.join(analysisDir, "report.md");

writeJson(summaryPath, {
  provider: "openrouter",
  model,
  manifestPath,
  generatedAt: new Date().toISOString(),
  site: manifest.site,
  summary: summary.summaryJson,
  perImageResults
});
fs.writeFileSync(reportPath, `${summary.reportMarkdown.trim()}\n`);

console.log(`Street View analysis complete: ${reportPath}`);

async function analyzeStreetViewImage(image, imagePath, metrics) {
  const prompt = [
    `너는 ${targetMountainName} 조망과 주변 개발 맥락을 검토하는 도시설계/경관 분석가다.`,
    "첨부 이미지는 Google Street View 현황 이미지이며, 가상 건물은 포함되지 않는다.",
    `목표는 대상지가 ${targetMountainName} 조망·통경축 지표 분석에 적합한 케이스인지 판단하는 것이다.`,
    "아래 CV 값은 단순 픽셀 proxy다. 하늘/녹지/능선은 조명·가로수·건물색에 민감하므로 절대값이 아니라 보조 근거로만 사용하라.",
    "",
    "지표 정의:",
    `- ${targetVisibilityMetricKey}: 이미지에서 ${targetMountainName}/산지/능선/대표 랜드마크가 실제로 읽히는 정도. 1 낮음, 5 높음.`,
    `- view_corridor_openness: ${targetMountainName} 방향으로 시야가 수평적으로 열리는 정도. 1 폐쇄, 5 개방.`,
    "- ridge_obstruction_risk: 기존 건물·수목·전선·지형이 능선을 가리는 위험. 1 낮음, 5 높음.",
    "- sky_visibility: 하늘 개방감. 1 낮음, 5 높음.",
    "- massive_frontage_risk: 연속 건물 입면이 화면 폭을 지배하는 정도. 1 낮음, 5 높음.",
    "- mountain_side_lowrise_relevance: 산 인접부 저층/중저층 배치 논리를 설명하기 좋은 정도. 1 낮음, 5 높음.",
    "- terrain_conformity_relevance: 경사지·고저차·계단식 배치 논리를 설명하기 좋은 정도. 1 낮음, 5 높음.",
    "",
    "반환은 JSON만 하라. 키는 다음을 사용하라:",
    "viewpoint_id, visible_conditions, metrics, worth_followup, useful_for_presentation, recommended_next_step, limitations_ko, one_sentence_takeaway_ko",
    `metrics 안에는 ${targetVisibilityMetricKey}, view_corridor_openness, ridge_obstruction_risk, sky_visibility, massive_frontage_risk, mountain_side_lowrise_relevance, terrain_conformity_relevance를 넣어라.`,
    "각 지표에는 score_1_to_5와 rationale_ko를 넣고, rationale_ko는 지표별 1문장으로 짧게 작성하라.",
    "",
    `Project: ${scenario.projectName}`,
    `Site: ${scenario.site.name}`,
    `Viewpoint: ${image.id}`,
    `Viewpoint metadata: ${JSON.stringify(image.viewpoint || {})}`,
    `Street View metadata: ${JSON.stringify(image.metadata || {})}`,
    `CV proxy metrics: ${JSON.stringify(streetViewPromptMetrics(metrics))}`
  ].join("\n");

  const rawText = await chatCompletion({
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageToDataUrl(imagePath) } }
        ]
      }
    ],
    temperature: 0.12,
    responseFormat: { type: "json_object" },
    maxTokens: 1600
  });

  return {
    imageId: image.id,
    imagePath: image.imagePath,
    provider: "openrouter",
    model,
    cv: metrics,
    streetViewMetadata: image.metadata || null,
    modelJson: parseLooseJson(rawText),
    rawText
  };
}

async function summarizeResults(results) {
  const compact = results.map((result) => ({
    imageId: result.imageId,
    cv: {
      svf: result.cv.svf,
      target_visibility_proxy: result.cv.mvr_proxy,
      skyline_rhythm_proxy: result.cv.skyline_rhythm_proxy
    },
    modelJson: result.modelJson
  }));
  const prompt = [
    "너는 데이터 기반 도시설계 수업 발표를 준비하는 도시분석가다.",
    `아래 Google Street View 분석 결과를 종합해, ${scenario.site?.name || "대상지"} 케이스가 ${targetMountainName} 조망 분석 또는 후속 VWorld/Cesium 대안 분석으로 넘어갈 가치가 있는지 판단하라.`,
    "한국어 Markdown으로 작성하라.",
    "반드시 다음 섹션을 포함하라: 결론, Street View에서 보이는 근거, 유효한 지표, 방어 논리, 다음 단계.",
    "보고서 끝에 ---JSON--- 줄을 넣고 compact JSON으로 target, worth_followup, recommended_viewpoints, key_metrics, caveats를 반환하라.",
    `Target: ${targetMountainName}`,
    JSON.stringify(compact, null, 2)
  ].join("\n\n");

  const raw = await chatCompletion({
    messages: [{ role: "user", content: prompt }],
    temperature: 0.12,
    maxTokens: 2200
  });
  const [reportMarkdown, jsonText] = raw.split("---JSON---");

  return {
    reportMarkdown,
    summaryJson: parseLooseJson(jsonText)
  };
}

async function chatCompletion({ messages, temperature, responseFormat, maxTokens }) {
  const requestBody = {
    model,
    messages,
    temperature,
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
    ...(responseFormat ? { response_format: responseFormat } : {})
  };
  let response = await postOpenRouter(requestBody);
  let bodyText = await response.text();

  if (
    !response.ok &&
    responseFormat &&
    /response_format|json_object|structured/i.test(bodyText)
  ) {
    response = await postOpenRouter({ model, messages, temperature });
    bodyText = await response.text();
  }

  if (!response.ok) {
    throw new Error(
      `OpenRouter request failed: ${response.status} ${response.statusText}. ${bodyText.slice(0, 500)}`
    );
  }

  const body = JSON.parse(bodyText);
  const content = body.choices?.[0]?.message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === "string" ? part : part.text || "")).join("");
  }

  throw new Error(`OpenRouter response did not include message content: ${bodyText.slice(0, 500)}`);
}

async function postOpenRouter(body) {
  return fetch(`${openRouterBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${openRouterApiKey}`,
      "content-type": "application/json",
      "http-referer": httpReferer,
      "x-title": appTitle,
      "x-openrouter-title": appTitle
    },
    body: JSON.stringify(body)
  });
}

function imageToDataUrl(imagePath) {
  const buffer = fs.readFileSync(imagePath);
  const extension = imagePath.toLowerCase().endsWith(".png") ? "png" : "jpeg";
  return `data:image/${extension};base64,${buffer.toString("base64")}`;
}

function streetViewPromptMetrics(metrics) {
  return {
    width: metrics.width,
    height: metrics.height,
    analyzedPixelRatio: metrics.analyzedPixelRatio,
    svf: metrics.svf,
    mvr_proxy: metrics.mvr_proxy,
    skyline_rhythm_proxy: metrics.skyline_rhythm_proxy,
    skyline_height_variability: metrics.skyline_height_variability,
    notes: [
      "These are Street View existing-condition proxies only.",
      "SVF approximates blue-sky pixel ratio.",
      "MVR proxy approximates green mountain/vegetation pixels and is not semantic Bukhansan segmentation.",
      "Proposal-colored building metrics are intentionally excluded because this image has no virtual building."
    ]
  };
}

function inferVisibilityMetricKey(targetName) {
  if (/namsan|남산/i.test(targetName)) {
    return "namsan_visibility";
  }

  if (/bukhansan|북한산/i.test(targetName)) {
    return "bukhansan_visibility";
  }

  return "target_mountain_visibility";
}

function latestStreetViewManifestPath() {
  const latestPath = path.join(outputRoot(), "latest-streetview.txt");
  if (!fs.existsSync(latestPath)) {
    throw new Error("No latest Street View capture found. Run npm run streetview first.");
  }

  const runDir = fs.readFileSync(latestPath, "utf8").trim();
  return path.join(runDir, "streetview-manifest.json");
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
