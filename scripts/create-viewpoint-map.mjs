import fs from "node:fs";
import path from "node:path";
import { loadScenario, outputRoot, projectRoot, readJson } from "./lib/config.mjs";
import {
  captureManifestToFeatures,
  featureCollection,
  scenarioToGisFeatures
} from "./lib/gis.mjs";

const manifestPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(latestCaptureRunDir(), "capture-manifest.json");
const runDir = path.dirname(manifestPath);
const manifest = readJson(manifestPath);
const { scenario } = loadScenario();
const gisDir = path.join(projectRoot(), "gis");
fs.mkdirSync(gisDir, { recursive: true });

const mapPath = path.join(gisDir, process.env.MAP_NAME || "mia791-viewpoints-map.html");
const data = {
  scenario: featureCollection(scenarioToGisFeatures(scenario)),
  capture: featureCollection(captureManifestToFeatures(manifest, runDir)),
  runName: path.basename(runDir),
  recommendedImageId: process.env.RECOMMENDED_VIEWPOINT || "samyang_sageori_to_bukhansan"
};

fs.writeFileSync(mapPath, html(data));
console.log(`Wrote: ${mapPath}`);

function latestCaptureRunDir() {
  const latestPath = path.join(outputRoot(), "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    throw new Error("No latest capture found.");
  }

  return fs.readFileSync(latestPath, "utf8").trim();
}

