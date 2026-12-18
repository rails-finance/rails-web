// Liquity V2's facts for the CDP shape (rails-ops standards/rail-map-shapes.md
// sections 4.1 and 6; ui-jobs 1079): the address's rail model read into
// `RailShapeFacts`, which the shape's layout (lib/shared/rail-map/shapes/)
// draws. Every fact comes from the model or the deployment's config; what the
// model cannot say is left out:
// - a route's crossing icons are the assets its flows moved (`RailRoute.flows`),
//   each sorted to its strand by the branch's collateral or the stable;
// - another address's act is a lane's hit (`from-redemptions:<k>`,
//   `liquidations:<k>`), its icon the collateral its figures took;
// - the interest rate's settings line is used where the rate mark counts a
//   change, by the address or by a batch manager;
// - the batch manager's line is used where a footpath or the `batched:<k>`
//   signal names one, or the rate mark's log has a batch joined or left
//   (`liquityRateMarks`); dotted unless the rate mark says the answer serves
//   the manager's rate changes (`delegateServed`, from `liquityRailAnswer`'s
//   `batchRateServed`: Rails stores no batch rate change per Trove yet);
// - an individual rate delegate emits no Trove operation: a rate it sets
//   reads as the owner's `adjustTroveInterestRate`, and no act of its own
//   reaches the model or the Trove's timeline. Its line is dotted where the
//   answer lists `rate-delegate:individual` in not_counted (the rule
//   `liquityRateMarks` reads for the rate mark's note), muted where not;
// - the liquidation reserve is used where its lane is touched; its asset is
//   not in the model, so its line carries no icon;
// - surplus claims, staking and votes, pools and DEX swaps are never counted
//   (`liquityNotCounted`).
// A fixture's unserved third parties draw only where the shape has their line
// (a rate delegate, a batch manager), dotted. Pure, and imports nothing
// through `@/`.

import type { RailModel, RailRoute } from "../shared/rail-map/types";
import type { RailShapeAssets, RailShapeBand, RailShapeFacts, RailShapeRoute } from "../shared/rail-map/shapes/types";
import type { LiquityRailConfig } from "./rail-map-layout";
import { liquityOneMapState, type LiquityUnservedParty } from "./rail-one-map";
import { LIQUITY_RATE_WHAT } from "./rail-map";

/** The model's parts the facts read. */
export type LiquityShapeModel = Pick<
  RailModel,
  "routes" | "lanes" | "signals" | "stationMarks" | "footpaths" | "partial" | "gap"
>;

/** The shape's third-party roles, as the CDP template names them. */
const RATE_DELEGATE = "Rate delegate";
const BATCH_MANAGER = "Batch manager";

/** The assets a route's flows moved, each once, in the order first met. */
function moved(r: RailRoute | undefined): string[] {
  const out: string[] = [];
  for (const f of r?.flows ?? []) for (const a of f.amounts) if (!out.includes(a.asset)) out.push(a.asset);
  return out;
}

/** A route's facts: used or not, its counted state, the assets each strand
 *  moved (`sides` sorts an asset to its strand; one it cannot place is left
 *  out). Where the route moved no asset the model names, no assets. */
function routeFacts(
  kind: string,
  r: RailRoute | undefined,
  gap: boolean,
  sides?: (asset: string) => keyof RailShapeAssets | null,
): RailShapeRoute {
  const used = r?.state === "used";
  const counted = r?.state === "not-counted" ? "not-counted" : gap && !used ? "gap" : undefined;
  const out: RailShapeRoute = { kind, used, ...(counted ? { counted } : {}) };
  if (!used) return out;
  const list = moved(r);
  if (!list.length) return out;
  const assets: RailShapeAssets = {};
  for (const a of list) {
    const side = sides ? sides(a) : "own";
    if (side) assets[side] = [...(assets[side] ?? []), a];
  }
  return { ...out, assets };
}

/** The collateral another address's act took from the branch's Troves, as
 *  its figures name it. */
function took(model: LiquityShapeModel, lane: string, symbol: string): string[] | undefined {
  const hit = model.lanes[lane]?.hit;
  if (!hit) return undefined;
  const named = (hit.popup?.section.flows ?? []).some((f) => f.amounts.some((a) => a.asset === symbol));
  return named ? [symbol] : [];
}

