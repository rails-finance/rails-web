// Receipts for the Pendle pages' figures. Rules: rails-ops
// standards/provenance-receipts-grammar.md. Balances, interest, rewards and
// the market's state are contract reads at the page's block (`state`); a mark
// from Pendle's TWAP oracle is `oracle`, RouterStatic's spot rate `state`;
// an event's legs are fields of a router log (`emitted`); entry APY, lifetime
// flows and the unrouted moves are Rails' reductions over the router logs
// (`indexed`); the underlying protocol is a Rails label (`offchain`).

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import {
  LEG_NAME,
  PENDLE_CHAIN_ID,
  PENDLE_ORACLE,
  PENDLE_ROUTER_STATIC,
  ROUTER_NAME,
  assetDecimals,
  assetSymbol,
  exact,
  symbolOf,
} from "@/lib/pendle/format";
import { PENDLE_EVENT_NOTES, PENDLE_MARKET_NOTES, PENDLE_POSITION_NOTES } from "@/lib/pendle/receipt-notes";
import type {
  PendleBoundary,
  PendleMarkSource,
  PendleMarketTokens,
  PendlePosition,
  PendleTimelineRow,
  PendleToken,
} from "@/lib/pendle/types";
import { shiftDecimal } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

const ROUTER_STATIC = { name: "Pendle RouterStatic", address: PENDLE_ROUTER_STATIC };
const ORACLE = { name: "PendlePYLpOracle", address: PENDLE_ORACLE };
const n = (b: number) => b.toLocaleString("en-US");

const callCheck = (what: string, block: number) => ({
  kind: "recompute" as const,
  text: `To check: ask any archive node for ${what} at block ${n(block)}.`,
});

const scaling = (raw: string | null, tok: PendleToken) =>
  raw == null || tok.decimals == null
    ? undefined
    : { raw, from: "call" as const, places: tok.decimals, why: `${symbolOf(tok)} has ${tok.decimals} decimals` };

/** A balance RouterStatic read for the wallet at the block. */
export function balanceProv(leg: "PT" | "YT" | "LP", tok: PendleToken, raw: string | null, block: number): Provenance {
  const fn =
    leg === "LP"
      ? "getUserMarketInfo(market, wallet).lpBalance"
      : `getUserPYInfo(YT, wallet).${leg === "PT" ? "ptBalance" : "ytBalance"}`;
  return {
    kind: "chain",
    words: PENDLE_POSITION_NOTES.balance,
    pclass: "state",
    summary: `${leg} balance. The ${symbolOf(tok)} this wallet held at block ${n(block)}, read from Pendle's RouterStatic.`,
    contract: ROUTER_STATIC,
    via: fn,
    source: { block },
    scaling: scaling(raw, tok),
    verify: callCheck(`RouterStatic ${fn}`, block),
  };
}

/** The mark of one leg, in SY per token, and where it came from. */
function markProv(
  leg: "PT" | "YT" | "LP",
  source: PendleMarkSource | null,
  twapSeconds: number,
  block: number,
): Provenance {
  const fn = `get${leg === "LP" ? "Lp" : leg === "PT" ? "Pt" : "Yt"}ToSyRate`;
  if (source === "oracle-twap")
    return {
      kind: "chain-derived",
      pclass: "oracle",
      summary: `${leg} mark. Pendle's PT, YT and LP oracle: the market's time-weighted rate over ${twapSeconds / 60} minutes, in SY per ${leg}, at block ${n(block)}.`,
      contract: ORACLE,
      via: `${fn}(market, ${twapSeconds})`,
      source: { block },
      verify: callCheck(`PendlePYLpOracle ${fn}(market, ${twapSeconds})`, block),
    };
  return {
    kind: "chain",
    pclass: "state",
    summary: `${leg} mark. RouterStatic's spot rate in SY per ${leg} at block ${n(block)}. Pendle's oracle needs more stored observations on this market before it can give a ${twapSeconds / 60}-minute average, so Rails reads the spot rate.`,
    contract: ROUTER_STATIC,
    via: `${fn}(market)`,
    source: { block },
    verify: callCheck(`RouterStatic ${fn}(market)`, block),
  };
}

