// Aave V3's facts for the pooled lending shape (rails-ops
// standards/rail-map-shapes.md sections 4.2 and 6): the address's one map
// state and its whole rail model, as the live map builds them
// (lib/aave-v3/rail-one-map.ts `aaveOneMapState`), read into
// `RailShapeFacts`, which the shape's layout (lib/shared/rail-map/shapes/)
// draws. A band per market. Every fact comes from the model or the
// deployment; what the model cannot say is left out:
// - where the market owes, a reserve supplied as collateral rides Borrow's
//   Collateral rail, a debt standing on it; one supplied with collateral off
//   rides Supply. Which is which is each reserve's collateral now
//   (`aaveCollateralNow`), so a reserve switched off since it backed a debt
//   draws on Supply. Where the switches are not counted, a reserve stays on
//   Supply, where its supply events put it. With no debt every supplied
//   reserve rides Supply, whatever its collateral flag (the Pool turns it on
//   at a first supply): placement follows the state at the reading
//   (`aaveMarketOwes`);
// - Supply is used where a reserve on Supply was supplied; Borrow where the
//   market's borrow line is or a collateral reserve was supplied; a crossing's icons are the reserves whose route was used,
//   borrowed on Borrow's Debt rail;
// - repay with aTokens is used where a reserve of the market has an
//   `atoken:<key>` route; the U carries no crossing;
// - a liquidation is the liquidator's act, its icon the reserve it seized;
//   one that seized nothing the model names enters on Debt;
// - E-Mode rides Supply's settings line where the market's mark counts a
//   switch (`emode:<market>` in the whole model, state now from its state
//   line); a mark not counted is left out. A collateral switch rides it where
//   a reserve's switches are counted, its asset the reserve;
// - a credit delegate's line is used where a reserve of the market has one
//   (the answer's delegations), counted: Rails reads its borrows;
// - under a gap no route is known unused: each unused route is `gap`;
// - Other addresses carries the assets the transfers' flows name;
// - the lines Aave names otherwise than the shape (the liquidation, the
//   borrow interest) carry Aave's words, from the strings file's `map_words`,
//   as does the wheel's name ("Position");
// - flash loans and liquidating others are never counted
//   (`AAVE_NOT_COUNTED`), named in the outside block; rewards draw dotted.
// The model reads no isolation mode, so none is drawn; a bad debt write-off
// has no line in the shape. Pure, and imports nothing through `@/`.

import type { RailModel, RailRoute } from "../shared/rail-map/types";
import type { RailShapeBand, RailShapeFacts, RailShapeMark, RailShapeRoute } from "../shared/rail-map/shapes/types";
import type { AaveOneMapState } from "./rail-one-map";
import raw from "../../content/aave-v3/event-prose.yaml";

/** The map's line names in Aave's words (the strings file's `map_words`). */
const AAVE_V3_MAP_WORDS = (raw as { map_words: Record<string, string> }).map_words;

/** Each band's wheel, joining Supply and Debt, named in Aave's word, and
 *  its press. */
const WORDS: Record<string, string> = {
  account: AAVE_V3_MAP_WORDS.position,
  "account:whole": AAVE_V3_MAP_WORDS.position_whole,
};

/** Each band's line names, by the pooled shape's line ids: the liquidator's
 *  two taps share Aave's one word, so the wheel's line carries it once. */
const LINES: Record<string, string> = {
  "tap:liquidator:supply": AAVE_V3_MAP_WORDS.liquidation,
  "tap:liquidator:debt": AAVE_V3_MAP_WORDS.liquidation,
  "flow:interest": AAVE_V3_MAP_WORDS.borrow_interest,
};

/** The whole model's parts the facts read: the E-Mode marks, the routes out. */
export type AaveShapeModel = Pick<RailModel, "routes" | "stationMarks">;

const CREDIT_DELEGATE = "Credit delegate";

/** The outside routes Rails does not count, as the map's note names them;
 *  rewards have their dotted line to the Rewards trunk. */
const UNCOUNTED: readonly (readonly [string, string])[] = [
  ["flash-loans", "flash loans"],
  ["as-liquidator", "liquidating others"],
];

