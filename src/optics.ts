export type SensorMetrics = {
  cocMm: number;
  sensorHeightMm: number;
  cropFactor: number;
};

export const CIRCLE_OF_CONFUSION_PRESETS = {
  Webcam: { cocMm: 0.002, sensorHeightMm: 3.6, cropFactor: 9.6 },
  Smartphone: { cocMm: 0.002, sensorHeightMm: 7.3, cropFactor: 6.1 },
  "35mm (full frame)": { cocMm: 0.029, sensorHeightMm: 24, cropFactor: 1 },
  "APS-C": { cocMm: 0.019, sensorHeightMm: 15.6, cropFactor: 1.52 },
  "APS-C (Canon)": { cocMm: 0.018, sensorHeightMm: 14.9, cropFactor: 1.6 },
  "1-inch": { cocMm: 0.011, sensorHeightMm: 8.8, cropFactor: 2.7 },
  "1/1.1-inch": { cocMm: 0.0097, sensorHeightMm: 10.2, cropFactor: 3 },
  "1/1.3-inch": { cocMm: 0.008, sensorHeightMm: 7.2, cropFactor: 3.6 },
  "1/1.5-inch": { cocMm: 0.0073, sensorHeightMm: 6.4, cropFactor: 4 },
  "1/2-inch": { cocMm: 0.0054, sensorHeightMm: 4.8, cropFactor: 5.4 },
  "Micro Four Thirds": { cocMm: 0.015, sensorHeightMm: 13, cropFactor: 2 },
  "6x6 (Medium Format)": { cocMm: 0.02, sensorHeightMm: 60, cropFactor: 0.55 },
  "6x7 (Medium Format)": { cocMm: 0.025, sensorHeightMm: 70, cropFactor: 0.47 },
} satisfies Record<string, SensorMetrics>;

export type SensorPreset = keyof typeof CIRCLE_OF_CONFUSION_PRESETS;

export type CustomSensorResult =
  | { valid: true; metrics: SensorMetrics }
  | { valid: false; error: string };

const MAX_SENSOR_DIMENSION_MM = 10_000;

export function customSensorMetrics(
  widthMm: number,
  heightMm: number
): CustomSensorResult {
  if (
    !Number.isFinite(widthMm) ||
    !Number.isFinite(heightMm) ||
    widthMm < 0.1 ||
    heightMm < 0.1
  ) {
    return {
      valid: false,
      error: "Sensor width and height must be between 0.1 and 10,000 mm.",
    };
  }
  if (widthMm > MAX_SENSOR_DIMENSION_MM || heightMm > MAX_SENSOR_DIMENSION_MM) {
    return { valid: false, error: "Sensor dimensions are outside the supported range." };
  }

  const diagonalMm = Math.hypot(widthMm, heightMm);
  return {
    valid: true,
    metrics: {
      cocMm: diagonalMm / 1500,
      sensorHeightMm: heightMm,
      cropFactor: 43.27 / diagonalMm,
    },
  };
}

export type OpticsInput = {
  focalLengthMm: number;
  aperture: number;
  subjectDistanceMm: number;
  cocMm: number;
  sensorHeightMm: number;
};

// Thin-lens defocus: b = coefficient * |objectDistance - focusDistance| / objectDistance.
// Extracted unchanged from the existing monitor; distances in the ratio share a unit.
export function defocusCoefficientMm(focalLengthMm: number, aperture: number, focusDistanceMm: number) {
  if (![focalLengthMm, aperture, focusDistanceMm].every(Number.isFinite) || focalLengthMm <= 0 || aperture <= 0 || focusDistanceMm <= focalLengthMm) return 0;
  return focalLengthMm * focalLengthMm / (aperture * (focusDistanceMm - focalLengthMm));
}

export function defocusDiameterMm(coefficientMm: number, objectDistance: number, focusDistance: number) {
  if (objectDistance <= 0 || !Number.isFinite(objectDistance) || !Number.isFinite(focusDistance)) return 0;
  return coefficientMm * Math.abs(objectDistance - focusDistance) / objectDistance;
}

