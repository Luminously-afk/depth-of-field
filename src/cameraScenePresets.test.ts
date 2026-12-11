import test from "node:test";
import assert from "node:assert/strict";
import { CAMERA_SCENE_PRESETS, resolveScenePreset } from "./cameraScenePresets";
import { calculateOptics } from "./optics";
import { cameraEV, ISOS, SHUTTER_SPEEDS } from "./lighting";
import type { Lens } from "./gear";

const context = { cropFactor: 1, sceneEV: 11, minIso: 100 };
const portrait = CAMERA_SCENE_PRESETS.find(p => p.id === "portrait")!;
test("all scene presets produce valid optics and supported exposure settings", () => {
  for (const preset of CAMERA_SCENE_PRESETS) {
    const result = resolveScenePreset(preset, context)!;
    assert.equal(calculateOptics({ focalLengthMm: result.focalLengthMm, aperture: result.aperture, subjectDistanceMm: result.distanceInches * 25.4, cocMm: 0.029, sensorHeightMm: 24 }).valid, true);
    assert.ok(ISOS.includes(result.iso));
    assert.ok(SHUTTER_SPEEDS.includes(result.shutter));
    assert.ok(Math.abs(context.sceneEV - cameraEV(result.aperture, result.shutter, result.iso)) <= 0.6);
  }
});
test("preset fitting respects crop factor, zoom, prime and fixed-aperture lenses", () => {
  assert.equal(resolveScenePreset(portrait, { ...context, cropFactor: 2 })!.focalLengthMm, 42.5);
  const lens: Lens = { id: "test", maker: "Test", name: "Kit", minFocal: 18, maxFocal: 55, apertureWide: 3.5, apertureTele: 5.6 };
  const zoom = resolveScenePreset(portrait, { ...context, lens })!;
  assert.equal(zoom.focalLengthMm, 55);
  assert.equal(zoom.aperture, 5.6);
  assert.ok(zoom.notices.length > 0);
  const prime = resolveScenePreset(portrait, { ...context, lens: { ...lens, minFocal: 35, maxFocal: 35, apertureWide: 4, apertureTele: 4, fixedAperture: true } })!;
  assert.equal(prime.focalLengthMm, 35);
  assert.equal(prime.aperture, 4);
});
test("action modes retain their shutter target in low light and disclose exposure limits", () => {
  const sports = CAMERA_SCENE_PRESETS.find(p => p.id === "sports")!;
  const dark = resolveScenePreset(sports, { ...context, sceneEV: -5 })!;
  assert.equal(dark.shutter, 1 / 1000);
  assert.equal(dark.iso, 25600);
  assert.match(dark.notices.join(), /insufficient/);
  const bright = resolveScenePreset(portrait, { ...context, sceneEV: 24 })!;
  assert.equal(bright.shutter, 1 / 8000);
  assert.match(bright.notices.join(), /bright/);
  assert.ok(resolveScenePreset(portrait, { ...context, minIso: 800 })!.iso >= 800);
});
test("resolving a preset is independent and rejects invalid sensor or exposure context", () => {
  const before = JSON.stringify(CAMERA_SCENE_PRESETS);
  resolveScenePreset(portrait, context);
  resolveScenePreset(portrait, { ...context, cropFactor: 2, sceneEV: 3 });
  assert.equal(JSON.stringify(CAMERA_SCENE_PRESETS), before);
  for (const cropFactor of [0, -1, NaN, Infinity]) assert.equal(resolveScenePreset(portrait, { ...context, cropFactor }), null);
  assert.equal(resolveScenePreset(portrait, { ...context, sceneEV: NaN }), null);
});
