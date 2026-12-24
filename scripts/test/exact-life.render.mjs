// Run by scripts/test/exact-life.test.mjs through tsx: every family's saved
// histories through its overview's life, each lifetime figure's receipt beside
// the sum of its rows' own strings. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const data = (e) => e.context.data;

const { figureReceipt } = await import("@/lib/shared/figure-receipt");
const PLACES = 40;
/** The magnitude of the strings' sum, in whole units of 10^-40. */
const whole = (strings) => {
  const sum = strings.reduce((t, given) => {
    const s = given ?? "0";
    const [i, f = ""] = s.replace("-", "").split(".");
    const n = BigInt(i + f.padEnd(PLACES, "0"));
    return s.startsWith("-") ? t - n : t + n;
  }, BigInt(0));
  return String(sum < BigInt(0) ? -sum : sum);
};
const scaled = (raw, dec = 18) => {
  const neg = String(raw).startsWith("-");
  const d = String(raw)
    .replace("-", "")
    .padStart(dec + 1, "0");
  return `${neg ? "-" : ""}${d.slice(0, -dec)}.${d.slice(-dec)}`;
};
const out = {};
const add = (family, name, figure, n, digits, rows) => {
  if (n == null) return;
  const { value, info } = figureReceipt({ kind: "derived", summary: "A sum." }, n, digits);
  (out[family] ??= []).push({
    name,
    figure,
    n,
    held: digits != null,
    approximate: info.summary.includes("approximate"),
    receipt: whole([value.replace(/,/g, "")]),
    rows: rows && whole(rows),
  });
};
/** The rows of a life. */
const within = (events, life) =>
  events.filter((e) => e.timestamp >= life.from && (life.to == null || e.timestamp <= life.to));

