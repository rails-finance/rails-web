// CoW's words, as data the shared components take (rails-ops ui-jobs 657,
// the owner's calls; terms recorded in reference/official-docs/cow.md).
// docs.cow.fi names the protocol "CoW Protocol", an order's signer its
// "owner", the ETH-selling contract "Eth-flow".

export const COW_TERMS = {
  /** The protocol's name (C11). */
  name: "CoW Protocol",
  /** The account card's identity (C5). Not the docs' "owner": a trade's Trade-log owner is Aave's adapter proxy
   *  or the Eth-flow contract where they placed the order, and "Placed by" says so; the card names the wallet. */
  identity: "Wallet",
  /** What the shared Prices control is for on a CoW page (C9). */
  pricesSubject: "wallet",
  /** The settlement contract, on CoW's own pages (receipts' contract leaf,
   *  explanation). Other families' party chips keep the shared entry in
   *  `lib/shared/known-infrastructure.ts`. */
  settlement: "CoW Protocol's settlement contract",
  /** Its on-chain name, beside the word on the receipt's contract leaf. */
  settlementContract: "GPv2Settlement",
  /** The Eth-flow contract (C6), in the docs' spelling. */
  ethFlow: "Eth-flow contract",
} as const;

/** The fee bullet (C2): the Trade log's feeAmount, in the sold token. */
export const cowFeeSentence = (amount: string) => `The trade's fee amount was ${amount}, paid in the sold token.`;

/** The account explanation's count (C3; ui-jobs 988). A trade is the wallet's own order, one Aave's adapter placed
 *  for it, whose Trade log names the adapter's one-order contract as owner, or an ETH sell it placed through the
 *  Eth-flow contract, whose Trade log names that contract as owner. `ethflow`: the count holds the ETH sells (the
 *  server read them); else the sentence names the two other ways only. */
export const COW_ACCOUNT_WORDS = {
  count: (since: string, trades: number, tokens: number, ethflow: boolean) =>
    `Since ${since}, ${trades.toLocaleString("en-US")} ${trades === 1 ? "trade" : "trades"} through ${COW_TERMS.name} on Ethereum ${trades === 1 ? "was" : "were"} placed by this wallet${ethflow ? `, directly or as an ETH sell through the ${COW_TERMS.ethFlow},` : ""} or for it by Aave\u2019s adapter, in ${tokens.toLocaleString("en-US")} ${tokens === 1 ? "token" : "tokens"}.`,
  logs: "Each is a Trade log of the settlement contract.",
  /** Where the count holds the ETH sells: how they are found. */
  ethflowRead: `An ETH sell\u2019s Trade log names the ${COW_TERMS.ethFlow} as owner and sells WETH; Rails pairs it to this wallet through the order the wallet placed there.`,
  /** Where the server did not read the ETH sells. */
  ethflowUnread: `The count leaves out this wallet\u2019s ETH sells: the ${COW_TERMS.ethFlow} orders could not be read just now. Reload to try again.`,
  /** Where the wallet placed more Eth-flow orders than one read takes. */
  ethflowHeavy: `The count leaves out this wallet\u2019s ETH sells: it placed more than 20,000 orders through the ${COW_TERMS.ethFlow}, too many for one read.`,
  /** Where some of its Eth-flow orders did not read. */
  ethflowUnhashed: (k: number) =>
    `${k.toLocaleString("en-US")} ${k === 1 ? "order" : "orders"} this wallet placed through the ${COW_TERMS.ethFlow} could not be read, so ${k === 1 ? "its trade is" : "their trades are"} not counted here.`,
  /** A wallet with no trade. */
  none: `No ${COW_TERMS.name} trade was placed by this wallet, or for it by Aave\u2019s adapter.`,
} as const;

/** The count's one line on fills (C3), where the account explanation states the count. */
export const COW_FILLS_SENTENCE = "An order filled in parts makes one trade per part.";

/** The Aave position swap a trade served (ui-jobs 853): the explanation's sentence, whose
 *  phrase opens the swap's event (lib/cow/aave-totals.ts `cowSwapEventHref`). */
