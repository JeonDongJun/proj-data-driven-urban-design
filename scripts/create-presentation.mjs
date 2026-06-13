import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import pptxgen from "pptxgenjs";
import { PNG } from "pngjs";
import { outputRoot, readJson } from "./lib/config.mjs";

const explicitRunDir = process.argv[2] ? path.resolve(process.argv[2]) : latestRunDir();
const manifestPath = path.join(explicitRunDir, "capture-manifest.json");
const summaryPath = path.join(explicitRunDir, "analysis", "summary.json");
const outDir = path.join(outputRoot(), "presentation");
const pptxPath = path.join(outDir, "namsan-view-feasibility-draft.pptx");
const outlinePath = path.join(outDir, "presentation-outline.md");

const manifest = readJson(manifestPath);
const analysis = readJson(summaryPath);
const results = analysis.perImageResults || [];
const byId = new Map(results.map((item) => [item.imageId, item]));
const metricKeys = ["svf", "mvr", "sdi", "dh_ratio", "skyline_rhythm"];
const metricLabels = {
  svf: "SVF",
  mvr: "MVR",
  sdi: "SDI",
  dh_ratio: "D/H",
  skyline_rhythm: "Skyline Rhythm"
};
const metricDescriptions = {
  svf: "시야 내 하늘 픽셀 비율",
  mvr: "시야 내 남산/산지 조망 비율",
  sdi: "신축 전후 스카이라인 윤곽 변화",
  dh_ratio: "도로 폭 대비 건물 높이 체감",
  skyline_rhythm: "스카이라인 높이 변화의 리듬"
};
const avgScores = averageScores(results);
const riskRanking = rankedRisks(results);
const imagesDir = path.join(explicitRunDir, "images");

fs.mkdirSync(outDir, { recursive: true });

const pptx = new pptxgen();
pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
pptx.layout = "WIDE";
pptx.author = "Namsan View Pipeline";
pptx.subject = "Data-driven urban design presentation draft";
pptx.title = "Namsan View Feasibility Scan";
pptx.company = "Data-driven Urban Design";
pptx.lang = "ko-KR";
pptx.theme = {
  headFontFace: "Malgun Gothic",
  bodyFontFace: "Malgun Gothic",
  lang: "ko-KR"
};

const C = {
  ink: "16202A",
  muted: "5B6572",
  pale: "F4F7FA",
  line: "D8E1EA",
  blue: "2563EB",
  green: "2A9D8F",
  orange: "F05A28",
  red: "C2410C",
  yellow: "F2B705",
  white: "FFFFFF",
  dark: "101820"
};

slideTitle();
slideContents();
slideQuestion();
slideScenario();
slidePipeline();
slideViewpoints();
slideMetrics();
slideBeforeAfter("road_02_동호로24길");
slideResults();
slideRiskViews();
slideDesignActions();
slideLimitations();
slideConclusion();

writeOutline();
await pptx.writeFile({ fileName: pptxPath });
console.log(`Presentation written: ${pptxPath}`);
console.log(`Outline written: ${outlinePath}`);

function slideTitle() {
  const slide = pptx.addSlide();
  slide.background = { color: C.dark };
  addImageCover(slide, proposalImage("road_02_동호로24길"), 0, 0, 13.333, 7.5);
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 7.5,
    fill: { color: C.dark, transparency: 20 },
    line: { color: C.dark, transparency: 100 }
  });
  slide.addText("데이터 기반 도시설계", {
    x: 0.75,
    y: 0.65,
    w: 5.4,
    h: 0.35,
    color: C.white,
    fontSize: 14,
    bold: true,
    margin: 0
  });
  slide.addText("남산 조망 경관성 검토", {
    x: 0.75,
    y: 2.1,
    w: 7.5,
    h: 1.1,
    color: C.white,
    fontSize: 38,
    bold: true,
    breakLine: false,
    margin: 0
  });
  slide.addText("앰배서더 서울 풀만 호텔 주변 가상 신축 매스 타당성 분석", {
    x: 0.78,
    y: 3.25,
    w: 8.8,
    h: 0.45,
    color: "E8EEF6",
    fontSize: 16,
    margin: 0
  });
  addTag(slide, "VWorld 3D + GIS + CV + OpenRouter", 0.78, 4.05, 3.7, C.orange);
  addFooter(slide, "Data-driven Urban Design Project", true);
}

