import type { PerspectiveCamera } from "three";
import type { OpticsResult, SensorPreset } from "./optics";
import type { ScenePalette } from "./lighting";
import type { SUBJECTS } from "./PhotographyGraphic";

export const INCH_TO_METERS = 0.0254;
export const SCENE_REACH_METERS = 50;

// Nominal format aspect ratios; retain the calculator's existing sensor heights.
// Custom sensors use both entered dimensions, including portrait formats.
export function sensorAspect(sensor: SensorPreset | "Custom", width: number, height: number) {
  if (sensor === "Custom") return Number.isFinite(width / height) && width > 0 && height > 0 ? width / height : 1.5;
  if (sensor === "6x6 (Medium Format)") return 1;
  if (sensor === "6x7 (Medium Format)") return 6 / 7;
  if (["Webcam", "Smartphone", "Micro Four Thirds", "1/1.1-inch", "1/1.3-inch", "1/1.5-inch", "1/2-inch"].includes(sensor)) return 4 / 3;
  return 1.5;
}

export type SceneSettings = {
  optics: OpticsResult;
  aspect: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  aperture: number;
  cocMm: number;
  distanceInches: number;
  heightInches: number;
  tiltDegrees: number;
  rotationDegrees: number;
  subject: keyof typeof SUBJECTS;
  subjectHeightInches: number;
  palette: ScenePalette;
  cpl: number;
  uv: boolean;
};

export function updatePhotographyCamera(camera: PerspectiveCamera, settings: SceneSettings) {
  camera.position.set(0, settings.heightInches * INCH_TO_METERS, 0);
  camera.rotation.set(settings.tiltDegrees * Math.PI / 180, settings.rotationDegrees * Math.PI / 180, 0, "YXZ");
  camera.aspect = settings.aspect;
  // The shared optical engine, not Three's filmGauge defaults, owns the FOV.
  camera.fov = settings.optics.valid ? settings.optics.verticalFieldOfViewDeg : 27;
  camera.near = 0.005;
  camera.far = 150;
  camera.focus = settings.distanceInches * INCH_TO_METERS;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function focusRegion(settings: SceneSettings) {
  if (!settings.optics.valid) return null;
  return {
    near: Math.min(settings.optics.nearLimitMm / 1000, SCENE_REACH_METERS),
    focus: settings.distanceInches * INCH_TO_METERS,
    far: Math.min(settings.optics.farLimitMm / 1000, SCENE_REACH_METERS),
    farClipped: settings.optics.farLimitMm / 1000 > SCENE_REACH_METERS,
    infinite: settings.optics.farLimitMm === Infinity,
  };
}

export function projectSubject(camera: PerspectiveCamera, distanceInches: number, heightInches: number) {
  const point = camera.position.clone().set(0, heightInches * INCH_TO_METERS * 0.85, -distanceInches * INCH_TO_METERS);
  const cameraSpace = point.clone().applyMatrix4(camera.matrixWorldInverse);
  point.project(camera);
  return { x: (point.x + 1) / 2, y: (1 - point.y) / 2, visible: cameraSpace.z < 0 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1 };
}
