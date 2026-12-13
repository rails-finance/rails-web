// THE route-state rule of every rail map (ui-jobs 944, 875), and the words
// a view draws from it. Three route states: used, coloured with its count;
// not touched, a solid muted neutral (an rb step); not counted, a route Rails
// cannot see (the family's not-counted table) or any route while the answer
// is not served, with no count. The one maps dot only the routes Rails
// cannot see; an answer with a gap draws its lines muted and its key says
// none is counted (Miles, 13 Dec 2026; `railOneDotted`). One transaction's map (`?tx=`) draws "faded" where the whole
// map draws "not touched". The order of checks is fixed: gap, used, the
// table, the family's extra blind rule, then faded or untouched. Pure, and
// imports nothing through `@/`.

import type {
  RailBlind,
  RailGap,
  RailLaneModel,
  RailMark,
  RailModel,
  RailNotCountedRule,
  RailRoute,
  RailRouteDecision,
  RailRouteState,
  RailViewFacts,
} from "./types";
import type { MapReceipt } from "../protocol-map/types";

/** A family's route-state rules: its not-counted table, the condition its
 *  table's `when` names, an extra blind rule, the pop-up line of its own
 *  blind kinds, and what touches each of its flows. */
export interface RailRules<V extends RailViewFacts = RailViewFacts> {
  notCounted: Partial<Record<string, RailNotCountedRule>>;
  /** Whether a table entry holds in this view; "always" holds always. */
  notCountedApplies?: (rule: RailNotCountedRule, view: V) => boolean;
  /** The blind kind a table entry gives (default "not-recorded"). */
  tableBlind?: (kind: string) => RailBlind;
  /** A route the table does not name that this view still cannot see. */
  extraBlind?: (kind: string, view: V) => RailBlind | null;
  /** The pop-up line of a family's own blind kind. */
  blindNote?: (blind: RailBlind, view: V) => string | null;
  /** What touches each protocol flow: route ids ("<kind>:*" any group),
   *  or a family's signal; `{m}` stands for a group map's group. */
  laneRules: Record<string, readonly string[]>;
}

/** The pop-up's line for a route in the not-counted state. */
export const RAIL_NOT_COUNTED_LINE =
  "Rails’ ledger does not record this route yet, so the map can’t say whether this address used it.";

/** The line for an answer that is not served: the panel's, every route's
 *  and every flow's pop-up. */
export function railGapLine(gap: RailGap): string {
  if (gap === "unserved") return "Rails does not serve this map’s history yet, so the map counts none of its routes.";
  if (gap === "ownership")
    return "A Trove left this address with no record of how it arrived, so the map counts none of its routes.";
  return gap === "too_heavy"
    ? "This address has too many transactions for one page, so the map counts none of its routes."
    : "The history of this address is still being read, so the map counts none of its routes yet.";
}

/** The key's row for an answer with a gap, beside the unused ink: its
 *  lines drawn solid and muted, none counted (Miles, 13 Dec 2026). */
export function railGapKeyLine(gap: RailGap): string {
  if (gap === "too_heavy") return "Not counted on this map: too many transactions for one page";
  if (gap === "unserved") return "Not counted on this map: Rails does not serve this map’s history yet";
  if (gap === "ownership") return "Not counted on this map: a Trove left this address with no record of how it arrived";
  return "Not counted on this map yet: the history is still being read";
}

/** The lines a route the selected transaction did not use says. */
export const RAIL_TX_UNUSED_LINE = "This transaction did not use this route.";
export const RAIL_TX_BLIND_LINE =
  "Rails’ ledger does not record this route yet, so the map can’t say whether this transaction used it.";
/** The status words of a route, and the aria words of a flow, Rails can't
 *  see, on one transaction's map. */
export const RAIL_TX_NOT_COUNTED_STATUS = "not counted: Rails can’t see whether this transaction used it";
export const RAIL_TX_LANE_NOT_COUNTED = "not counted: Rails can’t see whether this transaction touched it";

const applies = <V extends RailViewFacts>(rules: RailRules<V>, rule: RailNotCountedRule, view: V) =>
  rule.when === "always" || (rules.notCountedApplies?.(rule, view) ?? false);

/** THE route-state rule, for every view: the overview, each group's map and
 *  one transaction's. Every word a view draws for a route (pop-up lines,
 *  status and aria words, markers, chips, the stretch's stroke) reads the
 *  decision this returns, so a route on the not-counted table is never said
 *  to be unused. */