const RATE_WORD = "SY exchange rate";

/** A rate between two tokens' smallest units, per whole token, every digit of it. */
function perToken(raw: string | null, from: number | null, to: number | null): string {
  if (raw == null || from == null || to == null) return "not read";
  const places = 18 + to - from;
  return places >= 0 ? shiftDecimal(raw, places) : raw + "0".repeat(-places);
}

const stateRow = (label: string, value: string | null, note?: string): ProvInput => ({
  label,
  value: value ?? "not read",
  kind: "chain",
  pclass: "state",
  ...(note ? { note } : {}),
});

/** SY's exchange rate as a row: the asset one SY is worth. */
const syRateRow = (t: PendleMarketTokens, raw: string | null, block: number): ProvInput => ({
  ...stateRow(RATE_WORD, perToken(raw, t.sy.decimals, assetDecimals(t)), `exchangeRate() at block ${n(block)}`),
  contract: { name: symbolOf(t.sy), address: t.sy.address },
});

/** A leg's rate in SY as a row. */
const markRow = (leg: "PT" | "YT" | "LP", t: PendleMarketTokens, marks: LegMarks, block: number): ProvInput => {
  const mark = markProv(leg, marks.source, marks.twapSeconds, block);
  const raw = leg === "PT" ? marks.ptToSy : leg === "YT" ? marks.ytToSy : marks.lpToSy;
  const tok = leg === "PT" ? t.pt : leg === "YT" ? t.yt : t.market;
  return {
    label: `${leg} mark`,
    value: perToken(raw, tok.decimals, t.sy.decimals),
    kind: mark.kind,
    pclass: mark.pclass,
    contract: mark.contract,
    note: mark.via,
  };
};

/** The rates a leg's price and value are worked from. */
export type LegMarks = Pick<
  PendlePosition["marks"],
  "source" | "twapSeconds" | "ptToSy" | "ytToSy" | "lpToSy" | "syToAsset"
>;

/** What a position's values are worked from. */
export type ValueReads = Pick<PendlePosition, "balances" | "ytInterest" | "value"> & { marks: LegMarks };

/** A leg's value in the asset: balance × mark × the SY's exchange rate. */
export function valueProv(
  leg: "PT" | "YT" | "LP" | "interest" | "total",
  t: PendleMarketTokens,
  block: number,
  expired: boolean | null,
  p: ValueReads,
): Provenance {
  const asset = symbolOf(t.asset);
  const dec = assetDecimals(t);
  if (leg === "total") {
    const v = p.value.asset;
    const part = (label: string, raw: string | null): ProvInput => ({
      ...stateRow(label, exact(raw, dec)),
      kind: "derived",
    });
    return {
      kind: "derived",
      words: PENDLE_POSITION_NOTES.total,
      pclass: "state",
      summary: `Value. The PT, YT and LP legs and the unclaimed yield, each at its mark, in ${asset} at block ${n(block)}. Unclaimed rewards are not in it.`,
      formula: "PT + YT + LP + unclaimed yield",
      inputs: [part("PT", v.pt), part("YT", v.yt), part("LP", v.lp), part("unclaimed yield", v.interest)],
      source: { block },
      verify: { kind: "rollup", text: "The sum of the four values on the card." },
    };
  }
  if (leg === "interest")
    return {
      kind: "derived",
      words: PENDLE_POSITION_NOTES.interest,
      pclass: "state",
      summary: `Unclaimed yield. The yield this wallet's YT has earned and not claimed, after Pendle's 5% YT fee, in SY from RouterStatic, then in ${asset} at the SY's exchange rate.`,
      formula: `unclaimed interest × ${RATE_WORD}`,
      inputs: [
        stateRow("unclaimed interest", exact(p.ytInterest.sy, t.sy.decimals), `in ${symbolOf(t.sy)}`),
        syRateRow(t, p.marks.syToAsset, block),
      ],
      contract: ROUTER_STATIC,
      source: { block },
      verify: callCheck("RouterStatic getUserPYInfo(YT, wallet).unclaimedInterest and SY.exchangeRate()", block),
    };
  const tok = leg === "PT" ? t.pt : leg === "YT" ? t.yt : t.market;
  const held = stateRow(
    `${leg} balance`,
    exact(leg === "PT" ? p.balances.pt : leg === "YT" ? p.balances.yt : p.balances.lp, tok.decimals),
  );
  if (expired && leg === "PT")
    return {
      kind: "derived",
      words: PENDLE_POSITION_NOTES.valueMaturedPt,
      pclass: "state",
      summary: `PT value. The market has expired; Rails values each PT at one ${asset}, the most it redeems for by Pendle's docs.`,
      formula: "PT balance × 1",
      inputs: [held],
      source: { block },
      verify: callCheck("market.isExpired()", block),
    };
  if (expired && leg === "YT")
    return {
      kind: "derived",
      words: PENDLE_POSITION_NOTES.valueMaturedYt,
      pclass: "state",
      summary: "YT value. The market has expired, so YT is worth nothing; any unclaimed yield stays claimable.",
      formula: "0",
      source: { block },
      verify: callCheck("market.isExpired()", block),
    };
  return {
    kind: "derived",
    words: PENDLE_POSITION_NOTES.value,
    pclass: "state",
    summary: `${leg} value. The ${leg} balance at its mark in SY, then in ${asset} at the SY's exchange rate, at block ${n(block)}.`,
    formula: `${leg} balance × ${leg} mark × ${RATE_WORD}`,
    inputs: [held, markRow(leg, t, p.marks, block), syRateRow(t, p.marks.syToAsset, block)],
    source: { block },
    verify: {
      kind: "recompute",
      text: "To check: multiply the balance by the mark and the SY's exchange rate on this card.",
    },
  };
}

