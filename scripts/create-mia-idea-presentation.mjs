import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import pptxgen from "pptxgenjs";
import { PNG } from "pngjs";
import { outputRoot, readJson } from "./lib/config.mjs";

const runDir = process.argv[2] ? path.resolve(process.argv[2]) : latestRunDir();
const manifest = readJson(path.join(runDir, "capture-manifest.json"));
const scenario = readJson(manifest.scenarioPath);
const imagesDir = path.join(runDir, "images");
const outDir = path.join(outputRoot(), "presentation");
const pptxPath = path.join(outDir, "mia791-bukhansan-idea-draft.pptx");
const outlinePath = path.join(outDir, "mia791-bukhansan-idea-outline.md");
const mapPath = path.resolve("gis", "mia791-metric-viewpoints-map.png");

fs.mkdirSync(outDir, { recursive: true });

const buildings = scenario.proposedBuildings || [];
const stats = {
  households: scenario.planning?.targetHouseholds || sum(buildings, "households"),
  areaSqm: scenario.planning?.officialAreaSqm,
  heightLimit: scenario.planning?.heightLimitMeters,
  buildingCount: buildings.length,
  maxFloors: Math.max(...buildings.map((item) => item.floors || 0)),
  maxHeight: Math.max(...buildings.map((item) => item.heightMeters || 0)),
  lowRiseCount: buildings.filter((item) => (item.floors || 0) < 15).length,
  midRiseCount: buildings.filter((item) => (item.floors || 0) >= 15).length
};

const imageById = new Map(manifest.images.map((item) => [item.id, item]));
const pptx = new pptxgen();
pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
pptx.layout = "WIDE";
pptx.author = "Data-driven Urban Design Project";
pptx.company = "Data-driven Urban Design";
pptx.subject = "Mia-dong Bukhansan view feasibility idea draft";
pptx.title = "Mia-dong 791-2882 Bukhansan View Simulation";
pptx.lang = "ko-KR";
pptx.theme = {
  headFontFace: "Malgun Gothic",
  bodyFontFace: "Malgun Gothic",
  lang: "ko-KR"
};

const C = {
  ink: "17202A",
  muted: "5F6B7A",
  soft: "F5F7FA",
  line: "DCE4EC",
  blue: "2563EB",
  green: "2A9D8F",
  orange: "F97316",
  red: "DC2626",
  yellow: "EAB308",
  white: "FFFFFF",
  dark: "101820"
};

slideTitle();
slideWhyCase();
slideResearchQuestion();
slideGisViewpoints();
slideScenarioAssumptions();
slidePipeline();
slideMetrics();
slideBeforeAfter(
  "통경축 1: 삼양사거리에서 대상지 너머 북한산 보기",
  "corridor_near_east_edge",
  "북한산 능선과 대상지 고층부가 한 프레임에 들어오는 핵심 조망점입니다."
);
slideBeforeAfter(
  "천공가시율: 동일 아이레벨 프레임에서 하늘 변화 보기",
  "sky_axis_samyang_ro_upper",
  "상향 카메라보다 동일 카메라 전후 비교가 더 안정적입니다."
);
slideFacadeCheck();
slideInterpretation();
slideNextSteps();

writeOutline();
await pptx.writeFile({ fileName: pptxPath });
console.log(`Presentation written: ${pptxPath}`);
console.log(`Outline written: ${outlinePath}`);

function slideTitle() {
  const slide = pptx.addSlide();
  slide.background = { color: C.dark };
  addImageCover(slide, imagePath("corridor_near_east_edge", "proposal"), 0, 0, 13.333, 7.5);
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 7.5,
    fill: { color: C.dark, transparency: 24 },
    line: { color: C.dark, transparency: 100 }
  });
  slide.addText("데이터 기반 도시설계 프로젝트", {
    x: 0.75,
    y: 0.65,
    w: 5.8,
    h: 0.35,
    fontSize: 14,
    bold: true,
    color: C.white,
    margin: 0
  });
  slide.addText("미아동 791-2882\n북한산 조망 시뮬레이션", {
    x: 0.75,
    y: 2.0,
    w: 7.7,
    h: 1.35,
    fontSize: 36,
    bold: true,
    color: C.white,
    breakLine: false,
    margin: 0
  });
  slide.addText("삼양사거리-대상지-북한산 축에서 45m/15층 가상단지의 경관 영향을 검토하는 아이디어 공유용 초안", {
    x: 0.78,
    y: 3.55,
    w: 8.6,
    h: 0.42,
    fontSize: 14,
    color: "E6EDF5",
    fit: "shrink",
    margin: 0
  });
  addTag(slide, "GIS + VWorld/Cesium + image metrics + LLM review", 0.78, 4.2, 4.6, C.orange);
  addFooter(slide, true);
}