export function railDecide<V extends RailViewFacts>(
  rules: RailRules<V>,
  kind: string,
  n: number,
  view: V,
): RailRouteDecision {
  if (view.gap) return { state: "not-counted", blind: "gap" };
  if (n > 0) return { state: "used", blind: null };
  const rule = rules.notCounted[kind];
  if (rule && applies(rules, rule, view))
    return { state: "not-counted", blind: rules.tableBlind?.(kind) ?? "not-recorded" };
  const extra = rules.extraBlind?.(kind, view) ?? null;
  if (extra) return { state: "not-counted", blind: extra };
  return { state: view.one ? "faded" : "untouched", blind: null };
}

export const railTxWords = (k: number) => `${k.toLocaleString("en-US")} ${k === 1 ? "transaction" : "transactions"}`;

/** A part of a station mark's state line: plain words, an address to link,
 *  or a figure with its receipt. */
export type RailStatePart = { text: string; address?: string; receipt?: MapReceipt; value?: string };

/** A state line cut at the words its links and receipts name, in the
 *  line's order. */
export function railStateParts(
  line: string,
  links: readonly { text: string; address: string }[] = [],
  receipts: readonly { text: string; receipt: MapReceipt; value?: string }[] = [],
): RailStatePart[] {
  const todo: RailStatePart[] = [...links, ...receipts];
  const parts: RailStatePart[] = [];
  let rest = line;
  while (todo.length > 0) {
    let best = -1;
    let at = Infinity;
    todo.forEach((t, k) => {
      const i = rest.indexOf(t.text);
      if (i >= 0 && i < at) [best, at] = [k, i];
    });
    if (best < 0) break;
    const [t] = todo.splice(best, 1);
    if (at > 0) parts.push({ text: rest.slice(0, at) });
    parts.push(t);
    rest = rest.slice(at + t.text.length);
  }
  return rest ? [...parts, { text: rest }] : parts;
}

/** A station mark's read line, where its count is the whole history's and
 *  its sections count the rows read (`readScoped`): how many of those
 *  changed it; else null. */
export const railMarkReadLine = (
  m: { readScoped?: true; txs: readonly string[] },
  read: number | null,
): string | null =>
  m.readScoped && read != null
    ? `In the newest ${railTxWords(read)} read, ${m.txs.length === 0 ? "none" : railTxWords(m.txs.length)} changed it.`
    : null;

export const railListWords = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** A route's words, from its decision: the pop-up's line and the status a
 *  station's pop-up and the aria-labels read. `count` is its count in
 *  words; `partial` the rows read where they are the newest of more. */
export function railWords<V extends RailViewFacts>(
  rules: RailRules<V>,
  kind: string,
  d: RailRouteDecision,
  view: V,
  count: string | null,
  partial: { read: number } | null,
  gap: RailGap | null,
): { note: string | null; status: string } {
  const rule = rules.notCounted[kind];
  let note: string | null = null;
  switch (d.blind) {
    case "gap":
      note = gap ? railGapLine(gap) : RAIL_NOT_COUNTED_LINE;
      break;
    case "not-recorded":
      note = view.one ? RAIL_TX_BLIND_LINE : RAIL_NOT_COUNTED_LINE;
      break;
    case null:
      if (d.state === "faded") note = RAIL_TX_UNUSED_LINE;
      else if (d.state === "untouched")
        note = partial
          ? `This address did not use this route in the newest ${railTxWords(partial.read)} read.`
          : "This address did not use this route.";
      else if (rule && !view.one && applies(rules, rule, view)) note = rule.short;
      break;
    default:
      note = rules.blindNote?.(d.blind, view) ?? (view.one ? RAIL_TX_BLIND_LINE : RAIL_NOT_COUNTED_LINE);
  }
  const status = view.one
    ? count
      ? `in this transaction${count.replace(/^1 transaction/, "")}`
      : d.state === "not-counted"
        ? RAIL_TX_NOT_COUNTED_STATUS
        : "not in this transaction"
    : count
      ? count
      : d.state === "not-counted"
        ? "not counted"
        : partial
          ? `not in the newest ${railTxWords(partial.read)}`
          : "not touched";
  return { note, status };
}

/** A marker's count in words (ui-jobs 960), for its route's accessible
 *  name: "32 to the bonding curve", "12 from the bonding curve", "3 to and
 *  from the bonding curve", "2 transactions", "15 via Swap router". */
export function railMarkWords(m: RailMark, place: string): string {
  const n = m.n.toLocaleString("en-US");
  switch (m.kind) {
    case "to":
      return `${n} to ${place}`;
    case "from":
      return `${n} from ${place}`;
    case "both":
      return `${n} to and from ${place}`;
    case "dot":
      return railTxWords(m.n);
    case "router":
      // Every transaction went that way: "all via Swap router", or with one
      // transaction "via Swap router".
      return `${m.all ? (m.n === 1 ? "" : "all ") : `${n} `}via ${m.via ?? "the router"}`;
  }
}

