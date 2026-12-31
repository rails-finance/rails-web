// The receipts of a Uniswap position page (rails-ops ui-jobs 556; the figures
// are lib/uniswap/position.ts, the words lib/uniswap/words.ts): each card
// figure and each readout line traces to the contract reads behind it, with
// the blocks they were read at. The surface names no function or block
// (decision 0059 point 1); this module is where they live.

import { UNI_EVENT_NOTES, UNI_POSITION_NOTES, uniTotalNote } from "@/lib/uniswap/receipt-notes";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { uniDeployment, type UniDeployment } from "@/lib/uniswap/deployments";
import type { PoolPosition } from "@/lib/uniswap/position";
import { dayGridPhrase, type UniPositionRead, type UniToken } from "@/lib/uniswap/types";
import type { UniEvent, uniTotals } from "@/lib/uniswap/position-events";
import type { V4EventRow } from "@/lib/uniswap/v4-history";
import { TERMS, V4_HISTORY, hookRemoves, shown, type RowKey } from "@/lib/uniswap/words";
import { numberText } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

/** The contracts a deployment's receipts name (lib/uniswap/deployments.ts). */
function uniContracts(d: UniDeployment) {
  return { v3Npm: d.v3Npm, v4PositionManager: d.v4PositionManager ?? "", v4StateView: d.v4StateView ?? "" };
}

const n = (v: number) => v.toLocaleString("en-US");
const date = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const at = (b: { block: number; time: number }) => `block ${n(b.block)} (${date(b.time)})`;
const fig = (x: number) => numberText(x, { maximumSignificantDigits: 8 });

/** The facts every receipt of a page shares. */
export interface UniReceiptContext {
  p: PoolPosition;
  r: UniPositionRead;
}

const dep = (c: UniReceiptContext) => uniDeployment(c.p.protocol, c.p.chainId);
const contracts = (c: UniReceiptContext) => uniContracts(dep(c));

function positionContract(c: UniReceiptContext) {
  return c.p.version === "v3"
    ? { name: "NonfungiblePositionManager", address: contracts(c).v3Npm }
    : { name: "PositionManager", address: contracts(c).v4PositionManager };
}
function poolContract(c: UniReceiptContext) {
  return c.p.version === "v3"
    ? { name: `${dep(c).protocolName} V3 pool ${c.p.base.symbol}/${c.p.quote.symbol}`, address: c.p.pool }
    : { name: "StateView", address: contracts(c).v4StateView };
}
function farmContract(c: UniReceiptContext) {
  return { name: "MasterChefV3", address: dep(c).masterChef ?? "" };
}
const positionCall = (c: UniReceiptContext) =>
  c.p.version === "v3" ? `positions(${c.p.id})` : `getPoolAndPositionInfo(${c.p.id})`;
/** After the ticks' label on a burned position: they were read at the block before its burn, as the call answers
 *  zero from then on. */
const ticksAt = (c: UniReceiptContext) => (c.r.burned ? ` · block ${n(c.r.burned.block - 1)}` : "");
/** Why a burned position holds nothing: known from the burn, so no block after it was read for the position.
 *  V3's contract refuses a burn while anything is left; V4's burn pays out what is. */
const emptiedBy = (c: UniReceiptContext) =>
  c.p.version === "v3"
    ? "the NonfungiblePositionManager burns an NFT only once its position has no liquidity and no tokens owed"
    : "the PositionManager's burn takes out all of the position's liquidity and pays its fees with it";
const slot0 = (c: UniReceiptContext) => (c.p.version === "v3" ? "slot0()" : `getSlot0(${c.p.pool.slice(0, 10)}…)`);
const insideCall = (c: UniReceiptContext) =>
  c.p.version === "v3"
    ? "feeGrowthGlobal0/1X128 and ticks(lower/upper).feeGrowthOutside, worked as the pool works them"
    : "getFeeGrowthInside(poolId, tickLower, tickUpper)";
const via = (c: UniReceiptContext, blocks: string) => `rails-server · eth_call @ ${blocks}`;
const both = (c: UniReceiptContext) => `${at(c.r.head)} and ${at(c.r.then)}`;

/** Where a position's events were read: Rails's index of the chain through its checkpoint
 *  (rails-server `base-archive-uniswap.ts`; Base's V4 from ui-jobs 1011), or the chain's logs by
 *  token id. */
const historyThrough = (c: UniReceiptContext) =>
  c.r.source === "sieve" && c.r.checkpoint ? Math.min(c.r.checkpoint.block, c.r.head.block) : null;
const historyVia = (c: UniReceiptContext) => {
  const through = historyThrough(c);
  return through !== null
    ? `rails-server · Rails's index of ${dep(c).chainName} (Sieve), through block ${n(through)}`
    : "rails-server · getLogs by token id";
};
const historyWhere = (c: UniReceiptContext) =>
  c.r.source === "sieve" ? `in Rails's index of ${dep(c).chainName}` : "on the NonfungiblePositionManager";

const chain = (label: string, value: string): ProvInput => ({ label, value, kind: "chain", pclass: "state" });
const derived = (label: string, value: string): ProvInput => ({ label, value, kind: "derived" });

/** The pool price's two decimals, token0's and token1's: rails-server reads
 *  each token's decimals(); the native coin's are fixed. Shared with
 *  Slipstream's price receipt (lib/aerodrome/provenance.ts). */
