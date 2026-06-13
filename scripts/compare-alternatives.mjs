import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { ensureDir, outputRoot, readJson, writeJson } from "./lib/config.mjs";

const [leftArg, rightArg] = process.argv.slice(2);

if (!leftArg || !rightArg) {
  throw new Error(
    "Usage: node scripts/compare-alternatives.mjs <7f run dir|summary.json> <15f run dir|summary.json>"
  );
}

const leftPath = resolveSummaryPath(leftArg);
const rightPath = resolveSummaryPath(rightArg);
const left = readJson(leftPath);
const right = readJson(rightPath);
const comparison = compareSummaries(left, right);
const outDir = ensureDir(path.join(outputRoot(), "comparisons"));
const outStem = `${safeName(leftLabel(leftPath))}_vs_${safeName(leftLabel(rightPath))}`;
const jsonPath = path.join(outDir, `${outStem}.json`);
const mdPath = path.join(outDir, `${outStem}.md`);

writeJson(jsonPath, comparison);
fs.writeFileSync(mdPath, renderMarkdown(comparison));

console.log(`Comparison written: ${mdPath}`);
console.log(`Comparison JSON: ${jsonPath}`);

function resolveSummaryPath(value) {
  const resolved = path.resolve(value);
  if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
    return path.join(resolved, "analysis", "summary.json");
  }

  return resolved;
}

function compareSummaries(left, right) {
  const leftById = new Map(left.perImageResults.map((item) => [item.imageId, item]));
  const rightById = new Map(right.perImageResults.map((item) => [item.imageId, item]));
  const ids = [...leftById.keys()].filter((id) => rightById.has(id));
  const metrics = ["svf", "mvr", "sdi", "dh_ratio", "skyline_rhythm"];
  const rows = ids.map((id) => {
    const leftItem = leftById.get(id);
    const rightItem = rightById.get(id);
    const scores = Object.fromEntries(
      metrics.map((metric) => {
        const leftScore = leftItem.modelJson?.metrics?.[metric]?.score_1_to_5 ?? null;
        const rightScore = rightItem.modelJson?.metrics?.[metric]?.score_1_to_5 ?? null;
        return [
          metric,
          {
            left: leftScore,
            right: rightScore,
            delta: Number.isFinite(leftScore) && Number.isFinite(rightScore)
              ? round(rightScore - leftScore)
              : null
          }
        ];
      })
    );

    return {
      id,
      scores,
      cv: {
        left: leftItem.cv?.comparison || null,
        right: rightItem.cv?.comparison || null,
        sdi_proxy_delta: round(
          (rightItem.cv?.comparison?.sdi_proxy || 0) -
            (leftItem.cv?.comparison?.sdi_proxy || 0)
        ),
        mvr_delta_difference: round(
          (rightItem.cv?.comparison?.mvr_delta || 0) -
            (leftItem.cv?.comparison?.mvr_delta || 0)
        ),
        svf_delta_difference: round(
          (rightItem.cv?.comparison?.svf_delta || 0) -
            (leftItem.cv?.comparison?.svf_delta || 0)
        )
      }
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    left: {
      label: "7-story alternative",
      model: left.model,
      manifestPath: left.manifestPath,
      summary: left.summary,
      averages: averageScores(left.perImageResults, metrics)
    },
    right: {
      label: "15-story alternative",
      model: right.model,
      manifestPath: right.manifestPath,
      summary: right.summary,
      averages: averageScores(right.perImageResults, metrics)
    },
    deltas: Object.fromEntries(
      metrics.map((metric) => [
        metric,
        round(
          averageScores(right.perImageResults, metrics)[metric] -
            averageScores(left.perImageResults, metrics)[metric]
        )
      ])
    ),
    sharedViewpointCount: rows.length,
    rows
  };
}

function averageScores(items, metrics) {
  return Object.fromEntries(
    metrics.map((metric) => {
      const values = items
        .map((item) => item.modelJson?.metrics?.[metric]?.score_1_to_5)
        .filter((value) => Number.isFinite(value));
      return [
        metric,
        values.length
          ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
          : null
      ];
    })
  );
}

function renderMarkdown(comparison) {
  const metricLabels = {
    svf: "SVF",
    mvr: "MVR",
    sdi: "SDI",
    dh_ratio: "D/H",
    skyline_rhythm: "Skyline Rhythm"
  };
  const metrics = Object.keys(metricLabels);
  const lines = [
    "# 신당9구역 7층안 / 15층안 경관 지표 비교",
    "",
    "이 비교는 동일 조망점, 동일 카메라 조건에서 두 대안의 상대 차이를 보기 위한 초기 검토용 proxy입니다.",
    "",
    "## 평균 점수",
    "",
    "| 지표 | 7층안 | 15층안 | 15층-7층 |",
    "| --- | ---: | ---: | ---: |",
    ...metrics.map((metric) => {
      const left = comparison.left.averages[metric];
      const right = comparison.right.averages[metric];
      const delta = comparison.deltas[metric];
      return `| ${metricLabels[metric]} | ${fmt(left)} | ${fmt(right)} | ${fmt(delta)} |`;
    }),
    "",
    "## 조망점별 비교",
    "",
    "| 조망점 | MVR 변화 | SDI 변화 | D/H 변화 | CV SDI proxy 변화 |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...comparison.rows.map((row) => {
      return `| ${row.id} | ${fmt(row.scores.mvr.delta)} | ${fmt(row.scores.sdi.delta)} | ${fmt(row.scores.dh_ratio.delta)} | ${fmt(row.cv.sdi_proxy_delta)} |`;
    }),
    "",
    "## 발표용 해석",
    "",
    "- 점수는 절대적 법정 판단이 아니라 대안 간 상대 비교용입니다.",
    "- 15층안에서 MVR, SDI, D/H가 악화되는 조망점은 높이 완화에 따른 경관 리스크를 보여주는 핵심 컷입니다.",
    "- 최종 판단에는 실제 정비구역 경계, 고시도면 기반 배치, 정밀 viewshed, 현장 사진 검증이 추가되어야 합니다.",
    ""
  ];
  return lines.join("\n");
}

function fmt(value) {
  return Number.isFinite(value) ? value.toFixed(2) : "-";
}

function round(value) {
  return Number.isFinite(value) ? Number(value.toFixed(4)) : null;
}

function leftLabel(filePath) {
  return path.basename(path.dirname(path.dirname(filePath))) || path.basename(filePath);
}

function safeName(value) {
  return String(value).replace(/[^a-z0-9가-힣._-]+/gi, "_").replace(/^_+|_+$/g, "");
}
