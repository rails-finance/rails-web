/**
 * A shared shell's optional feature, switched off with a reason (rails-ops
 * ui-jobs 1006, the carry-over mechanism's part 1). A feature prop on a
 * shared shell takes the feature's value, or `{ off, standard }`:
 *   `off`       why the family draws no such feature: a protocol fact, or the
 *               build state ("No wallet search is built for this listing yet.").
 *   `standard`  the S row of rails-ops reference/liquity-v2-standard.md the
 *               feature serves.
 * The prop is required, so a feature added to a shell arrives on every family
 * and switching it off is a line a reviewer reads. `npm run check:standard`
 * reads every opt-out in the adapters and card files and fails where the
 * manifest (lib/shared/standard.ts) marks the row `true` for an explorer the
 * file serves, where the row does not exist, or where the reason is empty.
 *
 * Write an opt-out as an object literal, `off` first, both values string
 * literals, so the check can read it.
 */

import type { StandardRow } from "./standard-rows";

export interface FeatureOff {
  readonly off: string;
  readonly standard: StandardRow;
}

/** The feature's value, or why the family has none. */
export type Feature<T> = T | FeatureOff;

export function isOff<T>(v: Feature<T>): v is FeatureOff {
  return typeof v === "object" && v != null && "off" in v && "standard" in v;
}

/** The feature's value, or `undefined` where the family switches it off. */
export function featureOn<T>(v: Feature<T>): T | undefined {
  return isOff(v) ? undefined : v;
}