export function priceDecimalsInputs(token0: UniToken, token1: UniToken): ProvInput[] {
  return ([token0, token1] as const).map((t, i) => {
    const label = `decimals${i} · ${t.symbol}`;
    return /^0x0{40}$/i.test(t.address)
      ? derived(`${label}, the native coin`, String(t.decimals))
      : chain(`${label} decimals()`, String(t.decimals));
  });
}

/** The card's figures. */
export function cardProv(
  key: "price" | "holds" | "worth" | "uncollected" | "opened" | "burned" | "range" | "cake",
  c: UniReceiptContext,
): Provenance {
  const { p, r } = c;
  const head = { block: r.head.block };
  const Q = p.quote.symbol;
  switch (key) {
    case "price":
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.price,
        pclass: "state",
        source: head,
        summary: `Pool price — the pool's square-root price at ${at(r.head)}, squared and scaled by the tokens' decimals: ${fig(p.price)} ${Q} per ${p.base.symbol}.`,
        contract: poolContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        formula: "(sqrtPriceX96 ÷ 2^96)² × 10^(decimals0 − decimals1)",
        inputs: [chain(`${slot0(c)} · sqrtPriceX96`, r.now.sqrtPriceX96), ...priceDecimalsInputs(r.token0, r.token1)],
      };
    case "holds":
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.holds,
        pclass: "state",
        source: head,
        summary: `Tokens — the two amounts the position's liquidity ${r.liquidity} holds between ticks ${r.tickLower} and ${r.tickUpper} at the pool's square-root price at ${at(r.head)}.`,
        contract: positionContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        formula: "Uniswap's amounts for liquidity L over [√Pa, √Pb] at √P",
        inputs: [
          chain(`${positionCall(c)} · liquidity`, r.liquidity),
          chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
          chain(`${slot0(c)} · sqrtPriceX96`, r.now.sqrtPriceX96),
          derived(p.base.symbol, fig(p.holds.base)),
          derived(Q, fig(p.holds.quote)),
        ],
      };
    case "worth":
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.worth,
        pclass: "state",
        source: head,
        summary: `Value — the position's two amounts valued in ${Q} at the pool's price at ${at(r.head)}: ${fig(p.valueNow)} ${Q}.`,
        contract: poolContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        formula: "base amount × price + quote amount",
        inputs: [
          derived(`price, ${Q} per ${p.base.symbol}`, fig(p.price)),
          derived(p.base.symbol, fig(p.holds.base)),
          derived(Q, fig(p.holds.quote)),
        ],
      };
    case "uncollected":
      return {
        kind: "derived",
        words: p.version === "v4" ? UNI_POSITION_NOTES.uncollectedV4 : UNI_POSITION_NOTES.uncollected,
        pclass: "state",
        source: head,
        summary: `${TERMS[p.protocol].uncollected} — the fees owed on record plus the liquidity times the growth of fees inside the range since the position last settled, at ${at(r.head)}, valued in ${Q} at the pool's price.`,
        contract: positionContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        formula: "tokensOwed + L × (feeGrowthInside − feeGrowthInsideLast) ÷ 2^128, per token",
        inputs: [
          chain("tokensOwed0, tokensOwed1", `${r.now.tokensOwed0}, ${r.now.tokensOwed1}`),
          chain(
            `feeGrowthInside0/1X128 · ${insideCall(c)}`,
            `${r.now.feeGrowthInside0X128}, ${r.now.feeGrowthInside1X128}`,
          ),
          chain(
            "feeGrowthInside0/1LastX128",
            `${r.now.positionFeeGrowthInside0LastX128}, ${r.now.positionFeeGrowthInside1LastX128}`,
          ),
          derived(p.base.symbol, fig(p.uncollectedAmounts.base)),
          derived(Q, fig(p.uncollectedAmounts.quote)),
        ],
      };
    case "opened":
      return {
        kind: "chain",
        words: UNI_POSITION_NOTES.opened,
        pclass: "emitted",
        source: { block: r.opened?.block ?? r.head.block },
        summary:
          p.version === "v3"
            ? `Minted — the position's first IncreaseLiquidity log ${historyWhere(c)}, filtered by token id ${p.id}, is at ${r.opened ? at(r.opened) : "no block"}.`
            : `Minted — the PositionManager's Transfer log from the zero address for token id ${p.id}, its mint${r.source === "sieve" ? ` ${historyWhere(c)}` : ""}, is at ${r.opened ? at(r.opened) : "no block"}.`,
        contract: positionContract(c),
        via: historyVia(c),
      };
    case "burned":
      return {
        kind: "chain",
        words: UNI_POSITION_NOTES.burned,
        pclass: "emitted",
        source: { block: r.burned?.block ?? r.head.block },
        summary: `Burned — the PositionManager's Transfer log to the zero address for token id ${p.id} ${historyWhere(c)} is at ${r.burned ? at(r.burned) : "no block"}, sent from ${r.owner}, the wallet that held it last.`,
        contract: positionContract(c),
        via: historyVia(c),
      };
    case "cake": {
      const st = p.staked;
      return {
        kind: "chain",
        words: st ? UNI_POSITION_NOTES.cake : UNI_POSITION_NOTES.notStaked,
        pclass: "state",
        source: head,
        summary: st
          ? `Pending CAKE — MasterChefV3's pendingCake(${p.id}) at ${at(r.head)}, ${r.staked?.pendingCake ?? "0"} in CAKE's ${st.cake.decimals} decimals: ${fig(st.pendingCake)} ${st.cake.symbol}. The farm holds the position for its staker ${st.user}.`
          : `Not staked — ownerOf(${p.id}) on the NonfungiblePositionManager at ${at(r.head)} is ${r.owner}, not MasterChefV3, so the farm pays it no CAKE.`,
        contract: st ? farmContract(c) : positionContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        inputs: st
          ? [
              chain(`pendingCake(${p.id})`, r.staked?.pendingCake ?? "0"),
              chain(`userPositionInfos(${p.id}) · user`, st.user),
              chain(`ownerOf(${p.id})`, r.owner),
            ]
          : [chain(`ownerOf(${p.id})`, r.owner), chain("MasterChefV3", farmContract(c).address)],
      };
    }
    case "range":
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.range,
        pclass: "state",
        source: head,
        summary: `Range — the position's ticks ${r.tickLower} to ${r.tickUpper} from ${positionCall(c)}${r.burned ? ` at block ${n(r.burned.block - 1)}, the one before its NFT was burned` : ""}, and the pool's tick ${r.now.tick} at ${at(r.head)}; a tick's price is 1.0001^tick, scaled by the tokens' decimals.`,
        contract: positionContract(c),
        via: via(c, r.burned ? `blocks ${n(r.burned.block - 1)} and ${n(r.head.block)}` : `block ${n(r.head.block)}`),
        rule: "in range when tickLower ≤ tick < tickUpper",
        inputs: [
          chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
          chain(`${slot0(c)} · tick`, String(r.now.tick)),
          derived(
            "low, high",
            `${p.range.open === "low" ? "no bound" : fig(p.range.low)}, ${p.range.open === "high" ? "no bound" : fig(p.range.high)}`,
          ),
        ],
      };
  }
}

