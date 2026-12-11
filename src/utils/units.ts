const INVALID_DISTANCE = "—";

function safePrecision(precision: number) {
  return Number.isFinite(precision)
    ? Math.min(6, Math.max(0, Math.trunc(precision)))
    : 1;
}

export const toImperial = (inches: number, precision = 1) => {
  if (!Number.isFinite(inches)) return INVALID_DISTANCE;

  const digits = safePrecision(precision);
  const scale = 10 ** digits;
  const totalRoundedUnits = Math.round(Math.abs(inches) * scale);
  if (!Number.isFinite(totalRoundedUnits)) return INVALID_DISTANCE;
  const unitsPerFoot = 12 * scale;
  const feet = Math.floor(totalRoundedUnits / unitsPerFoot);
  const remainingInches = (totalRoundedUnits % unitsPerFoot) / scale;
  const sign = inches < 0 ? "−" : "";
  return `${sign}${feet}' ${remainingInches.toFixed(digits)}"`;
};

export const toMetric = (inches: number, precision = 1) => {
  if (!Number.isFinite(inches)) return INVALID_DISTANCE;

  const cm = inches * 2.54;
  if (!Number.isFinite(cm)) return INVALID_DISTANCE;
  return `${cm.toFixed(safePrecision(precision))} cm`;
};
