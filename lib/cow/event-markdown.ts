// One CoW trade as Markdown (ui-jobs 988): the text the trade's event page's
// Copy for an LLM copies and its `.md` route serves. The trade's figures, its
// surplus and fee lines where the settlement's settle() call was decoded, the
// settlement's trades, the timeline link, and the read line. Pure: the unit
// tests import it.

import { cowReadLine, cowTradeFields, exactText, mdCell as cell, utcText, type CowExportToken } from "./export";
import { cowTradeTimelinePath } from "./landing";
import { cowTradeView, findTrade, type CowSettlement } from "./settlement";
import { COW_FEE_WORDS, cowSurplusWords, feeBpText, shiftRaw } from "./surplus";
import { COW_ETHFLOW_WORDS, COW_TERMS } from "./terms";
import { cowRouteKind, type CowTrade } from "./types";

export interface CowTradeMarkdownInput {
  wallet: string;
  trade: CowTrade;
  label: (address: string) => CowExportToken;
  /** The checkpoint block the trade was read at. */
  block: number;
  /** The settlement, or null where it was not read. */
  settlement: CowSettlement | null;
  origin: string;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const n = (v: number) => v.toLocaleString("en-US");

/** The page's heading in words: "Sold 3 USDT for 0.0017 WETH" in exact figures; an ETH sell's "Sold 2.1 ETH for
 *  3,186.837 USDC · settled as WETH" (the head's words, `cowTradeHeadWords`). */
export function cowTradeHeadingText(f: { sold: string; bought: string }, ethflow = false): string {
  if (!ethflow) return `Sold ${f.sold} for ${f.bought}`;
  return `Sold ${f.sold.replace(/ WETH$/, " ETH")} for ${f.bought}${COW_ETHFLOW_WORDS.settled("WETH")}`;
}

export function cowTradeMarkdown(input: CowTradeMarkdownInput): string {
  const { trade: t, settlement: s } = input;
  const f = cowTradeFields(t, input);
  const rows: [string, string][] = [
    ["Sold", f.sold],
    ["Bought", f.bought],
    ...(f.price ? [["Executed price", f.price] as [string, string]] : []),
    ...(f.fee ? [["Fee", f.fee] as [string, string]] : []),
    ["Settlement transaction", `\`${t.txHash}\``],
    ["Order", `\`${t.orderUid}\``],
    ...(f.aave ? [["Aave swap", `[${f.aave.words}](${f.aave.url})`] as [string, string]] : []),
    ...(f.adapter ? [["Placed by", "Aave's adapter, for this wallet"] as [string, string]] : []),
    ...(cowRouteKind(t) === "ethflow" ? [["Placed by", f.placedBy] as [string, string]] : []),
  ];
  const lines = [
    `# ${COW_TERMS.name} trade: ${cell(cowTradeHeadingText(f, cowRouteKind(t) === "ethflow"))}`,
    "",
    `${COW_TERMS.identity} \`${input.wallet}\` · Ethereum · block ${n(t.blockNumber)} · ${utcText(t.timestamp)}`,
    "",
    "| Figure | Value |",
    "|---|---|",
    ...rows.map(([l, v]) => `| ${l} | ${cell(v)} |`),
    "",
  ];
  if (s) {
    const self = findTrade(s, t);
    const cv = self
      ? cowTradeView(s, self, { address: t.sellToken, ...f.sell }, { address: t.buyToken, ...f.buy })
      : null;
    if (cv) {
      const v = cv.view;
      const sym = cell(v.token.symbol ?? short(v.token.address));
      const tok = (raw: string) =>
        `${v.token.decimals == null ? `${raw} (raw)` : shiftRaw(raw, v.token.decimals)} ${sym}`;
      const w = cowSurplusWords(v.kind, v.route);
      lines.push(
        "## Surplus and fee",
        "",
        `- ${w.lead} ${tok(v.surplus)} ${w.tail} ${tok(v.limit.amount)}`,
        ...(cv.fee ? [`- ${COW_FEE_WORDS.lead} ${tok(v.feeGap)}${COW_FEE_WORDS.tail} · ${feeBpText(v.feeBp)}`] : []),
        "",
      );
    }
    const scale = (a: string): CowExportToken => s.tokens[a.toLowerCase()] ?? input.label(a);
    const name = (a: string) => cell(scale(a).symbol ?? short(a));
    lines.push(
      "## Settlement",
      "",
      s.trades.length === 1
        ? "The settlement transaction carried this trade alone."
        : `The settlement transaction carried ${n(s.trades.length)} trades; the table below lists each, this trade marked.`,
      "",
      "| Owner | Sold | Bought |",
      "|---|---:|---:|",
      ...s.trades.map((x) => {
        const owner = self && x === self ? "This trade" : `\`${x.owner}\``;
        return `| ${owner} | ${exactText(x.sellAmount, scale(x.sellToken))} ${name(x.sellToken)} | ${exactText(x.buyAmount, scale(x.buyToken))} ${name(x.buyToken)} |`;
      }),
      "",
    );
  } else {
    lines.push(
      "The settlement transaction was not read, so its other trades, the surplus and the fee are not stated.",
      "",
    );
  }
  lines.push(
    `The trade on the wallet's timeline: ${input.origin}${cowTradeTimelinePath(input.wallet, t.id)}`,
    "",
    cowReadLine(input.block),
  );
  return lines.join("\n");
}
