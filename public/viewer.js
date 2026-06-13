const statusTitle = document.querySelector("#status-title");
const statusMessage = document.querySelector("#status-message");
const hud = document.querySelector("#hud");
const hudProject = document.querySelector("#hud-project");
const hudView = document.querySelector("#hud-view");

const params = new URLSearchParams(window.location.search);
const runtimeConfig = readRuntimeConfig();
const apiKey = params.get("apiKey") || runtimeConfig.apiKey || "";
const domain = params.get("domain") || runtimeConfig.domain || "";

let scenario;
let map;
let viewer;
let proposedEntities = [];
let proposalOverlayEntities = [];
let proposedLabelEntity;

function readRuntimeConfig() {
  try {
    return JSON.parse(document.querySelector("#runtime-config")?.textContent || "{}");
  } catch {
    return {};
  }
}

function setStatus(title, message) {
  statusTitle.textContent = title;
  statusMessage.textContent = message;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitFor(predicate, label, timeoutMs = 30000) {
  const started = performance.now();

  return new Promise((resolve, reject) => {
    const tick = () => {
      const value = predicate();
      if (value) {
        resolve(value);
        return;
      }

      if (performance.now() - started > timeoutMs) {
        reject(new Error(`Timed out waiting for ${label}.`));
        return;
      }

      window.setTimeout(tick, 100);
    };

    tick();
  });
}

async function waitForSceneIdle() {
  const capture = scenario.capture || {};
  const timeoutMs = capture.tileLoadTimeoutMs ?? 16000;
  const stableFramesNeeded = capture.tileStableFrames ?? 10;
  const checkIntervalMs = capture.tileCheckIntervalMs ?? 250;
  const postSettleMs = capture.postTileSettleMs ?? 1600;
  const started = performance.now();
  let stableFrames = 0;

  while (performance.now() - started < timeoutMs) {
    const globeReady = viewer?.scene?.globe?.tilesLoaded !== false;
    if (globeReady) {
      stableFrames += 1;
      if (stableFrames >= stableFramesNeeded) {
        await wait(postSettleMs);
        return true;
      }
    } else {
      stableFrames = 0;
    }

    await wait(checkIntervalMs);
  }

  await wait(postSettleMs);
  return false;
}

function showAnalysisOverlaysInCapture() {
  return scenario.capture?.showAnalysisOverlaysInCapture === true;
}

function showHudInCapture() {
  return scenario.capture?.showHudInCapture === true;
}

function hideMapUiInCapture() {
  return scenario.capture?.hideMapUiInCapture === true;
}

function showProposalLabelInCapture() {
  return scenario.capture?.showProposalLabelInCapture === true;
}

function applyCaptureUiPreferences() {
  if (!showHudInCapture()) {
    hud.hidden = true;
  }

  if (!hideMapUiInCapture()) {
    return;
  }

  [
    "#footer3d",
    "#api-mapInfo",
    "#naviBottomPannel3d",
    "#wsLoadingIndicator",
    ".cesium-viewer-bottom",
    ".cesium-viewer-toolbar",
    ".cesium-viewer-animationContainer",
    ".cesium-viewer-timelineContainer",
    ".cesium-viewer-fullscreenContainer",
    ".cesium-credit-logoContainer",
    ".cesium-credit-textContainer",
    ".cesium-credit-expand-link",
    ".distanceLegendCanvas",
    ".hudCanvas"
  ].forEach((selector) => {
    document.querySelectorAll(selector).forEach((element) => {
      element.style.setProperty("display", "none", "important");
      element.style.setProperty("visibility", "hidden", "important");
      element.style.setProperty("opacity", "0", "important");
    });
  });
}

function colorFromHex(hex, opacity) {
  const normalized = String(hex || "#f05a28").replace("#", "");
  const value = Number.parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return Cesium.Color.fromBytes(r, g, b, Math.round(opacity * 255));
}

function getGroundHeight(lon, lat, fallback = 0) {
  if (!viewer?.scene?.globe || !window.Cesium) {
    return fallback;
  }

  const cartographic = Cesium.Cartographic.fromDegrees(lon, lat);
  const height = viewer.scene.globe.getHeight(cartographic);
  return Number.isFinite(height) ? height : fallback;
}

function addProposedBuilding() {
  const buildings = getProposedBuildings();
  if (!buildings.length) {
    return;
  }

  const center = scenario.site.center;
  const labelHeight = buildings.reduce((maxHeight, building) => {
    const base = building.baseHeightMeters ?? scenario.capture?.vworldCameraHeightMeters ?? 0;
    return Math.max(maxHeight, base + (building.heightMeters || 0));
  }, 0);

  proposedEntities = buildings.map((building, index) => {
    const centroid = footprintCentroid(building.footprint);
    const useGroundReference =
      building.baseHeightMeters === undefined &&
      scenario.proposedBuilding?.baseHeightMeters === undefined &&
      scenario.capture?.clampBuildingsToGround !== false &&
      Cesium.HeightReference;
    const sampledBase =
      useGroundReference
        ? 0
        : building.baseHeightMeters ??
          scenario.proposedBuilding?.baseHeightMeters ??
          getGroundHeight(
            centroid.lon,
            centroid.lat,
            scenario.capture?.defaultGroundHeightMeters ??
              scenario.capture?.vworldCameraHeightMeters ??
              0
          );
    const footprintDegrees = building.footprint.flatMap(([lon, lat]) => [lon, lat]);
    const material = colorFromHex(building.color || "#d8dadd", building.opacity ?? 0.92);
    const outlineColor = colorFromHex(building.outlineColor || "#8d949c", 0.9);
    const polygon = {
      hierarchy: Cesium.Cartesian3.fromDegreesArray(footprintDegrees),
      height: sampledBase,
      extrudedHeight: useGroundReference
        ? building.heightMeters
        : sampledBase + building.heightMeters,
      material,
      outline: true,
      outlineColor
    };

    if (useGroundReference) {
      polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
      polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
    }

    return viewer.entities.add({
      id: `proposed-building-${String(index + 1).padStart(2, "0")}`,
      name: building.name || `Proposed building ${index + 1}`,
      polygon
    });
  });

  if (scenario.proposalLabel?.enabled !== false) {
    proposedLabelEntity = viewer.entities.add({
      id: "site-center-marker",
      position: Cesium.Cartesian3.fromDegrees(center.lon, center.lat, labelHeight + 8),
      label: {
        text: scenario.proposalLabel?.text || proposalName(buildings),
        font: "15px sans-serif",
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -20),
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }
    });
  }
}