/** A receipt under another figure's words. */
const saying = (info: Provenance | null, words: ReceiptNote): Provenance | null => info && { ...info, words };

/** Impermanent loss with the window's fees added back. */
function withFeesProv(c: UniReceiptContext): Provenance | null {
  const loss = partProv("against", "yours", c);
  if (!loss || c.p.fees30d === null) return null;
  return {
    ...loss,
    words: UNI_POSITION_NOTES.lossWithFees,
    summary: `With fees — what the position is worth now and its 30-day fees, against the tokens the same liquidity held at ${at(c.r.then)}, all valued at the pool's price at ${at(c.r.head)}.`,
    formula: "(worth now + fees) ÷ held then − 1",
    inputs: [...(loss.inputs ?? []), derived(`fees, 30 days, ${c.p.quote.symbol}`, fig(c.p.fees30d))],
  };
}

/** A readout row's receipt; null where the row states no read. */
export function lineProv(key: RowKey, c: UniReceiptContext): Provenance | null {
  switch (key) {
    case "token:0":
    case "token:1":
      return holdsProv(c);
    case "days":
      return saying(partProv("range", "yours", c), UNI_POSITION_NOTES.days);
    case "earned":
      return c.p.fees30d === null ? null : partProv("fees", "yours", c);
    case "against":
      return partProv("against", "yours", c);
    case "withEarned":
      return withFeesProv(c);
    case "deposits":
      return partProv("against", "pool", c);
    case "share":
      return partProv("size", "yours", c);
    case "withdrawals":
      return partProv("withdrawals", "yours", c);
    case "subscriber":
      return partProv("withdrawals", "pool", c);
    case "minted":
      return c.p.opened ? cardProv("opened", c) : null;
    case "burned":
      return c.p.burned ? cardProv("burned", c) : null;
    case "price":
    case "move":
      if (!c.r.past) return cardProv("price", c);
      return key === "price"
        ? saying(partProv("range", "pool", c), UNI_POSITION_NOTES.priceBoth)
        : partProv("range", "pool", c);
    case "balance:0":
    case "balance:1":
    case "balances":
      return partProv("size", "pool", c);
    case "fullRange":
      return partProv("fees", "pool", c);
    case "lpFee":
      return saying(partProv("steward", "pool", c), UNI_POSITION_NOTES.poolFee);
    case "protocolFee":
      return partProv("steward", "pool", c);
    default:
      return null;
  }
}

/** The position's two amounts now and at the past block, each its liquidity at that block's price. */
function holdsProv(c: UniReceiptContext): Provenance {
  const { p, r } = c;
  const now = cardProv("holds", c);
  const past = r.past;
  if (!past || past.positionLiquidity === null || !p.holdsThen) return now;
  if (r.burned)
    return {
      ...now,
      words: UNI_POSITION_NOTES.holdsBurned,
      source: { block: r.then.block },
      summary: `Tokens — the two amounts the position's liquidity ${past.positionLiquidity} held between ticks ${r.tickLower} and ${r.tickUpper} at the pool's square-root price at ${at(r.then)}, and 0 of each since its NFT was burned at ${at(r.burned)}: ${emptiedBy(c)}.`,
      via: `${via(c, `block ${n(r.then.block)}`)}; the burn from ${historyVia(c)}`,
      inputs: [
        chain(`${positionCall(c)} · liquidity · ${at(r.then)}`, past.positionLiquidity),
        chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
        chain(`sqrtPriceX96 · ${at(r.then)}`, past.sqrtPriceX96),
        derived(`${p.base.symbol} then`, fig(p.holdsThen.base)),
        derived(`${p.quote.symbol} then`, fig(p.holdsThen.quote)),
      ],
    };
  return {
    ...now,
    words: UNI_POSITION_NOTES.holdsBoth,
    summary: `Tokens — the two amounts the position's liquidity holds between ticks ${r.tickLower} and ${r.tickUpper}: ${r.liquidity} at the pool's square-root price at ${at(r.head)}, and ${past.positionLiquidity} at the square-root price at ${at(r.then)}.`,
    via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
    inputs: [
      ...(now.inputs ?? []),
      chain(`${positionCall(c)} · liquidity · ${at(r.then)}`, past.positionLiquidity),
      chain(`sqrtPriceX96 · ${at(r.then)}`, past.sqrtPriceX96),
      derived(`${p.base.symbol} then`, fig(p.holdsThen.base)),
      derived(`${p.quote.symbol} then`, fig(p.holdsThen.quote)),
    ],
  };
}

