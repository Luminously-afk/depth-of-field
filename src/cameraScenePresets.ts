import { BUILT_IN_PRESETS } from "./savedConfigurations";
import { CIRCLE_OF_CONFUSION_PRESETS } from "./optics";
import { maxApertureAt, type Lens } from "./gear";
import { autoIso, cameraEV, correctShutter, nearestIso, nearestShutter } from "./lighting";

export type CameraScenePreset = {
  id: string;
  name: string;
  description: string;
  equivalentFocalMm: number;
  aperture: number;
  distanceInches: number;
  preferredShutter: number;
};

const guidance: Record<string, [string, number]> = {
  portrait: ["A wide aperture and longer lens for subject separation.", 1 / 250],
  landscape: ["A wider view and smaller aperture for more depth of field. Sample focus distance; adjust for your scene.", 1 / 60],
  street: ["A moderate aperture and quick shutter for everyday scenes.", 1 / 250],
  macro: ["A close-focus example with a smaller aperture. Actual minimum focus distance depends on your lens.", 1 / 250],
  "environmental-portrait": ["A wider view that includes the subject's surroundings.", 1 / 250],
};

export const CAMERA_SCENE_PRESETS: CameraScenePreset[] = [
  ...BUILT_IN_PRESETS.map(preset => ({
    id: preset.id,
    name: preset.id === "macro" ? "Close-up" : preset.name,
    description: guidance[preset.id][0],
    equivalentFocalMm: preset.configuration.focalLengthMm * (preset.configuration.sensor === "Custom" ? 1 : CIRCLE_OF_CONFUSION_PRESETS[preset.configuration.sensor].cropFactor),
    aperture: preset.configuration.aperture,
    distanceInches: preset.configuration.subjectDistanceInches,
    preferredShutter: guidance[preset.id][1],
  })),
  { id: "sports", name: "Sports / Action", description: "Prioritizes a fast shutter for moving subjects; ISO may rise in low light.", equivalentFocalMm: 135, aperture: 2.8, distanceInches: 300, preferredShutter: 1 / 1000 },
  { id: "low-light", name: "Low Light", description: "A wide aperture with a moderate shutter speed. Camera support may be needed; subject movement still matters.", equivalentFocalMm: 35, aperture: 2, distanceInches: 120, preferredShutter: 1 / 60 },
];

export type ScenePresetSettings = {
  focalLengthMm: number;
  aperture: number;
  distanceInches: number;
  shutter: number;
  iso: number;
  notices: string[];
};

/** Apply once, using the current sensor, lens, light and filters. No optical formulas change. */
export function resolveScenePreset(preset: CameraScenePreset, context: {
  cropFactor: number; sceneEV: number; minIso: number; lens?: Lens;
}): ScenePresetSettings | null {
  if (!Number.isFinite(context.cropFactor) || context.cropFactor <= 0 || !Number.isFinite(context.sceneEV) || !Number.isFinite(context.minIso) || context.minIso < 100 || context.minIso > 25600) return null;
  const { lens } = context;
  const targetFocal = preset.equivalentFocalMm / context.cropFactor;
  const focalLengthMm = Math.min(lens?.maxFocal ?? 400, Math.max(lens?.minFocal ?? 3, targetFocal));
  const widest = lens ? maxApertureAt(lens, focalLengthMm) : 0.8;
  const aperture = lens?.fixedAperture ? widest : Math.min(22, Math.max(widest, preset.aperture));
  // Keep the mode's shutter target when light is scarce; speed up in brighter light.
  const iso = nearestIso(autoIso(context.sceneEV, aperture, preset.preferredShutter, context.minIso).iso, context.minIso);
  const shutter = nearestShutter(Math.min(preset.preferredShutter, correctShutter(context.sceneEV, aperture, iso)));
  const notices: string[] = [];
  if (focalLengthMm !== targetFocal || aperture !== preset.aperture) notices.push("Settings adapted to the selected lens limits.");
  const delta = context.sceneEV - cameraEV(aperture, shutter, iso);
  if (Math.abs(delta) > 0.6) notices.push(delta > 0 ? "Exposure remains bright at the shutter limit; consider an ND filter or smaller aperture." : "Available light is insufficient for this shutter target; add light or choose a slower shutter.");
  return { focalLengthMm, aperture, distanceInches: Math.max(preset.distanceInches, focalLengthMm / 25.4 + 0.1), shutter, iso, notices };
}
