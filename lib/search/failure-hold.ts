// A failed build held for a while in the process (ui-jobs 1053): during an api
// outage a cold region answers from the hold, so the search's focus does not
// start a build on every visit. Pure.

export interface FailureHold {
  /** A failure was recorded within the hold. */
  held: () => boolean;
  fail: () => void;
}

export function failureHold(ms: number, now: () => number = () => Date.now()): FailureHold {
  let failedAt: number | null = null;
  return {
    held: () => failedAt != null && now() - failedAt < ms,
    fail: () => {
      failedAt = now();
    },
  };
}
