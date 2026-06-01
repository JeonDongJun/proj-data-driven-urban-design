const EARTH_RADIUS_METERS = 6371008.8;

export function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

export function normalizeDegrees(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function angularDifference(a, b) {
  const diff = Math.abs(normalizeDegrees(a) - normalizeDegrees(b));
  return Math.min(diff, 360 - diff);
}

export function distanceMeters(from, to) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLon = toRadians(to.lon - from.lon);
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(deltaLon / 2) *
      Math.sin(deltaLon / 2);
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function interpolatePoint(from, to, ratio) {
  return {
    lon: from.lon + (to.lon - from.lon) * ratio,
    lat: from.lat + (to.lat - from.lat) * ratio
  };
}

export function bboxAround(center, radiusMeters) {
  const north = pointAtDistance(center, radiusMeters, 0);
  const east = pointAtDistance(center, radiusMeters, 90);
  const south = pointAtDistance(center, radiusMeters, 180);
  const west = pointAtDistance(center, radiusMeters, 270);

  return {
    south: south.lat,
    west: west.lon,
    north: north.lat,
    east: east.lon
  };
}

export function pointAtDistance({ lon, lat }, distanceMeters, bearingDegrees) {
  const angularDistance = distanceMeters / EARTH_RADIUS_METERS;
  const bearing = toRadians(bearingDegrees);
  const lat1 = toRadians(lat);
  const lon1 = toRadians(lon);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
      Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
    );

  return {
    lon: toDegrees(lon2),
    lat: toDegrees(lat2)
  };
}

export function bearingBetween(from, to) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLon = toRadians(to.lon - from.lon);
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);

  return normalizeDegrees(toDegrees(Math.atan2(y, x)));
}

export function buildViewpoints(scenario, options = {}) {
  const center = scenario.site.center;
  const capture = scenario.capture || {};
  const includeManual = options.includeManual !== false;
  const includeRing = options.includeRing !== false;
  const viewpoints = [];

  if (includeManual && Array.isArray(capture.viewpoints)) {
    viewpoints.push(...capture.viewpoints.map((viewpoint) => ({ ...viewpoint })));
  }

  if (Array.isArray(options.extraViewpoints)) {
    viewpoints.push(...options.extraViewpoints.map((viewpoint) => ({ ...viewpoint })));
  }

  const ring = capture.ring || {};
  if (includeRing && ring.enabled !== false && ring.count > 0 && ring.radiusMeters > 0) {
    const count = ring.count;
    const prefix = ring.labelPrefix || "ring";

    for (let index = 0; index < count; index += 1) {
      const bearing = (360 / count) * index;
      const point = pointAtDistance(center, ring.radiusMeters, bearing);
      viewpoints.push({
        id: `${prefix}_${String(index + 1).padStart(2, "0")}_${Math.round(bearing)}deg`,
        lon: point.lon,
        lat: point.lat,
        headingDegrees: bearingBetween(point, center),
        pitchDegrees: capture.pitchDegrees ?? -2,
        generated: true
      });
    }
  }

  return viewpoints.map((viewpoint, index) => ({
    ...viewpoint,
    id: viewpoint.id || `view_${String(index + 1).padStart(2, "0")}`,
    headingDegrees: Number.isFinite(viewpoint.headingDegrees)
      ? viewpoint.headingDegrees
      : bearingBetween(viewpoint, center),
    pitchDegrees: Number.isFinite(viewpoint.pitchDegrees)
      ? viewpoint.pitchDegrees
      : capture.pitchDegrees ?? -2
  }));
}