/** One part of the readout's facts; null where it states no read. */
function partProv(key: string, part: "yours" | "pool", c: UniReceiptContext): Provenance | null {
  const { p, r } = c;
  const head = { block: r.head.block };
  const Q = p.quote.symbol;
  const past = r.past;
  switch (`${key}:${part}`) {
    case "range:yours": {
      // As the line: no daily count for a position younger than the window with no opening day.
      const d = p.openedInWindow && !p.opened ? null : p.daysInRange;
      return {
        ...cardProv("range", c),
        summary: `Range — the position's ticks ${r.tickLower} to ${r.tickUpper}${r.burned ? ` read at block ${n(r.burned.block - 1)}, the one before its NFT was burned,` : ""} against the pool's tick ${r.now.tick} at ${at(r.head)}${d ? `; the pool's tick was inside the range at ${d.inRange} of ${d.read} daily reads from block ${n(d.from)} to block ${n(d.to)}, ${dayGridPhrase(r.chainId)}, kept in rails-server's at-block store` : ""}.`,
        inputs: [
          ...(cardProv("range", c).inputs ?? []),
          ...(d ? [derived("daily reads in range", `${d.inRange} of ${d.read}`)] : []),
        ],
      };
    }
    case "range:pool": {
      if (!past) return null;
      // The price the way round the row states it.
      const s = shown(p);
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.priceMove,
        pclass: "state",
        source: head,
        summary: `Price change — the pool's square-root price at ${at(r.then)} and at ${at(r.head)}, squared and scaled by the tokens' decimals.`,
        contract: poolContract(c),
        via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
        formula: "price now ÷ price then − 1",
        inputs: [
          chain(`sqrtPriceX96 · ${at(r.then)}`, past.sqrtPriceX96),
          chain(`sqrtPriceX96 · ${at(r.head)}`, r.now.sqrtPriceX96),
          derived(`price then, ${s.unit}`, s.then === null ? "not read" : fig(s.then)),
          derived(`price now, ${s.unit}`, fig(s.price)),
        ],
      };
    }
    case "fees:yours": {
      if (p.fees30d === null) return p.uncollected > 0 ? cardProv("uncollected", c) : null;
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.fees,
        pclass: "state",
        source: head,
        summary: `Swap fees — the position's liquidity ${r.liquidity}, the same at both blocks, times the growth of fees inside its range between ${both(c)}, valued in ${Q} at the pool's price now.`,
        contract: poolContract(c),
        via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
        formula: "L × (feeGrowthInside now − feeGrowthInside then) ÷ 2^128, per token",
        inputs: [
          chain(`${insideCall(c)} · ${at(r.head)}`, `${r.now.feeGrowthInside0X128}, ${r.now.feeGrowthInside1X128}`),
          chain(
            `${insideCall(c)} · ${at(r.then)}`,
            past ? `${past.feeGrowthInside0X128}, ${past.feeGrowthInside1X128}` : "–",
          ),
          derived(p.base.symbol, fig(p.fees30dAmounts?.base ?? 0)),
          derived(Q, fig(p.fees30dAmounts?.quote ?? 0)),
          derived(`fees, ${Q}`, fig(p.fees30d)),
        ],
      };
    }
    case "fees:pool":
      if (!past || p.pool30d.fullRangeFees === null) return null;
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.fullRange,
        pclass: "state",
        source: head,
        summary: `Full range fees — the growth of the pool's global fee counters between ${both(c)}, as a share of a full-range position's value at the price now. A donation to the pool raises these counters as a fee does.`,
        contract: poolContract(c),
        via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
        rule: "(Δg0 × P + Δg1) ÷ (2 × √P), with g in units of 2^128",
        inputs: [
          chain(
            `feeGrowthGlobal0/1X128 · ${at(r.head)}`,
            `${r.now.feeGrowthGlobal0X128}, ${r.now.feeGrowthGlobal1X128}`,
          ),
          chain(`feeGrowthGlobal0/1X128 · ${at(r.then)}`, `${past.feeGrowthGlobal0X128}, ${past.feeGrowthGlobal1X128}`),
          derived("share of value", `${(p.pool30d.fullRangeFees * 100).toFixed(4)}%`),
        ],
      };
    case "against:yours":
      if (p.againstHolding === null || p.holdThen === null) return null;
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.loss,
        pclass: "state",
        source: head,
        summary: `Impermanent loss — how much less the position is worth now than the tokens the same liquidity held at ${at(r.then)}, valued at the pool's price at ${at(r.head)}.`,
        contract: poolContract(c),
        via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
        formula: "1 − worth now ÷ held then",
        inputs: [
          chain(`sqrtPriceX96 · ${at(r.then)}`, past?.sqrtPriceX96 ?? "–"),
          derived(`held then, ${Q}, at the price now`, fig(p.holdThen)),
          derived(`worth now, ${Q}`, fig(p.valueNow)),
        ],
      };
    case "against:pool": {
      const sd = p.sinceDeposit;
      if (!sd) return null;
      const through = historyThrough(c);
      if (p.v4History?.kind === "read") return v4AgainstProv(c, sd, p.v4History.events.length);
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.deposits,
        pclass: "emitted",
        source: head,
        summary: `Against deposits — ${printCount(sd.events.increase)} IncreaseLiquidity, ${printCount(sd.events.decrease)} DecreaseLiquidity and ${printCount(sd.events.collect)} Collect logs ${historyWhere(c)} for token id ${p.id}, up to ${through !== null ? `block ${n(through)}` : at(r.head)}. What was put in is valued at the pool's price now; Collect pays out withdrawn tokens and fees together.`,
        contract: positionContract(c),
        via: historyVia(c),
        formula: "all of it now ÷ if held − 1",
        inputs: [
          derived(`put in, ${p.base.symbol} and ${Q}`, `${fig(sd.deposited.base)}, ${fig(sd.deposited.quote)}`),
          derived(`collected, ${p.base.symbol} and ${Q}`, `${fig(sd.collected.base)}, ${fig(sd.collected.quote)}`),
          { ...derived(`if held, ${Q}`, fig(sd.holdValue)), note: "what was put in, at the price now" },
          {
            ...derived(`all of it now, ${Q}`, fig(sd.nowWithEverything)),
            note: `the position ${fig(p.valueNow)}, its fees not yet paid ${fig(p.uncollected)}, and what was paid out`,
          },
        ],
      };
    }
    case "size:yours":
      if (!p.inRange)
        return {
          kind: "derived",
          words: UNI_POSITION_NOTES.shareNone,
          pclass: "state",
          source: head,
          summary: `Active liquidity share — 0: the pool's price is outside the position's range at ${at(r.head)}, so none of its liquidity is in use.`,
          contract: poolContract(c),
          via: via(c, `block ${n(r.head.block)}`),
          inputs: [
            chain("sqrtPriceX96", r.now.sqrtPriceX96),
            chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
          ],
        };
      return {
        kind: "derived",
        words: UNI_POSITION_NOTES.share,
        pclass: "state",
        source: head,
        summary: `Active liquidity share — the position's liquidity over the pool's liquidity in range at ${at(r.head)}.`,
        contract: poolContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        formula: "L ÷ pool liquidity",
        inputs: [
          chain("position liquidity", r.liquidity),
          chain(p.version === "v3" ? "liquidity()" : "getLiquidity(poolId)", r.now.activeLiquidity),
        ],
      };
    case "size:pool": {
      const b = p.pool30d.balances;
      if (!b) return null;
      return {
        kind: "chain",
        words: UNI_POSITION_NOTES.balances,
        pclass: "state",
        source: head,
        summary: `Pool balances — each token's balanceOf the pool ${p.pool} at ${at(r.head)}${p.pool30d.balancesThen ? ` and at ${at(r.then)}` : ""}.`,
        contract: poolContract(c),
        via: via(c, `blocks ${n(r.then.block)} and ${n(r.head.block)}`),
        inputs: [
          chain(`balanceOf · ${at(r.head)}`, `${r.now.balance0}, ${r.now.balance1}`),
          ...(past?.balance0 != null ? [chain(`balanceOf · ${at(r.then)}`, `${past.balance0}, ${past.balance1}`)] : []),
        ],
      };
    }
    case "withdrawals:yours":
      return {
        kind: "derived",
        words: p.hooks
          ? hookRemoves(p)
            ? UNI_POSITION_NOTES.hook
            : UNI_POSITION_NOTES.hookOpen
          : p.staked
            ? UNI_POSITION_NOTES.staked
            : UNI_POSITION_NOTES.noHook,
        pclass: "state",
        source: head,
        summary: p.hooks
          ? `Hook permissions — the pool's hook ${p.hooks}, from the PoolKey, carries its permissions in the low 14 bits of its address (v4-core Hooks.sol): ${p.hookPermissions.join(", ") || "none"}.`
          : p.version === "v3"
            ? `No hook — a ${dep(c).protocolName} V3 pool has no hook and no pause; its burn and collect take no permission.${p.staked ? ` ownerOf(${p.id}) is MasterChefV3, whose decreaseLiquidity, collect and withdraw answer only the staker it records, ${p.staked.user}.` : ""}`
            : "No hook — the pool's PoolKey.hooks is the zero address, so nothing runs on a withdrawal.",
        contract: positionContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        ...(p.hooks ? { inputs: [chain("PoolKey.hooks", p.hooks)] } : {}),
      };
    case "withdrawals:pool":
      if (!p.hasSubscriber) return null;
      return {
        kind: "chain",
        words: UNI_POSITION_NOTES.subscriber,
        pclass: "state",
        source: head,
        summary: `Subscriber — the low byte of the position's PositionInfo from the PositionManager marks a subscriber at ${at(r.head)}.`,
        contract: positionContract(c),
        via: via(c, `block ${n(r.head.block)}`),
      };
    case "steward:pool":
      return {
        kind: "chain",
        words: UNI_POSITION_NOTES.protocolFee,
        pclass: "state",
        source: head,
        summary:
          p.protocolCut.version === "pancake-v3"
            ? `Fee and protocol cut — the pool's fee tier is fixed at creation; slot0().feeProtocol at ${at(r.head)} is ${r.now.protocolFee}, two 16-bit shares of the swap fee in ten-thousandths, ${p.protocolCut.s0} for token0 and ${p.protocolCut.s1} for token1 (PancakeV3Pool: feeProtocol % 65536 and feeProtocol >> 16).`
            : p.version === "v3"
              ? `Fee and protocol cut — the pool's fee tier is fixed at creation; slot0().feeProtocol at ${at(r.head)} is ${r.now.protocolFee}, a denominator per token in its two 4-bit halves.`
              : `Fee and protocol fee — getSlot0 at ${at(r.head)} gives lpFee ${r.now.lpFee} and protocolFee ${r.now.protocolFee}, two 12-bit amounts in millionths, one per direction; the PoolKey fee is ${r.fee}${p.dynamicFee ? ", the flag that hands the fee to the hook" : ""}.`,
        contract: poolContract(c),
        via: via(c, `block ${n(r.head.block)}`),
        inputs: [
          chain(p.version === "v3" ? "feeProtocol" : "protocolFee", String(r.now.protocolFee)),
          chain(p.version === "v3" ? "fee" : "lpFee", String(p.version === "v3" ? r.fee : r.now.lpFee)),
        ],
      };
    default:
      return null;
  }
}

