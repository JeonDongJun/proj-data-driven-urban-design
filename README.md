# Urban View Feasibility Pipeline

This project captures low-altitude, road-based 3D map screenshots around a
proposed urban redevelopment massing, then analyzes the screenshots with
lightweight computer-vision metrics and an OpenRouter vision LLM.

## Recommended approach

The simplest realistic path for a class project is:

1. VWorld WebGL 3D API 3.0 for the Korean 3D map context.
2. Cesium entity geometry inside the VWorld viewer for the virtual building.
3. OpenStreetMap/Overpass road sampling for likely pedestrian viewpoints.
4. Playwright screenshots for automated baseline/proposal capture.
5. Computer-vision proxies and OpenRouter vision analysis for per-view and
   aggregate landscape assessment.

Why this over S-Map first: S-Map is useful as a visual reference for Seoul, but
public, scriptable developer access is less straightforward than VWorld. Why not
pure Cesium/Google 3D Tiles first: it can look excellent, but token, billing, and
data coverage tradeoffs make it a less conservative first pipeline for this
assignment.

## Setup

```powershell
npm install
npx playwright install chromium
Copy-Item .env.example .env
```

Edit `.env`:

```text
VWORLD_API_KEY=your_vworld_key
VWORLD_DOMAIN=127.0.0.1
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=google/gemini-3.1-flash-lite
OPENROUTER_HTTP_REFERER=https://github.com/JeonDongJun/proj-data-driven-urban-design
OPENROUTER_APP_TITLE=Urban View Feasibility Pipeline
GOOGLE_STREETVIEW_API_KEY=your_google_maps_key
```

VWorld keys are domain-aware. For local browser use, register or pass the domain
that matches the URL you use, usually `127.0.0.1` for this pipeline.

Google Street View capture requires a Google Cloud project with billing enabled
and the Street View Static API enabled. Use `npm run streetview:metadata` before
downloading images if you only want to check panorama availability.

## Configure the project site

Edit `config/scenario.json`.

Important fields:

- `site.center`: WGS84 lon/lat for the proposed site.
- `proposedBuildings`: optional multi-building proposal. Each building has
  `footprint`, `heightMeters`, `baseHeightMeters`, `color`, and `opacity`.
- `proposedBuilding`: legacy single-building fallback.
- `proposalLabel.enabled`: set `false` for cleaner presentation captures.
- `capture.viewpoints`: manual street-level viewpoints.
- `capture.ring`: generated viewpoints around the site.
- `capture.vworldCameraHeightMeters`: VWorld camera height used for low-altitude visual checks.

The default scenario can be replaced with a case-specific scenario through
`SCENARIO_PATH`.

## Mia-dong 791-2882 Street View Validation

The first-stage Bukhansan case study uses Google Street View images only, before
running VWorld/Cesium alternatives. This is useful for checking whether the case
has visible terrain, frontage, obstruction, and corridor issues worth modeling.

```powershell
$env:SCENARIO_PATH='config/scenarios/mia791-streetview.json'
npm run streetview
npm run streetview:analyze
```

Current validation outputs are in:

- `outputs/streetview-2026-06-13T02-01-21-100Z/images/*.jpg`
- `outputs/streetview-2026-06-13T02-01-21-100Z/analysis-streetview/report.md`
- `outputs/streetview-2026-06-13T02-01-21-100Z/analysis-streetview/summary.json`

For the Mia-dong case, treat Street View as a preliminary existing-condition
screening source. The current road-level images mostly show blocked Bukhansan
views, retaining walls, steep terrain, and massive frontage. That makes the case
valuable for follow-up 3D viewshed and massing comparison, but not sufficient as
a final mountain-visibility judgment.

## Mia-dong 2670-Household Cesium Massing

The scenario below builds an approximate 2670-household redevelopment complex
for Mia-dong 791-2882. It uses 21 simple Cesium slab buildings, two schematic
Bukhansan view corridors, and an approximate site boundary.

```powershell
$env:SCENARIO_PATH='config/scenarios/mia791-2670-complex.json'
npm run server
```

Open `/viewer` from the printed server URL to inspect the massing interactively.

To capture sample proposal images:

```powershell
$env:SCENARIO_PATH='config/scenarios/mia791-2670-complex.json'
node scripts/capture.mjs --limit=2
```

The built-in massing assumptions are:

- 2670 total households across 21 buildings.
- 10-15 stories on the Bukhansan-side edge.
- 15-story average-height core.
- 20-25 stories toward the station-side edge.
- Two schematic view corridors left open toward Bukhansan.

This scenario is a planning-logic visualization, not an official architectural
layout. Use it for option comparison and presentation diagrams, then refine the
footprints if an official layout or GIS boundary becomes available.

## Namsan Street View Scan

To collect existing-condition Google Street View images where Namsan or N Seoul
Tower is likely to be visible:

```powershell
$env:SCENARIO_PATH='config/scenarios/namsan-streetview-visible.json'
$env:GOOGLE_STREETVIEW_RADIUS='150'
npm run streetview -- --from-scenario
npm run streetview:analyze
```

Current focused scan outputs are in:

- `outputs/streetview-2026-06-13T02-47-48-596Z/images/*.jpg`
- `outputs/streetview-2026-06-13T02-47-48-596Z/analysis-streetview/report.md`
- `outputs/streetview-2026-06-13T02-47-48-596Z/analysis-streetview/summary.json`