function addScenarioOverlays() {
  const overlays = [];

  if (Array.isArray(scenario.siteBoundary?.footprint)) {
    overlays.push({
      id: "site-boundary",
      name: scenario.siteBoundary.name || "Approximate site boundary",
      footprint: scenario.siteBoundary.footprint,
      color: scenario.siteBoundary.color || "#ffffff",
      opacity: scenario.siteBoundary.opacity ?? 0.08,
      outlineColor: scenario.siteBoundary.outlineColor || "#4a5568",
      heightMeters: scenario.siteBoundary.heightMeters ?? 1,
      baseHeightMeters: scenario.siteBoundary.baseHeightMeters
    });
  }

  if (Array.isArray(scenario.viewCorridors)) {
    overlays.push(
      ...scenario.viewCorridors.map((corridor, index) => ({
        id: `view-corridor-${String(index + 1).padStart(2, "0")}`,
        name: corridor.name || `View corridor ${index + 1}`,
        footprint: corridor.footprint,
        color: corridor.color || "#8ecae6",
        opacity: corridor.opacity ?? 0.28,
        outlineColor: corridor.outlineColor || "#2f6f73",
        heightMeters: corridor.heightMeters ?? 2,
        baseHeightMeters: corridor.baseHeightMeters
      }))
    );
  }

  proposalOverlayEntities = overlays
    .filter((overlay) => Array.isArray(overlay.footprint) && overlay.footprint.length >= 3)
    .map((overlay) => {
      const centroid = footprintCentroid(overlay.footprint);
      const useGroundReference =
        overlay.baseHeightMeters === undefined &&
        scenario.capture?.clampOverlaysToGround !== false &&
        Cesium.HeightReference;
      const sampledBase =
        useGroundReference
          ? 0
          : overlay.baseHeightMeters ??
            getGroundHeight(
              centroid.lon,
              centroid.lat,
              scenario.capture?.defaultGroundHeightMeters ??
                scenario.capture?.vworldCameraHeightMeters ??
                0
            );
      const footprintDegrees = overlay.footprint.flatMap(([lon, lat]) => [lon, lat]);
      const polygon = {
        hierarchy: Cesium.Cartesian3.fromDegreesArray(footprintDegrees),
        height: sampledBase,
        extrudedHeight: useGroundReference
          ? overlay.heightMeters
          : sampledBase + overlay.heightMeters,
        material: colorFromHex(overlay.color, overlay.opacity),
        outline: true,
        outlineColor: colorFromHex(overlay.outlineColor, 0.95)
      };

      if (useGroundReference) {
        polygon.heightReference = Cesium.HeightReference.CLAMP_TO_GROUND;
        polygon.extrudedHeightReference = Cesium.HeightReference.RELATIVE_TO_GROUND;
      }

      return viewer.entities.add({
        id: overlay.id,
        name: overlay.name,
        polygon
      });
    });
}