function slideContents() {
  const slide = baseSlide("목차", "발표는 문제 정의에서 의사결정까지 한 번에 흐르도록 구성합니다.");
  const items = [
    ["1", "문제 설정", "남산 조망권과 신축 매스 타당성"],
    ["2", "데이터 파이프라인", "GIS 도로 시점, VWorld 캡처, CV/LLM 분석"],
    ["3", "평가 지표", "SVF, MVR, SDI, D/H Ratio, Skyline Rhythm"],
    ["4", "분석 결과", "조건부 승인과 고위험 조망점"],
    ["5", "설계 조정안", "높이, 후퇴, 입면, 추가 검증"]
  ];
  items.forEach((item, i) => {
    const y = 1.6 + i * 0.82;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: 0.95,
      y,
      w: 0.42,
      h: 0.42,
      fill: { color: C.blue },
      line: { color: C.blue }
    });
    slide.addText(item[0], {
      x: 0.95,
      y: y + 0.08,
      w: 0.42,
      h: 0.2,
      color: C.white,
      fontSize: 9,
      bold: true,
      align: "center",
      margin: 0
    });
    slide.addText(item[1], {
      x: 1.6,
      y: y - 0.02,
      w: 2.4,
      h: 0.32,
      color: C.ink,
      fontSize: 18,
      bold: true,
      margin: 0
    });
    slide.addText(item[2], {
      x: 4.0,
      y: y,
      w: 6.2,
      h: 0.3,
      color: C.muted,
      fontSize: 13,
      margin: 0
    });
  });
  addCallout(slide, "핵심 메시지", "가상 매스는 기존 고밀도 맥락에는 일부 수용 가능하지만, 남산 조망축이 걸리는 지점에서는 조건부 설계 조정이 필요합니다.", 0.95, 6.0, 11.3, 0.75, C.orange);
}

function slideQuestion() {
  const slide = baseSlide("문제 설정", "특정 위치에 건물을 올렸을 때 주변 보행 시점에서 남산 조망과 도시 스카이라인이 어떻게 달라지는가?");
  addImageContain(slide, proposalImage("road_02_동호로24길"), 6.85, 1.35, 5.65, 4.1);
  addStat(slide, "대상지", "Ambassador Seoul Pullman 주변", 0.95, 1.45, C.blue);
  addStat(slide, "가상 매스", "70m 높이 / 반투명 주황 매스", 0.95, 2.45, C.orange);
  addStat(slide, "의사결정", "Go / Conditional / No-go", 0.95, 3.45, C.green);
  slide.addText("분석 질문", {
    x: 0.95,
    y: 4.75,
    w: 1.6,
    h: 0.25,
    fontSize: 12,
    bold: true,
    color: C.muted,
    margin: 0
  });
  bulletList(slide, [
    "남산 능선과 N서울타워 조망을 어느 정도 가리는가?",
    "기존 건물군의 높이 리듬과 조화되는가?",
    "보행자 시점에서 위압감이 증가하는가?"
  ], 0.95, 5.15, 5.2, 1.35);
}

function slideScenario() {
  const slide = baseSlide("시나리오 정의", "수업 프로젝트 단계에서는 실제 인허가 판단보다 반복 가능한 검토 프레임을 만드는 것이 중요합니다.");
  addCard(slide, "위치", [
    "127.0024757, 37.5600891",
    "앰배서더 서울 풀만 호텔 주변",
    "남산 동측 도시 조직과 인접"
  ], 0.75, 1.35, 3.75, 2.05, C.blue);
  addCard(slide, "가상 건물", [
    "높이 70m",
    "baseHeight 80m",
    "사각형 footprint를 Cesium entity로 생성"
  ], 4.8, 1.35, 3.75, 2.05, C.orange);
  addCard(slide, "촬영 통제", [
    "도로 기반 조망점 12개",
    "baseline/proposal 쌍 캡처",
    "VWorld 3D 타일 충돌 방지를 위해 저고도 검토 시점 보정"
  ], 8.85, 1.35, 3.75, 2.05, C.green);
  addImageContain(slide, proposalImage("road_06_steps"), 0.75, 4.0, 5.6, 2.75);
  addImageContain(slide, proposalImage("road_12_residential"), 6.95, 4.0, 5.6, 2.75);
}