/** V4's Against deposits: the position's ModifyLiquidity events with their worked-out amounts. */
function v4AgainstProv(
  c: UniReceiptContext,
  sd: NonNullable<PoolPosition["sinceDeposit"]>,
  events: number,
): Provenance {
  const { p, r } = c;
  const Q = p.quote.symbol;
  const through = historyThrough(c);
  return {
    kind: "derived",
    words: sd.feesUnknown > 0 ? UNI_POSITION_NOTES.depositsShort : UNI_POSITION_NOTES.deposits,
    pclass: "emitted",
    source: { block: r.head.block },
    summary: `Against deposits — ${printCount(events)} ModifyLiquidity events of token id ${p.id} ${historyWhere(c)}, up to ${through !== null ? `block ${n(through)}` : at(r.head)}, each with its token amounts worked out from its liquidity change and the pool's price before it, and the fees it settled. What was put in is valued at the pool's price now; a withdrawal pays out its tokens and fees together.${sd.feesUnknown > 0 ? ` The fees of ${printCount(sd.feesUnknown)} of the events cannot be split from one reading at their block, so their payout is the principal alone and the total is short by those fees.` : ""}`,
    contract: positionContract(c),
    via: historyVia(c),
    formula: "all of it now ÷ if held − 1",
    inputs: [
      derived(`put in, ${p.base.symbol} and ${Q}`, `${fig(sd.deposited.base)}, ${fig(sd.deposited.quote)}`),
      derived(`paid out, ${p.base.symbol} and ${Q}`, `${fig(sd.collected.base)}, ${fig(sd.collected.quote)}`),
      { ...derived(`if held, ${Q}`, fig(sd.holdValue)), note: "what was put in, at the price now" },
      {
        ...derived(`all of it now, ${Q}`, fig(sd.nowWithEverything)),
        note: `the position ${fig(p.valueNow)}, its fees not yet paid ${fig(p.uncollected)}, and what was paid out`,
      },
      ...(sd.feesUnknown > 0 ? [derived("events with fees not known", String(sd.feesUnknown))] : []),
    ],
  };
}

