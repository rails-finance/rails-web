// The ilk's stability fee compounded to a year from its live per-second Jug
// rate p ((base + duty) / RAY): p^yr − 1, the figure the vault pages state
// (ui-jobs 897). Null below 1.

const SECONDS_PER_YEAR = 31536000;

export const compoundedYearlyRate = (perSecond: number): number | null =>
  perSecond >= 1 ? Math.pow(perSecond, SECONDS_PER_YEAR) - 1 : null;