function slidePipeline() {
  const slide = baseSlide("분석 파이프라인", "지도 시뮬레이션과 이미지 기반 판단을 연결해 경관성 의사결정 자료를 생성합니다.");
  const steps = [
    ["1", "GIS 도로 후보", "OSM/Overpass에서 보행 가능 도로 샘플링"],
    ["2", "VWorld 3D 캡처", "가상 매스 전/후 장면 자동 스크린샷"],
    ["3", "CV 프록시", "하늘·산지·스카이라인 픽셀 휴리스틱"],
    ["4", "OpenRouter 분석", "시각 판단과 도시설계 언어로 해석"],
    ["5", "의사결정 리포트", "리스크와 설계 조정안 도출"]
  ];
  steps.forEach((step, i) => {
    const x = 0.65 + i * 2.52;
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 2.15,
      w: 2.15,
      h: 2.0,
      rectRadius: 0.08,
      fill: { color: i === 1 ? "FFF1EA" : C.pale },
      line: { color: i === 1 ? C.orange : C.line, width: 1.2 }
    });
    slide.addText(step[0], {
      x: x + 0.18,
      y: 2.36,
      w: 0.38,
      h: 0.32,
      fontSize: 14,
      bold: true,
      color: i === 1 ? C.orange : C.blue,
      margin: 0
    });
    slide.addText(step[1], {
      x: x + 0.18,
      y: 2.85,
      w: 1.75,
      h: 0.48,
      fontSize: 15,
      bold: true,
      color: C.ink,
      margin: 0
    });
    slide.addText(step[2], {
      x: x + 0.18,
      y: 3.45,
      w: 1.75,
      h: 0.42,
      fontSize: 9.5,
      color: C.muted,
      fit: "shrink",
      margin: 0
    });
    if (i < steps.length - 1) {
      slide.addShape(pptx.ShapeType.rightArrow, {
        x: x + 2.2,
        y: 2.88,
        w: 0.42,
        h: 0.55,
        fill: { color: C.line },
        line: { color: C.line }
      });
    }
  });
  addCallout(slide, "자동화 포인트", "도로 시점 생성 → 캡처 → 분석 리포트까지 같은 scenario.json을 기준으로 반복 실행됩니다.", 1.1, 5.45, 11.1, 0.72, C.blue);
}

function slideViewpoints() {
  const slide = baseSlide("GIS 조망점 생성", "도로 위에서 사람이 실제로 다닐 가능성이 있는 지점을 후보로 만들고, 거리와 방향을 고려해 12개를 선택했습니다.");
  addMapSketch(slide, 0.85, 1.25, 6.1, 5.6);
  addKpi(slide, "10,033", "도로 후보 샘플", 7.55, 1.45, C.blue);
  addKpi(slide, "12", "최종 조망점", 9.8, 1.45, C.green);
  addKpi(slide, "328-492m", "주요 거리 범위", 7.55, 2.75, C.orange);
  addKpi(slide, "850m", "검색 반경", 9.8, 2.75, C.red);
  slide.addText("선정된 도로", {
    x: 7.55,
    y: 4.15,
    w: 2.2,
    h: 0.28,
    fontSize: 12,
    bold: true,
    color: C.muted,
    margin: 0
  });
  bulletList(slide, [
    "동호로24길, 동호로20나길",
    "장충단로, 서애로, 퇴계로49/54길",
    "남산 보행 계단 및 service road"
  ], 7.55, 4.55, 4.8, 1.2);
}

function slideMetrics() {
  const slide = baseSlide("평가 지표", "정량 프록시와 LLM의 시각 판단을 결합해 도시설계 언어로 해석합니다.");
  const rows = metricKeys.map((key, index) => [
    metricLabels[key],
    metricDescriptions[key],
    [
      "개방감/답답함",
      "남산 조망 가림",
      "스카이라인 교란",
      "보행자 위압감",
      "리듬감/단절감"
    ][index]
  ]);
  drawTable(slide, ["지표", "정의", "의미"], rows, 0.85, 1.45, 11.7, 3.9);
  addCallout(slide, "주의", "MVR과 SDI는 수업 프로젝트용 픽셀 프록시입니다. 실제 심의 수준에서는 정밀 3D viewshed와 현장 사진 검증을 추가해야 합니다.", 0.85, 5.85, 11.7, 0.72, C.orange);
}

function slideBeforeAfter(id) {
  const slide = baseSlide("Baseline / Proposal 비교", "같은 조망점에서 가상 매스 전후 이미지를 비교해 스카이라인 변화와 남산 가림을 확인합니다.");
  const result = byId.get(id);
  const baseline = path.join(explicitRunDir, result.baselineImagePath);
  const proposal = path.join(explicitRunDir, result.imagePath);
  addImageContain(slide, baseline, 0.65, 1.45, 5.9, 3.7);
  addImageContain(slide, proposal, 6.78, 1.45, 5.9, 3.7);
  addTag(slide, "Baseline", 0.72, 1.05, 1.1, C.blue);
  addTag(slide, "Proposal", 6.85, 1.05, 1.15, C.orange);
  const cv = result.cv?.comparison || {};
  slide.addText(`대표 시점: ${id}`, {
    x: 0.7,
    y: 5.55,
    w: 4.2,
    h: 0.25,
    fontSize: 12,
    bold: true,
    color: C.ink,
    margin: 0
  });
  addDelta(slide, "SVF 변화", fmtDelta(cv.svf_delta), 0.75, 6.0, C.blue);
  addDelta(slide, "MVR 변화", fmtDelta(cv.mvr_delta), 3.15, 6.0, C.green);
  addDelta(slide, "SDI proxy", fmt(cv.sdi_proxy), 5.55, 6.0, C.orange);
  slide.addText("해석: 남산 능선 전면에 가상 매스가 놓이며 조망 가치 훼손 가능성이 커집니다.", {
    x: 8.0,
    y: 5.75,
    w: 4.3,
    h: 0.8,
    fontSize: 13,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0.04
  });
}