/** Where a V4 event's price came from, in the receipt's words. */
function priceSource(e: V4EventRow): string {
  const pr = e.v4.price;
  if (pr.source === "slot0")
    return `getSlot0 at block ${n(pr.block)}, the start of block ${n(e.block)}, since no Swap or Initialize of the pool precedes the event in its block`;
  const log = pr.source === "swap" ? "the pool's Swap log" : "the pool's Initialize log";
  return `${log} at log index ${pr.logIndex ?? "–"} of tx ${pr.txHash ?? "–"} in the same block, the last to precede the event`;
}

/** The fees part of a V4 event's receipt. */
function feesSentence(e: V4EventRow, events: readonly V4EventRow[]): string {
  const v = e.v4;
  const b = e.blockFees;
  if (v.feesSplit === "unknown")
    return `The position's liquidity changed between its events in block ${n(e.block)}, and getPositionInfo gives one reading at the block, so this event's fees cannot be split and its payout is the principal alone.`;
  if (b && b.carries)
    return `getPositionInfo gives one reading for the position's ${printCount(b.events)} events in block ${n(e.block)}, so their fees stand here as one total, ${v.fees0}, ${v.fees1} raw. The chain floors each event's share, so the total is within ${printCount(b.events - 1)} raw units of what the ${printCount(b.events)} events collected, never under it.`;
  if (b) {
    const carrier = events.find((x) => x.n === b.carrier);
    return `Its fees are counted in the block's total on event ${b.carrier}${carrier ? `, log index ${carrier.v4.logIndex}` : ""}.`;
  }
  return `Its fees are the liquidity before it times the growth of fees inside the range since the last event, from getPositionInfo at block ${n(e.block)}: ${v.fees0}, ${v.fees1} raw.`;
}

/** What a V4 event's figure says, by the case its receipt is in. */
function v4Words(e: V4EventRow, part: "moved" | "fees"): ReceiptNote {
  if (part === "moved") return e.v4.hookDelta ? UNI_EVENT_NOTES.movedHook : UNI_EVENT_NOTES.movedV4;
  if (e.v4.feesSplit === "unknown") return UNI_EVENT_NOTES.feesUnknown;
  return e.blockFees ? UNI_EVENT_NOTES.feesBlock : UNI_EVENT_NOTES.feesV4;
}