function slideWhyCase() {
  const slide = baseSlide("케이스 선정 이유", "고도지구 완화 이후에도 산지 경관을 어떻게 남길 것인지가 계획 논리의 핵심입니다.");
  addCard(slide, "계획 쟁점", [
    "북한산 주변 고도지구 내 재개발 케이스",
    "기존 저층 규제에서 평균 45m/15층 범위로 완화되는 흐름",
    "높아지는 대신 통경축과 산쪽 저층 배치가 요구됨"
  ], 0.75, 1.45, 3.85, 2.35, C.blue);
  addCard(slide, "분석 가치", [
    "단순히 높이만 보는 케이스가 아님",
    "산에 가까운 쪽은 낮추고 역세권 쪽은 높이는 논리를 검증 가능",
    "이미지 기반 지표로 발표용 설득 구조를 만들기 좋음"
  ], 4.9, 1.45, 3.85, 2.35, C.green);
  addCard(slide, "주의할 점", [
    "현재 대상지 경계와 건물 배치는 수업용 가정",
    "정식 정비계획 도면이 들어오면 GIS 경계와 매스 재보정 필요",
    "지표는 법정 판정이 아니라 전후 비교용 프록시"
  ], 9.05, 1.45, 3.55, 2.35, C.orange);
  addCallout(slide, "핵심 해석", "“높아졌는데 통과됐다”가 아니라 “북한산으로 이어지는 시야 통로를 남기며 높이를 배분한 계획인가?”를 검토하는 사례로 잡습니다.", 0.75, 4.55, 11.85, 1.0, C.orange);
}

function slideResearchQuestion() {
  const slide = baseSlide("연구 질문", "가상의 45m/15층 단지가 삼양사거리 쪽 보행 조망에서 북한산 경관을 얼마나 해치는가?");
  addImageContain(slide, imagePath("corridor_near_east_edge", "proposal"), 6.75, 1.35, 5.85, 3.85);
  addStat(slide, "대상지", "미아동 791-2882 일대", 0.85, 1.55, C.blue);
  addStat(slide, "주요 조망축", "삼양사거리 -> 대상지 -> 북한산", 0.85, 2.6, C.green);
  addStat(slide, "가상안", `${stats.households.toLocaleString("ko-KR")}세대 / 최고 ${stats.heightLimit}m / ${stats.maxFloors}층`, 0.85, 3.65, C.orange);
  bulletList(slide, [
    "북한산 능선이 대상지 고층부에 의해 얼마나 차폐되는가?",
    "통경축이 실제 보행자 시점에서 읽히는가?",
    "장대한 입면과 위압감이 기존 주변 건물군보다 강해지는가?"
  ], 0.85, 5.0, 5.25, 1.1);
}

function slideGisViewpoints() {
  const slide = baseSlide("GIS 조망점 선정", "발표에서는 조망점이 임의가 아니라 ‘분석 의도에 맞게 선택되었다’는 점을 먼저 보여주는 것이 중요합니다.");
  addImageContain(slide, mapPath, 0.75, 1.25, 7.5, 5.65);
  addListPanel(slide, "조망점 구성", [
    "통경축: 삼양로와 삼양사거리에서 북한산 방향 조망",
    "천공가시율: 같은 아이레벨 프레임에서 하늘 픽셀 변화 비교",
    "입면 검토: 동측·남측 사선 조망에서 연속 입면 길이 확인"
  ], 8.55, 1.45, 3.95, 2.15, C.blue);
  addListPanel(slide, "지도 표현", [
    "빨강: 가정 대상지 경계",
    "노랑/파랑: 조망축과 통경 검토 범위",
    "점: 실제 캡처된 카메라 위치"
  ], 8.55, 4.0, 3.95, 1.8, C.orange);
}