function slideResults() {
  const slide = baseSlide("종합 결과", "현재 매스는 전면 부정이 아니라 조건부 승인에 가까우며, 남산 조망축이 걸리는 지점의 설계 보정이 핵심입니다.");
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.85,
    y: 1.35,
    w: 3.5,
    h: 2.0,
    rectRadius: 0.08,
    fill: { color: "FFF1EA" },
    line: { color: C.orange, width: 1.2 }
  });
  slide.addText("조건부 승인", {
    x: 1.15,
    y: 1.78,
    w: 2.9,
    h: 0.45,
    fontSize: 25,
    bold: true,
    color: C.orange,
    align: "center",
    margin: 0
  });
  slide.addText("overall risk 3 / 5", {
    x: 1.15,
    y: 2.42,
    w: 2.9,
    h: 0.3,
    fontSize: 13,
    bold: true,
    color: C.muted,
    align: "center",
    margin: 0
  });
  addBarChart(slide, avgScores, 5.1, 1.3, 7.1, 3.05);
  addCallout(slide, "핵심 판단", "기존 고밀도 건물군과 스케일은 일부 맞지만, 남산 능선이 배경으로 드러나는 시점에서는 매스가 시각적 장벽이 됩니다.", 0.85, 5.05, 11.65, 0.7, C.orange);
  addCallout(slide, "우선순위", "1. 상부 후퇴  2. 조망축 구간 높이 저감  3. 입면 투명성/분절 강화", 0.85, 6.0, 11.65, 0.58, C.blue);
}

function slideRiskViews() {
  const slide = baseSlide("고위험 조망점", "위험이 높은 시점은 남산 가림과 보행자 위압감이 동시에 나타나는 장면입니다.");
  const selected = ["road_02_동호로24길", "road_05_장충단로", "road_11_퇴계로49길"];
  selected.forEach((id, index) => {
    const result = byId.get(id);
    const x = 0.65 + index * 4.23;
    addImageContain(slide, path.join(explicitRunDir, result.imagePath), x, 1.35, 3.75, 2.38);
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 3.95,
      w: 3.75,
      h: 2.35,
      rectRadius: 0.08,
      fill: { color: C.pale },
      line: { color: C.line }
    });
    slide.addText(id, {
      x: x + 0.18,
      y: 4.18,
      w: 3.35,
      h: 0.3,
      fontSize: 12,
      bold: true,
      color: C.ink,
      margin: 0
    });
    const metrics = result.modelJson?.metrics || {};
    const scores = [
      `MVR ${metrics.mvr?.score_1_to_5 ?? "-"}/5`,
      `SDI ${metrics.sdi?.score_1_to_5 ?? "-"}/5`,
      `D/H ${metrics.dh_ratio?.score_1_to_5 ?? "-"}/5`
    ];
    slide.addText(scores.join("   "), {
      x: x + 0.18,
      y: 4.65,
      w: 3.35,
      h: 0.25,
      fontSize: 10,
      bold: true,
      color: C.orange,
      margin: 0
    });
    slide.addText(shortenKorean(result.modelJson?.feasibility_implication || "", 88), {
      x: x + 0.18,
      y: 5.12,
      w: 3.35,
      h: 0.82,
      fontSize: 9.5,
      color: C.muted,
      fit: "shrink",
      margin: 0.03
    });
  });
}