function html(data) {
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Mia-dong 791-2882 Viewpoints</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <style>
    html, body, #map { height: 100%; margin: 0; }
    body { font-family: Arial, sans-serif; }
    .legend {
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
      color: #1f2937;
      line-height: 1.35;
      padding: 10px 12px;
      width: 260px;
    }
    .legend h1 { font-size: 14px; margin: 0 0 8px; }
    .legend p { font-size: 12px; margin: 4px 0; }
    .swatch {
      display: inline-block;
      height: 10px;
      margin-right: 6px;
      vertical-align: -1px;
      width: 18px;
    }
    .popup-title { font-weight: 700; margin-bottom: 6px; }
    .popup-img {
      border: 1px solid #d1d5db;
      display: block;
      margin-top: 8px;
      max-width: 260px;
      width: 260px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const data = ${JSON.stringify(data)};
    const map = L.map("map", { preferCanvas: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 20,
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);

    const bounds = [];

    function style(feature) {
      const role = feature.properties?.role;
      if (role === "site_boundary") {
        return { color: "#dc2626", weight: 3, fillColor: "#ef4444", fillOpacity: 0.18 };
      }
      if (role === "view_corridor") {
        return { color: feature.properties?.outline_color || "#0284c7", weight: 2, fillColor: feature.properties?.color || "#7dd3fc", fillOpacity: 0.32 };
      }
      if (role === "view_axis") {
        return { color: feature.properties?.color || "#dc2626", weight: 4, opacity: 0.95 };
      }
      if (role === "proposed_building") {
        return { color: "#64748b", weight: 1, fillColor: feature.properties?.color || "#e5e7eb", fillOpacity: 0.72 };
      }
      return { color: "#64748b", weight: 1, fillOpacity: 0.2 };
    }

    function popupHtml(feature) {
      const p = feature.properties || {};
      const parts = [
        '<div class="popup-title">' + escapeHtml(p.name || p.image_id || p.role || "feature") + '</div>',
        p.role ? '<div>role: ' + escapeHtml(p.role) + '</div>' : '',
        p.height_m ? '<div>height: ' + escapeHtml(p.height_m) + 'm</div>' : '',
        p.metric ? '<div>metric: ' + escapeHtml(p.metric) + '</div>' : '',
        p.heading ? '<div>heading: ' + escapeHtml(p.heading) + '&deg;</div>' : '',
        p.camera_h_m ? '<div>camera height: ' + escapeHtml(p.camera_h_m) + 'm</div>' : '',
        p.note ? '<div>' + escapeHtml(p.note) + '</div>' : ''
      ];

      if (p.image_path) {
        const rel = "../outputs/" + data.runName + "/" + p.image_path.split("/" + data.runName + "/").pop();
        parts.push('<img class="popup-img" src="' + escapeHtml(rel) + '" alt="">');
      }

      return parts.filter(Boolean).join("");
    }

    function escapeHtml(value) {
      return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    }

    const scenarioLayer = L.geoJSON(data.scenario, {
      filter: (feature) => ["site_boundary", "view_corridor", "proposed_building", "view_axis", "reference_viewpoint", "mountain_target", "school_reference"].includes(feature.properties?.role),
      style,
      pointToLayer: (feature, latlng) => {
        const role = feature.properties?.role;
        const isViewpoint = role === "reference_viewpoint";
        const isSchool = role === "school_reference";
        return L.circleMarker(latlng, {
          radius: isViewpoint ? 8 : 7,
          color: isViewpoint ? "#dc2626" : isSchool ? "#7c3aed" : "#166534",
          weight: 3,
          fillColor: isViewpoint ? "#f97316" : isSchool ? "#c4b5fd" : "#22c55e",
          fillOpacity: 0.95
        });
      },
      onEachFeature: (feature, layer) => {
        layer.bindPopup(popupHtml(feature));
        if (feature.properties?.role === "school_reference") {
          const direction =
            feature.properties.id === "miyang_elementary_school" ? "bottom" : "top";
          layer.bindTooltip(feature.properties.name, {
            permanent: true,
            direction,
            offset: [0, direction === "bottom" ? 8 : -8]
          });
        }
      }
    }).addTo(map);
    bounds.push(scenarioLayer.getBounds());

    const captureLayer = L.geoJSON(data.capture, {
      pointToLayer: (feature, latlng) => {
        const isRecommended = feature.properties?.image_id === data.recommendedImageId;
        return L.circleMarker(latlng, {
          radius: isRecommended ? 9 : 6,
          color: isRecommended ? "#dc2626" : "#2563eb",
          weight: isRecommended ? 3 : 2,
          fillColor: isRecommended ? "#f97316" : "#60a5fa",
          fillOpacity: 0.92
        });
      },
      onEachFeature: (feature, layer) => {
        layer.bindPopup(popupHtml(feature));
        const p = feature.properties || {};
        const label =
          p.image_id === data.recommendedImageId
            ? "추천 조망점"
            : p.metric_label || p.sequence;
        layer.bindTooltip(String(label), { permanent: true, direction: "top", offset: [0, -8] });
      }
    }).addTo(map);
    bounds.push(captureLayer.getBounds());

    const all = bounds.reduce((acc, b) => acc ? acc.extend(b) : b, null);
    map.fitBounds(all.pad(0.18));

    const legend = L.control({ position: "topright" });
    legend.onAdd = () => {
      const div = L.DomUtil.create("div", "legend");
      div.innerHTML = [
        "<h1>삼양사거리-북한산 조망축</h1>",
        '<p><span class="swatch" style="background:#f97316"></span>삼양사거리 조망점: ' + escapeHtml(data.recommendedImageId) + '</p>',
        '<p><span class="swatch" style="background:#60a5fa"></span>캡처 조망점</p>',
        '<p><span class="swatch" style="background:#ef4444"></span>빨간 대상지 경계</p>',
        '<p><span class="swatch" style="background:#e5e7eb"></span>가상 단지 매스</p>',
        '<p><span class="swatch" style="background:#facc15"></span>삼양사거리→북한산 시야범위</p>',
        '<p><span class="swatch" style="background:#dc2626"></span>대상지 관통 시야축</p>',
        '<p><span class="swatch" style="background:#c4b5fd"></span>미양초·삼양초 기준점</p>',
        '<p>마커를 누르면 캡처 이미지와 좌표 정보를 확인할 수 있습니다.</p>'
      ].join("");
      return div;
    };
    legend.addTo(map);
  </script>
</body>
</html>
`;
}