function slideScenarioAssumptions() {
  const slide = baseSlide("가상단지 시나리오", "현재 모델은 정식 설계안이 아니라, 계획 논리를 빠르게 검토하기 위한 스터디 매스입니다.");
  addKpi(slide, stats.households.toLocaleString("ko-KR"), "계획 세대수 가정", 0.9, 1.45, C.blue);
  addKpi(slide, `${stats.buildingCount}`, "가상 동 수", 3.15, 1.45, C.green);
  addKpi(slide, `${stats.maxHeight}m`, "최고 높이", 5.4, 1.45, C.orange);
  addKpi(slide, `${stats.maxFloors}F`, "최고 층수", 7.65, 1.45, C.red);
  addKpi(slide, `${stats.lowRiseCount}/${stats.midRiseCount}`, "저층/중층 동", 9.9, 1.45, C.muted);
  addImageContain(slide, imagePath("facade_east_oblique_overview", "proposal"), 0.75, 3.15, 5.8, 3.4);
  addImageContain(slide, imagePath("facade_south_oblique_overview", "proposal"), 6.8, 3.15, 5.8, 3.4);
  addCallout(slide, "해석", "산쪽·학교쪽은 10~12층, 내부와 동측은 15층 중심으로 두어 ‘저층 완충 + 중층 코어’ 논리를 시각화했습니다.", 0.75, 6.75, 11.85, 0.45, C.green);
}

function slidePipeline() {
  const slide = baseSlide("이미지 파이프라인", "현재 구현은 수작업 캡처가 아니라, 같은 조망점에서 전후 비교 이미지를 반복 생성하는 방식입니다.");
  const steps = [
    ["1", "GIS", "대상지·통경축·조망점 정의"],
    ["2", "3D", "VWorld/Cesium에서 45m 단지 생성"],
    ["3", "Capture", "baseline/proposal 쌍 자동 저장"],
    ["4", "Metrics", "하늘·산지·입면 프록시 계산"],
    ["5", "LLM", "OpenRouter로 도시설계 언어화"]
  ];
  steps.forEach((step, index) => {
    const x = 0.65 + index * 2.52;
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 2.15,
      w: 2.15,
      h: 2.05,
      rectRadius: 0.08,
      fill: { color: index === 2 ? "FFF2E8" : C.soft },
      line: { color: index === 2 ? C.orange : C.line }
    });
    slide.addText(step[0], { x: x + 0.18, y: 2.38, w: 0.35, h: 0.24, fontSize: 14, bold: true, color: C.blue, margin: 0 });
    slide.addText(step[1], { x: x + 0.18, y: 2.83, w: 1.7, h: 0.28, fontSize: 15, bold: true, color: C.ink, margin: 0 });
    slide.addText(step[2], { x: x + 0.18, y: 3.25, w: 1.65, h: 0.55, fontSize: 9.5, color: C.muted, fit: "shrink", margin: 0 });
  });
  addCallout(slide, "이번 수정", "캡처 전용으로 분석선, HUD, 브이월드 하단 UI, 라벨, 태양 렌더를 숨겼고 15초 대기 후 저장해 이미지 흔들림을 줄였습니다.", 0.75, 5.55, 11.85, 0.85, C.orange);
}

function slideMetrics() {
  const slide = baseSlide("지표 구성과 방어 논리", "공격받기 쉬운 지표는 절대값보다 동일 카메라 전후 변화량으로 설명해야 합니다.");
  drawTable(slide, ["지표", "계산/판단 방식", "발표에서의 의미"], [
    ["MVR", "이미지 내 북한산/녹지/능선 픽셀 비율", "산 조망 가림 정도"],
    ["통경축", "조망 방향으로 열린 수평 시야와 차폐 여부", "계획상 시야 통로가 실제로 읽히는지"],
    ["SVF", "하늘 픽셀 비율 및 전후 감소량", "개방감/답답함"],
    ["SDI", "신축 전후 스카이라인 윤곽 변화", "스카이라인 교란"],
    ["입면", "연속 건물 실루엣 길이와 화면 점유율", "장대한 벽면 억제"],
    ["위압감", "보행자 시점 건물 점유율·수직 시야각", "거리 체감 압박"]
  ], 0.75, 1.42, 11.85, 4.65);
  addCallout(slide, "방어 문장", "본 지표는 법정 기준이 아니라, 동일 조망점·동일 카메라 조건에서 대안 간 변화 방향을 비교하는 초기 설계 검토용 프록시입니다.", 0.75, 6.35, 11.85, 0.55, C.blue);
}