/** A route's one marker (ui-jobs 961) from its markers by way: its total
 *  count, holding one arrow where every transaction that recorded a way went
 *  that way (`to`, `from`), the two-arrow mark where they went both ways
 *  (`to` and `from`, or `both`), and the plain dot where none recorded a
 *  way. Transactions with no way leave the arrow as the others give it. The
 *  router's share leaves the line for the route's pop-up. Null with no
 *  transaction. */
export function railRouteMark(marks: readonly RailMark[]): RailMark | null {
  const ways = marks.filter((m) => m.kind !== "router");
  if (ways.length === 0) return null;
  const n = ways.reduce((k, m) => k + m.n, 0);
  const dir = ways.filter((m) => m.kind !== "dot");
  return { kind: dir.length === 0 ? "dot" : dir.length === 1 ? dir[0].kind : "both", n };
}

/** A route's marker in words for its accessible name (ui-jobs 961): the
 *  arrow's count, then those with no way, by their action's words where the
 *  family names one ("1 to the WETH Troves, 8 Trove adjustments"), else
 *  "direction not recorded" ("5 to the pools, 2 direction not recorded"); a
 *  route with no way recorded at all, its count ("2 transactions"). */
export function railRouteMarkWords(marks: readonly RailMark[], place: string): string[] {
  const m = railRouteMark(marks);
  if (!m) return [];
  const dots = marks.filter((x) => x.kind === "dot");
  const unnamed = dots.every((x) => !x.words);
  if (m.kind === "dot" && unnamed) return [railTxWords(m.n)];
  const dot = dots.reduce((k, x) => k + x.n, 0);
  const words = m.kind === "dot" ? [] : [railMarkWords({ kind: m.kind, n: m.n - dot }, place)];
  for (const x of dots)
    words.push(
      `${x.n.toLocaleString("en-US")} ${x.words ? (x.n === 1 ? x.words.one : x.words.many) : "direction not recorded"}`,
    );
  return words;
}

/** The marker a route draws (ui-jobs 960, 961), as a list of none or one. A
 *  not-counted route has none: its dotted line says so on the map, and its
 *  station's pop-up and accessible name in words (ui-jobs 947). */
export const railMarksOf = (r: Pick<RailRoute, "marks" | "state">): readonly RailMark[] => {
  const m = r.state === "not-counted" ? null : railRouteMark(r.marks);
  return m ? [m] : [];
};

/** A stretch's state where no route of the model is drawn on it. */
export const railIdleState = (model: Pick<RailModel, "tx">): RailRouteState => (model.tx ? "faded" : "untouched");

/** The better of several states: used, then not counted, then untouched,
 *  then faded. */
export const railBestState = (xs: RailRouteState[]): RailRouteState =>
  xs.includes("used")
    ? "used"
    : xs.includes("not-counted")
      ? "not-counted"
      : xs.includes("untouched")
        ? "untouched"
        : "faded";

/** A flow's aria words after its label, from its touched state. */
export function railLaneWords(l: Pick<RailLaneModel, "touched"> | undefined, one: boolean): string {
  const touched = l ? l.touched : false;
  if (one)
    return touched === true
      ? ", touched in this transaction"
      : touched === null
        ? `, ${RAIL_TX_LANE_NOT_COUNTED}`
        : ", not in this transaction";
  return touched === true ? ", touched" : touched === null ? ", not counted" : "";
}

/** The route kind Rails can't see that a flow's rule names, if any. */
export function railLaneBlindBy(rules: Pick<RailRules, "laneRules" | "notCounted">, lane: string): string | null {
  for (const s of rules.laneRules[lane] ?? []) {
    const kind = s.split(":")[0];
    if (rules.notCounted[kind]?.when === "always") return kind;
  }
  return null;
}

/** Whether a flow is touched, given the signals the address's rows raised:
 *  true, false, or null where nothing counted touched it and its rule names
 *  a route Rails can't see. */
export function railLaneTouchedBy(
  rules: Pick<RailRules, "laneRules" | "notCounted">,
  lane: string,
  signals: ReadonlySet<string>,
  group: string | null,
): boolean | null {
  const rule = (rules.laneRules[lane] ?? [])
    .map((s) => (group ? s.replace("{m}", group) : s))
    .filter((s) => !s.includes("{m}"));
  const hit = rule.some((want) => {
    if (want.endsWith(":*")) {
      const kind = want.slice(0, -2);
      return [...signals].some((x) => x.startsWith(`${kind}:`));
    }
    return signals.has(want);
  });
  if (hit) return true;
  return railLaneBlindBy(rules, lane) ? null : false;
}
