"use client";

// A Transmuter position's overview on the shared first view
// (components/shared/first-view/), built from the card's parts
// (transmuter-position-card.tsx). What has vested is said at the block the
// market is indexed to; a claim is its log, split where it came early.

import type { ReactNode } from "react";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { firstViewFromCard } from "@/components/shared/first-view/slots";
import { transmuterPositionSlots } from "@/components/protocol/alchemix/transmuter-position-card";
import { formatDate } from "@/lib/date";
import type { AlchemixCoords } from "@/lib/alchemix/event-provenance";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { computeTransmuterEconomics } from "@/lib/alchemix/transmuter-economics";
import { TRANSMUTER_FIRST_VIEW as W } from "@/lib/alchemix/transmuter-first-view-words";
import {
  transmuterEmittedProv,
  transmuterMaturityProv,
  transmuterVestedProv,
  type TransmuterMaturityEstimate,
} from "@/lib/alchemix/transmuter-provenance";
import { transmuterVested } from "@/lib/alchemix/transmuter-vested";
import { TRANSMUTER_WORDS as TW } from "@/lib/alchemix/transmuter-words";
import type { TowerLine } from "@/lib/shared/chain-truth-economics";
import { blockSpanSeconds } from "@/lib/shared/block-rate";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatUnitsExact } from "@/lib/utils/format";
import type { AlchemixTransmuterPositionSummary } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

const DAY = 86_400;

/** An amount the headlines or the figures state with its receipt, said in the
 *  summary. */
const plain = (words: string): ReactNode => <span data-prov-exempt="">{words}</span>;

export function TransmuterFirstView({
  p,
  coords,
  estimate,
  worth,
  payoutToken,
  createdAt,
  claimedAt,
  readBlock,
  note,
  menu,
}: {
  p: AlchemixTransmuterPositionSummary;
  /** The deposit's log, and the claim's where there is one. */
  coords: { stake: AlchemixCoords; claim: AlchemixCoords | null };
  estimate: TransmuterMaturityEstimate | null;
  worth: { unread: true } | { unread: false; line: TowerLine } | null;
  /** The address of the vault shares the claim paid out. */
  payoutToken: string | undefined;
  /** Unix seconds; null where the page holds no such event. */
  createdAt: number | null;
  claimedAt: number | null;
  readBlock: number | null;
  note: ReactNode;
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const sym = p.syntheticSymbol;
  const market = alchemixMarketWord(sym, "transmuter");
  const { startBlock, maturationBlock } = p.maturity;
  const claimed = p.status === "claimed";

  const lines = computeTransmuterEconomics(p, coords);
  const deposit: TowerLine = {
    key: "deposited",
    symbol: sym,
    amount: lines.collateral.lifetimeInflow,
    exact: lines.collateral.lifetimeInflowExact,
    usd: null,
    prov: transmuterEmittedProv("amount_staked", sym, p.staked.raw, coords.stake),
  };
  for (const l of lines.debt.current) l.address = payoutToken;

  const v = transmuterVested(p);
  const vested: TowerLine | null = v && {
    key: "vested",
    symbol: sym,
    amount: Number(v.vestedRaw) / 1e18,
    exact: formatUnitsExact(v.vestedRaw, 18),
    usd: null,
    prov: transmuterVestedProv(sym, p.staked.raw, p.maturity, v, coords.stake),
  };

  const held = createdAt != null && claimedAt != null ? Math.round((claimedAt - createdAt) / DAY) : null;
  const full = blockSpanSeconds(p.chainId, startBlock, maturationBlock);
  const early = p.claim != null && p.claim.blockNumber < maturationBlock;
  const term =
    held == null
      ? null
      : early && full != null
        ? W.termEarly(String(held), String(Math.round(full / DAY)))
        : W.termFull(String(held));

  const slots = firstViewFromCard(
    transmuterPositionSlots({
      p,
      deposit,
      lines,
      vested,
      maturity: { estimate, prov: transmuterMaturityProv(startBlock, maturationBlock, coords.stake, estimate) },
      worth,
      term,
      depositedOn: createdAt != null ? formatDate(createdAt) : null,
    }),
    {
      hook: "transmuter-first-view",
      noun: POSITION_NOUN.alchemix,
      heading: {
        protocol: { icon: "alchemix", text: "Alchemix", label: "Alchemix", tip: W.protocolTip },
        market: { text: market, label: `${market} market`, tip: W.marketTip(sym) },
        id: { text: `#${p.nftId}`, label: `Position ${p.nftId}` },
        menu,
      },
      glance: null,
      ...(claimed
        ? {
            outcome: {
              label: W.outcome,
              word: TW.claimed,
              tip: W.outcomeTip,
              date: claimedAt != null ? formatDate(claimedAt) : null,
              tone: "muted" as const,
            },
          }
        : {}),
      headlines: ["deposited", "second"],
      figures: claimed ? ["worth", "vested", "returned", "fee", "term", "matures"] : ["matures", "since"],
      note,
      foot: {
        readBlock,
        prices: { assets: [], reason: W.noPrices, subject: POSITION_NOUN.alchemix },
      },
      map: null,
    },
  );

  const amount = (l: TowerLine | undefined) => (l ? plain(`${formatCompact(l.amount)} ${l.symbol}`) : null);
  const exited = (key: string) => lines.collateral.exited.find((l) => l.key === key);
  const paid = lines.debt.current[0];
  const words = claimed
    ? !p.claim?.claimed
      ? W.claimedUnread
      : early && exited("stake-returned") && paid
        ? W.claimedEarly
        : paid
          ? W.claimedFull
          : W.claimedBare
    : p.maturity.matured
      ? W.maturedSaid
      : !vested
        ? W.vestedUnread
        : estimate
          ? W.maturing
          : W.maturingUndated;
  const values: Record<string, ReactNode> = {
    staked: amount(deposit),
    since: createdAt != null ? formatDate(createdAt) : null,
    vested: claimed ? amount(exited("stake-converted")) : amount(vested ?? undefined),
    matures: estimate ? formatDate(new Date(estimate.atMs)) : null,
    myt: p.mytSymbol ?? "vault shares",
    at: claimedAt != null ? formatDate(claimedAt) : null,
    paid: amount(paid),
    returned: amount(exited("stake-returned")),
  };
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        summary:
          createdAt == null || (claimed && claimedAt == null)
            ? undefined
            : fillNodes(
                words,
                Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`))),
                "the Transmuter overview's summary",
              ),
      }}
    />
  );
}
