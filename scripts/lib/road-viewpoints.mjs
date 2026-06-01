import fs from "node:fs";
import path from "node:path";
import { angularDifference, bearingBetween, bboxAround, distanceMeters, interpolatePoint } from "./geo.mjs";

const DEFAULT_HIGHWAY_TYPES = [
  "footway",
  "pedestrian",
  "steps",
  "path",
  "living_street",
  "residential",
  "service",
  "unclassified",
  "tertiary",
  "secondary",
  "primary"
];

const BLOCKED_ACCESS = new Set(["no", "private"]);
const BLOCKED_HIGHWAYS = new Set([
  "motorway",
  "motorway_link",
  "trunk",
  "trunk_link",
  "construction",
  "proposed",
  "raceway"
]);

export function roadSettings(scenario) {
  const settings = scenario.capture?.roadViewpoints || {};
  return {
    enabled: settings.enabled !== false,
    source: settings.source || "overpass",
    outputPath: settings.outputPath || "config/road-viewpoints.generated.json",
    radiusMeters: settings.radiusMeters ?? 450,
    sampleSpacingMeters: settings.sampleSpacingMeters ?? 35,
    minDistanceMeters: settings.minDistanceMeters ?? 35,
    maxDistanceMeters: settings.maxDistanceMeters ?? settings.radiusMeters ?? 450,
    preferredDistanceMeters: settings.preferredDistanceMeters ?? 220,
    maxViewpoints: settings.maxViewpoints ?? 12,
    cameraHeightMeters: settings.cameraHeightMeters ?? scenario.capture?.vworldCameraHeightMeters ?? 120,
    pitchDegrees: settings.pitchDegrees ?? scenario.capture?.pitchDegrees ?? -4,
    includeHighwayTypes: settings.includeHighwayTypes || DEFAULT_HIGHWAY_TYPES,
    overpassUrl: settings.overpassUrl || "https://overpass-api.de/api/interpreter"
  };
}

export function loadGeneratedRoadViewpoints(scenario, rootDir) {
  const settings = roadSettings(scenario);
  if (!settings.enabled) {
    return [];
  }

  const outputPath = path.resolve(rootDir, settings.outputPath);
  if (!fs.existsSync(outputPath)) {
    return [];
  }

  const data = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  return Array.isArray(data.viewpoints) ? data.viewpoints : [];
}

export async function generateRoadViewpoints(scenario) {
  const settings = roadSettings(scenario);
  const center = scenario.site.center;
  const bbox = bboxAround(center, settings.radiusMeters);
  const overpass = await fetchOverpassWays(settings, bbox);
  const candidates = [];

  for (const way of overpass.elements || []) {
    if (way.type !== "way" || !Array.isArray(way.geometry) || !isWalkableWay(way, settings)) {
      continue;
    }

    candidates.push(...sampleWay(way, center, settings));
  }

  const selected = selectViewpoints(candidates, center, settings);
  const viewpoints = selected.map((candidate, index) => ({
    id: `road_${String(index + 1).padStart(2, "0")}_${safeId(
      candidate.roadName || candidate.highway || "way"
    )}`,
    lon: candidate.lon,
    lat: candidate.lat,
    headingDegrees: bearingBetween(candidate, center),
    pitchDegrees: settings.pitchDegrees,
    vworldCameraHeightMeters: settings.cameraHeightMeters,
    generated: true,
    source: "osm-overpass",
    sourceWayId: candidate.sourceWayId,
    roadName: candidate.roadName,
    highway: candidate.highway,
    distanceMeters: Math.round(candidate.distanceMeters),
    note: `Generated from ${candidate.highway || "road"} ${candidate.roadName || candidate.sourceWayId}.`
  }));

  return {
    generatedAt: new Date().toISOString(),
    source: "osm-overpass",
    site: scenario.site,
    settings: {
      radiusMeters: settings.radiusMeters,
      sampleSpacingMeters: settings.sampleSpacingMeters,
      minDistanceMeters: settings.minDistanceMeters,
      maxDistanceMeters: settings.maxDistanceMeters,
      preferredDistanceMeters: settings.preferredDistanceMeters,
      maxViewpoints: settings.maxViewpoints,
      cameraHeightMeters: settings.cameraHeightMeters,
      pitchDegrees: settings.pitchDegrees,
      includeHighwayTypes: settings.includeHighwayTypes
    },
    candidateCount: candidates.length,
    viewpoints
  };
}