function slideDesignActions() {
  const slide = baseSlide("설계 조정안", "가상 매스를 무조건 낮추는 결론보다, 경관 리스크가 발생하는 방향에 대응하는 조정안이 설득력 있습니다.");
  const actions = [
    ["1", "상부 후퇴", "남산 배경과 맞닿는 상부 볼륨을 뒤로 물려 skyline touch를 줄입니다.", C.orange],
    ["2", "높이 최적화", "road_02, road_11 같은 주요 조망축에서 단계적 높이 저감을 검토합니다.", C.red],
    ["3", "입면 투명성", "단일 불투명 매스 대신 분절·투명·저반사 재료로 시각적 무게를 낮춥니다.", C.blue],
    ["4", "리듬 분절", "주변 고밀도 도시 조직의 세장한 수직 리듬과 맞추어 파사드를 나눕니다.", C.green]
  ];
  actions.forEach((action, i) => {
    const y = 1.35 + i * 1.23;
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.95,
      y,
      w: 11.4,
      h: 0.92,
      rectRadius: 0.06,
      fill: { color: C.white },
      line: { color: C.line }
    });
    slide.addShape(pptx.ShapeType.ellipse, {
      x: 1.22,
      y: y + 0.24,
      w: 0.42,
      h: 0.42,
      fill: { color: action[3] },
      line: { color: action[3] }
    });
    slide.addText(action[0], {
      x: 1.22,
      y: y + 0.32,
      w: 0.42,
      h: 0.18,
      fontSize: 9,
      bold: true,
      color: C.white,
      align: "center",
      margin: 0
    });
    slide.addText(action[1], {
      x: 1.95,
      y: y + 0.22,
      w: 2.1,
      h: 0.3,
      fontSize: 16,
      bold: true,
      color: C.ink,
      margin: 0
    });
    slide.addText(action[2], {
      x: 4.15,
      y: y + 0.24,
      w: 7.7,
      h: 0.34,
      fontSize: 11.5,
      color: C.muted,
      fit: "shrink",
      margin: 0
    });
  });
}

function slideLimitations() {
  const slide = baseSlide("한계와 다음 작업", "이번 초안은 수업 프로젝트용 자동화 검토 모델이며, 실제 심의 자료로 발전시키려면 추가 검증이 필요합니다.");
  const left = [
    "VWorld 3D 타일은 실제 거리뷰와 다르며 저고도 카메라 충돌이 발생할 수 있음",
    "MVR/SDI는 픽셀 휴리스틱 기반의 프록시",
    "재료, 조명, 계절 식생, 대기 상태는 반영되지 않음"
  ];
  const right = [
    "주요 조망점 현장 사진 또는 스트리트뷰 보강",
    "정밀 massing 대안 2~3개 비교",
    "height/setback 파라미터별 민감도 분석",
    "전문 3D viewshed 분석으로 검증"
  ];
  addListPanel(slide, "현재 한계", left, 0.85, 1.35, 5.8, 4.4, C.orange);
  addListPanel(slide, "다음 수집 데이터", right, 6.85, 1.35, 5.8, 4.4, C.blue);
  addCallout(slide, "발표에서의 포지셔닝", "완성된 인허가 판단이 아니라, 초기 도시설계 단계에서 대안을 빠르게 걸러내는 의사결정 지원 모델로 제시합니다.", 0.85, 6.15, 11.8, 0.65, C.green);
}

function slideConclusion() {
  const slide = baseSlide("결론", "현 매스는 기존 도시 맥락 속에서 일부 수용 가능하지만, 남산 조망축 보전 조건을 만족하도록 조정되어야 합니다.");
  slide.addText("Go / No-go가 아니라\n조건부 설계 조정", {
    x: 0.95,
    y: 1.35,
    w: 5.1,
    h: 1.45,
    fontSize: 31,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
  bulletList(slide, [
    "남산 능선이 배경으로 보이는 시점은 MVR과 SDI 리스크가 큼",
    "고밀도 도시 맥락에서는 scale harmony가 완전히 낮지는 않음",
    "상부 후퇴와 높이 최적화가 가장 비용 대비 효과적인 1차 대안"
  ], 0.98, 3.25, 5.2, 1.8);
  addImageContain(slide, proposalImage("road_02_동호로24길"), 6.7, 1.28, 5.85, 3.85);
  addCallout(slide, "최종 판단", "조건부 승인: 설계 대안 비교와 정밀 조망 검증을 전제로 사업 타당성 검토를 계속 진행", 6.7, 5.55, 5.85, 0.95, C.orange);
}

function baseSlide(title, subtitle) {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.12,
    fill: { color: C.blue },
    line: { color: C.blue }
  });
  slide.addText(title, {
    x: 0.75,
    y: 0.42,
    w: 5.8,
    h: 0.45,
    fontSize: 24,
    bold: true,
    color: C.ink,
    margin: 0
  });
  slide.addText(subtitle, {
    x: 0.78,
    y: 0.92,
    w: 10.8,
    h: 0.36,
    fontSize: 11.5,
    color: C.muted,
    fit: "shrink",
    margin: 0
  });
  addFooter(slide);
  return slide;
}

function addFooter(slide, inverted = false) {
  slide.addText("Namsan View Feasibility Scan · VWorld/GIS/CV/OpenRouter", {
    x: 0.75,
    y: 7.1,
    w: 6.8,
    h: 0.22,
    fontSize: 7.5,
    color: inverted ? "DCE6F2" : "8A94A3",
    margin: 0
  });
}