/** The assets a route's flows moved, each once, in the order first met. */
function moved(r: RailRoute | undefined): string[] {
  const out: string[] = [];
  for (const f of r?.flows ?? []) for (const a of f.amounts) if (!out.includes(a.asset)) out.push(a.asset);
  return out;
}

/** Each market's debt now, from the position read (`status` open with a
 *  debt asset), by market key; a market it does not name is unknown. */
export type AaveMarketDebt = Partial<Record<string, boolean>>;

/** Whether the address owes in market `market` now: the position read's
 *  answer where `owes` gives one; else false where the address never
 *  borrowed there (no borrow of its own, no credit delegate, no
 *  liquidation, and no gap hiding one); else unknown (null). */
export function aaveMarketOwes(one: AaveOneMapState, market: string, owes?: AaveMarketDebt): boolean | null {
  const read = owes?.[market];
  if (read != null) return read;
  if (one.gap != null) return null;
  const rs = one.reserves.filter((r) => r.market === market);
  const borrowed =
    one.routes[`borrow:${market}`]?.state === "used" ||
    rs.some((r) => one.routes[`borrow:${r.key}`]?.state === "used" || one.delegates[r.key] != null) ||
    one.liquidations.some((l) => rs.some((r) => r.key === l.seized || r.key === l.repaid));
  return borrowed ? null : false;
}

/** Whether reserve `key`'s supply backs borrowing now: false where its
 *  market owes nothing (`aaveMarketOwes`); else its latest collateral
 *  switch, from the Pool's ReserveUsedAsCollateralEnabled and
 *  ReserveUsedAsCollateralDisabled logs (the answer's `marks.collateral`,
 *  read into `one.collateral`). The Pool logs the switch it turns on
 *  unasked at a first supply too, so a reserve with no switch was never
 *  collateral. Null where the switches are not counted: under a gap, or
 *  where the market's `collateral:<m>` mark is not counted. */
export function aaveCollateralNow(
  one: AaveOneMapState,
  model: AaveShapeModel,
  key: string,
  owes?: AaveMarketDebt,
): boolean | null {
  const market = one.reserves.find((r) => r.key === key)?.market;
  if (market != null && aaveMarketOwes(one, market, owes) === false) return false;
  if (one.gap != null) return null;
  const c = one.collateral[key];
  if (c) return c.on;
  if (model.stationMarks?.some((x) => x.id === `collateral:${key}` && x.notCounted)) return null;
  return false;
}

/** The reserve keys of the address's supply that back borrowing now
 *  (`aaveCollateralNow`): the first view's lines read their supply events
 *  onto Borrow's Collateral rail. */
export function aaveCollateralKeys(one: AaveOneMapState, model: AaveShapeModel, owes?: AaveMarketDebt): string[] {
  return one.reserves.filter((r) => aaveCollateralNow(one, model, r.key, owes) === true).map((r) => r.key);
}

const and = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

/** Aave V3's facts for the pooled lending shape from the address's one map
 *  state `one` and whole model `model`. */