async function fetchOverpassWays(settings, bbox) {
  const query = `[out:json][timeout:25];way["highway"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});out body geom;`;
  const url = new URL(settings.overpassUrl);
  url.searchParams.set("data", query);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  const response = await fetch(url, {
    signal: controller.signal,
    headers: {
      accept: "application/json,text/plain,*/*",
      "user-agent": "namsan-view-pipeline/0.1"
    }
  }).finally(() => clearTimeout(timeout));

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `Overpass request failed: ${response.status} ${response.statusText}. ${detail.slice(0, 240)}`
    );
  }

  return response.json();
}

function isWalkableWay(way, settings) {
  const tags = way.tags || {};
  const highway = tags.highway;

  if (!highway || BLOCKED_HIGHWAYS.has(highway)) {
    return false;
  }

  if (BLOCKED_ACCESS.has(tags.access) || BLOCKED_ACCESS.has(tags.foot)) {
    return false;
  }

  return settings.includeHighwayTypes.includes(highway);
}

function sampleWay(way, center, settings) {
  const points = way.geometry.map((point) => ({
    lon: point.lon,
    lat: point.lat
  }));
  const samples = [];

  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const segmentLength = distanceMeters(from, to);
    const steps = Math.max(1, Math.floor(segmentLength / settings.sampleSpacingMeters));

    for (let step = 0; step <= steps; step += 1) {
      const point = interpolatePoint(from, to, step / steps);
      const distance = distanceMeters(point, center);

      if (distance < settings.minDistanceMeters || distance > settings.maxDistanceMeters) {
        continue;
      }

      samples.push({
        ...point,
        sourceWayId: way.id,
        roadName: way.tags?.name || way.tags?.["name:ko"] || null,
        highway: way.tags?.highway || null,
        distanceMeters: distance,
        bearingFromSite: bearingBetween(center, point)
      });
    }
  }

  return samples;
}

function selectViewpoints(candidates, center, settings) {
  const deduped = dedupeCandidates(candidates, settings.sampleSpacingMeters * 0.75);
  const selected = [];
  const bucketCount = settings.maxViewpoints;
  const bucketSize = 360 / bucketCount;

  for (let bucketIndex = 0; bucketIndex < bucketCount; bucketIndex += 1) {
    const targetBearing = bucketIndex * bucketSize;
    const candidate = deduped
      .filter((item) => !selected.includes(item))
      .sort((a, b) => scoreCandidate(a, targetBearing, settings) - scoreCandidate(b, targetBearing, settings))[0];

    if (candidate) {
      selected.push(candidate);
    }
  }

  return selected
    .filter((candidate, index, array) => {
      const firstNearby = array.findIndex(
        (other) => distanceMeters(candidate, other) < settings.sampleSpacingMeters * 0.6
      );
      return firstNearby === index;
    })
    .sort((a, b) => bearingBetween(center, a) - bearingBetween(center, b));
}

function scoreCandidate(candidate, targetBearing, settings) {
  const angleScore = angularDifference(candidate.bearingFromSite, targetBearing);
  const distanceScore =
    Math.abs(candidate.distanceMeters - settings.preferredDistanceMeters) /
    Math.max(1, settings.preferredDistanceMeters);
  return angleScore + distanceScore * 25;
}

function dedupeCandidates(candidates, minDistanceMeters) {
  const output = [];

  for (const candidate of candidates) {
    if (output.some((item) => distanceMeters(item, candidate) < minDistanceMeters)) {
      continue;
    }

    output.push(candidate);
  }

  return output;
}

function safeId(value) {
  return String(value)
    .trim()
    .replace(/[^a-z0-9가-힣._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36) || "way";
}