function addTag(slide, text, x, y, w, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h: 0.34,
    rectRadius: 0.05,
    fill: { color },
    line: { color }
  });
  slide.addText(text, {
    x: x + 0.12,
    y: y + 0.08,
    w: w - 0.24,
    h: 0.16,
    fontSize: 8.5,
    bold: true,
    color: C.white,
    align: "center",
    margin: 0
  });
}

function addCard(slide, title, lines, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: C.pale },
    line: { color: C.line }
  });
  slide.addShape(pptx.ShapeType.rect, {
    x,
    y,
    w,
    h: 0.1,
    fill: { color },
    line: { color }
  });
  slide.addText(title, {
    x: x + 0.22,
    y: y + 0.32,
    w: w - 0.44,
    h: 0.3,
    fontSize: 16,
    bold: true,
    color: C.ink,
    margin: 0
  });
  bulletList(slide, lines, x + 0.25, y + 0.82, w - 0.5, h - 1.0, 9.5);
}

function addCallout(slide, label, text, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.06,
    fill: { color: lighten(color) },
    line: { color, width: 1.0 }
  });
  slide.addText(label, {
    x: x + 0.2,
    y: y + 0.16,
    w: 1.4,
    h: 0.25,
    fontSize: 10,
    bold: true,
    color,
    margin: 0
  });
  slide.addText(text, {
    x: x + 1.55,
    y: y + 0.15,
    w: w - 1.8,
    h: h - 0.28,
    fontSize: 11,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
}

function addStat(slide, label, value, x, y, color) {
  slide.addText(label, {
    x,
    y,
    w: 1.25,
    h: 0.24,
    fontSize: 10,
    bold: true,
    color,
    margin: 0
  });
  slide.addText(value, {
    x,
    y: y + 0.3,
    w: 4.7,
    h: 0.34,
    fontSize: 17,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
}

function addKpi(slide, value, label, x, y, color) {
  slide.addText(value, {
    x,
    y,
    w: 1.9,
    h: 0.46,
    fontSize: 25,
    bold: true,
    color,
    align: "center",
    margin: 0
  });
  slide.addText(label, {
    x,
    y: y + 0.52,
    w: 1.9,
    h: 0.24,
    fontSize: 9.5,
    bold: true,
    color: C.muted,
    align: "center",
    margin: 0
  });
}

function addDelta(slide, label, value, x, y, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w: 1.9,
    h: 0.55,
    rectRadius: 0.05,
    fill: { color: lighten(color) },
    line: { color: lighten(color) }
  });
  slide.addText(label, {
    x: x + 0.12,
    y: y + 0.1,
    w: 0.78,
    h: 0.16,
    fontSize: 7.5,
    color: C.muted,
    margin: 0
  });
  slide.addText(value, {
    x: x + 0.82,
    y: y + 0.11,
    w: 0.88,
    h: 0.2,
    fontSize: 13,
    bold: true,
    color,
    align: "right",
    margin: 0
  });
}

function bulletList(slide, lines, x, y, w, h, fontSize = 11.5) {
  slide.addText(lines.map((line) => ({ text: line, options: { bullet: { type: "ul" } } })), {
    x,
    y,
    w,
    h,
    fontSize,
    color: C.ink,
    breakLine: false,
    fit: "shrink",
    margin: 0.02,
    paraSpaceAfterPt: 4
  });
}

function addListPanel(slide, title, lines, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: C.pale },
    line: { color: C.line }
  });
  slide.addText(title, {
    x: x + 0.28,
    y: y + 0.32,
    w: w - 0.56,
    h: 0.3,
    fontSize: 18,
    bold: true,
    color,
    margin: 0
  });
  bulletList(slide, lines, x + 0.32, y + 0.95, w - 0.64, h - 1.15);
}

function drawTable(slide, headers, rows, x, y, w, h) {
  const colW = [1.9, 5.1, 4.7];
  const rowH = h / (rows.length + 1);
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.06,
    fill: { color: C.white },
    line: { color: C.line }
  });
  slide.addShape(pptx.ShapeType.rect, {
    x,
    y,
    w,
    h: rowH,
    fill: { color: C.blue },
    line: { color: C.blue }
  });
  let cx = x;
  headers.forEach((header, i) => {
    slide.addText(header, {
      x: cx + 0.12,
      y: y + 0.18,
      w: colW[i] - 0.24,
      h: 0.2,
      fontSize: 11.5,
      bold: true,
      color: C.white,
      margin: 0
    });
    cx += colW[i];
  });
  rows.forEach((row, r) => {
    const yy = y + rowH * (r + 1);
    slide.addShape(pptx.ShapeType.line, {
      x,
      y: yy,
      w,
      h: 0,
      line: { color: C.line, width: 0.8 }
    });
    let tx = x;
    row.forEach((cell, c) => {
      slide.addText(cell, {
        x: tx + 0.12,
        y: yy + 0.18,
        w: colW[c] - 0.24,
        h: 0.24,
        fontSize: c === 0 ? 12 : 10.5,
        bold: c === 0,
        color: c === 0 ? C.blue : C.ink,
        fit: "shrink",
        margin: 0
      });
      tx += colW[c];
    });
  });
}

