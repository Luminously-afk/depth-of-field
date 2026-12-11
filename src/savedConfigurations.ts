import {
  calculateConfigurationOptics,
  CIRCLE_OF_CONFUSION_PRESETS,
  customSensorMetrics,
  type OpticalConfiguration,
  type SensorPreset,
} from "./optics";

export type CameraConfigurationSnapshot = OpticalConfiguration & {
  cameraId: string;
  lensId: string;
  subject: string;
};

export type SavedConfiguration = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  configuration: CameraConfigurationSnapshot;
};

export type BuiltInPreset = {
  id: string;
  name: string;
  description: string;
  configuration: CameraConfigurationSnapshot;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const STORAGE_KEY = "depth-of-field.saved-configurations";
const SCHEMA_VERSION = 1;
const SUBJECTS = new Set([
  "Human",
  "Human At Desk",
  "Small Dog",
  "Medium Dog",
  "Large Dog",
]);

function presetConfiguration(
  sensor: SensorPreset,
  focalLengthMm: number,
  aperture: number,
  subjectDistanceInches: number
): CameraConfigurationSnapshot {
  return {
    sensor,
    customSensorWidthMm: 36,
    customSensorHeightMm: 24,
    focalLengthMm,
    aperture,
    subjectDistanceInches,
    cameraId: "",
    lensId: "",
    subject: "Human",
  };
}

export const BUILT_IN_PRESETS: BuiltInPreset[] = [
  {
    id: "portrait",
    name: "Portrait",
    description: "85 mm / f2 / 8 ft / full frame",
    configuration: presetConfiguration("35mm (full frame)", 85, 2, 96),
  },
  {
    id: "landscape",
    name: "Landscape",
    description: "24 mm / f8 / 16.7 ft / full frame",
    configuration: presetConfiguration("35mm (full frame)", 24, 8, 200),
  },
  {
    id: "street",
    name: "Street",
    description: "35 mm / f5.6 / 20 ft / APS-C",
    configuration: presetConfiguration("APS-C", 35, 5.6, 240),
  },
  {
    id: "macro",
    name: "Macro",
    description: "100 mm / f8 / 18 in / full frame",
    configuration: presetConfiguration("35mm (full frame)", 100, 8, 18),
  },
  {
    id: "environmental-portrait",
    name: "Environmental Portrait",
    description: "35 mm / f2.8 / 12 ft / full frame",
    configuration: presetConfiguration("35mm (full frame)", 35, 2.8, 144),
  },
];

function getStorage(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function isValidConfigurationSnapshot(
  value: unknown
): value is CameraConfigurationSnapshot {
  if (!isRecord(value)) return false;

  const sensor = value.sensor;
  const isKnownSensor =
    sensor === "Custom" ||
    (typeof sensor === "string" && Object.prototype.hasOwnProperty.call(CIRCLE_OF_CONFUSION_PRESETS, sensor));
  const numericFields = [
    value.customSensorWidthMm,
    value.customSensorHeightMm,
    value.focalLengthMm,
    value.aperture,
    value.subjectDistanceInches,
  ];
  if (!isKnownSensor || !numericFields.every((field) => typeof field === "number" && Number.isFinite(field))) {
    return false;
  }
  if (
    (value.customSensorWidthMm as number) < 0.1 ||
    (value.customSensorWidthMm as number) > 10_000 ||
    (value.customSensorHeightMm as number) < 0.1 ||
    (value.customSensorHeightMm as number) > 10_000 ||
    (value.focalLengthMm as number) < 3 ||
    (value.focalLengthMm as number) > 400 ||
    (value.aperture as number) < 0.8 ||
    (value.aperture as number) > 22 ||
    (value.subjectDistanceInches as number) < 10 ||
    (value.subjectDistanceInches as number) > 400
  ) {
    return false;
  }

  if (
    typeof value.cameraId !== "string" ||
    value.cameraId.length > 128 ||
    typeof value.lensId !== "string" ||
    value.lensId.length > 256 ||
    typeof value.subject !== "string" ||
    !SUBJECTS.has(value.subject)
  ) {
    return false;
  }

  if (sensor === "Custom" && !customSensorMetrics(
    value.customSensorWidthMm as number,
    value.customSensorHeightMm as number
  ).valid) {
    return false;
  }

  return calculateConfigurationOptics(value as unknown as OpticalConfiguration).valid;
}

function isSavedConfiguration(value: unknown): value is SavedConfiguration {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" && value.id.length > 0 && value.id.length <= 128 &&
    typeof value.name === "string" && value.name.trim().length > 0 && value.name.trim().length <= 60 &&
    isValidTimestamp(value.createdAt) &&
    isValidTimestamp(value.updatedAt) &&
    isValidConfigurationSnapshot(value.configuration)
  );
}

export function loadSavedConfigurations(storage?: StorageLike): SavedConfiguration[] {
  try {
    const source = getStorage(storage)?.getItem(STORAGE_KEY);
    if (!source) return [];

    const parsed: unknown = JSON.parse(source);
    if (!isRecord(parsed) || parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.items)) {
      return [];
    }

    const seenIds = new Set<string>();
    return parsed.items.filter(isSavedConfiguration).filter((entry) => {
      if (seenIds.has(entry.id)) return false;
      seenIds.add(entry.id);
      return true;
    });
  } catch {
    return [];
  }
}

export function saveSavedConfigurations(
  configurations: SavedConfiguration[],
  storage?: StorageLike
): boolean {
  try {
    const target = getStorage(storage);
    if (!target || !configurations.every(isSavedConfiguration)) return false;
    target.setItem(STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, items: configurations }));
    return true;
  } catch {
    return false;
  }
}

export function upsertSavedConfiguration(
  configurations: SavedConfiguration[],
  configuration: SavedConfiguration
): SavedConfiguration[] {
  const index = configurations.findIndex((item) => item.id === configuration.id);
  if (index < 0) return [...configurations, configuration];
  return configurations.map((item) => item.id === configuration.id ? configuration : item);
}

export function removeSavedConfiguration(
  configurations: SavedConfiguration[],
  id: string
): SavedConfiguration[] {
  return configurations.filter((item) => item.id !== id);
}