/** A value or price in the asset where the SY's exchangeRate() reads 0
 *  (lib/pendle/rules.ts syRateZero): whatever the SY amount, it is 0. */
export function syZeroProv(
  what: "PT" | "YT" | "LP" | "interest" | "total" | "PT price" | "YT price" | "LP price",
  t: PendleMarketTokens,
  block: number,
): Provenance {
  const asset = symbolOf(t.asset);
  const sy = symbolOf(t.sy);
  const head =
    what === "total"
      ? "Value. The PT, YT and LP legs and the unclaimed yield"
      : what === "interest"
        ? "Unclaimed yield. The yield this wallet's YT has earned and not claimed, in SY"
        : what.endsWith("price")
          ? `${what}. What one ${what.slice(0, 2)} is worth`
          : `${what} value. The ${what} balance`;
  return {
    kind: "derived",
    words: PENDLE_POSITION_NOTES.syZero,
    pclass: "state",
    summary: `${head}, in ${asset}: 0. ${sy}'s exchangeRate() reads 0 at block ${n(block)}, and every PT, YT and LP is priced in SY, so each is worth 0 ${asset} whatever its rate in SY.`,
    rule: `0 whatever the amount in SY, since ${sy}'s exchangeRate() reads 0`,
    inputs: [
      {
        label: "SY.exchangeRate()",
        value: "0",
        kind: "chain",
        pclass: "state",
        contract: { name: sy, address: t.sy.address },
        note: `exchangeRate() at block ${n(block)}`,
      },
    ],
    contract: { name: sy, address: t.sy.address },
    via: "exchangeRate()",
    source: { block },
    verify: callCheck(`${sy} (${t.sy.address}) exchangeRate()`, block),
  };
}

/** The market's implied APY from readState's lastLnImpliedRate. */
export function impliedApyProv(market: string, block: number, lnRate: string | null): Provenance {
  return {
    kind: "derived",
    words: PENDLE_MARKET_NOTES.impliedApy,
    pclass: "state",
    summary: `Implied APY. Pendle's docs: the market consensus of the future APY of an asset. Here, e to the power of its last stored ln implied rate, less one, at block ${n(block)}.`,
    formula: "e^(lastLnImpliedRate ÷ 10¹⁸) − 1",
    inputs: [
      {
        label: "lastLnImpliedRate",
        value: lnRate ?? undefined,
        kind: "chain",
        pclass: "state",
        ...(lnRate ? {} : { note: "not in this page's answer, which gives the APY worked out from it" }),
      },
    ],
    contract: { name: "Pendle market", address: market },
    source: { block },
    verify: callCheck(`the market's readState(router).lastLnImpliedRate`, block),
  };
}

