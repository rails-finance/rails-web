// The Compound V2 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/compound-v2-position-page/<name>.json in place of the
// tail's backend reads and the client's live account and price reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend. A file holds the
// answers the page reads (`position`, `timeline`, `chain`, `prices`) and the
// account they are for. The files are composed, with made-up addresses and
// figures.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { CompoundV2FixturePrices } from "../../hooks/useCompoundV2Flows";
import type { CompoundV2PositionSummary } from "../sources/api/compound-v2-positions";
import type { CompoundV2TimelineResult } from "../sources/api/compound-v2-timeline";
import type { OpeningFlowBucket } from "../shared/timeline-opening-balance";
import type { CompoundV2Event } from "./event-prose";
import type { CompoundV2ChainResponse } from "../api/fetch-compound-v2-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` borrows across several markets, one asset on both
 *  sides, after a liquidation and a repayment another account sent; `closed`
 *  ended in a liquidation; `owes-only` lost its whole supply to one and still
 *  owes, and `owes-only-unread` is that account where the live read failed;
 *  `long` is `sample` with a run of small loops, too long to open whole. */
export const COMPOUND_V2_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "closed",
  "owes-only",
  "owes-only-unread",
  "long",
]);

/** The fixture file `name` names, or null. */
export function compoundV2PageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !COMPOUND_V2_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/compound-v2-position-page", `${name}.json`);
}

/** A page fixture's reads, in the tail's shape, and the client's. */
export interface CompoundV2PageFixture {
  position: CompoundV2PositionSummary | null;
  events: CompoundV2TimelineResult["events"];
  cutoffBlock: number | null;
  chain: CompoundV2ChainResponse | null;
  prices: CompoundV2FixturePrices;
  /** Every event of a history the page opens by place, ascending. */
  life?: CompoundV2TimelineResult["events"];
}

/** Events the `long` page opens on. */
export const LONG_OPENS_ON = 40;
/** Between two events of the loops: about eight hours. */
const LOOP_STEP_BLOCKS = 2_333;
const CTOKEN_DECIMALS = 8;

const plain = (raw: bigint, decimals: number) => {
  const digits = raw.toString().padStart(decimals + 1, "0");
  const part = digits.slice(-decimals).replace(/0+$/, "");
  return digits.slice(0, -decimals) + (part && `.${part}`);
};

/** `n` loops before the newest event, each a supply and a withdrawal of 0.1 ETH
 *  and a borrow and a repayment of 100 USDC, so the balances either side of the
 *  run stand. Interest is left out. */
function withLoops(events: CompoundV2Event[], n: number): CompoundV2Event[] {
  const newest = (market: string, types: string[]) =>
    events.findLast((e) => e.context.data.market === market && types.includes(e.context.data.eventType))!;
  const eth = newest("eth", ["mint", "redeem"]).context.data.raw!;
  const usdc = newest("usdc", ["repay"]).context.data.raw!;
  const rate = BigInt(eth.exchangeRate!);
  const unit = BigInt(10) ** BigInt(18);
  const cTokens = BigInt(eth.cTokensAfter!);
  const cMoved = ((unit / BigInt(10)) * unit) / rate;
  const debt = BigInt(usdc.debtAfter!);
  const lent = BigInt(100_000_000);
  /** Supply rows by cTokens before and after, debt rows by the debt. */
  const steps = [
    { of: newest("eth", ["mint"]), was: cTokens, is: cTokens + cMoved, amount: unit / BigInt(10) },
    { of: newest("usdc", ["borrow"]), was: debt, is: debt + lent, amount: lent },
    { of: newest("usdc", ["repay"]), was: debt + lent, is: debt, amount: lent },
    { of: newest("eth", ["redeem"]), was: cTokens + cMoved, is: cTokens, amount: unit / BigInt(10) },
  ];
  const last = events.at(-2)!;
  const loops = Array.from({ length: n * steps.length }, (_, i): CompoundV2Event => {
    const { of, was, is, amount } = steps[i % steps.length];
    const hash = `b${String(i).padStart(4, "0")}`.padEnd(64, "f");
    const { interestSincePrevious: _none, ...data } = of.context.data;
    const [flow] = of.flows;
    const less = is < was ? "-" : "";
    const supplied = (c: bigint) => (c * rate) / unit;
    const shown = (raw: bigint) => plain(raw, flow.tokenDecimals);
    const sides =
      data.side === "supply"
        ? {
            cTokensDelta: less + plain(cMoved, CTOKEN_DECIMALS),
            cTokensBefore: plain(was, CTOKEN_DECIMALS),
            cTokensAfter: plain(is, CTOKEN_DECIMALS),
            supplyBefore: shown(supplied(was)),
            supplyAfter: shown(supplied(is)),
            raw: {
              amount: String(amount),
              cTokens: String(cMoved),
              cTokensBefore: String(was),
              cTokensAfter: String(is),
              supplyBefore: String(supplied(was)),
              supplyAfter: String(supplied(is)),
              exchangeRate: String(rate),
            },
          }
        : {
            accountBorrows: shown(is),
            debtBefore: shown(was),
            debtAfter: shown(is),
            raw: {
              amount: String(amount),
              accountBorrows: String(is),
              debtBefore: String(was),
              debtAfter: String(is),
            },
          };
    return {
      ...of,
      id: `${of.actionType}:${hash}:0`,
      txHash: `0x${hash}`,
      etherscanUrl: `https://etherscan.io/tx/0x${hash}#eventlog`,
      timestamp: last.timestamp + (i + 1) * LOOP_STEP_BLOCKS * 12,
      blockNumber: last.blockNumber + (i + 1) * LOOP_STEP_BLOCKS,
      flows: [{ ...flow, amount: String(amount), amountFormatted: Number(shown(amount)) }],
      context: { ...of.context, data: { ...data, ...sides, isOpen: false, assetsDelta: less + shown(amount) } },
    };
  });
  return [...events.slice(0, -1), ...loops, events.at(-1)!];
}

