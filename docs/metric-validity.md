# Metric Validity Notes

This project uses image-based indicators as early-stage urban design screening
proxies. They are not a substitute for statutory review, verified 3D viewshed
analysis, or field survey.

## Defensive Framing

Use the indicators as relative comparison tools under controlled conditions:

- Same viewpoint
- Same camera heading, pitch, and viewport
- Same weather/lighting simulation source
- Baseline and redevelopment alternatives compared side by side
- For Mia-dong 791-2882, compare existing condition, former 28 m / 9-story
  control logic, average 45 m / 15-story massing, and station-side 25-story
  massing where relevant.

Avoid claiming that a single score is an absolute legal or environmental
threshold. The stronger claim is the direction and magnitude of change between
alternatives.

## Indicator Validity

| Indicator | What It Measures | Why It Is Useful | Main Attack Point | Defense |
| --- | --- | --- | --- | --- |
| SVF | Approximate sky pixel ratio | Captures openness and enclosure | Pixel sky detection is sensitive to color and rendering | Use only as same-camera before/after delta |
| MVR | Approximate mountain/vegetation visibility | Directly relates to major-mountain view preservation, such as Bukhansan or Namsan | Green pixels are not semantic mountain segmentation | Pair with human/LLM visual reading and cite as proxy |
| SDI | Skyline disruption proxy from before/after differences | Captures skyline contour and view obstruction changes | It is not a formal skyline regulation metric | Present as design-screening index, not statutory metric |
| D/H Ratio | Qualitative street enclosure pressure | Common urban design idea for pedestrian canyon effect | True road width and building distance are not fully measured from image | Use GIS distance and image reading together |
| Skyline Rhythm | Variation and discontinuity of skyline heights | Connects numeric output to 2040 landscape/design language | Rhythm is partly aesthetic and subjective | Use as qualitative interpretation supported by screenshots |

## Presentation Wording

Recommended:

> The metrics are used as controlled visual proxies to compare existing,
> low-rise, mid-rise, and station-side high-rise alternatives from identical
> viewpoints.

Avoid:

> The model proves that the 15-story plan violates the view corridor.

Recommended:

> The 15-story alternative shows a larger negative MVR delta and stronger SDI
> signal from the same camera, so it requires further design mitigation or
> formal viewshed verification.

Avoid:

> MVR is the exact percentage of Bukhansan or Namsan visible to pedestrians.

## What Would Strengthen the Method

- Real district boundary and building massing from the official planning file
- Verified viewpoint coordinates from public open spaces and major pedestrian routes
- Semantic segmentation model trained for sky, mountain, building, and vegetation
- 3D viewshed analysis using terrain and proposed building geometry
- Field photos or Street View images for existing-condition validation
- Sensitivity test across heights, setbacks, and stepped massing alternatives