function slideBeforeAfter(title, id, subtitle) {
  const slide = baseSlide(title, subtitle);
  addImageContain(slide, imagePath(id, "baseline"), 0.75, 1.35, 5.9, 4.4);
  addImageContain(slide, imagePath(id, "proposal"), 6.75, 1.35, 5.9, 4.4);
  label(slide, "Baseline", 0.9, 1.52, C.green);
  label(slide, "Proposal", 6.9, 1.52, C.orange);
  const item = imageById.get(id);
  addCallout(slide, "검토 포인트", item?.note || "동일 카메라 전후 변화 비교", 0.75, 6.05, 11.85, 0.65, C.orange);
}

function slideFacadeCheck() {
  const slide = baseSlide("장대한 입면 억제 검토", "높이 자체보다 긴 벽처럼 보이는 연속 입면이 북한산 경관과 보행 체감에 부담을 줄 수 있습니다.");
  addImageContain(slide, imagePath("facade_east_oblique_overview", "proposal"), 0.75, 1.25, 5.8, 4.2);
  addImageContain(slide, imagePath("facade_south_oblique_overview", "proposal"), 6.8, 1.25, 5.8, 4.2);
  addListPanel(slide, "현재 관찰", [
    "회색·백색 계열 매스로 바꾸어 이전 주황색보다 자연스러움",
    "동별 분절은 보이나, 중앙부 15층 코어가 한 덩어리로 읽히는 구간 있음",
    "다음 대안에서는 통경축 주변 동 간격과 상부 후퇴를 비교할 필요"
  ], 0.75, 5.75, 11.85, 1.0, C.green);
}

function slideInterpretation() {
  const slide = baseSlide("현재 단계의 잠정 해석", "초안 단계에서는 ‘가능/불가능’보다 어떤 설계 조정 변수가 중요한지 도출하는 것이 목적입니다.");
  addCard(slide, "가능성", [
    "삼양사거리 축에서 북한산 능선은 완전히 사라지지 않음",
    "15층 상한 내에서도 동별 분절 배치가 가능",
    "GIS 조망점과 전후 캡처 자동화는 발표 자료로 설득력 있음"
  ], 0.75, 1.55, 3.8, 3.0, C.green);
  addCard(slide, "위험", [
    "중앙부 15층 코어가 산 능선 아래 도시 실루엣을 두껍게 만듦",
    "일부 보행자 시점은 기존 3D 건물과 지형 때문에 카메라 해석이 민감",
    "현재 대상지 경계가 공식 도면 기반이 아니므로 정밀도 한계"
  ], 4.85, 1.55, 3.8, 3.0, C.orange);
  addCard(slide, "설계 변수", [
    "통경축 주변 동 간격 확보",
    "산쪽/학교쪽 저층화 유지",
    "상층부 후퇴와 입면 분절",
    "역세권 쪽 고층 배분 대안 추가"
  ], 8.95, 1.55, 3.65, 3.0, C.blue);
  addCallout(slide, "공유용 결론", "현재 안은 분석 가치가 충분하며, 다음 단계에서는 9층/15층/25층 배분안을 나누어 동일 조망점에서 정량 비교하는 것이 좋습니다.", 0.75, 5.65, 11.85, 0.85, C.orange);
}

