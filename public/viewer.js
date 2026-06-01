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
let proposedEntity;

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

function colorFromHex(hex, opacity) {
  const normalized = hex.replace("#", "");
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
  const building = scenario.proposedBuilding;
  const center = scenario.site.center;
  const sampledBase =
    building.baseHeightMeters ??
    scenario.capture?.vworldCameraHeightMeters ??
    0;
  const footprintDegrees = building.footprint.flatMap(([lon, lat]) => [lon, lat]);
  const material = colorFromHex(building.color || "#f05a28", building.opacity ?? 0.5);

  proposedEntity = viewer.entities.add({
    id: "proposed-building",
    name: building.name,
    polygon: {
      hierarchy: Cesium.Cartesian3.fromDegreesArray(footprintDegrees),
      height: sampledBase,
      extrudedHeight: sampledBase + building.heightMeters,
      material,
      outline: true,
      outlineColor: Cesium.Color.WHITE.withAlpha(0.9)
    }
  });

  viewer.entities.add({
    id: "site-center-marker",
    position: Cesium.Cartesian3.fromDegrees(
      center.lon,
      center.lat,
      sampledBase + building.heightMeters + 8
    ),
    label: {
      text: building.name,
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

  viewer.scene.globe.depthTestAgainstTerrain = true;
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
    addProposedBuilding();
    await wait(1000);

    window.__scenario = scenario;
    window.__captureReady = true;
    window.__captureViewpoint = async (viewpoint) => {
      document.querySelector("#status").hidden = true;
      updateHud(viewpoint);
      const fallbackGround =
        viewpoint.vworldCameraHeightMeters ??
        viewpoint.cameraHeightMeters ??
        scenario.capture.vworldCameraHeightMeters ??
        80;
      setCameraAtViewpoint(viewpoint, fallbackGround);
      await wait(700);
      setCameraAtViewpoint(viewpoint, fallbackGround);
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
