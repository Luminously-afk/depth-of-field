import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateConfigurationOptics,
  calculateOptics,
  customSensorMetrics,
  type OpticalConfiguration,
  type OpticsInput,
} from "./optics";

const normalInput: OpticsInput = {
  focalLengthMm: 50,
  aperture: 2.8,
  subjectDistanceMm: 3_000,
  cocMm: 0.029,
  sensorHeightMm: 24,
};

test("calculates hyperfocal distance and limits for a normal setup", () => {
  const result = calculateOptics(normalInput);
  assert.equal(result.valid, true);
  if (!result.valid) return;

  const expectedH = 50 + (50 * 50) / (2.8 * 0.029);
  assert.ok(Math.abs(result.hyperfocalDistanceMm - expectedH) < 1e-9);
  assert.ok(
    Math.abs(
      result.nearLimitMm -
        (expectedH * normalInput.subjectDistanceMm) /
          (expectedH + normalInput.subjectDistanceMm - 2 * normalInput.focalLengthMm)
    ) < 1e-9
  );
  assert.ok(
    Math.abs(
      result.farLimitMm -
        (expectedH * normalInput.subjectDistanceMm) /
          (expectedH - normalInput.subjectDistanceMm)
    ) < 1e-8
  );
  assert.ok(result.nearLimitMm > 0 && result.nearLimitMm < normalInput.subjectDistanceMm);
  assert.ok(result.farLimitMm > normalInput.subjectDistanceMm);
  assert.ok(result.verticalFieldOfViewDeg > 0 && result.verticalFieldOfViewDeg < 180);
  assert.ok(result.diffractionLimitFStop > 0);
});

test("focusing at the hyperfocal distance places the far limit at infinity", () => {
  const setup = calculateOptics(normalInput);
  assert.equal(setup.valid, true);
  if (!setup.valid) return;

  const result = calculateOptics({
    ...normalInput,
    subjectDistanceMm: setup.hyperfocalDistanceMm,
  });
  assert.equal(result.valid, true);
  if (result.valid) assert.equal(result.farLimitMm, Number.POSITIVE_INFINITY);
});

test("hyperfocal boundary uses the inclusive hyperfocal definition", () => {
  const setup = calculateOptics(normalInput);
  assert.equal(setup.valid, true);
  if (!setup.valid) return;

  const justBefore = calculateOptics({
    ...normalInput,
    subjectDistanceMm: setup.hyperfocalDistanceMm - 1,
  });
  assert.equal(justBefore.valid, true);
  if (justBefore.valid) assert.ok(Number.isFinite(justBefore.farLimitMm));
});

test("a subject beyond hyperfocal has an infinite far limit", () => {
  const setup = calculateOptics(normalInput);
  assert.equal(setup.valid, true);
  if (!setup.valid) return;

  const result = calculateOptics({
    ...normalInput,
    subjectDistanceMm: setup.hyperfocalDistanceMm * 1.1,
  });
  assert.equal(result.valid, true);
  if (result.valid) assert.equal(result.farLimitMm, Number.POSITIVE_INFINITY);
});

test("rejects invalid, nonphysical, and extremely large optical inputs", () => {
  for (const patch of [
    { focalLengthMm: 0 },
    { focalLengthMm: -50 },
    { aperture: 0 },
    { aperture: -2.8 },
    { subjectDistanceMm: 0 },
    { subjectDistanceMm: 10 },
    { cocMm: 0 },
    { cocMm: Number.NaN },
    { sensorHeightMm: Number.POSITIVE_INFINITY },
    { focalLengthMm: Number.MAX_VALUE },
  ]) {
    assert.equal(calculateOptics({ ...normalInput, ...patch }).valid, false);
  }
});

test("derives custom sensor metrics and rejects invalid dimensions", () => {
  const result = customSensorMetrics(36, 24);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.ok(Math.abs(result.metrics.cocMm - Math.hypot(36, 24) / 1500) < 1e-12);
    assert.ok(Math.abs(result.metrics.cropFactor - 43.27 / Math.hypot(36, 24)) < 1e-12);
    assert.equal(result.metrics.sensorHeightMm, 24);
  }

  for (const [width, height] of [[0, 24], [-1, 24], [36, 0], [36, -1], [Infinity, 24], [1e20, 24]]) {
    assert.equal(customSensorMetrics(width, height).valid, false);
  }
});

test("configuration calculations stay independent across optical setups", () => {
  const configA: OpticalConfiguration = {
    sensor: "35mm (full frame)",
    customSensorWidthMm: 36,
    customSensorHeightMm: 24,
    focalLengthMm: 50,
    aperture: 2.8,
    subjectDistanceInches: 72,
  };
  const configB: OpticalConfiguration = {
    ...configA,
    sensor: "APS-C",
    focalLengthMm: 35,
    aperture: 4,
    subjectDistanceInches: 120,
  };

  const resultA = calculateConfigurationOptics(configA);
  const resultB = calculateConfigurationOptics(configB);
  const repeatedA = calculateConfigurationOptics(configA);

  assert.equal(resultA.valid, true);
  assert.equal(resultB.valid, true);
  assert.deepEqual(repeatedA, resultA);
  if (resultA.valid && resultB.valid) {
    assert.notEqual(resultA.sensorMetrics.cocMm, resultB.sensorMetrics.cocMm);
    assert.notEqual(resultA.hyperfocalDistanceMm, resultB.hyperfocalDistanceMm);
    assert.notEqual(resultA.nearLimitMm, resultB.nearLimitMm);
    assert.notEqual(resultA.verticalFieldOfViewDeg, resultB.verticalFieldOfViewDeg);
  }
  assert.equal(configA.sensor, "35mm (full frame)");
  assert.equal(configA.focalLengthMm, 50);
});

test("configuration calculation reports invalid custom sensor input", () => {
  const result = calculateConfigurationOptics({
    sensor: "Custom",
    customSensorWidthMm: 0,
    customSensorHeightMm: 24,
    focalLengthMm: 50,
    aperture: 2.8,
    subjectDistanceInches: 72,
  });
  assert.equal(result.valid, false);
});