export type OpticsResult =
  | {
      valid: true;
      hyperfocalDistanceMm: number;
      nearLimitMm: number;
      farLimitMm: number;
      verticalFieldOfViewDeg: number;
      diffractionLimitFStop: number;
    }
  | { valid: false; error: string };

export type OpticalConfiguration = {
  sensor: SensorPreset | "Custom";
  customSensorWidthMm: number;
  customSensorHeightMm: number;
  focalLengthMm: number;
  aperture: number;
  subjectDistanceInches: number;
};

export type ConfigurationOpticsResult =
  | (Extract<OpticsResult, { valid: true }> & {
      valid: true;
      sensorMetrics: SensorMetrics;
      subjectDistanceMm: number;
    })
  | { valid: false; error: string };

const INPUT_RANGES = {
  focalLengthMm: [0.01, 100_000],
  aperture: [0.1, 1_000],
  subjectDistanceMm: [0.1, 1_000_000_000],
  cocMm: [0.000001, 1_000],
  sensorHeightMm: [0.01, 10_000],
} as const satisfies Record<keyof OpticsInput, readonly [number, number]>;

function isWithinRange(value: number, range: readonly [number, number]) {
  return Number.isFinite(value) && value >= range[0] && value <= range[1];
}

export function calculateOptics(input: OpticsInput): OpticsResult {
  for (const key of Object.keys(INPUT_RANGES) as (keyof OpticsInput)[]) {
    if (!isWithinRange(input[key], INPUT_RANGES[key])) {
      return { valid: false, error: `${key} is outside the supported range.` };
    }
  }
  if (input.subjectDistanceMm <= input.focalLengthMm) {
    return {
      valid: false,
      error: "Subject distance must be greater than focal length.",
    };
  }

  const { focalLengthMm: f, aperture: n, subjectDistanceMm: s, cocMm: c } = input;
  const hyperfocalDistanceMm = f + (f * f) / (n * c);

  // H includes focal length, so the paired limits must use the inclusive-H
  // form. At s >= H the far limit is infinite by definition.
  const nearDenominator = hyperfocalDistanceMm + s - 2 * f;
  const nearLimitMm = (hyperfocalDistanceMm * s) / nearDenominator;
  const farDenominator = hyperfocalDistanceMm - s;
  const farLimitMm = s >= hyperfocalDistanceMm
    ? Number.POSITIVE_INFINITY
    : (hyperfocalDistanceMm * s) / farDenominator;

  const verticalFieldOfViewDeg =
    (2 * Math.atan(input.sensorHeightMm / (2 * f)) * 180) / Math.PI;
  const diffractionLimitFStop = c / 0.001342;

  if (
    !Number.isFinite(hyperfocalDistanceMm) ||
    !Number.isFinite(nearLimitMm) ||
    Number.isNaN(farLimitMm) ||
    !Number.isFinite(verticalFieldOfViewDeg) ||
    !Number.isFinite(diffractionLimitFStop)
  ) {
    return { valid: false, error: "Optical calculation exceeded the supported numeric range." };
  }

  return {
    valid: true,
    hyperfocalDistanceMm,
    nearLimitMm,
    farLimitMm,
    verticalFieldOfViewDeg,
    diffractionLimitFStop,
  };
}

/** Calculate one complete user configuration without changing or sharing its input state. */
export function calculateConfigurationOptics(
  configuration: OpticalConfiguration
): ConfigurationOpticsResult {
  const sensorResult = configuration.sensor === "Custom"
    ? customSensorMetrics(
        configuration.customSensorWidthMm,
        configuration.customSensorHeightMm
      )
    : {
        valid: true as const,
        metrics: CIRCLE_OF_CONFUSION_PRESETS[configuration.sensor],
      };

  if (!sensorResult.valid) return sensorResult;

  const subjectDistanceMm = configuration.subjectDistanceInches * 25.4;
  const opticalResult = calculateOptics({
    focalLengthMm: configuration.focalLengthMm,
    aperture: configuration.aperture,
    subjectDistanceMm,
    cocMm: sensorResult.metrics.cocMm,
    sensorHeightMm: sensorResult.metrics.sensorHeightMm,
  });

  return opticalResult.valid
    ? { ...opticalResult, valid: true, sensorMetrics: sensorResult.metrics, subjectDistanceMm }
    : opticalResult;
}
