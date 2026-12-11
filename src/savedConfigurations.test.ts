import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN_PRESETS,
  loadSavedConfigurations,
  removeSavedConfiguration,
  saveSavedConfigurations,
  upsertSavedConfiguration,
  type SavedConfiguration,
} from "./savedConfigurations";
import { calculateConfigurationOptics } from "./optics";

class MemoryStorage {
  private values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  seed(value: string) {
    this.values.set("depth-of-field.saved-configurations", value);
  }
}

const configuration = BUILT_IN_PRESETS[0].configuration;
const first: SavedConfiguration = {
  id: "portrait-1",
  name: "Studio portrait",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  configuration,
};

test("saved configurations persist, load, overwrite, and delete", () => {
  const storage = new MemoryStorage();
  assert.equal(saveSavedConfigurations([first], storage), true);
  assert.deepEqual(loadSavedConfigurations(storage), [first]);

  const changed: SavedConfiguration = {
    ...first,
    name: "Updated portrait",
    updatedAt: "2026-01-02T00:00:00.000Z",
    configuration: { ...first.configuration, aperture: 4 },
  };
  const overwritten = upsertSavedConfiguration([first], changed);
  assert.equal(overwritten.length, 1);
  assert.equal(overwritten[0].name, "Updated portrait");
  assert.equal(overwritten[0].configuration.aperture, 4);
  assert.deepEqual(removeSavedConfiguration(overwritten, first.id), []);
  assert.deepEqual(loadSavedConfigurations(storage), [first]);
});

test("malformed, missing, and outdated stored data load safely as empty", () => {
  const storage = new MemoryStorage();
  assert.deepEqual(loadSavedConfigurations(storage), []);
  storage.seed("not-json");
  assert.deepEqual(loadSavedConfigurations(storage), []);
  storage.seed(JSON.stringify({ version: 2, items: [first] }));
  assert.deepEqual(loadSavedConfigurations(storage), []);
});

test("storage access failures do not crash loading or saving", () => {
  const unavailable = {
    getItem() { throw new Error("storage blocked"); },
    setItem() { throw new Error("storage full"); },
  };
  assert.deepEqual(loadSavedConfigurations(unavailable), []);
  assert.equal(saveSavedConfigurations([first], unavailable), false);
});

test("invalid saved entries are filtered without discarding valid entries", () => {
  const storage = new MemoryStorage();
  const invalid = { ...first, id: "bad", configuration: { ...configuration, aperture: 0 } };
  storage.seed(JSON.stringify({ version: 1, items: [first, invalid, first] }));
  assert.deepEqual(loadSavedConfigurations(storage), [first]);

  assert.equal(saveSavedConfigurations([invalid as SavedConfiguration], storage), false);
});

test("built-in photography presets use valid independent calculation inputs", () => {
  assert.deepEqual(BUILT_IN_PRESETS.map(({ id }) => id), [
    "portrait",
    "landscape",
    "street",
    "macro",
    "environmental-portrait",
  ]);
  for (const preset of BUILT_IN_PRESETS) {
    assert.equal(calculateConfigurationOptics(preset.configuration).valid, true, preset.name);
  }
  const a = { ...BUILT_IN_PRESETS[0].configuration };
  const b = { ...BUILT_IN_PRESETS[1].configuration };
  const resultA = calculateConfigurationOptics(a);
  const resultB = calculateConfigurationOptics(b);
  assert.equal(resultA.valid, true);
  assert.equal(resultB.valid, true);
  if (resultA.valid && resultB.valid) assert.notEqual(resultA.hyperfocalDistanceMm, resultB.hyperfocalDistanceMm);
  assert.notEqual(a.focalLengthMm, b.focalLengthMm);
});
