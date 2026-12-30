// The words for what a side's total adds up, read from the chart's own lines
// (ui-jobs 1352): only the lines that hold something, so a stake with nothing
// received says "Staked" and one that was only received says "Received".

import type { FlowBucket, FlowModel, FlowSide } from "./flows-timeline";
import { listWords } from "./flows-sum";

type InLine = Pick<FlowBucket, "label" | "side" | "flow" | "builds" | "totalWord" | "totalWith">;

/** What a total holds: "Borrowed", `with` "interest". */
export interface CameIn {
  word: string;
  with?: string;
}

/** The verb a line's label opens with, and where to or from. */
const ACT = /^(\w+ed|bought)( (in|as|by|from)\b.*)?$/;

/** An act's word ("Received by transfer" is "received"), or what comes with
 *  the acts ("Interest accrued" on a debt is `with` "interest"). */
function wordOf(b: InLine): { act: string } | { with: string } {
  if (b.totalWord) return { act: b.totalWord };
  if (b.totalWith) return { with: b.totalWith };
  // A token's name keeps its case.
  const label = b.label.replace(/\b[A-Z](?=[a-z])/g, (c) => c.toLowerCase());
  if (b.flow === "interest" || b.builds)
    return b.side === "collateral" ? { act: "earned" } : { with: label.replace(/ accrued$/, "") };
  if (label.startsWith("borrowed")) return { act: "borrowed" };
  const act = label.replace(/ by transfer$/, "").replace(/^(collateral|base) (?=\w+ed$)/, "");
  return ACT.test(act) ? { act } : { with: act };
}

/** "Deposited and earned"; "Borrowed", `with` "interest". `lines`: the side's
 *  inflows that hold something, in the chart's order; `none`: the word where
 *  no line does. */
export function cameInWords(lines: readonly InLine[], none: string): CameIn {
  const words = lines.map(wordOf);
  const acts = [...new Set(words.flatMap((w) => ("act" in w ? [w.act] : [])))];
  const extra = [...new Set(words.flatMap((w) => ("with" in w ? [w.with] : [])))];
  // What came with no act stands alone.
  const said = listWords(acts.length > 0 ? acts : extra.length > 0 ? extra : [none]);
  return {
    word: said.charAt(0).toUpperCase() + said.slice(1),
    ...(acts.length > 0 && extra.length > 0 ? { with: listWords(extra) } : {}),
  };
}

/** The same for a side of the chart at its last stop, what came since the last
 *  event included. */
export function cameInOf(m: FlowModel, side: FlowSide): CameIn {
  const last = m.rows.at(-1);
  const into = m.buckets.filter((b) => b.side === side && b.dir === "in");
  const holds = (key: string) =>
    (last?.cum[key] ?? 0) > 0 ||
    (last?.unpriced?.[key]?.length ?? 0) > 0 ||
    // Only a side the protocol pays into adds what came since the last event.
    (m.secondHeld === true && m.live.pending ? m.live.pending : []).some((p) => p.bucket === key && (p.usd ?? 0) > 0);
  return cameInWords(
    into.filter((b) => holds(b.key)),
    side === "debt" ? "borrowed" : "deposited",
  );
}
