import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, PerspectiveCamera } from "three";
import { calculateOptics, defocusCoefficientMm, defocusDiameterMm } from "./optics";
import { SCENES } from "./lighting";
import { focusRegion, sensorAspect, projectSubject, updatePhotographyCamera, type SceneSettings } from "./sceneModel";
import { PhotographyScene } from "./PhotographyScene";

const input = { focalLengthMm: 50, aperture: 1.8, subjectDistanceMm: 1828.8, cocMm: 0.029, sensorHeightMm: 24 };
const settings: SceneSettings = {
  ...input, optics: calculateOptics(input), aspect: 1.5, distanceInches: 72,
  heightInches: 57.7, tiltDegrees: 0, rotationDegrees: 0,
  subject: "Human", subjectHeightInches: 72, palette: SCENES[0].palette, cpl: 0, uv: false,
};

test("photography projection consumes optical FOV and sensor aspect without aperture affecting perspective", () => {
  const camera = new PerspectiveCamera();
  updatePhotographyCamera(camera, settings);
  assert.equal(camera.fov, settings.optics.valid && settings.optics.verticalFieldOfViewDeg);
  assert.equal(camera.focus, 72 * 0.0254);
  const projection = camera.projectionMatrix.clone();
  const stoppedDown = { ...settings, aperture: 16, optics: calculateOptics({ ...input, aperture: 16 }) };
  updatePhotographyCamera(camera, stoppedDown);
  assert.deepEqual(camera.projectionMatrix, projection);
  assert.notEqual(focusRegion(stoppedDown)?.near, focusRegion(settings)?.near);
  updatePhotographyCamera(camera, { ...settings, aspect: 0.75 });
  assert.equal(camera.aspect, 0.75);
  assert.equal(camera.projectionMatrix.elements[5], projection.elements[5]);
  assert.notEqual(camera.projectionMatrix.elements[0], projection.elements[0]);
});

test("height, pitch and yaw project the stationary subject in the appropriate direction", () => {
  const subjectFraming = (settings: SceneSettings) => {
    const camera = new PerspectiveCamera();
    updatePhotographyCamera(camera, settings);
    return projectSubject(camera, settings.distanceInches, settings.subjectHeightInches);
  };
  const base = subjectFraming(settings);
  assert.ok(subjectFraming({ ...settings, heightInches: 96 }).y > base.y);
  assert.ok(subjectFraming({ ...settings, tiltDegrees: 30 }).y > base.y);
  assert.ok(subjectFraming({ ...settings, tiltDegrees: -30 }).y < base.y);
  assert.ok(subjectFraming({ ...settings, rotationDegrees: 10 }).x > base.x);
  assert.ok(subjectFraming({ ...settings, rotationDegrees: -10 }).x < base.x);
  assert.equal(subjectFraming({ ...settings, rotationDegrees: 60 }).visible, false);
});

test("focus guides use exact optical limits in meters and represent infinity without a false end plane", () => {
  const result = focusRegion(settings)!;
  assert.ok(settings.optics.valid);
  assert.equal(result.near, settings.optics.nearLimitMm / 1000);
  assert.equal(result.far, settings.optics.farLimitMm / 1000);
  const atInfinity = focusRegion({ ...settings, optics: { ...settings.optics, farLimitMm: Infinity } })!;
  assert.equal(atInfinity.far, 50);
  assert.equal(atInfinity.infinite, true);
  assert.equal(atInfinity.farClipped, true);
  assert.equal(focusRegion({ ...settings, optics: { valid: false, error: "Invalid input" } }), null);
});

test("nominal sensor formats and custom dimensions preserve aspect and reject invalid ratios", () => {
  assert.equal(sensorAspect("35mm (full frame)", 0, 0), 1.5);
  assert.equal(sensorAspect("Micro Four Thirds", 0, 0), 4 / 3);
  assert.equal(sensorAspect("6x6 (Medium Format)", 0, 0), 1);
  assert.equal(sensorAspect("6x7 (Medium Format)", 0, 0), 6 / 7);
  assert.equal(sensorAspect("Custom", 24, 36), 2 / 3);
  for (const width of [0, -1, NaN, Infinity]) assert.equal(sensorAspect("Custom", width, 24), 1.5);
});

test("shared defocus helper preserves the legacy monitor formula and safely handles boundaries", () => {
  const coefficient = defocusCoefficientMm(50, 1.8, 1828.8);
  const distance = 4000;
  const legacy = (50 * 50 * Math.abs(distance - 1828.8)) / (1.8 * distance * (1828.8 - 50));
  assert.ok(Math.abs(defocusDiameterMm(coefficient, distance, 1828.8) - legacy) < 1e-12);
  assert.equal(defocusDiameterMm(coefficient, 1828.8, 1828.8), 0);
  assert.ok(defocusCoefficientMm(50, 16, 1828.8) < coefficient);
  for (const focus of [0, -1, 50, NaN, Infinity]) assert.equal(defocusCoefficientMm(50, 1.8, focus), 0);
  assert.equal(defocusCoefficientMm(50, 0, 1828.8), 0);
  assert.equal(defocusDiameterMm(coefficient, 0, 1828.8), 0);
});

test("shared world preserves subject position, separates editor helpers, and disposes geometry", () => {
  const world = new PhotographyScene();
  world.update(settings);
  const subjectPosition = world.subject.position.clone();
  const projection = world.camera.projectionMatrix.clone();
  world.update({ ...settings, heightInches: 0, tiltDegrees: -30, rotationDegrees: 60 });
  assert.deepEqual(world.subject.position, subjectPosition);
  assert.deepEqual(world.camera.projectionMatrix, projection);
  let helperCount = 0;
  const geometry = new Set<Mesh["geometry"]>();
  world.scene.traverse(object => {
    if (object.layers.isEnabled(1)) { helperCount++; assert.equal(world.camera.layers.test(object.layers), false); }
    if (object instanceof Mesh) geometry.add(object.geometry);
  });
  assert.ok(helperCount > 5);
  let disposed = 0;
  geometry.forEach(item => item.addEventListener("dispose", () => disposed++));
  world.dispose();
  assert.equal(disposed, geometry.size);
});