export function aaveShapeFacts(
  one: AaveOneMapState,
  model: AaveShapeModel,
  /** `owes`: each market's debt now where the position was read
   *  (`aaveMarketOwes`). */
  opts: { protocol: string; timeline?: string; owes?: AaveMarketDebt },
): RailShapeFacts {
  const dep = one.deployment;
  const gap = one.gap != null;
  const routeFacts = (kind: string, used: boolean, assets?: RailShapeRoute["assets"]): RailShapeRoute => ({
    kind,
    used,
    ...(gap && !used ? { counted: "gap" as const } : {}),
    ...(used && assets ? { assets } : {}),
  });
  const bands = dep.markets.map((m): RailShapeBand => {
    const rs = one.reserves.filter((r) => r.market === m.key);
    const symbol = (key: string | null) => rs.find((r) => r.key === key)?.symbol;
    const usedOn = (kind: string) => rs.filter((r) => one.routes[`${kind}:${r.key}`]?.state === "used");
    const coll = (r: { key: string }) => aaveCollateralNow(one, model, r.key, opts.owes) === true;
    const plain = usedOn("supply")
      .filter((r) => !coll(r))
      .map((r) => r.symbol);
    const backing = usedOn("supply")
      .filter(coll)
      .map((r) => r.symbol);
    const borrowed = usedOn("borrow").map((r) => r.symbol);
    const supply = plain.length > 0;
    const borrow = one.routes[`borrow:${m.key}`]?.state === "used" || backing.length > 0;
    const atoken = usedOn("atoken").length > 0;
    const acts: NonNullable<RailShapeBand["acts"]> = [];
    const liqs = one.liquidations.filter((l) => rs.some((r) => r.key === l.seized || r.key === l.repaid));
    const seized = [...new Set(liqs.flatMap((l) => symbol(l.seized) ?? []))];
    if (seized.length) acts.push({ actor: "liquidator", station: "supply", assets: seized });
    else if (liqs.length) acts.push({ actor: "liquidator", station: "debt" });
    const marks: RailShapeMark[] = [];
    const em = model.stationMarks?.find((x) => x.id === `emode:${m.key}`);
    const emSwitched = !!em && !em.notCounted && (em.changes ?? em.txs.length) > 0;
    if (emSwitched) marks.push({ setting: "E-Mode", station: "supply", on: em.stateLine !== "E-Mode off" });
    for (const r of rs) {
      const c = one.collateral[r.key];
      if (c && c.n > 0) marks.push({ setting: "Collateral switch", station: "supply", on: c.on, asset: r.symbol });
    }
    const delegated = rs.some((r) => one.delegates[r.key] != null);
    return {
      key: m.key,
      symbol: rs[0]?.symbol ?? m.name,
      name: m.name,
      // The page names a market "the Core market" (aave-v3-info.tsx).
      multi: `${m.name} market`,
      used: rs.some((r) => one.used[r.key]) || emSwitched,
      lines: LINES,
      words: WORDS,
      routes: [
        routeFacts("supply", supply, plain.length ? { collateral: plain } : undefined),
        routeFacts(
          "borrow",
          borrow,
          backing.length || borrowed.length
            ? { ...(backing.length ? { collateral: backing } : {}), ...(borrowed.length ? { debt: borrowed } : {}) }
            : undefined,
        ),
        routeFacts("repay-atokens", atoken),
      ],
      ...(acts.length ? { acts } : {}),
      ...(marks.length ? { marks } : {}),
      ...(delegated
        ? {
            parties: [
              {
                role: CREDIT_DELEGATE,
                station: "debt",
                counted: true,
                does: "borrows against this address's supply",
              },
            ],
          }
        : {}),
    };
  });
  const transfers = model.routes.transfers;
  const sent = transfers?.state === "used" ? moved(transfers) : [];
  const uncounted = UNCOUNTED.filter(([id]) => model.routes[id]?.state === "not-counted").map(([, w]) => w);
  const cover = dep.cover != null;
  const trunks: RailShapeFacts["trunks"] = [
    { id: "treasury", label: "Treasury", role: "sink" },
    ...(cover ? [{ id: "umbrella", label: dep.cover!, role: "cover" as const }] : []),
    { id: "liquidators", label: "Liquidators", role: "actor" },
    { id: "rewards", label: "Rewards", role: "rewards", dotted: true },
  ];
  const words = uncounted.length ? and(uncounted)! : null;
  return {
    protocol: opts.protocol,
    protocolName: dep.house,
    chainId: dep.chainId ?? 1,
    trunks,
    sections: [{ shape: "pooled", heading: "Markets", trunks: trunks.map((t) => t.id), bands }],
    outside: {
      ...(transfers
        ? {
            transfers: {
              kind: "transfers",
              used: transfers.state === "used",
              ...(gap && transfers.state !== "used"
                ? { counted: "gap" as const }
                : transfers.state === "not-counted"
                  ? { counted: "not-counted" as const }
                  : {}),
              ...(sent.length ? { assets: { own: sent } } : {}),
            },
          }
        : {}),
      ...(words ? { uncounted: words[0].toUpperCase() + words.slice(1) } : {}),
    },
    ...(opts.timeline ? { timeline: opts.timeline } : {}),
  };
}