function slideNextSteps() {
  const slide = baseSlide("다음 작업", "초안 발표 후에는 경계 정확도와 대안 비교를 강화하면 프로젝트 완성도가 빠르게 올라갑니다.");
  addListPanel(slide, "1. 데이터 보정", [
    "공식 정비구역 경계와 계획 도면 확보",
    "지형고·도로고·건물고 정합성 확인",
    "Street View/현장 사진으로 기존 조망 검증"
  ], 0.75, 1.45, 3.75, 3.0, C.blue);
  addListPanel(slide, "2. 대안 비교", [
    "기존 28m/9층 규제안",
    "평균 45m/15층 기준안",
    "역세권 최고 25층 배분안",
    "통경축 후퇴/분절 강화안"
  ], 4.85, 1.45, 3.75, 3.0, C.green);
  addListPanel(slide, "3. 분석 자동화", [
    "SVF/MVR/SDI 픽셀 지표 산출",
    "OpenRouter 기반 이미지 해석 리포트",
    "조망점별 리스크 랭킹과 설계 제안 자동 생성"
  ], 8.95, 1.45, 3.65, 3.0, C.orange);
  addCallout(slide, "최종 산출물 방향", "“산쪽 저층화 + 통경축 확보 + 역세권 고층 배분”이 실제 이미지에서 설득되는지 보여주는 대안 비교형 발표로 확장합니다.", 0.75, 5.65, 11.85, 0.85, C.blue);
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
    w: 6.8,
    h: 0.42,
    fontSize: 23,
    bold: true,
    color: C.ink,
    margin: 0
  });
  slide.addText(subtitle, {
    x: 0.78,
    y: 0.92,
    w: 11.2,
    h: 0.34,
    fontSize: 11,
    color: C.muted,
    fit: "shrink",
    margin: 0
  });
  addFooter(slide);
  return slide;
}

function addFooter(slide, inverted = false) {
  slide.addText("Mia-dong 791-2882 Bukhansan View Simulation · Idea Draft", {
    x: 0.75,
    y: 7.12,
    w: 6.4,
    h: 0.18,
    fontSize: 7.3,
    color: inverted ? "DCE6F2" : "8A94A3",
    margin: 0
  });
  slide.addText(new Date().toISOString().slice(0, 10), {
    x: 11.55,
    y: 7.12,
    w: 1.0,
    h: 0.18,
    fontSize: 7.3,
    color: inverted ? "DCE6F2" : "8A94A3",
    align: "right",
    margin: 0
  });
}

function addTag(slide, text, x, y, w, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h: 0.35,
    rectRadius: 0.05,
    fill: { color },
    line: { color }
  });
  slide.addText(text, {
    x: x + 0.14,
    y: y + 0.09,
    w: w - 0.28,
    h: 0.16,
    fontSize: 8.6,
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
    fill: { color: C.soft },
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
    h: 0.28,
    fontSize: 15,
    bold: true,
    color: C.ink,
    margin: 0
  });
  bulletList(slide, lines, x + 0.28, y + 0.82, w - 0.56, h - 0.95, 9.5);
}

function addListPanel(slide, title, lines, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: C.soft },
    line: { color: C.line }
  });
  slide.addText(title, {
    x: x + 0.25,
    y: y + 0.28,
    w: w - 0.5,
    h: 0.28,
    fontSize: 14,
    bold: true,
    color,
    margin: 0
  });
  bulletList(slide, lines, x + 0.3, y + 0.78, w - 0.6, h - 0.9, 9.2);
}

function addCallout(slide, labelText, bodyText, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.06,
    fill: { color: tint(color) },
    line: { color, width: 0.8 }
  });
  slide.addText(labelText, {
    x: x + 0.2,
    y: y + 0.14,
    w: 1.3,
    h: 0.22,
    fontSize: 9.2,
    bold: true,
    color,
    margin: 0
  });
  slide.addText(bodyText, {
    x: x + 1.45,
    y: y + 0.13,
    w: w - 1.7,
    h: h - 0.24,
    fontSize: 10.4,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
}

function addStat(slide, labelText, value, x, y, color) {
  slide.addText(labelText, { x, y, w: 1.5, h: 0.2, fontSize: 9.3, bold: true, color, margin: 0 });
  slide.addText(value, { x, y: y + 0.28, w: 4.9, h: 0.35, fontSize: 16, bold: true, color: C.ink, fit: "shrink", margin: 0 });
}

function addKpi(slide, value, caption, x, y, color) {
  slide.addText(value, { x, y, w: 1.8, h: 0.45, fontSize: 24, bold: true, color, align: "center", margin: 0 });
  slide.addText(caption, { x, y: y + 0.5, w: 1.8, h: 0.22, fontSize: 8.8, bold: true, color: C.muted, align: "center", margin: 0 });
}

function label(slide, text, x, y, color) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w: 1.08,
    h: 0.28,
    rectRadius: 0.04,
    fill: { color },
    line: { color }
  });
  slide.addText(text, {
    x: x + 0.08,
    y: y + 0.07,
    w: 0.92,
    h: 0.13,
    fontSize: 7.6,
    bold: true,
    color: C.white,
    align: "center",
    margin: 0
  });
}

