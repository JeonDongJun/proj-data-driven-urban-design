import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { loadScenario, outputRoot, readJson, writeJson } from "./lib/config.mjs";
import { calculateVisualMetrics, compareVisualMetrics } from "./lib/cv-metrics.mjs";
import { proposalSummary } from "./lib/proposal.mjs";

const openRouterApiKey = process.env.OPENROUTER_API_KEY;
const model = process.env.OPENROUTER_MODEL || "google/gemini-3.1-flash-lite";
const openRouterBaseUrl =
  process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
const appTitle = process.env.OPENROUTER_APP_TITLE || "Namsan View Pipeline";
const httpReferer =
  process.env.OPENROUTER_HTTP_REFERER ||
  "https://github.com/JeonDongJun/proj-data-driven-urban-design";

if (!openRouterApiKey) {
  throw new Error("OPENROUTER_API_KEY is required for analysis.");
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
const perImageResults = [];
const jsonlPath = path.join(analysisDir, "image-analyses.jsonl");
fs.writeFileSync(jsonlPath, "");

for (const image of manifest.images) {
  console.log(`Analyzing ${image.index}/${manifest.images.length}: ${image.id}`);
  const proposalPath = path.join(runDir, image.imagePath);
  const baselinePath = image.baselineImagePath
    ? path.join(runDir, image.baselineImagePath)
    : null;
  const result = await analyzeImage(image, proposalPath, baselinePath);
  perImageResults.push(result);
  fs.appendFileSync(jsonlPath, `${JSON.stringify(result)}\n`);
}

const summary = await summarizeResults(perImageResults);
const reportPath = path.join(analysisDir, "report.md");
const summaryPath = path.join(analysisDir, "summary.json");
fs.writeFileSync(reportPath, normalizeReportMarkdown(summary.reportMarkdown));
writeJson(summaryPath, {
  provider: "openrouter",
  model,
  manifestPath,
  generatedAt: new Date().toISOString(),
  summary: summary.summaryJson,
  perImageResults
});

console.log(`Analysis complete: ${reportPath}`);

async function analyzeImage(image, proposalPath, baselinePath) {
  const proposalMetrics = calculateVisualMetrics(proposalPath, scenario);
  const baselineMetrics = baselinePath
    ? calculateVisualMetrics(baselinePath, scenario)
    : null;
  const comparisonMetrics = compareVisualMetrics(baselineMetrics, proposalMetrics);
  const prompt = buildPerImagePrompt(
    image,
    proposalMetrics,
    baselineMetrics,
    comparisonMetrics
  );
  const content = [{ type: "text", text: prompt }];

  if (baselinePath) {
    content.push({
      type: "image_url",
      image_url: { url: imageToDataUrl(baselinePath) }
    });
  }

  content.push({
    type: "image_url",
    image_url: { url: imageToDataUrl(proposalPath) }
  });

  const rawText = await chatCompletion({
    messages: [{ role: "user", content }],
    temperature: 0.15,
    responseFormat: { type: "json_object" }
  });

  return {
    imageId: image.id,
    imagePath: image.imagePath,
    baselineImagePath: image.baselineImagePath || null,
    provider: "openrouter",
    model,
    cv: {
      baseline: baselineMetrics,
      proposal: proposalMetrics,
      comparison: comparisonMetrics
    },
    modelJson: parseLooseJson(rawText),
    rawText
  };
}

async function summarizeResults(results) {
  const reportDate = formatKoreanDate(new Date());
  const prompt = [
    "너는 남산 주변 데이터 기반 도시설계 프로젝트의 경관성 검토 메모를 작성하는 도시분석가다.",
    "아래 JSONL 결과를 종합해 의사결정용 한국어 Markdown 보고서를 작성하라.",
    `보고서 일자는 반드시 ${reportDate}로 쓰고, 다른 날짜를 추정하거나 생성하지 마라.`,
    "반드시 다음 섹션을 포함하라: 종합 판단, 지표 요약, 조망점별 주요 리스크, 설계 조정안, 데이터 한계, 다음 수집 데이터.",
    "지표는 SVF, MVR, SDI, D/H Ratio, Skyline Rhythm을 중심으로 다룬다.",
    "보고서 끝에 ---JSON--- 줄을 넣고, 그 아래 compact JSON으로 overall_risk_1_to_5, go_no_go_signal, priority_mitigations, missing_evidence를 반환하라.",
    JSON.stringify(results, null, 2)
  ].join("\n\n");

  const raw = await chatCompletion({
    messages: [{ role: "user", content: prompt }],
    temperature: 0.15
  });
  const [reportMarkdown, jsonText] = raw.split("---JSON---");

  return {
    reportMarkdown: `${reportMarkdown.trim()}\n`,
    summaryJson: parseLooseJson(jsonText)
  };
}

function normalizeReportMarkdown(markdown) {
  const reportDate = formatKoreanDate(new Date());
  const lines = markdown.split(/\r?\n/);
  let replacedDate = false;
  const normalized = lines.map((line) => {
    if (/^\*\*일자:\*\*/.test(line.trim())) {
      replacedDate = true;
      return `**일자:** ${reportDate}`;
    }

    return line;
  });

  if (!replacedDate) {
    const insertAt = normalized.findIndex((line) => line.trim() === "---");
    const dateLine = `**일자:** ${reportDate}`;
    if (insertAt >= 0) {
      normalized.splice(insertAt, 0, dateLine, "");
    } else {
      normalized.unshift(dateLine, "");
    }
  }

  return `${normalized.join("\n").trim()}\n`;
}

function formatKoreanDate(date) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(date);
}

