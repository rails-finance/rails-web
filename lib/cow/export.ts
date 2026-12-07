// The CoW account card's exports (ui-jobs 988): Copy for an LLM and View as
// Markdown take `cowWalletMarkdown`, Download CSV `cowTradesCsv`. Both state the
// trades the page has loaded, newest first, and say so; the counts are the
// wallet's at the checkpoint block. Amounts are exact decimals (an LLM reasons
// better over exact values). Pure: the unit tests import it.

import { shiftDecimal } from "../utils/format";
import { executedRatio } from "./price";
import { cowSwapEventHref, COW_AAVE_FAMILY_NAME, swapKindText } from "./aave-totals";
import { cowTradeEventPath } from "./landing";
import { COW_TERMS } from "./terms";
import { cowRouteKind, type CowAsOf, type CowTrade, type CowWalletSummary, type CowWalletToken } from "./types";

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";

/** The sell token the trade's log names: WETH on an ETH sell, whose row carries 0xeeee… (lib/cow/trade.ts
 *  `cowLogSellToken`). */
const logSellToken = (t: CowTrade) => (cowRouteKind(t) === "ethflow" ? WETH : t.sellToken);

/** Who placed each order, in the exports' words. */
const PLACED_BY = {
  direct: "this wallet",
  aave_adapter: "Aave's adapter",
  ethflow: "this wallet, selling ETH, settled as WETH",
};

export interface CowExportToken {
  symbol: string | null;
  decimals: number | null;
}

export interface CowExportInput {
  wallet: string;
  summary: CowWalletSummary;
  tokens: CowWalletToken[];
  asOf: CowAsOf;
  /** The trades the page has loaded, newest first. */
  trades: CowTrade[];
  /** A token's symbol and decimals, by address. */
  label: (address: string) => CowExportToken;
  /** The match count of the list the trades come from; null on a page read from a cursor. */
  matched: number | null;
  /** The tokens' symbols the list is narrowed to (a chosen token or the focus); empty on the wallet's whole list. */
  narrowed: string[];
  /** The list holds trades between the chosen tokens only. */
  pair?: boolean;
  /** Focus narrows the list (`narrowed` is then the chosen tokens in focus, or the focus's tokens). */
  focus?: boolean;
  /** Tokens are chosen in the filter (as against Focus alone). */
  chosen?: boolean;
  /** The site's origin, for absolute links. */
  origin: string;
}

const n = (v: number) => v.toLocaleString("en-US");

/** Text for a Markdown table cell or line: a pipe escaped, a line break a space, so a token's symbol cannot break the
 *  table. */