function bulletList(slide, lines, x, y, w, h, fontSize = 10) {
  slide.addText(lines.map((line) => ({ text: line, options: { bullet: { type: "ul" } } })), {
    x,
    y,
    w,
    h,
    fontSize,
    color: C.ink,
    fit: "shrink",
    margin: 0.02,
    paraSpaceAfterPt: 4
  });
}

function drawTable(slide, headers, rows, x, y, w, h) {
  const colW = [1.45, 5.1, 5.3];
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
  headers.forEach((header, index) => {
    slide.addText(header, {
      x: cx + 0.12,
      y: y + 0.14,
      w: colW[index] - 0.24,
      h: 0.2,
      fontSize: 10.5,
      bold: true,
      color: C.white,
      margin: 0
    });
    cx += colW[index];
  });
  rows.forEach((row, rowIndex) => {
    const yy = y + rowH * (rowIndex + 1);
    slide.addShape(pptx.ShapeType.line, { x, y: yy, w, h: 0, line: { color: C.line, width: 0.7 } });
    let tx = x;
    row.forEach((cell, cellIndex) => {
      slide.addText(cell, {
        x: tx + 0.12,
        y: yy + 0.13,
        w: colW[cellIndex] - 0.24,
        h: 0.24,
        fontSize: cellIndex === 0 ? 10.3 : 9.2,
        bold: cellIndex === 0,
        color: cellIndex === 0 ? C.blue : C.ink,
        fit: "shrink",
        margin: 0
      });
      tx += colW[cellIndex];
    });
  });
}

function addImageContain(slide, imageFile, x, y, w, h) {
  const size = imageSize(imageFile);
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
  slide.addImage({ path: imageFile, x: ix, y: iy, w: iw, h: ih });
}

function addImageCover(slide, imageFile, x, y, w, h) {
  slide.addImage({ path: imageFile, x, y, w, h });
}

function imagePath(id, variant) {
  const item = imageById.get(id);
  if (!item) {
    throw new Error(`Missing image id in manifest: ${id}`);
  }
  const relPath = variant === "baseline" ? item.baselineImagePath : item.imagePath;
  if (!relPath) {
    throw new Error(`Missing ${variant} image for ${id}`);
  }
  return path.join(runDir, relPath);
}

function imageSize(imageFile) {
  const png = PNG.sync.read(fs.readFileSync(imageFile));
  return { width: png.width, height: png.height };
}

function latestRunDir() {
  const latestPath = path.join(outputRoot(), "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    throw new Error("No latest capture found.");
  }
  return fs.readFileSync(latestPath, "utf8").trim();
}

function sum(items, key) {
  return items.reduce((total, item) => total + Number(item[key] || 0), 0);
}

function tint(color) {
  return {
    [C.blue]: "EAF1FF",
    [C.green]: "E8F6F3",
    [C.orange]: "FFF2E8",
    [C.red]: "FEECEC"
  }[color] || C.soft;
}

function writeOutline() {
  const outline = `# Mia-dong Bukhansan View Simulation Idea Draft

Generated from: ${runDir}

## Slide Structure

1. Title
2. Case rationale
3. Research question
4. GIS viewpoint map
5. Scenario assumptions
6. Image pipeline
7. Metric validity
8. View corridor before/after
9. Sky visibility before/after
10. Long facade check
11. Preliminary interpretation
12. Next steps

## Main Message

The current model is useful as an idea-sharing draft: it shows how a 45m/15-story
redevelopment massing can be tested from controlled Samyang Sageori and Samyang-ro
viewpoints toward Bukhansan. The metrics should be framed as controlled visual
proxies, not statutory thresholds.
`;
  fs.writeFileSync(outlinePath, outline);
}