/** Each loop event's price: the last one its market has. */
function loopPrices(life: CompoundV2Event[], atBlock: Record<string, number>): Record<string, number> {
  const out = { ...atBlock };
  const last: Record<string, number> = {};
  for (const e of life) {
    const { market } = e.context.data;
    const key = `${e.blockNumber}:${market}`;
    if (out[key] != null) last[market] = out[key];
    else if (last[market] != null) out[key] = last[market];
  }
  return out;
}

const LEG_OF: Record<string, string> = {
  mint: "supplied",
  redeem: "withdrawn",
  borrow: "borrowed",
  repay: "repaid",
  liquidation: "liquidatedDebt",
};
/** What each market's events moved, as the backend adds them up. */
export function compoundV2OpeningFlows(events: readonly CompoundV2Event[]): OpeningFlowBucket[] {
  const out = new Map<string, OpeningFlowBucket>();
  for (const e of events) {
    const { eventType, market, raw } = e.context.data;
    const leg = LEG_OF[eventType];
    if (!leg || !raw?.amount) continue;
    const decimals = e.flows[0]?.tokenDecimals ?? null;
    const of = out.get(market) ?? { key: market, decimals, epoch: null, legs: {} };
    of.legs[leg] = String(BigInt(of.legs[leg] ?? "0") + BigInt(raw.amount));
    out.set(market, of);
  }
  return [...out.values()];
}

/** The fixture's reads where they were made for this account;
 *  null otherwise, or where the file cannot be read. */
export async function readCompoundV2PageFixture(file: string, wallet: string): Promise<CompoundV2PageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const read = async (f: string) => JSON.parse(await readFile(f, "utf8"));
    const own = await read(file);
    // `like` names the file this one adds its loops to.
    const json = (own.like ? { ...(await read(path.join(path.dirname(file), `${own.like}.json`))), ...own } : own) as {
      loops?: number;
      wallet?: string;
      position?: CompoundV2PositionSummary | null;
      timeline?: CompoundV2TimelineResult;
      chain?: CompoundV2ChainResponse | null;
      prices?: CompoundV2FixturePrices;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || !json.timeline) return null;
    const prices = json.prices ?? { atBlock: {}, daily: {} };
    const life = json.loops ? withLoops(json.timeline.events as CompoundV2Event[], json.loops) : undefined;
    return {
      ...(life ? { life } : {}),
      position: json.position ? { ...json.position, ...(life ? { txCount: life.length } : {}) } : null,
      events: life?.slice(-LONG_OPENS_ON) ?? json.timeline.events,
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      prices: life ? { ...prices, atBlock: loopPrices(life, prices.atBlock) } : prices,
    };
  } catch (err) {
    console.error("compound-v2 position page fixture unreadable:", err);
    return null;
  }
}
