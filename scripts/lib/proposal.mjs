export function proposedBuildings(scenario) {
  if (Array.isArray(scenario?.proposedBuildings) && scenario.proposedBuildings.length) {
    return scenario.proposedBuildings;
  }

  return scenario?.proposedBuilding ? [scenario.proposedBuilding] : [];
}

export function proposalSummary(scenario) {
  const buildings = proposedBuildings(scenario);

  if (!buildings.length) {
    return "No proposed building configured.";
  }

  if (buildings.length === 1) {
    const building = buildings[0];
    return `${building.name || "Proposed building"}, height ${building.heightMeters}m`;
  }

  const heights = buildings
    .map((building) => building.heightMeters)
    .filter((height) => Number.isFinite(height));
  const minHeight = Math.min(...heights);
  const maxHeight = Math.max(...heights);
  const heightText =
    Number.isFinite(minHeight) && Number.isFinite(maxHeight)
      ? `${minHeight}-${maxHeight}m`
      : "mixed heights";

  return `${buildings.length} proposed buildings, ${heightText}`;
}