function addBarChart(slide, scores, x, y, w, h) {
  slide.addText("평균 지표 점수", {
    x,
    y,
    w: 2.5,
    h: 0.3,
    fontSize: 16,
    bold: true,
    color: C.ink,
    margin: 0
  });
  const maxW = w - 2.45;
  metricKeys.forEach((key, i) => {
    const yy = y + 0.58 + i * 0.48;
    slide.addText(metricLabels[key], {
      x,
      y: yy + 0.03,
      w: 1.45,
      h: 0.18,
      fontSize: 9,
      bold: true,
      color: C.muted,
      margin: 0
    });
    slide.addShape(pptx.ShapeType.rect, {
      x: x + 1.65,
      y: yy,
      w: maxW,
      h: 0.22,
      fill: { color: "E8EEF6" },
      line: { color: "E8EEF6" }
    });
    const value = scores[key] || 0;
    const color = value < 2.5 ? C.red : value < 3.2 ? C.orange : C.green;
    slide.addShape(pptx.ShapeType.rect, {
      x: x + 1.65,
      y: yy,
      w: maxW * (value / 5),
      h: 0.22,
      fill: { color },
      line: { color }
    });
    slide.addText(value.toFixed(2), {
      x: x + 1.72 + maxW,
      y: yy - 0.02,
      w: 0.6,
      h: 0.18,
      fontSize: 9,
      bold: true,
      color,
      margin: 0
    });
  });
}

function addMapSketch(slide, x, y, w, h) {
  const views = manifest.images.map((item) => ({
    ...item.viewpoint,
    id: item.id,
    risk: riskScore(byId.get(item.id))
  }));
  const site = manifest.site.center;
  const all = [...views, { lon: site.lon, lat: site.lat }];
  const minLon = Math.min(...all.map((p) => p.lon));
  const maxLon = Math.max(...all.map((p) => p.lon));
  const minLat = Math.min(...all.map((p) => p.lat));
  const maxLat = Math.max(...all.map((p) => p.lat));
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: C.pale },
    line: { color: C.line }
  });
  slide.addText("schematic GIS viewpoint distribution", {
    x: x + 0.25,
    y: y + 0.2,
    w: 3.6,
    h: 0.2,
    fontSize: 8,
    color: C.muted,
    margin: 0
  });
  const sx = scale(site.lon, minLon, maxLon, x + 0.45, x + w - 0.45);
  const sy = scale(site.lat, maxLat, minLat, y + 0.65, y + h - 0.45);
  views.forEach((vp) => {
    const px = scale(vp.lon, minLon, maxLon, x + 0.45, x + w - 0.45);
    const py = scale(vp.lat, maxLat, minLat, y + 0.65, y + h - 0.45);
    slide.addShape(pptx.ShapeType.line, {
      x: sx,
      y: sy,
      w: px - sx,
      h: py - sy,
      line: { color: "B7C6D8", width: 0.8, transparency: 45 }
    });
    const color = vp.risk >= 19 ? C.red : vp.risk >= 16 ? C.orange : C.green;
    slide.addShape(pptx.ShapeType.ellipse, {
      x: px - 0.06,
      y: py - 0.06,
      w: 0.12,
      h: 0.12,
      fill: { color },
      line: { color }
    });
  });
  slide.addShape(pptx.ShapeType.star5, {
    x: sx - 0.12,
    y: sy - 0.12,
    w: 0.24,
    h: 0.24,
    fill: { color: C.orange },
    line: { color: C.orange }
  });
  slide.addText("site", {
    x: sx + 0.12,
    y: sy - 0.02,
    w: 0.55,
    h: 0.15,
    fontSize: 7,
    bold: true,
    color: C.orange,
    margin: 0
  });
}

