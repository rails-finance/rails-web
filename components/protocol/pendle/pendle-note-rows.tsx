"use client";

// The rows over a Pendle position's events that are no events (NoteRowShell,
// L7):
//   • a move the router record does not carry: per token, the balance at the
//     page's block against what the wallet received and paid through Pendle's
//     routers. The record cannot say when it happened, only that it falls at
//     or before the block;
//   • the router record's reach: where the page's block is past the block the
//     capture has read to;
//   • the wallet's router events that name no market, which no position lists.

import Link from "next/link";
import type { ReactNode } from "react";
import { BlockRef } from "@/components/shared/block-ref";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import { Prov } from "@/components/shared/provenance";
import { LEG_NAME, PENDLE_CHAIN_ID, amountText, exact } from "@/lib/pendle/format";
import { boundaryHead, coverageHead, noMarketCount, noMarketHead } from "@/lib/pendle/note-heads";
import { boundaryProv } from "@/lib/pendle/provenance";
import { pendleWalletHref } from "@/lib/pendle/routes";
import type { PendleBoundary, PendleMarketTokens, PendlePosition, PendleWalletPositions } from "@/lib/pendle/types";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { printCount } from "@/lib/shared/plural";

const n = (v: number) => v.toLocaleString("en-US");

function BoundaryRow({ b, tokens }: { b: PendleBoundary; tokens: PendleMarketTokens }) {
  const leg = LEG_NAME[b.leg];
  const { tok, name, head, amount, way, label } = boundaryHead(b, tokens);
  const inward = way === "in";
  const amountFig = (
    <Prov info={boundaryProv(b, tok.decimals)} value={exact(b.amount, tok.decimals) ?? b.amount}>
      {amount}
    </Prov>
  );
  return (
    <NoteRowShell
      icon="custody"
      isLast
      label={label}
      marker={{ attr: "data-pendle-boundary", value: `${b.leg}:${b.kind}` }}
      header={
        <span className="inline-flex flex-wrap items-center gap-1.5 text-foreground">
          <span className="font-semibold">{head}</span>
          <span className="text-rb-500">
            {amountFig} {name} {way}
          </span>
        </span>
      }
    >
      <div className="space-y-2 px-5 pb-4 pt-3 text-sm leading-relaxed" data-pendle-boundary-body="">
        <p>
          At block <BlockRef block={b.block} chainId={PENDLE_CHAIN_ID} size={12} /> this wallet held{" "}
          {amountText(b.balance, tok.decimals)} {name}. Through Pendle&rsquo;s routers it received and paid a net{" "}
          {amountText(b.routerNet, tok.decimals)}. The {amountFig} {name} between the two{" "}
          {inward ? "came into the wallet" : "left the wallet"} some other way: a token transfer, a mint or redemption
          sent to the {leg} contract directly, a market called without a router, or a limit-order fill credited to
          another address.
        </p>
        <p className="text-ink-body">
          The router record cannot date the move. It falls at or before this block
          {b.lastRouterBlock != null
            ? `; this wallet's last router event in the market is at block ${n(b.lastRouterBlock)}`
            : ""}
          .
        </p>
      </div>
    </NoteRowShell>
  );
}

function CoverageRow({
  coverage,
  through,
}: {
  coverage: { fromBlock: number; toBlock: number };
  through: number | null;
}) {
  const { head, unread } = coverageHead(coverage);
  return (
    <NoteRowShell
      icon="boundary"
      isLast
      label={head}
      marker={{ attr: "data-pendle-coverage", value: String(coverage.fromBlock) }}
      header={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-foreground">{head}</span>
          <span className="text-rb-500">{unread}</span>
        </span>
      }
    >
      <div className="space-y-2 px-5 pb-4 pt-3 text-sm leading-relaxed" data-pendle-coverage-body="">
        <p>
          The balances in the overview are read at block{" "}
          <BlockRef block={coverage.toBlock} chainId={PENDLE_CHAIN_ID} size={12} />. Rails&rsquo; capture of the router
          logs has reached block {through != null ? n(through) : n(coverage.fromBlock - 1)}, so a router event in blocks{" "}
          {n(coverage.fromBlock)} to {n(coverage.toBlock)} is not on this list yet, and a move there reads as a move
          outside the routers until the capture catches up.
        </p>
      </div>
    </NoteRowShell>
  );
}

function NoMarketRow({ count, wallet }: { count: number; wallet: string }) {
  const head = noMarketHead(count);
  return (
    <NoteRowShell
      icon="boundary"
      isLast
      label={head}
      marker={{ attr: "data-pendle-no-market", value: printCount(count) }}
      header={<span className="font-semibold text-foreground">{head}</span>}
    >
      <div className="space-y-2 px-5 pb-4 pt-3 text-sm leading-relaxed" data-pendle-no-market-body="">
        <p>
          A wrap into SY, an unwrap out of it, or a YT whose market is not known names no market in its log, so it
          cannot be tied to this position and is not in its list or its totals. The{" "}
          <Link href={pendleWalletHref(wallet)} className={INLINE_LINK} prefetch={false}>
            wallet&rsquo;s Pendle page
          </Link>{" "}
          has every market the wallet has used.
        </p>
      </div>
    </NoteRowShell>
  );
}

/** Null where the position has none of them. */
export function pendleNoteRows(p: PendlePosition, data: PendleWalletPositions): ReactNode {
  const noMarket = noMarketCount(data);
  if (!data.coverage && p.boundaries.length === 0 && noMarket === 0) return null;
  return (
    <div className="flex flex-col" data-pendle-notes="">
      {data.coverage && <CoverageRow coverage={data.coverage} through={data.provenance.routerThroughBlock} />}
      {p.boundaries.map((b) => (
        <BoundaryRow key={b.leg} b={b} tokens={p.tokens} />
      ))}
      {noMarket > 0 && <NoMarketRow count={noMarket} wallet={data.wallet} />}
    </div>
  );
}
