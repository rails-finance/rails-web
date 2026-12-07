"use client";

// The wallet's CoW account on the shared position card (C1): Trades, Tokens
// traded, First trade and Last trade, counted from the wallet's `Trade` logs at
// the Sieve checkpoint the answer names. No status tag, no risk, no USD. Its ⋮
// exports the counts, the tokens and the loaded trades (lib/cow/export.ts).

import { PositionCard, type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { BlockRef } from "@/components/shared/block-ref";
import { formatDate } from "@/lib/date";
import { COW_CHAIN_ID, walletCountProv, walletTradeAtProv } from "@/lib/cow/trade";
import type { CowAsOf, CowWalletSummary } from "@/lib/cow/types";
import { COW_TERMS } from "@/lib/cow/terms";
import { SectionMenuRows, type SectionMenuExports } from "@/components/shared/section-menu";
import { COW_ACCOUNT_CONTENT } from "@/lib/cow/learn-more";

const n = (v: number) => v.toLocaleString("en-US");

function dateHead(
  id: string,
  label: "First trade" | "Last trade",
  ts: number | null,
  block: number | null,
): PositionCardHead {
  return {
    id,
    label,
    value:
      ts != null && block != null ? (
        <Prov info={walletTradeAtProv(label === "First trade" ? "First" : "Last", block)} value={String(block)}>
          {formatDate(ts)}
        </Prov>
      ) : null,
    sub:
      block != null ? (
        <Prov info={walletTradeAtProv(label === "First trade" ? "First" : "Last", block)} value={String(block)} echo>
          <BlockRef block={block} chainId={COW_CHAIN_ID} size={12} />
        </Prov>
      ) : (
        "none"
      ),
  };
}

export function CowAccountCard({
  summary,
  tokenCount,
  asOf,
  explanation,
  exports,
}: {
  summary: CowWalletSummary;
  tokenCount: number;
  asOf: CowAsOf;
  explanation: React.ReactNode;
  /** The ⋮'s Copy for an LLM, View as Markdown and Download CSV (ui-jobs 988; lib/cow/export.ts). */
  exports?: SectionMenuExports;
}) {
  const slots: PositionCardSlots = {
    surface: "detail",
    status: null,
    lifecycle: false,
    identity: <span className="text-xs font-semibold text-foreground">{COW_TERMS.identity}</span>,
    heads: [
      {
        id: "trades",
        label: "Trades",
        value: (
          <Prov info={walletCountProv(asOf, "Trades", summary.trades)} value={String(summary.trades)}>
            {n(summary.trades)}
          </Prov>
        ),
      },
      {
        id: "tokens",
        label: "Tokens traded",
        value: (
          <Prov info={walletCountProv(asOf, "Tokens traded", tokenCount)} value={String(tokenCount)}>
            {n(tokenCount)}
          </Prov>
        ),
        sub: "sold or bought",
      },
      dateHead("first", "First trade", summary.firstTimestamp, summary.firstBlock),
      dateHead("last", "Last trade", summary.lastTimestamp, summary.lastBlock),
    ],
    counters: null,
    heading: "account explanation",
    explainer: { body: explanation },
    learnMore: COW_ACCOUNT_CONTENT,
    menu: exports
      ? { noun: "wallet", leading: (close) => <SectionMenuRows close={close} exports={exports} />, exports: null }
      : null,
    panel: [[], []],
  };
  return <PositionCard slots={slots} />;
}