/** Liquity V2's facts for the CDP shape from the address's model. */
export function liquityShapeFacts(
  cfg: LiquityRailConfig,
  model: LiquityShapeModel,
  opts: {
    chainId: number;
    protocol: string;
    unserved?: readonly LiquityUnservedParty[];
    /** The answer's not_counted list ("rate-delegate:individual"). */
    notCounted?: readonly string[];
    timeline?: string;
  } = {
    chainId: 1,
    protocol: "liquity",
  },
): RailShapeFacts {
  const state = liquityOneMapState(cfg, model, opts.unserved ?? []);
  const gap = model.gap != null;
  const delegateUncounted = (opts.notCounted ?? []).includes("rate-delegate:individual");
  const batchActs = new Set([LIQUITY_RATE_WHAT.delegate, LIQUITY_RATE_WHAT.undelegate]);
  const stable = cfg.stable;
  const bands = cfg.branches.map((b): RailShapeBand => {
    const k = b.key;
    const route = (kind: string) => model.routes[`${kind}:${k}`];
    const coll = (a: string) => (a === b.symbol ? "collateral" : null);
    const acts: NonNullable<RailShapeBand["acts"]> = [];
    const red = took(model, `from-redemptions:${k}`, b.symbol);
    if (red) acts.push({ actor: "redeemer", station: "position", assets: red });
    const liq = took(model, `liquidations:${k}`, b.symbol);
    if (liq) acts.push({ actor: "liquidator", station: "position", assets: liq });
    // The rate mark: a change counted, by the address or a batch manager.
    const mark = model.stationMarks?.find((m) => m.id === `rate:${k}`);
    const changed = !!mark && (mark.changes ?? mark.txs.length) + (mark.byDelegate ?? 0) > 0;
    const parties: NonNullable<RailShapeBand["parties"]> = [];
    const batched =
      (model.footpaths ?? []).some((f) => f.market === k) ||
      model.signals.includes(`batched:${k}`) ||
      (mark?.log ?? []).some((x) => x.by === "delegate" || batchActs.has(x.what));
    const unserved = (opts.unserved ?? []).filter((p) => p.branch.toLowerCase() === k);
    const unservedBatch = unserved.some((p) => /batch manager/i.test(p.role));
    const unservedDelegate = unserved.some((p) => /interest delegate|rate delegate/i.test(p.role));
    if (batched || unservedBatch)
      parties.push({
        role: BATCH_MANAGER,
        station: "position",
        counted: batched && mark?.delegateServed === true,
        does: "sets the interest rate of the Troves in its batch",
        setting: "Interest rate",
      });
    if (unservedDelegate)
      parties.push({
        role: RATE_DELEGATE,
        station: "position",
        counted: false,
        does: "sets this Trove's interest rate",
        setting: "Interest rate",
      });
    const reserve = model.lanes[`gas-deposit:${k}`]?.touched === true;
    return {
      key: k,
      symbol: b.symbol,
      used: state.used[k] === true,
      routes: [
        routeFacts("borrow", route("borrow"), gap, (a) => coll(a) ?? (a === stable ? "debt" : null)),
        routeFacts("earn", route("earn"), gap, (a) => coll(a) ?? (a === stable ? "paid-in" : null)),
        routeFacts("claim", route("surplus"), gap, coll),
      ],
      ...(acts.length ? { acts } : {}),
      ...(changed ? { marks: [{ setting: "Interest rate", station: "position", on: true }] } : {}),
      services: [{ kind: "reserve", used: reserve }],
      ...(parties.length ? { parties } : {}),
      // An individual rate delegate where the answer cannot tell its rate
      // changes from the owner's; a batch manager's rate changes only where
      // the answer serves them.
      unread: [
        ...(delegateUncounted || unservedDelegate ? [RATE_DELEGATE] : []),
        ...(mark?.delegateServed === true ? [] : [BATCH_MANAGER]),
      ],
    };
  });
  const uncounted = (
    [
      ["stake-vote", cfg.staking],
      ["pools", "pools"],
      ["dex-swaps", "DEX swaps"],
    ] as const
  )
    .filter(([id]) => model.routes[id]?.state === "not-counted")
    .map(([, name]) => name);
  return {
    protocol: opts.protocol,
    protocolName: cfg.short,
    chainId: opts.chainId,
    trunks: [
      { id: "fees", label: cfg.initiativesTag, role: "sink" },
      { id: "gas-pool", label: "Gas pool", role: "sink" },
      { id: "redemptions", label: "Redemptions", role: "actor" },
      { id: "liquidators", label: "Liquidators", role: "actor" },
    ],
    sections: [
      {
        shape: "cdp",
        heading: "Branches",
        trunks: ["fees", "gas-pool", "redemptions", "liquidators"],
        redeem: routeFacts("redeem", model.routes.redeem, gap),
        bands,
      },
    ],
    outside: {
      transfers: { ...routeFacts("transfers", model.routes["other-addresses"], gap) },
      ...(uncounted.length
        ? {
            uncounted:
              uncounted.length > 1 ? `${uncounted.slice(0, -1).join(", ")} and ${uncounted.at(-1)}` : uncounted[0],
          }
        : {}),
    },
    ...(opts.timeline ? { timeline: opts.timeline } : {}),
  };
}
