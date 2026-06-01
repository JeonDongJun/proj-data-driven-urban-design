# Namsan View Pipeline

This project captures eye-level 3D map screenshots around a proposed Namsan-area
building massing, then sends the screenshots to an LLM for visual feasibility
analysis.

## Recommended approach

The simplest realistic path for a class project is:

1. VWorld WebGL 3D API 3.0 for the Korean 3D map context.
2. Cesium entity geometry inside the VWorld viewer for the virtual building.
3. Playwright screenshots for automated eye-level capture.
4. OpenAI vision analysis for per-view and aggregate landscape assessment.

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
OPENAI_API_KEY=your_openai_key
OPENAI_MODEL=gpt-4.1-mini
```

VWorld keys are domain-aware. For local browser use, register or pass the domain
that matches the URL you use, usually `127.0.0.1` for this pipeline.

## Configure the project site

Edit `config/scenario.json`.

Important fields:

- `site.center`: WGS84 lon/lat for the proposed site.
- `proposedBuilding.footprint`: WGS84 lon/lat polygon.
- `proposedBuilding.heightMeters`: virtual building massing height.
- `capture.viewpoints`: manual street-level viewpoints.
- `capture.ring`: generated viewpoints around the site.
- `capture.vworldCameraHeightMeters`: VWorld camera height used for low-altitude visual checks.

The included coordinates are only a sample near the north side of Namsan. Replace
them with the actual parcel or design option before using the results in class.

## Preview

```powershell
npm run preview
```

Open the printed URL in Chrome or Edge.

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

Road-view settings live in `config/scenario.json` under `capture.roadViewpoints`.
The generator writes `config/road-viewpoints.generated.json`, which can be edited
manually if a generated point lands on an unsuitable road segment.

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

## Analyze with LLM

```powershell
npm run analyze
```

Outputs:

- `outputs/capture-.../analysis/image-analyses.jsonl`
- `outputs/capture-.../analysis/report.md`
- `outputs/capture-.../analysis/summary.json`

You can also analyze a specific manifest:

```powershell
node scripts/analyze.mjs outputs/capture-.../capture-manifest.json
```

## Full run

```powershell
npm run pipeline
```

## Notes for urban design use

This pipeline is best treated as a fast visual screening tool, not a final
planning judgment. For a stronger feasibility model, combine the image analysis
with zoning, height controls, view corridor rules, land price, foot traffic,
transit access, program area, daylight/shadow, and stakeholder constraints.

## References

- VWorld WebGL 3D API 3.0: https://www.vworld.kr/dev/v4dv_opnws3dmap3guide_s001.do
- Cesium Entity API: https://cesium.com/learn/cesiumjs-learn/cesiumjs-creating-entities/
- OpenAI images and vision: https://developers.openai.com/api/docs/guides/images-vision