/** The PT-weighted fixed APY over the wallet's PT buys through the routers. */
export function entryApyProv(
  { buys, unpriced, ptBought, assetPaid }: PendlePosition["apy"]["entry"],
  t: PendleMarketTokens,
): Provenance {
  return {
    kind: "derived",
    words: unpriced ? PENDLE_POSITION_NOTES.fixedApyShort : PENDLE_POSITION_NOTES.fixedApy,
    pclass: "indexed",
    summary: `Effective Fixed APY. Each PT buy this wallet paid for through a Pendle router, priced at the asset it paid and the time left to maturity, weighted by the PT it bought: ${buys} ${buys === 1 ? "buy" : "buys"}${unpriced ? `, ${unpriced} without a price` : ""}.`,
    rule: "each buy's (PT ÷ asset paid)^(year ÷ time to expiry) − 1, averaged with the PT bought as the weight",
    inputs: [
      { label: "PT bought", value: exact(ptBought, t.pt.decimals) ?? "not read", kind: "chain", pclass: "emitted" },
      {
        label: "asset paid",
        value: exact(assetPaid, assetDecimals(t)) ?? "not read",
        kind: "derived",
        pclass: "indexed",
        note: `in ${assetSymbol(t)}, over the buys with a price`,
      },
    ],
    verify: { kind: "rollup", text: "The buys are the Buy PT rows of the timeline below, each with its rate." },
  };
}

/** A reward or interest amount RouterStatic read for the wallet. */
export function rewardProv(
  symbol: string,
  side: "YT" | "LP",
  raw: string,
  decimals: number | null,
  block: number,
): Provenance {
  const fn =
    side === "YT" ? "getUserPYInfo(YT, wallet).unclaimedRewards" : "getUserMarketInfo(market, wallet).unclaimedRewards";
  return {
    kind: "chain",
    words: PENDLE_POSITION_NOTES.reward,
    pclass: "state",
    summary: `Unclaimed ${symbol}. The ${symbol} rewards this wallet's ${side} has accrued and not claimed, at block ${n(block)}.`,
    contract: ROUTER_STATIC,
    via: fn,
    source: { block },
    scaling:
      decimals == null ? undefined : { raw, from: "call", places: decimals, why: `${symbol} has ${decimals} decimals` },
    verify: callCheck(`RouterStatic ${fn}`, block),
  };
}

/** The wallet page's block: the level-1 head's figure. */
export function pageBlockProv(block: number): Provenance {
  return {
    kind: "chain",
    words: PENDLE_MARKET_NOTES.block,
    pclass: "state",
    summary: `Block — every figure on this page is read at block ${n(block)}, the newest block Rails had read when the page loaded.`,
    contract: ROUTER_STATIC,
    via: "RouterStatic reads · at this block",
    source: { block },
  };
}

/** The LP's share of the pool's PT and SY. */
export function lpSplitProv(block: number): Provenance {
  return {
    kind: "chain",
    words: PENDLE_POSITION_NOTES.lpSplit,
    pclass: "state",
    summary: `LP split. The pool's PT and SY in proportion to this wallet's LP, at block ${n(block)}.`,
    contract: ROUTER_STATIC,
    via: "getUserMarketInfo(market, wallet).ptBalance, .syBalance",
    source: { block },
    verify: callCheck("RouterStatic getUserMarketInfo(market, wallet)", block),
  };
}

/** The maturity: the market's expiry and isExpired() at the block. */
export function maturityProv(market: string, expiry: number, block: number): Provenance {
  return {
    kind: "chain",
    words: PENDLE_MARKET_NOTES.maturity,
    pclass: "state",
    summary: `Maturity. The market's expiry, unix ${expiry}, and whether it had passed at block ${n(block)}.`,
    contract: { name: "Pendle market", address: market },
    via: "expiry(), isExpired()",
    source: { block },
    verify: callCheck("the market's expiry() and isExpired()", block),
  };
}