The strongest Namsan-view candidates from this scan are `haebangchon_high`,
`grand_hyatt_seoul`, `sowol_ro_hyatt`, and `namsan_park_east_entrance`.

## Preview

```powershell
npm run preview
```

Open the printed URL in Chrome or Edge.

## Dashboard Server

Run the local dashboard server:

```powershell
npm run server
```

Open the printed dashboard URL. The dashboard shows current scenario metadata,
generated road viewpoints, latest baseline/proposal capture images, and latest
analysis results. It also has local buttons for `roads`,
`capture:roads:baseline`, and `analyze`.

The VWorld-only viewer is available from the dashboard, or directly at
`/viewer`.

## Capture images

```powershell
npm run capture
```

Outputs:

- `outputs/latest-capture.txt`
- `outputs/capture-.../images/*.png`
- `outputs/capture-.../capture-manifest.json`

## Capture from walkable roads

Generate candidate viewpoints from nearby OpenStreetMap roads and footpaths:

```powershell
npm run roads
```

Then capture only those road-based viewpoints in VWorld:

```powershell
npm run capture:roads
```

Or run both steps:

```powershell
npm run run:roads
```

For before/after skyline-disruption analysis, capture baseline/proposal pairs
from the same road viewpoints:

```powershell
npm run run:roads:baseline
```

Road-view settings live in `config/scenario.json` under `capture.roadViewpoints`.
The generator writes `config/road-viewpoints.generated.json`, which can be edited
manually if a generated point lands on an unsuitable road segment.

## Google Street View reference images

For presentation slides, you can collect real existing-condition Street View
images for the same viewpoint coordinates and headings used by the latest VWorld
capture.

Check panorama availability only:

```powershell
npm run streetview:metadata
```

Download available images:

```powershell
npm run streetview
```

Outputs:

- `outputs/latest-streetview.txt`
- `outputs/streetview-.../images/*.jpg`
- `outputs/streetview-.../streetview-manifest.json`

Useful `.env` options:

```text
GOOGLE_STREETVIEW_SIZE=640x640
GOOGLE_STREETVIEW_FOV=90
GOOGLE_STREETVIEW_PITCH=0
GOOGLE_STREETVIEW_RADIUS=75
GOOGLE_STREETVIEW_SOURCE=outdoor
```

Street View imagery is best used here as an existing-context reference. It does
not include the virtual building; use the VWorld proposal images for simulated
after-views.

Analyze the latest Street View capture with OpenRouter:

```powershell
npm run streetview:analyze
```

Or analyze a specific Street View manifest:

```powershell
node scripts/analyze-streetview.mjs outputs/streetview-.../streetview-manifest.json
```

## GIS workflow

Export the current scenario, generated road viewpoints, and latest capture
locations as WGS84 GeoJSON layers:

```powershell
npm run gis:export
```

Outputs:

- `gis/scenario.geojson`: site center, proposed building footprint, manual
  viewpoints, and generated road viewpoints.
- `gis/latest-capture.geojson`: captured viewpoint points with screenshot image
  paths in the `image_path` attribute.

Open those files in QGIS with an XYZ basemap or VWorld/WMS layer. You can edit
`gis/scenario.geojson` to move the site point, reshape the proposed building
polygon, or add point features with `role=manual_viewpoint`.

Import edited GIS features back into `config/scenario.json`:

```powershell
npm run gis:import -- gis/scenario.geojson
```

Then regenerate road viewpoints or capture again:

```powershell
npm run run:roads
```

## Analyze with CV and OpenRouter

```powershell
npm run analyze
```

Outputs:

- `outputs/capture-.../analysis/image-analyses.jsonl`
- `outputs/capture-.../analysis/report.md`
- `outputs/capture-.../analysis/summary.json`

The analyzer computes simple computer-vision proxies before sending the images to
OpenRouter:

- `SVF`: sky pixel ratio proxy.
- `MVR`: mountain/vegetation pixel ratio proxy.
- `SDI`: baseline/proposal skyline-disruption proxy when baseline images exist.
- `D/H Ratio`: LLM-assisted qualitative pressure score.
- `Skyline Rhythm`: skyline contour variability proxy plus LLM interpretation.

You can also analyze a specific manifest:

```powershell
node scripts/analyze.mjs outputs/capture-.../capture-manifest.json
```

## Full run

```powershell
npm run run:roads:baseline
npm run analyze
```

## Notes for urban design use

This pipeline is best treated as a fast visual screening tool, not a final
planning judgment. For a stronger feasibility model, combine the image analysis
with zoning, height controls, view corridor rules, land price, foot traffic,
transit access, program area, daylight/shadow, and stakeholder constraints.

## References

- VWorld WebGL 3D API 3.0: https://www.vworld.kr/dev/v4dv_opnws3dmap3guide_s001.do
- Cesium Entity API: https://cesium.com/learn/cesiumjs-learn/cesiumjs-creating-entities/
- OpenRouter image understanding: https://openrouter.ai/docs/guides/overview/multimodal/image-understanding
- Google Street View Static API: https://developers.google.com/maps/documentation/streetview/overview
- Google Street View metadata: https://developers.google.com/maps/documentation/streetview/metadata
