// "Not loaded": what a card says where a chain read did not answer. A missing
// figure is stated in words with a hover line, never drawn as a dash or a zero,
// and never scaled by a guessed number of decimals.
//
// Only for a TRANSIENT failure: the RPC refused or timed out and the next load
// asks again. A figure the chain can never give is a coverage `{ why }`, and says
// why in its own words.

import { RevealTip } from "@/components/shared/reveal-tip";
import { decimalsWhy } from "@/lib/shared/decimals-unread";
import { listWords } from "@/lib/shared/flows-sum";
import type { UnreadToken } from "@/lib/shared/types/event-shape";
import type { AssetMark } from "@/lib/shared/asset-mark";

/** A figure the chain did not answer for. `title` is the hover line; the
 *  default fits any figure, and a caller names the figure where it can.
 *  `inline` lowercases the words for use inside a sentence. */
export function NotLoaded({
  title = "The chain didn't answer for this figure. It shows once it does.",
  className = "text-rb-500",
  inline = false,
}: {
  title?: string;
  className?: string;
  inline?: boolean;
}) {
  return (
    <span className={className || undefined}>
      {title ? (
        <RevealTip tip={title}>{inline ? "not loaded" : "Not loaded"}</RevealTip>
      ) : inline ? (
        "not loaded"
      ) : (
        "Not loaded"
      )}
    </span>
  );
}

/** The stand-in for a token amount whose `decimals` did not load: the raw
 *  balance is known and its scale is not, so the card names the token (its
 *  symbol, or the truncated address that stands in for one) and states no
 *  amount. The full address, where the row carries one, rides the hover line. */
export function TokenAmountNotLoaded({ address, label }: { address?: string; label: string }) {
  return (
    <RevealTip
      tip={`${address || label}: the chain didn't answer for this token's decimals. The amount shows once it does.`}
      className="text-rb-500"
    >
      <span>
        Not loaded <span className="font-mono text-sm font-normal">{label}</span>
      </span>
    </RevealTip>
  );
}

/** "—" beside a token's icon, where the row has no room for the reason or a
 *  tip of its own: the reason is its title and its accessible name. */
export function UnreadDash({ token }: { token: Pick<UnreadToken, "label" | "noDecimals" | "noReload"> }) {
  const why = decimalsWhy([token]);
  return (
    <span role="img" aria-label={why} title={why} data-anatomy="C10.1" data-decimals-unread="">
      —
    </span>
  );
}

/** "— WETH": the amount of each of `tokens` inside a sentence or a figure,
 *  their decimals not read, with why on hover. */
export function AmountUnread({
  tokens,
  why,
}: {
  tokens: { symbol: string; noDecimals?: true; noReload?: true }[];
  /** The reason, where the decimals are not the page's read. */
  why?: string;
}) {
  const named = tokens.map(({ symbol, ...t }) => ({ ...t, label: symbol }));
  return (
    <span data-anatomy="C10.1" data-decimals-unread="">
      <RevealTip tip={why ?? decimalsWhy(named)}>—</RevealTip> {listWords(named.map((t) => t.label))}
    </span>
  );
}

/** The assets for an icon cluster, each with its address (AssetMark),
 *  leaving out tokens whose metadata did not load: their placeholder symbol is
 *  an address, which has no icon. */
export function loadedMarks(tokens: { symbol: string; address: string | null; decimalsUnread?: true }[]): AssetMark[] {
  return tokens.filter((t) => !t.decimalsUnread).map((t) => ({ symbol: t.symbol, address: t.address }));
}