/** A lifetime total over the wallet's router events in one market. */
export function flowProv(what: string, events: number, inAsset = false): Provenance {
  return {
    kind: "derived",
    words: inAsset ? PENDLE_POSITION_NOTES.flowInAsset : PENDLE_POSITION_NOTES.flow,
    pclass: "indexed",
    summary: `${what}. Summed over this wallet's ${printCount(events)} router ${events === 1 ? "event" : "events"} in the market, from the router logs Rails holds.`,
    verify: { kind: "rollup", text: "The sum of the legs on the timeline's rows for this market." },
  };
}

/** A move the router logs do not explain: the balance against the router net. */
export function boundaryProv(b: PendleBoundary, decimals: number | null): Provenance {
  const leg = LEG_NAME[b.leg];
  const block = b.block;
  return {
    kind: "derived",
    words: PENDLE_POSITION_NOTES.outsideRouters,
    pclass: "indexed",
    summary: `Moved outside the routers. The ${leg} balance at block ${n(block)} less what this wallet received and paid through Pendle's routers.`,
    formula: `${leg} balance − net through the routers`,
    inputs: [
      stateRow(`${leg} balance`, exact(b.balance, decimals)),
      {
        label: "net through the routers",
        value: exact(b.routerNet, decimals) ?? "not read",
        kind: "derived",
        pclass: "indexed",
        note: `${leg} received less ${leg} paid`,
      },
    ],
    verify: { kind: "rollup", text: "The balance on the position card less the router legs on the timeline." },
  };
}

/** One leg of a router event, a field of the router's log. */
export function legProv(
  row: Pick<PendleTimelineRow, "router" | "event" | "txHash" | "block">,
  tok: PendleToken,
  raw: string,
): Provenance {
  const r = ROUTER_NAME[row.router];
  const abs = raw.startsWith("-") ? raw.slice(1) : raw;
  return {
    kind: "chain",
    words: PENDLE_EVENT_NOTES.leg,
    pclass: "emitted",
    summary: `${symbolOf(tok)} moved. The amount of ${symbolOf(tok)} this ${row.event} log records for the wallet's side.`,
    contract: { name: r.name, address: r.address },
    via: `${row.event} log`,
    source: { block: row.block, txHash: row.txHash },
    scaling:
      tok.decimals == null
        ? undefined
        : { raw: abs, from: "log", places: tok.decimals, why: `${symbolOf(tok)} has ${tok.decimals} decimals` },
    verify: {
      kind: "etherscan",
      href: explorerUrl(PENDLE_CHAIN_ID, "tx-logs", row.txHash),
      text: "The transaction's logs on Etherscan",
    },
  };
}

/** An event's asset value: its SY side at SY.exchangeRate() at the event's block. */
export function eventAssetProv(row: PendleTimelineRow, t: PendleMarketTokens): Provenance {
  const asset = assetSymbol(t);
  return {
    kind: "derived",
    words: PENDLE_EVENT_NOTES.inAsset,
    pclass: "state",
    summary: `Value in ${asset}. The SY side of this event at the SY's exchange rate at block ${n(row.block)}.`,
    formula: `SY equivalent × ${RATE_WORD}`,
    inputs: [
      {
        label: "SY equivalent",
        value: exact(row.syEquivalent?.replace(/^-/, ""), t.sy.decimals) ?? "not read",
        kind: "chain",
        pclass: "emitted",
      },
      syRateRow(t, row.syToAsset, row.block),
    ],
    source: { block: row.block, txHash: row.txHash },
    verify: callCheck("SY.exchangeRate()", row.block),
  };
}