function footprintCentroid(footprint) {
  const points = Array.isArray(footprint) ? footprint : [];
  if (!points.length) {
    return scenario.site.center;
  }

  const totals = points.reduce(
    (sum, [lon, lat]) => ({
      lon: sum.lon + lon,
      lat: sum.lat + lat
    }),
    { lon: 0, lat: 0 }
  );

  return {
    lon: totals.lon / points.length,
    lat: totals.lat / points.length
  };
}

function getProposedBuildings() {
  if (Array.isArray(scenario.proposedBuildings) && scenario.proposedBuildings.length) {
    return scenario.proposedBuildings;
  }

  return scenario.proposedBuilding ? [scenario.proposedBuilding] : [];
}

function proposalName(buildings) {
  if (buildings.length === 1) {
    return buildings[0].name || "Proposed building";
  }

  return scenario.proposalName || `${buildings.length} proposed buildings`;
}

function setCameraAtViewpoint(viewpoint, fallbackGroundHeight) {
  const pitch = viewpoint.pitchDegrees ?? scenario.capture.pitchDegrees ?? -2;
  const cameraHeight =
    viewpoint.vworldCameraHeightMeters ??
    viewpoint.cameraHeightMeters ??
    scenario.capture.vworldCameraHeightMeters ??
    scenario.capture.defaultGroundHeightMeters ??
    fallbackGroundHeight;

  const vworldCameraPosition = new vw.CameraPosition(
    new vw.CoordZ(viewpoint.lon, viewpoint.lat, cameraHeight),
    new vw.Direction(viewpoint.headingDegrees, pitch, 0)
  );

  if (typeof map.moveTo === "function") {
    map.moveTo(vworldCameraPosition);
  } else if (typeof map.setPosition === "function") {
    map.setPosition(new vw.CoordZ(viewpoint.lon, viewpoint.lat, cameraHeight));
  }

  return {
    cameraHeight,
    moveToType: typeof map.moveTo,
    setPositionType: typeof map.setPosition
  };
}

function updateHud(viewpoint) {
  if (!showHudInCapture()) {
    hud.hidden = true;
    return;
  }

  hudProject.textContent = scenario.projectName;
  hudView.textContent = viewpoint.id;
  hud.hidden = false;
}