{
  const { fluidLifeOf } = await import("@/lib/fluid/life");
  for (const f of saved("fluid-flows").fixtures) {
    const { life } = fluidLifeOf(f.events, true, f.status === "open");
    if (!life) continue;
    const took = within(f.events, life).filter((e) => ["liquidated", "absorbed"].includes(data(e).eventType));
    if (life.liquidations === 0) continue;
    add(
      "fluid",
      f.name,
      "seized",
      life.seized,
      life.digits.seized,
      took.map((e) => data(e).colDelta),
    );
    add(
      "fluid",
      f.name,
      "cleared",
      life.cleared,
      life.digits.cleared,
      took.map((e) => data(e).debtDelta),
    );
  }
}
{
  const { llamalendLifeOf } = await import("@/lib/llamalend/life");
  for (const f of saved("llamalend-flows").fixtures) {
    const { life } = llamalendLifeOf(f.events, true, f.status === "open");
    if (!life) continue;
    const rows = within(f.events, life);
    // A liquidation of the owner's own loan is a close: the life counts the others.
    const took = rows.filter((e) => life.liquidations.some((l) => l.at === e.timestamp));
    add(
      "llamalend",
      f.name,
      "interest",
      life.interest,
      life.digits.interest,
      rows.map((e) => data(e).debtDelta),
    );
    if (took.length === 0) continue;
    add(
      "llamalend",
      f.name,
      "seized",
      life.seized,
      life.digits.seized,
      took.map((e) => data(e).collateralDelta),
    );
    add(
      "llamalend",
      f.name,
      "cleared",
      life.cleared,
      life.digits.cleared,
      took.map((e) => data(e).debtDelta),
    );
  }
}
{
  const { compoundFlowEvents, compoundFlowReplay } = await import("@/lib/compound/flows");
  const { compoundLife } = await import("@/lib/compound/life");
  const { marketOf } = await import("@/lib/compound/asset-catalog");
  const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");
  for (const f of saved("compound-v3-flows").fixtures.filter((x) => x.deployment !== "base")) {
    const m = marketOf(f.market);
    const { events } = rehydrateChainTimelineWire({ events: f.events, ...(f.wire ? { wire: f.wire } : {}) });
    const o = {
      baseToken: m.baseToken,
      baseSymbol: m.baseSymbol,
      baseDecimals: m.baseDecimals,
      now: 1.8e9,
      live: null,
    };
    const life = compoundLife(compoundFlowReplay(compoundFlowEvents(events, m.baseToken, m.baseDecimals, null), o));
    if (!life) continue;
    const rows = within(events, life);
    add("compoundV3", f.name, "earned", life.earned, life.digits.earned);
    add("compoundV3", f.name, "paid", life.paid, life.digits.paid);
    for (const s of life.seized) {
      const of = rows.filter((e) => /^absorb_/.test(data(e).eventType) && data(e).assetSymbol === s.symbol);
      add(
        "compoundV3",
        f.name,
        `seized ${s.symbol}`,
        s.amount,
        s.digits,
        of.map((e) => data(e).assetsDelta),
      );
    }
    if (life.absorbs > 0) add("compoundV3", f.name, "cleared", life.cleared, life.digits.cleared);
  }
}
{
  const { makerFlowEvents, replayMaker } = await import("@/lib/makerdao/flows");
  const { makerLife } = await import("@/lib/makerdao/life");
  for (const f of saved("makerdao-flows").fixtures) {
    const o = {
      collSymbol: data(f.events[0]).collateralSymbol,
      debtSymbol: "DAI",
      now: 1.8e9,
      live: null,
      daily: null,
    };
    const life = makerLife(replayMaker(makerFlowEvents(f.events, new Set()), o));
    if (!life || life.grabs.length === 0) continue;
    const grabs = within(f.events, life).filter((e) => data(e).eventType === "grab");
    add(
      "makerdao",
      f.name,
      "seized",
      life.seized,
      life.seizedDigits,
      grabs.map((e) => data(e).dink),
    );
    add("makerdao", f.name, "fee", life.fee);
  }
}
{
  const { alchemixFlowEvents, alchemixFlowReplay } = await import("@/lib/alchemix/flows");
  const { alchemixLifeOf } = await import("@/lib/alchemix/life");
  for (const f of saved("alchemix-flows").fixtures) {
    const rows = alchemixFlowEvents(f.events, f.underlyingDecimals);
    const { life } = alchemixLifeOf(alchemixFlowReplay(rows), f.status === "open");
    if (!life) continue;
    const own = within(f.events, life);
    const raws = (type, of) => own.filter((e) => data(e).eventType === type).map((e) => scaled(of(data(e)) ?? "0"));
    add(
      "alchemix",
      f.name,
      "minted",
      life.minted,
      life.digits.minted,
      raws("mint", (c) => c.raw.amount),
    );
    add("alchemix", f.name, "paid", life.paid, life.digits.paid);
    const cleared = raws("redemption", (c) => c.debtClearedFromReadings?.amountRaw);
    add("alchemix", f.name, "redeemed", life.redeemed, life.digits.redeemed, cleared);
    add("alchemix", f.name, "peakDeposit", life.peakDeposit);
  }
}
{
  const { familyLife } = await import("@/lib/liquity/family-life");
  const { liquityForkFlowEvents } = await import("@/lib/shared/liquity-flows");
  const { liquityV1FlowEvents } = await import("@/lib/liquity-v1/flows");
  const { buildEbisuTimeline } = await import("@/lib/sources/api/ebisu-timeline");
  const { isEbisuEvent } = await import("@/lib/shared/types/event-shape");
  const tell = (family, name, life, moves) => {
    if (!life) return;
    const of = (kind, key) => moves.filter((m) => m.kind === kind).map((m) => m[key]);
    if (life.redeemed.count > 0)
      add(family, name, "redeemed", life.redeemed.debtCleared, life.digits.redeemed, of("redemption", "debt"));
    if (life.liquidated) {
      add(family, name, "cleared", life.liquidated.debtCleared, life.digits.cleared, of("liquidation", "debt"));
      add(
        family,
        name,
        "seized",
        life.liquidated.collSeized,
        life.digits.seized,
        life.digits.seized && of("liquidation", "coll"),
      );
      add(family, name, "surplus", life.liquidated.surplus, life.digits.surplus);
    }
    if (family === "liquityV1") add(family, name, "fees", life.fees, life.digits.fees);
  };
  const e = saved("liquity-flows-ebisu-redist");
  const ebisu = buildEbisuTimeline(e.rows, e.collateralType, e.troveId).events;
  tell(
    "forks",
    "ebisu",
    familyLife(liquityForkFlowEvents(ebisu, isEbisuEvent)),
    ebisu.map((x) => ({
      kind: { redeemCollateral: "redemption", liquidate: "liquidation" }[data(x).eventType],
      debt: data(x).operation?.debtFromOperation,
      coll: data(x).operation?.collFromOperation,
    })),
  );
  const v1 = (name, epoch, raw) => {
    const f = saved(`liquity-flows-v1-${name}`);
    const rows = f.events.filter((x) => data(x).epoch === epoch);
    const s = f.surplus[String(epoch)];
    const flow = liquityV1FlowEvents({
      events: rows,
      reads: new Map(Object.entries(f.reads)),
      daily: null,
      surplus: s ? { tx: s.tx, eth: s.eth, raw } : null,
    });
    const moves = rows.map((x) => ({
      kind: data(x).eventType,
      debt: data(x).debtDelta,
      // The row's collateral move holds what the liquidation left to claim.
      coll: raw ? `${data(x).collDelta}`.replace(/^-60$/, `-${scaled(BigInt(6e19) - BigInt(raw))}`) : null,
    }));
    tell("liquityV1", raw ? `${name}, its credit's integer read` : name, familyLife(flow.events), moves);
  };
  v1("redeemed", 1);
  v1("liquidated", 2);
  v1("liquidated", 2, "4347192568832404123");
}
{
  const { troveLifeDigits } = await import("@/lib/liquity-v2/life-digits");
  for (const name of ["redeemed", "liquidated", "zombie"]) {
    const { events } = saved(`liquity-flows-v2-${name}`);
    const digits = troveLifeDigits(events);
    const of = (operation, key) =>
      events.filter((e) => data(e).operation === operation).map((e) => scaled(data(e).troveOperation.raw[key]));
    const say = (figure, d, rows) => d && add("liquityV2", name, figure, Number(d.digits), d, rows);
    say("redeemed", digits.redeemed, of("redeemCollateral", "debtChangeFromOperation"));
    say("cleared", digits.liquidated, of("liquidate", "debtChangeFromOperation"));
    say("seized", digits.seized);
  }
  // A row without its integer leaves its sum out.
  const { events } = saved("liquity-flows-v2-redeemed");
  const cut = structuredClone(events);
  delete data(cut.find((e) => data(e).operation === "redeemCollateral")).troveOperation.raw;
  out.v2Cut = troveLifeDigits(cut).redeemed ?? null;
}

console.log(JSON.stringify(out));