export const mdCell = (v: string) => v.replace(/\|/g, "\\|").replace(/\r\n|\r|\n/g, " ");
const cell = mdCell;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** "2026-06-21 06:53 UTC". */
export function utcText(ts: number): string {
  const d = new Date(ts * 1000);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

const tokenName = (address: string, t: CowExportToken) => t.symbol ?? short(address);
export const exactText = (raw: string, t: CowExportToken) =>
  t.decimals == null ? `${raw} (raw)` : shiftDecimal(raw, t.decimals);

/** The executed price per unit of the dearer token, to eight significant digits, as the card states it. */
function priceText(trade: CowTrade, sell: CowExportToken, buy: CowExportToken): string {
  const r = executedRatio(trade.sellAmount, trade.buyAmount, trade.feeAmount, sell.decimals, buy.decimals);
  if (!r) return "";
  const perSell = r.perSell >= 1;
  const [base, quote] = perSell
    ? [tokenName(trade.sellToken, sell), tokenName(trade.buyToken, buy)]
    : [tokenName(trade.buyToken, buy), tokenName(trade.sellToken, sell)];
  const v = perSell ? r.perSell : r.perBuy;
  return `1 ${base} = ${v.toLocaleString("en-US", { maximumSignificantDigits: 8 })} ${quote}`;
}

/** One trade's fields, shared by the table, the CSV and the trade's event page Markdown (lib/cow/event-markdown.ts). */
export function cowTradeFields(t: CowTrade, input: Pick<CowExportInput, "wallet" | "label" | "origin">) {
  const sellToken = logSellToken(t);
  const sell = input.label(sellToken);
  const buy = input.label(t.buyToken);
  const fee = t.feeAmount !== "0" ? `${exactText(t.feeAmount, sell)} ${tokenName(sellToken, sell)}` : "";
  const aave = t.aave
    ? {
        words: `${swapKindText(t.aave.kind)} on ${COW_AAVE_FAMILY_NAME[t.aave.family]}`,
        url: `${input.origin}${cowSwapEventHref(t.aave.family, t.aave)}`,
      }
    : null;
  return {
    sell,
    buy,
    sellToken,
    placedBy: PLACED_BY[cowRouteKind(t)],
    sold: `${exactText(t.sellAmount, sell)} ${tokenName(sellToken, sell)}`,
    bought: `${exactText(t.buyAmount, buy)} ${tokenName(t.buyToken, buy)}`,
    price: priceText({ ...t, sellToken }, sell, buy),
    fee,
    aave,
    adapter: t.placedBy === "aave-v3-adapter",
    eventUrl: `${input.origin}${cowTradeEventPath(input.wallet, t.id)}`,
  };
}

/** The read line every export ends on. */
export const cowReadLine = (block: number) =>
  `Read from the Trade logs of ${COW_TERMS.settlement} on Ethereum at block ${n(block)}.`;

/** Which trades the export holds: the loaded ones, newest first, of how many. */
function loadedLine(input: CowExportInput): string {
  const k = input.trades.length;
  const of = input.matched != null ? input.matched : null;
  const t = input.narrowed.map(mdCell);
  // A pair reads "between" only while both its sides stand; Focus can drop one.
  const between = input.pair && t.length === 2;
  const joined =
    t.length > 1 ? `${t.slice(0, -1).join(", ")} ${between ? "and" : "or"} ${t[t.length - 1]}` : (t[0] ?? "");
  const among = !t.length
    ? ""
    : input.focus && !input.chosen
      ? ` under Focus: ${t.join(", ")}`
      : ` ${between ? "between" : "in"} ${joined}${input.focus ? " under Focus" : ""}`;
  if (of != null && of > k)
    return `The ${k === 1 ? "" : `${n(k)} `}newest of this wallet's ${n(of)} trades${among} loaded on the page.`;
  return k === 1
    ? `The trade${among} loaded on the page.`
    : `The ${n(k)} trades${among} loaded on the page, newest first.`;
}

export function cowWalletMarkdown(input: CowExportInput): string {
  const { summary: s, asOf } = input;
  const at = (ts: number | null, block: number | null) =>
    ts != null && block != null ? `${utcText(ts)} (block ${n(block)})` : "none";
  const lines = [
    `# ${COW_TERMS.name} trades of ${input.wallet}`,
    "",
    `${COW_TERMS.identity} \`${input.wallet}\` · Ethereum · at block ${n(asOf.block)}`,
    "",
    "| Figure | Value |",
    "|---|---|",
    `| Trades | ${n(s.trades)} |`,
    `| Tokens traded | ${n(input.tokens.length)} |`,
    `| First trade | ${at(s.firstTimestamp, s.firstBlock)} |`,
    `| Last trade | ${at(s.lastTimestamp, s.lastBlock)} |`,
    "",
    "## Tokens traded",
    "",
    "| Token | Address | Trades |",
    "|---|---|---:|",
    ...input.tokens.map((t) => `| ${cell(t.symbol ?? short(t.address))} | \`${t.address}\` | ${n(t.trades)} |`),
    "",
    "## Trades",
    "",
    loadedLine(input),
    "",
    "| Date | Placed by | Sold | Bought | Executed price | Fee | Settlement | Order | Aave swap |",
    "|---|---|---:|---:|---|---:|---|---|---|",
    ...input.trades.map((t) => {
      const f = cowTradeFields(t, input);
      const aave = f.aave ? `[${cell(f.aave.words)}](${f.aave.url})` : f.adapter ? "placed by Aave's adapter" : "";
      return `| [${cell(utcText(t.timestamp))}](${f.eventUrl}) | ${cell(f.placedBy)} | ${cell(f.sold)} | ${cell(f.bought)} | ${cell(f.price)} | ${cell(f.fee)} | \`${t.txHash}\` | \`${t.orderUid}\` | ${aave} |`;
    }),
    "",
    cowReadLine(asOf.block),
  ];
  return lines.join("\n");
}

/** A CSV cell: a text opening like a formula (= + - @, a tab or a carriage return) takes a leading ' so a
 *  spreadsheet reads it as text; a cell holding a quote, comma or line break is quoted. Numbers pass as they are. */
export const csvCell = (v: string | number) => {
  const t = typeof v === "number" ? String(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** The CSV's file name: it names the loaded trades and the block. */
export const cowTradesCsvName = (wallet: string, loaded: number, block: number) =>
  `cow-${wallet.slice(0, 10)}-loaded-${loaded}-trades-block-${block}.csv`;

export function cowTradesCsv(input: CowExportInput): string {
  const head = [
    "time_utc",
    "block",
    "tx_hash",
    "log_index",
    "order_uid",
    "placed_by",
    "sell_token",
    "sell_symbol",
    "sold",
    "buy_token",
    "buy_symbol",
    "bought",
    "fee_in_sell_token",
    "executed_price",
    "aave_swap",
    "aave_swap_url",
    "event_url",
  ];
  const rows = input.trades.map((t) => {
    const f = cowTradeFields(t, input);
    return [
      utcText(t.timestamp),
      t.blockNumber,
      t.txHash,
      t.logIndex,
      t.orderUid,
      cowRouteKind(t),
      f.sellToken,
      f.sell.symbol ?? "",
      exactText(t.sellAmount, f.sell),
      t.buyToken,
      f.buy.symbol ?? "",
      exactText(t.buyAmount, f.buy),
      t.feeAmount !== "0" ? exactText(t.feeAmount, f.sell) : "",
      f.price,
      f.aave ? f.aave.words : f.adapter ? "placed by Aave's adapter" : "",
      f.aave?.url ?? "",
      f.eventUrl,
    ]
      .map(csvCell)
      .join(",");
  });
  return [head.join(","), ...rows].join("\n");
}