/** Where an event's price came from, in words. */
const priceWords = (e: UniEvent): ReceiptNote =>
  e.price?.at === "near"
    ? UNI_EVENT_NOTES.priceNear
    : e.v4
      ? UNI_EVENT_NOTES.priceBefore
      : e.kind === "collect"
        ? UNI_EVENT_NOTES.priceInBlock
        : UNI_EVENT_NOTES.priceWorked;

/** A V4 event's receipt: the price used and where it came from, the amounts, the fees and the hook. */
export function v4EventProv(
  e: V4EventRow,
  events: readonly V4EventRow[],
  c: UniReceiptContext,
  part: "moved" | "fees" = "moved",
): Provenance {
  const { p, r } = c;
  const v = e.v4;
  const tok = (raw: string | null, t: UniToken) =>
    raw === null ? "–" : fig(Number(raw) / 10 ** t.decimals) + ` ${t.symbol}`;
  const change =
    e.kind === "collect"
      ? "changed no liquidity and paid out the fees"
      : `${e.kind === "increase" ? "added" : "removed"} liquidity ${e.liquidity} between ticks ${r.tickLower} and ${r.tickUpper}`;
  return {
    kind: "derived",
    words: v4Words(e, part),
    pclass: "emitted",
    source: { block: e.block, txHash: v.txHash },
    summary: `${V4_HISTORY.kind[e.kind]}, event ${e.n} — the position's ModifyLiquidity at block ${n(e.block)} (tx ${v.txHash}, log index ${v.logIndex}) ${change}. Its token amounts are worked out from that change, rounded as the PoolManager rounds them, at the pool's price before it: ${priceSource(e)}. ${feesSentence(e, events)}${v.hookDelta ? " The pool's hook can return a delta when liquidity changes, so what the wallet paid or received can differ from these amounts." : ""}`,
    contract: positionContract(c),
    via: `${historyVia(c)}; the pool's logs in block ${n(e.block)}${v.price.source === "slot0" ? ` and getSlot0 at block ${n(v.price.block)}` : ""}`,
    rule: "Uniswap's amounts for the liquidity change over [√Pa, √Pb] at √P, with the case chosen by the pool's tick",
    inputs: [
      chain(
        "ModifyLiquidity · liquidityDelta",
        e.kind === "collect" ? "0" : `${e.kind === "increase" ? "" : "−"}${e.liquidity}`,
      ),
      chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
      chain(`price · sqrtPriceX96 (${v.price.source})`, v.price.sqrtPriceX96),
      chain(`price · tick (${v.price.source})`, String(v.price.tick)),
      derived("amount0, amount1, raw", `${e.amount0}, ${e.amount1}`),
      derived(`${r.token0.symbol}, ${r.token1.symbol}`, `${tok(e.amount0, r.token0)}, ${tok(e.amount1, r.token1)}`),
      derived(`fees, ${v.feesSplit}`, v.fees0 === null ? "not known" : `${v.fees0}, ${v.fees1}`),
      ...(v.callerDelta0 !== null
        ? [derived("callerDelta0, callerDelta1, raw", `${v.callerDelta0}, ${v.callerDelta1}`)]
        : []),
    ],
  };
}

const V3_LOG = { increase: "IncreaseLiquidity", decrease: "DecreaseLiquidity", collect: "Collect" } as const;

/** A figure of one event on the position page: the tokens it moved, what it
 *  paid out, the fees in that, the pool's price there, or the position after. */
