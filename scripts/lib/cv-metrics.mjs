import fs from "node:fs";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { proposedBuildings } from "./proposal.mjs";

export function calculateVisualMetrics(imagePath, scenario) {
  const image = readImage(imagePath);
  const { width, height, data } = image;
  const analysisHeight = Math.floor(height * 0.92);
  const buildingColors = proposedBuildings(scenario)
    .map((building) => building.analysisColor || building.color)
    .filter(Boolean)
    .map(parseHexColor);
  const skylineYs = [];
  let validPixels = 0;
  let skyPixels = 0;
  let mountainPixels = 0;
  let proposedPixels = 0;
  let proposedSkylinePixels = 0;

  for (let x = 0; x < width; x += 1) {
    let skylineY = analysisHeight;

    for (let y = 0; y < analysisHeight; y += 1) {
      const pixel = readPixel(data, width, x, y);
      if (!isSky(pixel)) {
        skylineY = y;
        break;
      }
    }

    skylineYs.push(skylineY);
  }

  for (let y = 0; y < analysisHeight; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = readPixel(data, width, x, y);
      validPixels += 1;

      if (isSky(pixel)) {
        skyPixels += 1;
      }

      if (isMountainOrVegetation(pixel)) {
        mountainPixels += 1;
      }

      if (isProposedBuilding(pixel, buildingColors)) {
        proposedPixels += 1;

        if (y <= skylineYs[x] + 12) {
          proposedSkylinePixels += 1;
        }
      }
    }
  }

  const skylineStats = summarizeSkyline(skylineYs, analysisHeight);

  return {
    width,
    height,
    analyzedPixelRatio: round(analysisHeight / height),
    svf: round(skyPixels / validPixels),
    mvr_proxy: round(mountainPixels / validPixels),
    proposed_building_pixel_ratio: round(proposedPixels / validPixels),
    proposed_skyline_touch_ratio: proposedPixels
      ? round(proposedSkylinePixels / proposedPixels)
      : 0,
    skyline_rhythm_proxy: skylineStats.roughness,
    skyline_height_variability: skylineStats.variability,
    notes: [
      "SVF is approximated from blue sky pixel ratio.",
      "MVR is a proxy from green mountain/vegetation pixel ratio, not semantic mountain segmentation.",
      "SDI should use baseline/proposal comparison when baselineImagePath is available."
    ]
  };
}

function readImage(imagePath) {
  const buffer = fs.readFileSync(imagePath);
  const extension = imagePath.toLowerCase().split(".").pop();

  if (extension === "jpg" || extension === "jpeg") {
    return jpeg.decode(buffer, { useTArray: true });
  }

  return PNG.sync.read(buffer);
}

export function compareVisualMetrics(baseline, proposal) {
  if (!baseline || !proposal) {
    return null;
  }

  return {
    svf_delta: round(proposal.svf - baseline.svf),
    mvr_delta: round(proposal.mvr_proxy - baseline.mvr_proxy),
    skyline_rhythm_delta: round(
      proposal.skyline_rhythm_proxy - baseline.skyline_rhythm_proxy
    ),
    sdi_proxy: round(
      Math.abs(proposal.svf - baseline.svf) * 0.45 +
        Math.abs(proposal.mvr_proxy - baseline.mvr_proxy) * 0.35 +
        proposal.proposed_skyline_touch_ratio * 0.2
    )
  };
}

function readPixel(data, width, x, y) {
  const index = (y * width + x) * 4;
  return {
    r: data[index],
    g: data[index + 1],
    b: data[index + 2],
    a: data[index + 3]
  };
}

function isSky({ r, g, b, a }) {
  if (a < 128) {
    return false;
  }

  return b > 125 && g > 115 && b >= r + 8 && g >= r - 12;
}

function isMountainOrVegetation({ r, g, b, a }) {
  if (a < 128) {
    return false;
  }

  return g > 55 && g >= r * 1.04 && g >= b * 1.02 && r < 145;
}

function isProposedBuilding({ r, g, b, a }, targets) {
  if (a < 96) {
    return false;
  }

  const colorMatch = targets.some((target) => {
    const colorDistance =
      Math.abs(r - target.r) + Math.abs(g - target.g) + Math.abs(b - target.b);
    return colorDistance < 95;
  });
  const orangeLike = r > 125 && g > 45 && g < 170 && b < 130 && r > g * 1.05;
  return colorMatch || orangeLike;
}

function summarizeSkyline(skylineYs, analysisHeight) {
  const mean = skylineYs.reduce((sum, value) => sum + value, 0) / skylineYs.length;
  const variance =
    skylineYs.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    skylineYs.length;
  let roughnessSum = 0;

  for (let index = 1; index < skylineYs.length; index += 1) {
    roughnessSum += Math.abs(skylineYs[index] - skylineYs[index - 1]);
  }

  return {
    variability: round(Math.sqrt(variance) / analysisHeight),
    roughness: round(roughnessSum / Math.max(1, skylineYs.length - 1) / analysisHeight)
  };
}

function parseHexColor(hex) {
  const normalized = hex.replace("#", "");
  const value = Number.parseInt(normalized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255
  };
}

function round(value) {
  return Number(value.toFixed(4));
}
