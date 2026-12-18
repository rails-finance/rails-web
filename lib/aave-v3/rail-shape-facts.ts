// Aave V3's facts for the pooled lending shape (rails-ops
// standards/rail-map-shapes.md sections 4.2 and 6): the address's one map
// state and its whole rail model, as the live map builds them
// (lib/aave-v3/rail-one-map.ts `aaveOneMapState`), read into
// `RailShapeFacts`, which the shape's layout (lib/shared/rail-map/shapes/)
// draws. A band per market. Every fact comes from the model or the
// deployment; what the model cannot say is left out:
// - Supply and Borrow are used where the market's line is (`supply:<market>`,
//   `borrow:<market>`, the moves the address sent); a crossing's icons are
//   the reserves whose route was used, supplied on Supply's strand, borrowed
//   on Borrow's Debt rail. Borrow's Collateral rail carries none: an Aave
//   borrow moves no collateral;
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
// - flash loans and liquidating others are never counted
//   (`AAVE_NOT_COUNTED`), named in the outside block; rewards draw dotted.
// The model reads no isolation mode, so none is drawn; a bad debt write-off
// has no line in the shape. Pure, and imports nothing through `@/`.

import type { RailModel, RailRoute } from "../shared/rail-map/types";
import type { RailShapeBand, RailShapeFacts, RailShapeMark, RailShapeRoute } from "../shared/rail-map/shapes/types";
import type { AaveOneMapState } from "./rail-one-map";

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

const and = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

/** Aave V3's facts for the pooled lending shape from the address's one map
 *  state `one` and whole model `model`. */
export function aaveShapeFacts(
  one: AaveOneMapState,
  model: AaveShapeModel,
  opts: { protocol: string; timeline?: string },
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
    const supplied = usedOn("supply").map((r) => r.symbol);
    const borrowed = usedOn("borrow").map((r) => r.symbol);
    const supply = one.routes[`supply:${m.key}`]?.state === "used";
    const borrow = one.routes[`borrow:${m.key}`]?.state === "used";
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
      used: rs.some((r) => one.used[r.key]) || emSwitched,
      routes: [
        routeFacts("supply", supply, supplied.length ? { collateral: supplied } : undefined),
        routeFacts("borrow", borrow, borrowed.length ? { debt: borrowed } : undefined),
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