export const COW_AAVE_SWAP_WORDS = {
  family: { "aave-v3": "Aave V3", "aave-v4": "Aave V4" },
  /** The swap's kind with its article, as the sentence's phrase begins. */
  kind: {
    supply_from_swap: "a supply from a swap",
    collateral_swap: "a collateral swap",
    debt_swap: "a debt swap",
    repay_with_collateral: "a repay with collateral",
    withdraw_and_swap: "a withdraw and swap",
    leverage: "a leverage swap",
  } as Record<string, string>,
  /** Any other kind. */
  kindFallback: "a position swap",
  /** The sentence: "This trade was " + the linked phrase + ".". */
  lead: "This trade was ",
  /** The linked phrase, e.g. "a collateral swap on Aave V3". */
  phrase: (kind: string, family: "aave-v3" | "aave-v4"): string =>
    `${COW_AAVE_SWAP_WORDS.kind[kind] ?? COW_AAVE_SWAP_WORDS.kindFallback} on ${COW_AAVE_SWAP_WORDS.family[family]}`,
  /** The link's tooltip, before its arrow. */
  title: "This swap on the Aave position's timeline",
} as const;

/** A trade whose Trade-log owner is Aave V3's per-order adapter proxy, placed for the wallet
 *  (`placedBy: "aave-v3-adapter"`): the explainer's opening sentence in place of "This wallet's order". */
export const COW_ADAPTER_WORDS = {
  placed: "Aave\u2019s adapter placed this order for the wallet.",
  /** The note under the trade count when the server could not read the wallet's adapter proxies. */
  unread: "Trades Aave\u2019s adapter placed for this wallet could not be read just now. Reload to try again.",
  /** "It sold …" continues the sentence above. */
  lead: "It",
} as const;

/** The trade card's head words (ui-jobs 988): who placed the order, from the row's `placedBy`. The wallet's own
 *  order reads "Sold USDT for WETH"; an order Aave's adapter placed names it; an ETH sell reads "Sold ETH for USDC
 *  · settled as WETH", `sell` the log's token (Miles, 7 Dec 2026), and never names its kind: it is always a sell
 *  order. Elsewhere, where the server reads the order's kind (`orderKind`), the head ends on it; null or absent, it
 *  says nothing of it. */
export function cowTradeHeadWords(
  placedBy: string | null | undefined,
  sell: string,
  buy: string,
  orderKind?: "sell" | "buy" | null,
): string {
  const order = orderKind === "sell" ? " · sell order" : orderKind === "buy" ? " · buy order" : "";
  switch (placedBy) {
    case "aave-v3-adapter":
      return `Aave\u2019s adapter sold ${sell} for ${buy}${order}`;
    case "ethflow":
      return `Sold ETH for ${buy} · settled as ${sell}`;
    default:
      return `Sold ${sell} for ${buy}${order}`;
  }
}

/** A trade's kind on the timeline: the phone caption's word beside the date, and the card's caption. */
export const COW_TRADE_CAPTION = "Trade";

/** The phone caption's word, where the head line is not drawn: an order Aave's adapter placed names it, and an ETH
 *  sell says so, as `cowTradeHeadWords` does (ui-jobs 988). */
export function cowTradeCaption(placedBy: string | null | undefined): string {
  switch (placedBy) {
    case "aave-v3-adapter":
      return "Aave\u2019s adapter trade";
    case "ethflow":
      return "ETH sell";
    default:
      return COW_TRADE_CAPTION;
  }
}

/** An ETH sell's explanation (ui-jobs 988): the opening sentence in place of "This wallet's order", and the line
 *  on where the bought tokens went. */
export const COW_ETHFLOW_WORDS = {
  placed: `This wallet sold ETH through ${COW_TERMS.name}\u2019s ${COW_TERMS.ethFlow}, which settled it as WETH.`,
  /** The ETH sell's suffix on the trade page's title and its Markdown heading. */
  settled: (sell: string) => ` \u00b7 settled as ${sell}`,
  lead: "It",
  /** The order named another address as receiver. */
  receiver: "The bought tokens went to",
} as const;

/** The settlement panel's fee sentence, once under its table (ui-jobs 988), in the token the fees are charged in:
 *  one token where the rows it applies to are all sell orders or all buy orders, else each kind's. */
export const COW_FEE_CHARGE_WORDS = {
  one: (token: string) => `CoW charges an order’s fees through its price, in ${token}.`,
  lead: "CoW charges an order’s fees through its price: ",
  sell: (token: string) => `in ${token} on a sell order`,
  buy: (token: string) => `in ${token} on a buy order`,
} as const;

/** The account card's ⋮ exports (ui-jobs 988): the rows' subtitles. */
export const COW_EXPORT_WORDS = {
  markdown: "The wallet's counts, tokens and loaded trades as Markdown, for an LLM",
  csv: (loaded: number) =>
    loaded === 1 ? "The trade loaded on this page" : `The ${loaded.toLocaleString("en-US")} trades loaded on this page`,
} as const;

