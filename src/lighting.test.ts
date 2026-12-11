import test from "node:test";
import assert from "node:assert/strict";
import {
  autoIso,
  cameraEV,
  correctShutter,
  isFlickerSafe,
  shutter180,
  videoShutters,
} from "./lighting";

test("camera EV and correct shutter are inverse exposure calculations", () => {
  const ev = cameraEV(2.8, 1 / 125, 400);
  const shutter = correctShutter(ev, 2.8, 400);
  assert.ok(Math.abs(shutter - 1 / 125) < 1e-12);
});

test("auto ISO targets the scene and clamps to supported limits", () => {
  const targetSceneEv = cameraEV(2.8, 1 / 50, 800);
  const result = autoIso(targetSceneEv, 2.8, 1 / 50, 100);
  assert.ok(Math.abs(result.iso - 800) < 1e-9);
  assert.equal(result.atLimit, false);

  const low = autoIso(20, 2.8, 1 / 50, 100);
  assert.equal(low.iso, 100);
  assert.equal(low.atLimit, true);
  const high = autoIso(-10, 2.8, 1 / 50, 100);
  assert.equal(high.iso, 25600);
  assert.equal(high.atLimit, true);
});

test("video shutter suggestions respect frame rate and the 180-degree rule", () => {
  assert.ok(videoShutters("PAL", 25).every((shutter) => shutter <= 1 / 25));
  assert.equal(shutter180("PAL", 25), 1 / 50);
  assert.equal(shutter180("NTSC", 30), 1 / 60);
});

test("flicker detection recognizes common mains-synchronous shutter times", () => {
  assert.equal(isFlickerSafe(1 / 50, 50), true);
  assert.equal(isFlickerSafe(1 / 100, 50), true);
  assert.equal(isFlickerSafe(1 / 80, 50), false);
});
