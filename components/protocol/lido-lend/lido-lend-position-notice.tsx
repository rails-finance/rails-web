"use client";

// What an open Lido Lend position's page states above its strip. In the
// caution tone, what another account can do to it now: a liquidation past the
// LLTV and a lender's settlement that can reach its debt; and a guardian ban.
// A market pause stops both and is not read, so each sentence allows for one.
// Plain: a head read that failed, collateral that backs no borrowing yet,
// guardian strikes, and the lender vault's supply standing for its depositors.

import { Fragment, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import {
  Prov,
  ProvReceiptsScope,
  useReceiptRegistry,
  type Provenance,
  type ReceiptNote,
} from "@/components/shared/provenance";
import { lidoLendMarket, WETH_WSTETH_MARKET, type LidoLendMarket } from "@/lib/lido-lend/deployment";
import { lidoLendMatured, type HeadAmount, type LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { LIDO_DUST_SHARES } from "@/lib/lido-lend/live-view";
import { headFigureProv, splitNowProv } from "@/lib/lido-lend/provenance";
import type { LidoLendPositionSummary } from "@/lib/lido-lend/rows";
import { LIDO_LEND_POSITION_NOTES as N, lidoLendPartNow } from "@/lib/lido-lend/receipt-notes";
import { LIDO_MATURED_LINE, lidoLendUnlockWords } from "@/lib/lido-lend/words";
import { MORPHO_TERMS } from "@/lib/morpho/terms";
import { formatCompact } from "@/lib/shared/format-compact";
import { formatExact } from "@/lib/utils/format";

interface Sentence {
  id: string;
  node: ReactNode;
}

const Figure = ({ a, symbol, info }: { a: Pick<HeadAmount, "n">; symbol: string; info: Provenance }) => (
  <Prov info={info} value={formatExact(a.n)} symbol={symbol}>
    {formatCompact(a.n)} {symbol}
  </Prov>
);
const pct = (f: number) => `${(f * 100).toFixed(1)}%`;

/** What another account can do to the debt now, and a ban. */
function risks(p: LidoLendPositionSummary, live: LidoLendHeadResponse | undefined, m: LidoLendMarket): Sentence[] {
  const pos = live?.position;
  const out: Sentence[] = [];
  if (live && pos) {
    const read = (what: string, words: ReceiptNote, body: string, raw?: string) =>
      headFigureProv(what, m, live.market.blockNumber, { account: p.account, source: "controller", words, body, raw });
    if (pos.healthy === false)
      out.push({
        id: "past-lltv",
        node: `It is past the market's ${MORPHO_TERMS.lltv}, so anyone can liquidate it now, unless the market is paused.`,
      });
    const root = pos.queueRootSlice;
    if (pos.isNextToSettle && root && root.n > 0)
      out.push({
        id: "next-to-settle",
        node: (
          <>
            It is next in the settlement queue: a lender can cancel up to{" "}
            <Figure
              a={root}
              symbol={m.loan.symbol}
              info={read(
                "Debt open to settlement from the queue",
                N.queued,
                "Read from the market's controller. How much of the debt a lender's settlement can cancel while the position is the root of the settlement queue.",
                root.raw,
              )}
            />{" "}
            of its debt now and take {m.collateral.symbol} worth as much at the oracle price, unless the market is
            paused.
          </>
        ),
      });
    const own = pos.personalSlice;
    if (own && own.n > 0 && pos.settlementLtv != null && pos.ltv != null && pos.ltv > pos.settlementLtv)
      out.push({
        id: "over-settlement-ltv",
        node: (
          <>
            Its LTV is above the{" "}
            <Prov
              info={read(
                "The settlement LTV",
                N.settlementLtv,
                "Read from the market's controller. The LTV the borrower set, above which a lender can settle against the position out of the queue's order.",
              )}
            >
              {pct(pos.settlementLtv)}
            </Prov>{" "}
            settlement LTV the borrower set: a lender can cancel up to{" "}
            <Figure
              a={own}
              symbol={m.loan.symbol}
              info={read(
                "Debt open to settlement above the settlement LTV",
                N.outOfTurn,
                "Read from the market's controller. How much of the debt a lender's settlement can cancel while the LTV is above the settlement LTV the borrower set.",
                own.raw,
              )}
            />{" "}
            of its debt now and take {m.collateral.symbol} worth as much at the oracle price, unless the market is
            paused.
          </>
        ),
      });
  }
  if (pos?.banned ?? p.banned)
    out.push({
      id: "banned",
      node: "The market's guardians have banned the account: it cannot borrow, and its activating collateral stays inactive.",
    });
  return out;
}

/** The collateral that protects the position and backs no borrowing: the head
 *  read's split, or the index's where the read failed. */
function inactive(p: LidoLendPositionSummary, live: LidoLendHeadResponse | undefined, m: LidoLendMarket): Sentence[] {
  const b = p.borrow;
  const pos = live?.position;
  if (!b || b.status !== "open") return [];
  const served = b.split;
  const split = pos?.split ?? served;
  if (!split) return [];
  const C = m.collateral.symbol;
  const matured = pos ? lidoLendMatured(pos, served?.state) : null;
  const info = (what: "Activating" | "Dust", raw: string) =>
    live && pos?.split
      ? headFigureProv(`${what} collateral`, m, live.market.blockNumber, {
          account: p.account,
          source: "controller",
          words: lidoLendPartNow(what, what === "Activating" && matured != null),
          body:
            what === "Dust"
              ? "Read from the market's controller. Collateral held without a timer, from supplies under the amount that starts activation."
              : "Read from the market's controller. Collateral inside its activation timer.",
          raw,
        })
      : splitNowProv(
          what,
          m,
          { marketId: m.id, account: p.account, blockNumber: p.totalsBlock ?? undefined },
          raw,
          what === "Activating" && matured != null,
        );
  const out: Sentence[] = [];
  if (split.activating.n > 0) {
    const lot = <Figure a={split.activating} symbol={C} info={info("Activating", split.activating.raw)} />;
    const unlock = lidoLendUnlockWords({
      heldBy: served ? served.heldBy : pos?.banned ? "ban" : null,
      notBefore: served?.notBefore ?? pos?.split?.unlockTime ?? served?.unlockAt ?? null,
      certainBy: served?.certainBy,
      now: Math.floor(Date.now() / 1000),
    });
    out.push(
      matured
        ? {
            id: "matured",
            node: (
              <>
                {lot} of its collateral is past its unlock time. {LIDO_MATURED_LINE}
              </>
            ),
          }
        : {
            id: "activating",
            node: (
              <>
                {lot} of its collateral is activating{unlock ? ` (${unlock})` : ""}: it protects the position from
                liquidation and backs no borrowing yet.
              </>
            ),
          },
    );
  }
  if (split.dust.n > 0)
    out.push({
      id: "dust",
      node: (
        <>
          <Figure a={split.dust} symbol={C} info={info("Dust", split.dust.raw)} /> of its collateral is held as dust: it
          protects the position from liquidation and backs no borrowing.
        </>
      ),
    });
  if (pos && (matured ? matured.belowActivation : pos.belowActivation))
    out.push({
      id: "under-threshold",
      node: `Its active collateral is under the ${pos.minActivation ? `${formatCompact(pos.minActivation.n)} ${C}` : "amount"} that starts activation, so it backs no ${pos.debt.n > 0 ? "further " : ""}borrowing.`,
    });
  return out;
}

export function LidoLendPositionNotice({
  p,
  live: read,
}: {
  /** The position with the head read on it. */
  p: LidoLendPositionSummary;
  /** The head read: null while it is out, undefined where it failed. */
  live: LidoLendHeadResponse | null | undefined;
}) {
  const registry = useReceiptRegistry();
  if (p.status !== "open" || read === null) return null;
  const live = read && read.user === p.account && read.position ? read : undefined;
  const m = lidoLendMarket(p.marketId) ?? WETH_WSTETH_MARKET;
  const owes = p.borrow?.status === "open" && BigInt(p.borrow.borrowShares) > LIDO_DUST_SHARES;
  const caution = risks(p, live, m);
  const strikes = live?.position?.strikes ?? 0;
  const lines: Sentence[] = [
    ...(!live && owes
      ? [
          {
            id: "unread",
            node: "The position was not read from the chain, so whether it can be liquidated or settled is not stated here. Reload to try again.",
          },
        ]
      : []),
    ...inactive(p, live, m),
    ...(live && strikes > 0
      ? [
          {
            id: "strikes",
            node: (
              <>
                The market&rsquo;s guardians have raised{" "}
                <Prov
                  info={headFigureProv("Guardian strikes", m, live.market.blockNumber, {
                    account: p.account,
                    source: "controller",
                    words: N.strikes,
                    body: "Read from the market's controller. The guardian flags that stand against the account.",
                  })}
                >
                  {strikes} {strikes === 1 ? "strike" : "strikes"}
                </Prov>{" "}
                against the account. While a strike stands, activating collateral does not turn active.
              </>
            ),
          },
        ]
      : []),
    ...(p.isVault
      ? [
          {
            id: "lender-vault",
            node: "This account is the market's lender vault: its supply stands for every depositor.",
          },
        ]
      : []),
  ];
  if (caution.length === 0 && lines.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div className="space-y-3" data-position-notice="">
        {caution.length > 0 && (
          <div
            className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
            data-lido-lend-caution=""
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
              {caution.map((s) => (
                <p key={s.id} data-lido-lend-notice={s.id}>
                  {s.node}
                </p>
              ))}
            </div>
          </div>
        )}
        {lines.length > 0 && (
          <p className="text-sm text-ink-body" data-lido-lend-position-notice="">
            {lines.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 && " "}
                <span data-lido-lend-notice={s.id} className={s.id === "unread" ? "text-rb-500" : undefined}>
                  {s.node}
                </span>
              </Fragment>
            ))}
          </p>
        )}
      </div>
    </ProvReceiptsScope>
  );
}
