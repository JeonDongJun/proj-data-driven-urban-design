import fs from "node:fs";
import path from "node:path";
import { projectRoot, readJson } from "./config.mjs";
import { bearingBetween } from "./geo.mjs";
import { loadGeneratedRoadViewpoints } from "./road-viewpoints.mjs";

export function featureCollection(features) {
  return {
    type: "FeatureCollection",
    name: "namsan_view_pipeline",
    crs: {
      type: "name",
      properties: {
        name: "EPSG:4326"
      }
    },
    features
  };
}

export function pointFeature({ lon, lat }, properties) {
  return {
    type: "Feature",
    properties,
    geometry: {
      type: "Point",
      coordinates: [lon, lat]
    }
  };
}

export function polygonFeature(points, properties) {
  const ring = closeRing(points.map(([lon, lat]) => [lon, lat]));
  return {
    type: "Feature",
    properties,
    geometry: {
      type: "Polygon",
      coordinates: [ring]
    }
  };
}

export function scenarioToGisFeatures(scenario, options = {}) {
  const features = [
    pointFeature(scenario.site.center, {
      layer: "site",
      role: "site_center",
      name: scenario.site.name || "site"
    }),
    polygonFeature(scenario.proposedBuilding.footprint, {
      layer: "proposal",
      role: "proposed_building",
      name: scenario.proposedBuilding.name || "proposed_building",
      height_m: scenario.proposedBuilding.heightMeters,
      base_h_m: scenario.proposedBuilding.baseHeightMeters,
      color: scenario.proposedBuilding.color,
      opacity: scenario.proposedBuilding.opacity
    })
  ];

  for (const [index, viewpoint] of (scenario.capture?.viewpoints || []).entries()) {
    features.push(viewpointToFeature(viewpoint, {
      layer: "viewpoint",
      role: "manual_viewpoint",
      sequence: index + 1
    }));
  }

  if (options.includeRoadViewpoints !== false) {
    const roadViewpoints = loadGeneratedRoadViewpoints(scenario, projectRoot());
    for (const [index, viewpoint] of roadViewpoints.entries()) {
      features.push(viewpointToFeature(viewpoint, {
        layer: "viewpoint",
        role: "road_viewpoint",
        sequence: index + 1
      }));
    }
  }

  return features;
}

export function captureManifestToFeatures(manifest, runDir) {
  return (manifest.images || []).map((image) => {
    const viewpoint = image.viewpoint || {};
    return viewpointToFeature(viewpoint, {
      layer: "capture",
      role: "captured_viewpoint",
      sequence: image.index,
      image_id: image.id,
      image_path: path.resolve(runDir, image.imagePath || "").replaceAll("\\", "/"),
      note: image.note || viewpoint.note || null,
      generated: image.generated,
      road_name: viewpoint.roadName || null,
      highway: viewpoint.highway || null,
      dist_m: viewpoint.distanceMeters || null
    });
  });
}

export function latestCaptureManifest(outputRoot) {
  const latestPath = path.join(outputRoot, "latest-capture.txt");
  if (!fs.existsSync(latestPath)) {
    return null;
  }

  const runDir = fs.readFileSync(latestPath, "utf8").trim();
  const manifestPath = path.join(runDir, "capture-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    return null;
  }

  return {
    runDir,
    manifestPath,
    manifest: readJson(manifestPath)
  };
}

export function importScenarioFromGeoJson(scenario, geojson) {
  const features = geojson.features || [];
  const nextScenario = structuredClone(scenario);
  const centerFeature =
    findFeature(features, "site_center") ||
    features.find((feature) => feature.geometry?.type === "Point" && feature.properties?.layer === "site");
  const buildingFeature =
    findFeature(features, "proposed_building") ||
    features.find((feature) => feature.geometry?.type === "Polygon");
  const manualViewpoints = features.filter(
    (feature) =>
      feature.geometry?.type === "Point" &&
      ["manual_viewpoint", "viewpoint"].includes(feature.properties?.role)
  );

  if (centerFeature) {
    const [lon, lat] = centerFeature.geometry.coordinates;
    nextScenario.site.center = { lon, lat };
    if (centerFeature.properties?.name) {
      nextScenario.site.name = centerFeature.properties.name;
    }
  }

  if (buildingFeature) {
    const ring = buildingFeature.geometry.coordinates?.[0] || [];
    nextScenario.proposedBuilding.footprint = openRing(ring);
    assignNumberProperty(nextScenario.proposedBuilding, "heightMeters", buildingFeature.properties?.height_m);
    assignNumberProperty(nextScenario.proposedBuilding, "baseHeightMeters", buildingFeature.properties?.base_h_m);
    if (buildingFeature.properties?.name) {
      nextScenario.proposedBuilding.name = buildingFeature.properties.name;
    }
    if (buildingFeature.properties?.color) {
      nextScenario.proposedBuilding.color = buildingFeature.properties.color;
    }
    assignNumberProperty(nextScenario.proposedBuilding, "opacity", buildingFeature.properties?.opacity);
  }

  if (manualViewpoints.length) {
    nextScenario.capture.viewpoints = manualViewpoints
      .sort((a, b) => Number(a.properties?.sequence || 0) - Number(b.properties?.sequence || 0))
      .map((feature, index) => {
        const [lon, lat] = feature.geometry.coordinates;
        const viewpoint = {
          id: feature.properties?.id || feature.properties?.name || `manual_${String(index + 1).padStart(2, "0")}`,
          lon,
          lat,
          headingDegrees:
            toFiniteNumber(feature.properties?.heading) ??
            toFiniteNumber(feature.properties?.heading_deg) ??
            bearingBetween({ lon, lat }, nextScenario.site.center),
          pitchDegrees:
            toFiniteNumber(feature.properties?.pitch) ??
            toFiniteNumber(feature.properties?.pitch_deg) ??
            nextScenario.capture.pitchDegrees ??
            -2
        };

        if (feature.properties?.note) {
          viewpoint.note = feature.properties.note;
        }

        return viewpoint;
      });
  }

  return nextScenario;
}

function viewpointToFeature(viewpoint, properties) {
  return pointFeature(viewpoint, {
    ...properties,
    id: viewpoint.id,
    name: viewpoint.roadName || viewpoint.id,
    heading: viewpoint.headingDegrees,
    pitch: viewpoint.pitchDegrees,
    camera_h_m: viewpoint.vworldCameraHeightMeters ?? viewpoint.cameraHeightMeters ?? null,
    note: viewpoint.note || null,
    source: viewpoint.source || null,
    source_id: viewpoint.sourceWayId || null
  });
}

function findFeature(features, role) {
  return features.find((feature) => feature.properties?.role === role);
}

function closeRing(ring) {
  if (!ring.length) {
    return ring;
  }

  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) {
    return ring;
  }

  return [...ring, first];
}

function openRing(ring) {
  if (ring.length > 1) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) {
      return ring.slice(0, -1);
    }
  }

  return ring;
}

function assignNumberProperty(target, key, value) {
  const number = toFiniteNumber(value);
  if (number !== null) {
    target[key] = number;
  }
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