/** The trade's implied APY: Pendle's effectiveImpliedApy from the PT and the asset. */
export function tradeApyProv(row: PendleTimelineRow, t: PendleMarketTokens): Provenance {
  const pt = row.legs.find((l) => l.leg === "pt")?.amount;
  return {
    kind: "derived",
    words: PENDLE_EVENT_NOTES.tradeApy,
    pclass: "emitted",
    summary:
      "Effective Fixed APY of the trade. The PT per asset of this trade, raised to a year over the time left to maturity, less one.",
    formula: "(PT ÷ asset)^(year ÷ time to expiry) − 1",
    inputs: [
      {
        label: "PT",
        value: exact(pt?.replace(/^-/, ""), t.pt.decimals) ?? "not read",
        kind: "chain",
        pclass: "emitted",
      },
      {
        label: "asset",
        value: exact(row.asset?.replace(/^-/, ""), assetDecimals(t)) ?? "not read",
        kind: "derived",
        note: `in ${assetSymbol(t)}`,
      },
      { label: "year", value: "31,536,000 seconds", kind: "derived" },
      {
        label: "time to expiry",
        value: `${n(t.expiry - row.timestamp)} seconds`,
        kind: "derived",
        note: "the market's expiry less this event's time",
      },
    ],
    source: { block: row.block, txHash: row.txHash },
    verify: {
      kind: "recompute",
      text: "To check: divide the PT by the asset value on this card and raise it to a year over the days left.",
    },
  };
}

/** The Rails label for the protocol behind the yield token. */
export function underlyingProv(label: string, yieldToken: PendleToken): Provenance {
  return {
    kind: "offchain",
    words: PENDLE_MARKET_NOTES.underlying,
    pclass: "offchain",
    summary: `Underlying protocol. ${label} is Rails' label for the issuer of ${symbolOf(yieldToken)}, the token this market's SY wraps (SY.yieldToken()); the chain does not name the protocol.`,
    verify: { kind: "none", text: "A Rails label: nothing on chain to check it against." },
  };
}

/** The market's pool in the asset: its SY plus its PT at the PT mark. */
export function tvlProv(
  t: PendleMarketTokens,
  block: number,
  r: { tvlSy: string | null; syToAsset: string | null },
): Provenance {
  const market = t.market.address;
  return {
    kind: "derived",
    words: PENDLE_MARKET_NOTES.liquidity,
    pclass: "state",
    summary: `Liquidity. The market's SY plus its PT at the PT's rate in SY, then in the asset at the SY's exchange rate, at block ${n(block)}.`,
    formula: `pool in SY × ${RATE_WORD}`,
    inputs: [
      {
        ...stateRow("pool in SY", exact(r.tvlSy, t.sy.decimals), "totalSy + totalPt × the PT's rate in SY"),
        kind: "derived",
      },
      syRateRow(t, r.syToAsset, block),
    ],
    contract: { name: "Pendle market", address: market },
    source: { block },
    verify: callCheck("the market's readState(router) and the SY's exchangeRate()", block),
  };
}

/** A figure of the market's state at the block: readState's totals, or the LP supply. */
export function poolStateProv(
  what: "PT in the pool" | "SY in the pool" | "LP supply",
  market: string,
  block: number,
): Provenance {
  const fn =
    what === "LP supply" ? "totalSupply()" : `readState(router).${what === "PT in the pool" ? "totalPt" : "totalSy"}`;
  return {
    kind: "chain",
    words: what === "LP supply" ? PENDLE_MARKET_NOTES.lpSupply : PENDLE_MARKET_NOTES.inPool,
    pclass: "state",
    summary: `${what}. The market's ${fn} at block ${n(block)}.`,
    contract: { name: "Pendle market", address: market },
    via: fn,
    source: { block },
    verify: callCheck(`the market's ${fn}`, block),
  };
}

/** A market token: which contract read names it. */
export function marketTokenProv(
  role: "Yield-bearing token" | "SY" | "PT" | "YT" | "LP" | "Reward",
  tok: PendleToken,
  market: string,
): Provenance {
  const via =
    role === "Yield-bearing token"
      ? "SY.yieldToken()"
      : role === "Reward"
        ? "market.getRewardTokens()"
        : role === "LP"
          ? "the market contract"
          : `market.readTokens() → ${role}`;
  return {
    kind: "chain",
    words: PENDLE_MARKET_NOTES.token,
    pclass: "state",
    summary: `${role}. ${symbolOf(tok)}, contract ${tok.address}, named by ${via}.`,
    contract: { name: "Pendle market", address: market },
    via,
    verify: {
      kind: "etherscan",
      href: explorerUrl(PENDLE_CHAIN_ID, "address", tok.address),
      text: "The contract on Etherscan",
    },
  };
}