async function warmUpScene() {
  const center = scenario.site.center;
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(center.lon, center.lat, 900),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-50),
      roll: 0
    }
  });

  await wait(2200);
}

async function initVWorld() {
  if (!apiKey) {
    throw new Error("Missing VWORLD_API_KEY. Add it to .env or pass apiKey in the URL.");
  }

  setStatus("Loading VWorld", "Waiting for the WebGL 3D API script.");
  await waitFor(() => window.vw, "VWorld global");

  const center = scenario.site.center;
  const options = {
    mapId: "vmap",
    initPosition: new vw.CameraPosition(
      new vw.CoordZ(center.lon, center.lat, 1200),
      new vw.Direction(0, -55, 0)
    ),
    logo: true,
    navigation: false
  };

  map = new vw.Map();
  map.setOption(options);
  map.setMapId("vmap");
  map.setLogoVisible(true);
  map.setNavigationZoomVisible(false);
  map.start();

  viewer = await waitFor(() => window.ws3d?.viewer, "Cesium viewer");
  await waitFor(() => window.Cesium, "Cesium global");

  window.__vworldMap = map;
  window.__cesiumViewer = viewer;

  viewer.scene.globe.depthTestAgainstTerrain =
    scenario.capture?.depthTestAgainstTerrain !== false;
  if (viewer.scene.sun) {
    viewer.scene.sun.show = scenario.capture?.showSunInCapture === true;
  }
  if (viewer.scene.moon) {
    viewer.scene.moon.show = scenario.capture?.showMoonInCapture === true;
  }
  viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
}

async function main() {
  try {
    setStatus("Loading scenario", "Reading scenario.json.");
    scenario = await fetch("/scenario.json", { cache: "no-store" }).then((response) => {
      if (!response.ok) {
        throw new Error(`Could not load scenario.json: ${response.status}`);
      }
      return response.json();
    });

    await initVWorld();
    setStatus("Adding proposal", "Placing the virtual building massing.");
    await warmUpScene();
    addScenarioOverlays();
    addProposedBuilding();
    await wait(1000);

    window.__scenario = scenario;
    window.__captureReady = true;
    window.__setProposalVisible = async (visible) => {
      proposedEntities.forEach((entity) => {
        entity.show = visible;
      });
      proposalOverlayEntities.forEach((entity) => {
        entity.show = visible && showAnalysisOverlaysInCapture();
      });
      if (proposedLabelEntity) {
        proposedLabelEntity.show = visible && showProposalLabelInCapture();
      }
      await wait(900);
    };
    window.__captureViewpoint = async (viewpoint) => {
      document.querySelector("#status").hidden = true;
      applyCaptureUiPreferences();
      updateHud(viewpoint);
      const fallbackGround =
        viewpoint.vworldCameraHeightMeters ??
        viewpoint.cameraHeightMeters ??
        scenario.capture.vworldCameraHeightMeters ??
        80;
      setCameraAtViewpoint(viewpoint, fallbackGround);
      await wait(700);
      setCameraAtViewpoint(viewpoint, fallbackGround);
      if (scenario.capture?.waitForTileStable !== false) {
        await waitForSceneIdle();
      }
      await wait(scenario.capture.settleMs ?? 2500);
      return {
        viewpointId: viewpoint.id,
        vworldPosition:
          typeof map.getCurrentPosition === "function" ? map.getCurrentPosition() : null,
        camera: {
          lon: viewpoint.lon,
          lat: viewpoint.lat,
          headingDegrees: viewpoint.headingDegrees,
          pitchDegrees: viewpoint.pitchDegrees ?? scenario.capture.pitchDegrees ?? -2
        }
      };
    };

    setStatus("Ready", "Waiting for the capture script.");
  } catch (error) {
    window.__captureError = error.message;
    setStatus("Setup failed", error.message);
    throw error;
  }
}

main();
