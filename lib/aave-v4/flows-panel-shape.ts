// What Aave V4's Lifetime flows panel draws, from where its flows series read
// stands (rails-ops reference/lifetime-flows-scrubber.md). Imports nothing, so
// scripts/test reads it directly.

/** `scrubber`: the shared scrubber, which applies the one-day rule itself.
 *  `pending`: the skeleton while the series reads. `failed`: the read failed,
 *  and the panel says it was not read. `explanation`: no series route (Base),
 *  or a finished read with nothing to draw (no day rows yet): the Explanation
 *  alone, open. */
export type AaveV4FlowsShape = "scrubber" | "pending" | "failed" | "explanation";

export function aaveV4FlowsShape(s: {
  /** The spoke has a flows series route (Ethereum). */
  enabled: boolean;
  /** The series read answered. */
  answered: boolean;
  /** The series read failed. */
  failed: boolean;
  /** The answer gave a timeline to draw. */
  timeline: boolean;
}): AaveV4FlowsShape {
  if (!s.enabled) return "explanation";
  if (s.timeline) return "scrubber";
  if (s.failed) return "failed";
  if (!s.answered) return "pending";
  return "explanation";
}