/** A count over the roster: every market the router record names, or those
 *  before or past their maturity at the block. */
export function rosterCountProv(which: "all" | "active" | "matured", count: number, block: number): Provenance {
  const what =
    which === "all"
      ? `Markets. The ${n(count)} markets Pendle's routers have named through block ${n(block)}, from the router logs Rails holds.`
      : which === "active"
        ? `Active markets. The ${n(count)} markets whose isExpired() read false at block ${n(block)}.`
        : `Matured markets. The ${n(count)} markets whose isExpired() read true at block ${n(block)}, or did not answer.`;
  return {
    kind: "derived",
    words: which === "all" ? PENDLE_MARKET_NOTES.listed : PENDLE_MARKET_NOTES[which],
    pclass: which === "all" ? "indexed" : "state",
    summary: what,
    source: { block },
    verify: { kind: "rollup", text: "The rows of the table, with the Maturity filter set to every market." },
  };
}

/** A token's price in the asset: its mark in SY times the SY's exchange rate. */
export function priceProv(
  leg: "PT" | "YT" | "LP",
  marks: LegMarks,
  t: PendleMarketTokens,
  block: number,
  expired: boolean,
): Provenance {
  const { source, twapSeconds } = marks;
  const asset = assetSymbol(t);
  if (expired && leg !== "LP")
    return {
      kind: "derived",
      pclass: "state",
      summary:
        leg === "PT"
          ? `PT price. The market has matured; Rails prices each PT at one ${asset}, the most it redeems for by Pendle's docs.`
          : "YT price. The market has matured, so YT is worth nothing.",
      words: leg === "PT" ? PENDLE_MARKET_NOTES.priceMaturedPt : PENDLE_MARKET_NOTES.priceMaturedYt,
      formula: leg === "PT" ? "1" : "0",
      source: { block },
      verify: callCheck("market.isExpired()", block),
    };
  const mark = markProv(leg, source, twapSeconds, block);
  return {
    kind: "derived",
    words: source === "oracle-twap" ? PENDLE_MARKET_NOTES.priceAverage : PENDLE_MARKET_NOTES.price,
    pclass: source === "oracle-twap" ? "oracle" : "state",
    summary: `${leg} price. What one ${leg} is worth in ${asset}: its mark in SY ${source === "oracle-twap" ? `(Pendle's oracle, a ${twapSeconds / 60}-minute average)` : "(RouterStatic's spot rate)"}, times the SY's exchange rate, at block ${n(block)}.`,
    formula: `${leg} mark × ${RATE_WORD}`,
    inputs: [markRow(leg, t, marks, block), syRateRow(t, marks.syToAsset, block)],
    contract: mark.contract,
    source: { block },
    verify: callCheck(`${mark.contract?.name ?? "the oracle"} ${mark.via} and the SY's exchangeRate()`, block),
  };
}

/** The SY's exchange rate: what one SY is worth in the asset. */
export function syRateProv(sy: PendleToken, block: number, asset: string): Provenance {
  return {
    kind: "chain",
    words: PENDLE_MARKET_NOTES.syRate,
    pclass: "state",
    summary: `SY exchange rate. What one ${symbolOf(sy)} is worth in ${asset}: the SY's exchangeRate() at block ${n(block)}.`,
    contract: { name: symbolOf(sy), address: sy.address },
    via: "exchangeRate()",
    source: { block },
    verify: callCheck(`${symbolOf(sy)} exchangeRate()`, block),
  };
}

/** The count of a market's router events. */
export function marketEventsProv(events: number): Provenance {
  return {
    kind: "derived",
    words: PENDLE_MARKET_NOTES.events,
    pclass: "indexed",
    summary: `Router events. The ${n(events)} ${events === 1 ? "event" : "events"} Pendle's routers have logged on this market, from the router logs Rails holds.`,
    verify: { kind: "rollup", text: "The rows below, read 50 at a time." },
  };
}