export function uniEventProv(
  part: "moved" | "paid" | "fees" | "price" | "after",
  e: UniEvent,
  events: readonly UniEvent[],
  c: UniReceiptContext,
): Provenance {
  const { p, r } = c;
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const source = { block: e.block, txHash: e.txHash };
  const pair = (label: string, a: { base: number; quote: number } | null): ProvInput[] =>
    a ? [derived(`${label}, ${B} and ${Q}`, `${fig(a.base)}, ${fig(a.quote)}`)] : [];
  const where = `at block ${n(e.block)} (tx ${e.txHash})`;
  if (part === "price") {
    const pr = e.price;
    const how =
      pr?.at === "near"
        ? `the nearest price the page read, at ${at(pr)}`
        : e.v4
          ? "the price before the event, on its receipt"
          : e.kind === "collect"
            ? "the price read in the event's block"
            : "worked out from the two amounts the event moved for its liquidity change";
    return {
      kind: "derived",
      words: priceWords(e),
      pclass: "state",
      source: { block: pr?.block ?? e.block },
      summary: `Pool price — ${Q} per ${B} for this event: ${how}.`,
      contract: poolContract(c),
      via: historyVia(c),
      formula: "(√P)² × 10^(decimals0 − decimals1), in the quote token",
      inputs: pr ? [derived("√P, raw", fig(pr.sqrt)), ...priceDecimalsInputs(r.token0, r.token1)] : [],
    };
  }
  if (part === "after")
    return {
      kind: "derived",
      words: e.price?.at === "near" ? UNI_EVENT_NOTES.afterNear : UNI_EVENT_NOTES.after,
      pclass: "emitted",
      source,
      summary: `After this event — the liquidity left once the position's events up to this one are added up, ${e.after.liquidity}, split between the two tokens at the event's price${e.price?.at === "near" ? `, the nearest the page read, at ${at(e.price)},` : ""}${e.after.worth == null ? "" : ` and valued in ${Q} at it`}.`,
      contract: positionContract(c),
      via: historyVia(c),
      formula: "Uniswap's amounts for liquidity L over [√Pa, √Pb] at √P; base amount × price + quote amount",
      inputs: [
        derived("liquidity after", e.after.liquidity),
        chain(`tickLower, tickUpper${ticksAt(c)}`, `${r.tickLower}, ${r.tickUpper}`),
        ...(e.price ? [derived(`price, ${Q} per ${B}`, fig(e.price.value))] : []),
        ...pair("held after", e.after.holds),
      ],
    };
  if (e.v4)
    return v4EventProv(
      e.v4,
      events.flatMap((x) => (x.v4 ? [x.v4] : [])),
      c,
      // What a V4 collection pays out is its fees alone.
      part === "moved" ? "moved" : "fees",
    );
  const log = V3_LOG[e.kind];
  if (part === "fees")
    return {
      kind: "derived",
      words: UNI_EVENT_NOTES.fees,
      pclass: "emitted",
      source,
      summary: `Fees collected — a Collect log pays out withdrawn tokens and fees together. What the position's DecreaseLiquidity logs had withdrawn and no Collect had paid yet is taken off this one ${where} first, and the rest is fees.`,
      contract: positionContract(c),
      via: historyVia(c),
      formula: "collected − withdrawn and not yet collected",
      inputs: [
        ...pair("collected", e.paid),
        ...pair(
          "withdrawn and not yet collected",
          e.paid && e.fees
            ? { base: Math.max(0, e.paid.base - e.fees.base), quote: Math.max(0, e.paid.quote - e.fees.quote) }
            : null,
        ),
        ...pair("fees", e.fees),
      ],
    };
  return {
    kind: "chain",
    words: part === "paid" ? UNI_EVENT_NOTES.paid : UNI_EVENT_NOTES.moved,
    pclass: "emitted",
    source,
    summary: `${log} — the two amounts on the position's ${log} log for token id ${p.id} ${where}.`,
    contract: positionContract(c),
    via: historyVia(c),
    inputs: [
      ...(e.liquidity ? [chain("liquidity", e.liquidity)] : []),
      ...pair("amounts", part === "paid" ? e.paid : e.moved),
    ],
  };
}

/** A total over the position's events, each at its price. */
export function uniTotalProv(
  label: string,
  t: ReturnType<typeof uniTotals>["added"],
  events: number,
  c: UniReceiptContext,
): Provenance {
  const [B, Q] = [c.p.base.symbol, c.p.quote.symbol];
  return {
    kind: "derived",
    words: uniTotalNote({ priced: t.value != null, near: t.near, short: t.feesUnknown > 0, tail: c.r.tail != null }),
    pclass: "emitted",
    source: { block: c.r.tail ? c.r.tail.from - 1 : c.r.head.block },
    summary: `${label} — the tokens the position's ${n(events)} events moved${c.r.tail ? `, through block ${n(c.r.tail.from - 1)}; the ones after it were not read` : ""}${t.value == null ? ". An event has no price, so the two tokens are not valued together" : `, ${B} valued in ${Q} at the pool's price at each event${t.near ? ", or the nearest one read" : ""}`}.${t.feesUnknown > 0 ? ` The fees of ${printCount(t.feesUnknown)} of the events cannot be split from one reading at their block, so the total is short by them.` : ""}`,
    contract: positionContract(c),
    via: historyVia(c),
    rule:
      t.value == null
        ? "each token's amounts, summed over the events"
        : "base amount × price at the event + quote amount, summed over the events",
    inputs: [
      derived(`${B} and ${Q}`, `${fig(t.amounts.base)}, ${fig(t.amounts.quote)}`),
      ...(t.value == null ? [] : [derived(label, `${fig(t.value)} ${Q}`)]),
      ...(t.feesUnknown > 0 ? [derived("events with fees not known", String(t.feesUnknown))] : []),
    ],
  };
}

/** What the section's read stamp lists as read. */
export function readContracts(c: UniReceiptContext) {
  const k = contracts(c);
  // A burned position's range was read at the block before its burn; the head has nothing under its number.
  const before = c.r.burned ? ` at block ${n(c.r.burned.block - 1)}` : "";
  return c.p.version === "v3"
    ? [
        { name: "NonfungiblePositionManager", address: k.v3Npm, reads: `positions(id)${before}, ownerOf(id)` },
        {
          name: `${dep(c).protocolName} V3 pool ${c.p.base.symbol}/${c.p.quote.symbol}`,
          address: c.p.pool,
          reads: "slot0(), liquidity(), feeGrowthGlobal0/1X128(), ticks(lower), ticks(upper)",
        },
        ...(c.p.staked !== undefined
          ? [
              {
                name: "MasterChefV3",
                address: farmContract(c).address,
                reads: "userPositionInfos(id), pendingCake(id)",
              },
            ]
          : []),
      ]
    : [
        {
          name: "PositionManager",
          address: k.v4PositionManager,
          reads: `getPoolAndPositionInfo(id)${before}, getPositionLiquidity(id), ownerOf(id)`,
        },
        {
          name: "StateView",
          address: k.v4StateView,
          reads: "getSlot0, getLiquidity, getFeeGrowthGlobals, getFeeGrowthInside, getPositionInfo",
        },
      ];
}