function addImageContain(slide, imagePath, x, y, w, h) {
  const size = imageSize(imagePath);
  const aspect = size.width / size.height;
  const boxAspect = w / h;
  let iw = w;
  let ih = h;
  let ix = x;
  let iy = y;
  if (aspect > boxAspect) {
    ih = w / aspect;
    iy = y + (h - ih) / 2;
  } else {
    iw = h * aspect;
    ix = x + (w - iw) / 2;
  }
  slide.addShape(pptx.ShapeType.rect, {
    x,
    y,
    w,
    h,
    fill: { color: "EEF3F8" },
    line: { color: C.line }
  });
  slide.addImage({ path: imagePath, x: ix, y: iy, w: iw, h: ih });
}

function addImageCover(slide, imagePath, x, y, w, h) {
  slide.addImage({ path: imagePath, x, y, w, h });
}

function imageSize(imagePath) {
  const png = PNG.sync.read(fs.readFileSync(imagePath));
  return { width: png.width, height: png.height };
}

function proposalImage(id) {
  const result = byId.get(id);
  if (!result) {
    throw new Error(`No analysis result for ${id}`);
  }
  return path.join(explicitRunDir, result.imagePath);
}

function averageScores(items) {
  return Object.fromEntries(
    metricKeys.map((key) => {
      const values = items
        .map((item) => item.modelJson?.metrics?.[key]?.score_1_to_5)
        .filter((value) => Number.isFinite(value));
      const average = values.reduce((sum, value) => sum + value, 0) / values.length;
      return [key, average];
    })
  );
}

function rankedRisks(items) {
  return items
    .map((item) => ({
      id: item.imageId,
      risk: riskScore(item)
    }))
    .sort((a, b) => b.risk - a.risk);
}

function riskScore(item) {
  if (!item) {
    return 0;
  }
  const metrics = item.modelJson?.metrics || {};
  return metricKeys.reduce((sum, key) => {
    const score = metrics[key]?.score_1_to_5 ?? 3;
    return sum + (6 - score);
  }, 0);
}

function fmt(value) {
  return Number.isFinite(value) ? value.toFixed(3) : "-";
}

function fmtDelta(value) {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(3)}`;
}

function scale(value, minValue, maxValue, minOut, maxOut) {
  if (maxValue === minValue) {
    return (minOut + maxOut) / 2;
  }
  return minOut + ((value - minValue) / (maxValue - minValue)) * (maxOut - minOut);
}

function shortenKorean(value, maxLength) {
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean;
}

function lighten(color) {
  const map = {
    [C.orange]: "FFF1EA",
    [C.blue]: "EAF1FF",
    [C.green]: "EAF7F5",
    [C.red]: "FDEDE8"
  };
  return map[color] || C.pale;
}

function latestRunDir() {
  const latestPath = path.join(outputRoot(), "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    throw new Error("No latest capture found.");
  }
  return fs.readFileSync(latestPath, "utf8").trim();
}

function writeOutline() {
  const lines = [
    "# PPT 구성 초안",
    "",
    "1. 표지: 남산 조망 경관성 검토",
    "2. 목차: 문제 설정, 파이프라인, 지표, 결과, 설계 조정안",
    "3. 문제 설정: 특정 좌표의 가상 건물이 남산 조망과 스카이라인에 미치는 영향",
    "4. 시나리오 정의: 앰배서더 서울 풀만 주변, 70m 가상 매스, 도로 기반 저고도 조망점",
    "5. 분석 파이프라인: GIS 도로 후보 → VWorld/Cesium 캡처 → CV 프록시 → OpenRouter 분석 → 리포트",
    "6. GIS 조망점 생성: 10,033개 후보에서 12개 조망점 선정",
    "7. 평가 지표: SVF, MVR, SDI, D/H Ratio, Skyline Rhythm",
    "8. Baseline/Proposal 비교: 대표 시점에서 신축 전후 조망 변화",
    "9. 종합 결과: 조건부 승인, overall risk 3/5",
    "10. 고위험 조망점: 동호로24길, 장충단로, 퇴계로49길",
    "11. 설계 조정안: 상부 후퇴, 높이 최적화, 입면 투명성, 리듬 분절",
    "12. 한계와 다음 작업: 실제 현장 사진, 정밀 viewshed, 대안 비교",
    "13. 결론: 조건부 설계 조정 후 사업성 검토 지속",
    "",
    "## 발표 핵심 문장",
    "",
    "현재 매스는 기존 고밀도 도시 맥락에서는 일부 수용 가능하지만, 남산 능선이 배경으로 드러나는 조망축에서는 시각적 장벽이 되므로 상부 후퇴와 높이 조정이 필요하다.",
    "",
    "## 위험도 상위 시점",
    "",
    ...riskRanking.slice(0, 5).map((item, index) => `${index + 1}. ${item.id}: risk score ${item.risk}`),
    ""
  ];
  fs.writeFileSync(outlinePath, lines.join("\n"));
}