function buildPerImagePrompt(image, proposalMetrics, baselineMetrics, comparisonMetrics) {
  const hasBaseline = Boolean(baselineMetrics);
  const imageOrder = hasBaseline
    ? "첨부 이미지는 1) baseline: 가상건물 없음, 2) proposal: 가상건물 있음 순서다."
    : "첨부 이미지는 proposal: 가상건물 있음 단일 이미지다.";

  return [
    "너는 남산 주변 가상 건축물의 경관 영향을 평가하는 컴퓨터비전+도시설계 분석가다.",
    imageOrder,
    "이미지는 VWorld 3D 시뮬레이션 캡처이므로 실제 현장 사진이 아니라는 한계를 명시적으로 고려하라.",
    "아래 CV 사전계산값은 단순 픽셀 휴리스틱이며, 법정 심의 지표가 아니라 동일 카메라 조건에서 대안을 비교하기 위한 proxy다.",
    "절대값을 과잉 주장하지 말고 baseline/proposal의 상대 변화와 시각적 근거를 중심으로 판단하라.",
    "",
    "평가 지표 정의:",
    "- SVF: 시야 내 하늘 픽셀 비율. 개방감/답답함.",
    "- MVR: 시야 내 남산 능선/산지 조망 픽셀 비율. 산 조망 가림 정도.",
    "- SDI: 신축 전후 스카이라인 윤곽 차이. baseline이 있으면 전후 비교, 없으면 신축 매스의 skyline touch proxy.",
    "- D/H Ratio: 도로 폭 대비 건물 높이에서 오는 위압감. 이미지와 메타데이터 기반 정성 판단.",
    "- Skyline Rhythm: 스카이라인 높이 변화의 리듬감과 단절 여부.",
    "",
    "반환은 JSON만 하라. 키는 다음을 사용하라:",
    "viewpoint_id, visible_conditions, metrics, namsan_visibility, skyline_disruption, scale_harmony, pedestrian_visual_pressure, landscape_cultural_sensitivity, feasibility_implication, design_mitigations, confidence, limitations",
    "metrics 안에는 svf, mvr, sdi, dh_ratio, skyline_rhythm을 넣고 각 값에 score_1_to_5와 rationale_ko를 포함하라.",
    "",
    `Project: ${scenario.projectName}`,
    `Site: ${scenario.site.name}`,
    `Proposed buildings: ${proposalSummary(scenario)}`,
    `Viewpoint: ${image.id}. Note: ${image.note || "none"}`,
    `Viewpoint metadata: ${JSON.stringify(image.viewpoint || {})}`,
    `CV proposal metrics: ${JSON.stringify(proposalMetrics)}`,
    `CV baseline metrics: ${JSON.stringify(baselineMetrics)}`,
    `CV comparison metrics: ${JSON.stringify(comparisonMetrics)}`
  ].join("\n");
}

async function chatCompletion({ messages, temperature, responseFormat }) {
  const requestBody = {
    model,
    messages,
    temperature,
    ...(responseFormat ? { response_format: responseFormat } : {})
  };
  let response = await postOpenRouter(requestBody);
  let bodyText = await response.text();

  if (
    !response.ok &&
    responseFormat &&
    /response_format|json_object|structured/i.test(bodyText)
  ) {
    response = await postOpenRouter({
      model,
      messages,
      temperature
    });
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
    return content
      .map((part) => (typeof part === "string" ? part : part.text || ""))
      .join("");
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