/** A trade's event page (ui-jobs 988; lib/cow/explorer.ts). */
export const COW_EVENT_PAGE_WORDS = {
  /** The title's word where a side's decimals are not read and no amount is stated. */
  kind: "Trade",
  sold: "Sold",
  bought: "Bought",
  /** The wallet the trade is listed under: not always its Trade log's owner (see `COW_TERMS.identity`). */
  owner: "Wallet",
  copy_owner: "Copy the wallet's address",
  order: "Order",
  copy_order: "Copy the order UID",
  description: (owner: string, sell: string, buy: string, day: string) =>
    `One CoW Protocol trade of ${owner}, ${sell} sold for ${buy}, on ${day}. See every trade of the wallet in its timeline.`,
  /** The page's line when the trade is not among the wallet's trades. */
  missing: "No trade of this wallet has this id.",
} as const;

/** The wallet page opened at one trade (`?at=`, lib/cow/landing.ts): the list starts there. */
export const COW_LANDING_WORDS = {
  /** Reads the first page again, the newest trade at the top. */
  newest: "Show the newest trades",
} as const;

/** The CoW Protocol map (ui-jobs 988): the account card ⋮'s row, and the page. */
export const COW_MAP_WORDS = {
  title: "CoW Protocol map",
  subtitle: "See how this wallet traded through CoW Protocol",
  /** The map's line, and each route's note, where the wallet is past the rail's gate (the answer's `reason` first). */
  heavy: "This wallet has too many CoW Protocol trades for one read, so the map counts none of its routes.",
} as const;

/** The Date grid where the rail answer is too heavy to count months: the grid is unshaded, a month still lists its
 *  trades. */
export const COW_MONTHS_HEAVY =
  "This wallet has too many trades to shade the months; picking a month still lists its trades.";

/** The trades list's empty line, from what is set (ui-jobs 988): the Kind, the tokens and the Date span. */
export function cowEmptyLine(f: {
  tokens: boolean;
  kind: "direct" | "aave_adapter" | "ethflow" | null;
  /** The Date filter's span in words, with its preposition: "in Feb 2023", "from 3 Feb to 9 Feb" (`cowRangeWords`). */
  when: string | null;
  ethflowHeavy: boolean;
}): string {
  if (f.kind === "ethflow" && f.ethflowHeavy)
    return `This wallet\u2019s ETH sells are not listed: it placed more than 20,000 orders through the ${COW_TERMS.ethFlow}, too many for one read.`;
  const noun =
    f.kind === "direct"
      ? "No trade from this wallet\u2019s orders"
      : f.kind === "aave_adapter"
        ? "No trade Aave\u2019s adapter placed for this wallet"
        : f.kind === "ethflow"
          ? "No ETH sell of this wallet"
          : "No trade of this wallet";
  const scope = `${f.tokens ? " with the chosen tokens" : ""}${f.when ? ` ${f.when}` : ""}`;
  return f.kind || scope ? `${noun}${scope}.` : "No trade of this wallet is listed.";
}

/** The trades' Kind filter (ui-jobs 988): each route's name, and the line saying the filter narrows the loaded
 *  trades. */
export const COW_KIND_WORDS = {
  label: "Kind",
  direct: "This wallet\u2019s orders",
  aave_adapter: "Aave\u2019s adapter",
  ethflow: "ETH sells",
} as const;

/** The line under a Kind or Date filter: what it narrows. */
export const cowLoadedFilterLine = (shown: number, loaded: number, more: boolean) =>
  `${shown.toLocaleString("en-US")} of the ${loaded.toLocaleString("en-US")} ${loaded === 1 ? "trade" : "trades"} loaded${more ? "; Show more reads older trades" : ""}.`;

/** The Date panel's caption: the grid counts the whole history, and a month narrows the loaded trades. */
export const COW_DATE_WORDS = {
  /** Where the month narrows the trades loaded on the page (the trades route reads no window). */
  captionLoaded:
    "Each month\u2019s shade counts all of this wallet\u2019s trades; picking a month narrows the trades loaded below.",
  /** Under Focus with nothing in focus: no month is counted. */
  nothingInFocus: "No token in focus was traded by this wallet, so no month is counted.",
  /** Where the trades route reads the month (`COW_TRADES_SERVER_FILTERS`). */
  caption: "Each month\u2019s shade counts this wallet\u2019s trades; picking a month lists that month\u2019s trades.",
} as const;

/** The order's kind on the opened card, from the settlement's decoded order (ui-jobs 988). */
export const COW_ORDER_KIND_WORDS = {
  sell: "A sell order: the amount to sell was set.",
  buy: "A buy order: the amount to receive was set.",
} as const;
