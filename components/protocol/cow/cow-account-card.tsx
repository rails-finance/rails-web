"use client";

// The wallet's CoW account on the shared position card (C1): Trades, Tokens
// traded, First trade and Last trade, counted from the wallet's `Trade` logs at
// the Sieve checkpoint the answer names. No status tag, no risk, no USD. Its ⋮
// leads with the CoW Protocol map of the wallet, then exports the counts, the
// tokens and the loaded trades (lib/cow/export.ts).

import { PositionCard, type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { BlockRef } from "@/components/shared/block-ref";
import { formatDate } from "@/lib/date";
import { COW_CHAIN_ID, walletCountProv, walletTradeAtProv } from "@/lib/cow/trade";
import type { CowAsOf, CowWalletSummary } from "@/lib/cow/types";
import { COW_TERMS } from "@/lib/cow/terms";
import { SectionMenuRows, type SectionMenuExports } from "@/components/shared/section-menu";
import { CowMapMenuItem } from "@/components/protocol/cow/cow-map-menu-item";
import { COW_ACCOUNT_CONTENT } from "@/lib/cow/learn-more";
import { printCount } from "@/lib/shared/plural";

const n = (v: number) => v.toLocaleString("en-US");

function dateHead(
  id: string,
  label: "First trade" | "Last trade",
  ts: number | null,
  block: number | null,
  ethflow: boolean,
): PositionCardHead {
  return {
    id,
    label,
    value:
      ts != null && block != null ? (
        <Prov
          info={walletTradeAtProv(label === "First trade" ? "First" : "Last", block, ethflow)}
          value={String(block)}
        >
          {formatDate(ts)}
        </Prov>
      ) : null,
    sub:
      block != null ? (
        <Prov
          info={walletTradeAtProv(label === "First trade" ? "First" : "Last", block, ethflow)}
          value={String(block)}
          echo
        >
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
  ethflow,
  wallet,
}: {
  summary: CowWalletSummary;
  tokenCount: number;
  asOf: CowAsOf;
  explanation: React.ReactNode;
  /** The ⋮'s Copy for an LLM, View as Markdown and Download CSV (ui-jobs 988; lib/cow/export.ts). */
  exports?: SectionMenuExports;
  /** The counts hold the wallet's ETH sells: the server read them. */
  ethflow: boolean;
  /** The ⋮'s map row's wallet. */
  wallet: string;
}) {
  const slots: PositionCardSlots = {
    readStatus: { off: "The page makes one read, with no live read after it.", standard: "S53" },
    surface: "detail",
    status: null,
    lifecycle: false,
    identity: <span className="text-xs font-semibold text-foreground">{COW_TERMS.identity}</span>,
    heads: [
      {
        id: "trades",
        label: "Trades",
        value: (
          <Prov info={walletCountProv(asOf, "Trades", summary.trades, ethflow)} value={printCount(summary.trades)}>
            {n(summary.trades)}
          </Prov>
        ),
      },
      {
        id: "tokens",
        label: "Tokens traded",
        value: (
          <Prov info={walletCountProv(asOf, "Tokens traded", tokenCount, ethflow)} value={String(tokenCount)}>
            {n(tokenCount)}
          </Prov>
        ),
        sub: "sold or bought",
      },
      dateHead("first", "First trade", summary.firstTimestamp, summary.firstBlock, ethflow),
      dateHead("last", "Last trade", summary.lastTimestamp, summary.lastBlock, ethflow),
    ],
    counters: null,
    heading: "account explanation",
    explainer: { body: explanation },
    learnMore: COW_ACCOUNT_CONTENT,
    menu: {
      noun: "wallet",
      leading: (close) => (
        <>
          <CowMapMenuItem wallet={wallet} close={close} />
          {exports && <SectionMenuRows close={close} exports={exports} />}
        </>
      ),
      exports: { none: "The ⋮'s leading rows draw the wallet's exports.", standard: "S57" },
    },
    panel: [[], []],
  };
  return <PositionCard slots={slots} />;
}
