"use client";

// The Polaris PROTOCOL view (/sepolia/polaris/markets) — the two markets side
// by side. Each card states what the market's own contracts state at one head
// block (the book's collateral and debt, the rate in force, mode and reserve
// ratio, the minimum ratio — MCR in every mode, with the 150% a new position
// needs to open in defensive mode — the Earn Pool's depth, the price
// legs the protocol values pETH with) beside what the index holds for it (CDP
// counts by status, the open book as the ledger last wrote it, the PSM and
// liquidation counts). Present, don't rank: no score, no valence.
//
// Every figure is a Sepolia testnet figure, and the page says so once, in the
// stamp — not on every number.

import { polarisPethUsd } from "@/lib/polaris/usd-receipt";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import Link from "next/link";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { polarisModal } from "@/lib/polaris/event-templates";
import {
  liveCurvePriceProv,
  liveMcrProv,
  liveDefensiveMcrProv,
  liveMedianiserProv,
  liveModeProv,
  livePethInDebtProv,
  liveRateProv,
  liveReserveRatioProv,
  liveSpDepositsProv,
  liveSpPProv,
  liveTotalProv,
} from "@/lib/polaris/live-provenance";
import { polarisPaths } from "@/lib/polaris/routes";
import { bookCountProv, openBookProv } from "@/lib/polaris/book-provenance";
import { POLARIS_CDP_NOTES } from "@/lib/polaris/receipt-notes";
import { POLARIS_MARKET_CONFIG, POLARIS_MARKETS, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { formatExact, formatUsdValue } from "@/lib/utils/format";
import { POLARIS_CHAIN_ID } from "@/lib/polaris/asset-catalog";

import { Stat } from "@/components/shared/stat";
import type { PolarisMarketsChainResponse, PolarisMarketChainState } from "@/lib/sources/chain/polaris-position";
import type { PolarisBook } from "@/lib/sources/api/polaris-book";
import type { PolarisMarketBook } from "@/lib/sources/api/polaris-positions";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { FOOT_LINK, INLINE_LINK } from "@/lib/shared/ui-grammar";
import { ScopeNote, useScopedRows } from "@/components/shared/asset-scope-note";
import { polarisMarketKeys } from "@/lib/polaris/focus-keys";
import { printCount } from "@/lib/shared/plural";

const pct = (f: number, dp = 2): string => `${(f * 100).toFixed(dp)}%`;

/** `stabilityPool.P()` at deploy. P only ever scales down from here, so the
 *  reading that fits a card column is the fraction of deploy still standing —
 *  raw, P is a 36-digit integer that runs past the column on both cards. This
 *  is the DISPLAY form only: the Prov receipt beside it carries the raw value
 *  unchanged. BigInt throughout, since 1e36 is far outside Number's exact
 *  range and a Number round-trip would move the digits it is meant to show. */
const P_AT_DEPLOY = BigInt("1" + "0".repeat(36));
/** Decimal places kept in the fraction. */
const P_SCALE = BigInt("1" + "0".repeat(10));

function formatSpP(raw: string): string {
  let p: bigint;
  try {
    p = BigInt(raw);
  } catch {
    return raw;
  }
  if (p === P_AT_DEPLOY) return "1";
  if (p <= BigInt(0)) return "0";
  const scaled = (p * P_SCALE) / P_AT_DEPLOY;
  if (scaled === BigInt(0)) {
    // Liquidations have taken P below 1e-10 of deploy — state the order of
    // magnitude rather than ten zeros after the point.
    return `~1e${p.toString().length - 37}`;
  }
  const s = scaled.toString().padStart(11, "0");
  const frac = `${s.slice(0, s.length - 10)}.${s.slice(-10)}`.replace(/0+$/, "").replace(/\.$/, "");
  return frac;
}

function MarketCard({
  chain,
  book,
  block,
  deployment,
}: {
  chain: PolarisMarketChainState | null;
  book: PolarisMarketBook | null;
  /** The block the board's read stands at. */
  block: number | null;
  deployment: PolarisDeployment;
}) {
  // A closed testnet (ui-jobs 621): a failed head read is expected, and the
  // card points at the index's last state.
  const closed = deployment.lifecycle?.state === "closed";
  // The market's collateral in dollars: the shown product at the composed
  // curve × ETH/USD price, the board's block named (ui-jobs 743).
  const collUsd = chain
    ? polarisPethUsd(deployment, {
        what: "The market's collateral in USD",
        words: POLARIS_CDP_NOTES.marketCollateralUsd,
        coll: chain.totalColl,
        amountNote: "the market's total collateral, peg stability module (PSM) shares included",
        curve: chain.price.curve,
        ethUsd: chain.price.ethUsd,
        ethState: chain.price.ethState,
        block,
        via: "GET /api/chain/polaris/markets · the market board's prices",
      })
    : null;
  const market = (chain?.market ?? book?.market) as PolarisMarket;
  const cfg = POLARIS_MARKET_CONFIG[market];
  const stable = cfg.stable.symbol;
  const unit = market === "usdp" ? "USD" : "oz gold";
  return (
    <div className="rounded-xl bg-raised px-4 py-3.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-foreground">{cfg.label}</span>
        <span className="text-[11px] text-rb-500">
          mints {stable}, tracking {cfg.tracks}
        </span>
      </div>

      {chain ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            <Stat
              label="Collateral in positions, now"
              note={
                <>
                  {collUsd ? (
                    <Prov info={collUsd.prov} value={formatUsdValue(collUsd.usd)}>
                      <span>{formatUsdValue(collUsd.usd)}</span>
                    </Prov>
                  ) : (
                    "no dollar figure"
                  )}{" "}
                  · the market&rsquo;s total, peg stability module (PSM) shares included
                </>
              }
            >
              <Prov info={liveTotalProv(deployment, "coll", market)} value={formatExact(chain.totalColl)}>
                <AmountText value={chain.totalColl} format="compact" /> pETH
              </Prov>
            </Stat>
            <Stat label="Debt across positions, now" note="the market's total, PSM shares included">
              <Prov info={liveTotalProv(deployment, "debt", market)} value={formatExact(chain.totalDebt)}>
                <AmountText value={chain.totalDebt} format="compact" /> {stable}
              </Prov>
            </Stat>
            <Stat
              label="Rate in force"
              note={
                <>
                  primary{" "}
                  <Prov info={liveRateProv(deployment, "primary", market, true)} value={pct(chain.primaryRate)}>
                    {pct(chain.primaryRate)}
                  </Prov>{" "}
                  + secondary{" "}
                  <Prov info={liveRateProv(deployment, "secondary", market, true)} value={pct(chain.secondaryRate)}>
                    {pct(chain.secondaryRate)}
                  </Prov>
                </>
              }
            >
              <Prov
                info={liveRateProv(deployment, "combined", market, true, {
                  primary: chain.primaryRate,
                  secondary: chain.secondaryRate,
                })}
                value={pct(chain.interestRate)}
              >
                {pct(chain.interestRate)}
              </Prov>
            </Stat>
            <Stat label="Mode">
              <Prov info={liveModeProv(deployment, market, true)} value={chain.defensiveMode ? "defensive" : "normal"}>
                {chain.defensiveMode ? "defensive" : "normal"}
              </Prov>
              <span className="ml-1 text-rb-500">
                · reserve-to-debt{" "}
                <Prov info={liveReserveRatioProv(deployment, market, true)} value={chain.reserveToDebtRatio.toFixed(4)}>
                  {chain.reserveToDebtRatio.toFixed(2)}
                </Prov>
              </span>
            </Stat>
            <Stat
              label="Minimum ratio"
              note={
                chain.defensiveMode && chain.defensiveMcr > 0 ? (
                  <>
                    a new position needs{" "}
                    <Prov info={liveDefensiveMcrProv(deployment, market, true)} value={pct(chain.defensiveMcr, 0)}>
                      {pct(chain.defensiveMcr, 0)}
                    </Prov>{" "}
                    to open
                  </>
                ) : undefined
              }
            >
              <Prov info={liveMcrProv(deployment, chain.defensiveMode, market, true)} value={pct(chain.mcr, 0)}>
                {pct(chain.mcr, 0)}
              </Prov>
            </Stat>
            <Stat
              label="Earn Pool"
              note={
                <>
                  each {stable} deposited when the pool opened is now worth{" "}
                  <Prov info={liveSpPProv(deployment, market)} value={chain.spP}>
                    {formatSpP(chain.spP)}
                  </Prov>{" "}
                  {stable}; the rest paid off liquidated debt and came back to the depositor as pETH
                </>
              }
            >
              <Prov info={liveSpDepositsProv(deployment, market)} value={formatExact(chain.spDeposits)}>
                <AmountText value={chain.spDeposits} format="compact" /> {stable}
              </Prov>
            </Stat>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            <Stat label={`pETH in ${stable}`}>
              <Prov
                info={livePethInDebtProv(
                  deployment,
                  market,
                  true,
                  block,
                  chain.price.xauState,
                  chain.price.ethState,
                  chain.price,
                )}
                value={formatExact(chain.price.pethInDebt)}
              >
                <AmountText value={chain.price.pethInDebt} /> {unit}
              </Prov>
            </Stat>
            <Stat label="pETH in ETH">
              <Prov info={liveCurvePriceProv(deployment, true, block)} value={formatExact(chain.price.curve)}>
                {chain.price.curve.toFixed(4)} ETH
              </Prov>
            </Stat>
            <Stat label={market === "usdp" ? "ETH/USD" : "ETH/USD · XAU/USD"}>
              <Prov
                info={liveMedianiserProv(deployment, "eth", true, block, chain.price.ethState)}
                value={formatExact(chain.price.ethUsd)}
              >
                {formatUsdValue(chain.price.ethUsd)}
              </Prov>
              {chain.price.xauUsd != null && (
                <>
                  <span className="mx-1 text-rb-400">·</span>
                  <Prov
                    info={liveMedianiserProv(deployment, "xau", true, block, chain.price.xauState)}
                    value={formatExact(chain.price.xauUsd)}
                  >
                    {formatUsdValue(chain.price.xauUsd)}
                  </Prov>
                </>
              )}
            </Stat>
          </div>
        </>
      ) : (
        <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500" data-chain-unanswered="">
          {closed ? (
            <>
              The chain did not answer on this read, so the market&rsquo;s figures are withheld.
              {book ? (
                <>
                  {" "}
                  The book below is the index&rsquo;s last state{" "}
                  <span className="text-rb-400">
                    · <BlockRef block={book.lastScannedBlock || book.lastEventBlock} chainId={POLARIS_CHAIN_ID} />
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <>
              The chain did not answer on this read, so the market&rsquo;s figures are withheld rather than estimated.
            </>
          )}
        </p>
      )}

      <div className="mt-3 border-t border-rb-200/60 pt-3 dark:border-rb-800/60">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-foreground">The book, as indexed</span>
          <LearnMore content={polarisModal("liquidation")} inline />
        </div>
        {book ? (
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <Stat label="Positions">
              <Prov
                info={bookCountProv(
                  "Positions ever opened",
                  market,
                  "Open, closed and liquidated, by the last CDPUpdated's operation.",
                  POLARIS_CDP_NOTES.positionsOpened,
                )}
              >
                {printCount(book.openCount + book.closedCount + book.liquidatedCount)}
              </Prov>
              <span className="ml-1 text-rb-500">
                · {printCount(book.openCount)} open, {printCount(book.closedCount)} closed,{" "}
                {printCount(book.liquidatedCount)} liquidated
              </span>
            </Stat>
            <Stat
              label="Open positions, at their last event"
              note="each position as its last event wrote it; the market's totals above add what is pending since"
            >
              <Prov info={openBookProv("coll", market)} value={formatExact(book.openColl)}>
                <AmountText value={book.openColl} format="compact" /> pETH
              </Prov>
              <span className="mx-1 text-rb-400">·</span>
              <Prov info={openBookProv("debt", market)} value={formatExact(book.openDebt)}>
                <AmountText value={book.openDebt} format="compact" /> {stable}
              </Prov>
            </Stat>
            {book.psmMintCount != null && (
              <Stat
                label="Peg stability module (PSM)"
                note={`direct ${stable} mints and redemptions against pETH, shared by every open position`}
              >
                <Prov
                  info={bookCountProv(
                    "Mints and redemptions at the peg stability module (PSM)",
                    market,
                    "Minted and Redeemed logs on the market's PSM.",
                    POLARIS_CDP_NOTES.psmTrades,
                  )}
                >
                  {printCount(book.psmMintCount)} mints · {printCount(book.psmRedeemCount ?? 0)} redemptions
                </Prov>
              </Stat>
            )}
            {book.liquidationCount != null && (
              <Stat label="Liquidations">
                <Prov
                  info={bookCountProv(
                    "Liquidations",
                    market,
                    "Liquidation logs on the market's cdpManager.",
                    POLARIS_CDP_NOTES.liquidations,
                  )}
                >
                  {printCount(book.liquidationCount)}
                </Prov>
              </Stat>
            )}
            {book.spDepositOps != null && (
              <Stat label="Earn Pool operations" note="deposits, withdrawals and gain claims">
                <Prov
                  info={bookCountProv(
                    "Earn Pool operations",
                    market,
                    "DepositOperation logs on the market's Earn Pool: deposits, withdrawals and gain claims.",
                    POLARIS_CDP_NOTES.earnPoolMoves,
                  )}
                >
                  {printCount(book.spDepositOps)}
                </Prov>
              </Stat>
            )}
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-relaxed text-rb-500">
            The index has not answered for this market yet, so the book is withheld rather than estimated. The chain
            figures above stand on their own.
          </p>
        )}
        <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
          <Link href={`${deployment.basePath}?market=${market}`} className={FOOT_LINK}>
            Browse the {stable} positions
          </Link>
        </p>
      </div>
    </div>
  );
}

export function PolarisMarketsView({
  deployment,
  chain,
  book,
}: {
  deployment: PolarisDeployment;
  chain: PolarisMarketsChainResponse;
  book: PolarisBook;
}) {
  const closed = deployment.lifecycle?.state === "closed";
  const registry = useReceiptRegistry();
  // Focus (ui-jobs 557): the markets whose stablecoin or collateral is in focus.
  const scoped = useScopedRows(
    [...POLARIS_MARKETS],
    (m) => polarisMarketKeys(deployment, m),
    () => POLARIS_CHAIN_ID,
  );
  // The gold price is the XAU/USD medianiser's fallback (ui-jobs 921).
  const xauFallback = chain.markets.find((m) => m.market === "goldp")?.price.xauState === "fallback";
  if (chain.chainStale && book.bookStale) {
    return (
      <div className="py-12 text-center text-rb-500">
        <p className="mb-1">Couldn&apos;t read Polaris&apos;s markets from Sepolia, and the index did not answer.</p>
        <p className="text-sm">
          {closed
            ? "The index holds this testnet's last state and shows it once it answers. Try again shortly."
            : "This view is a live contract read with no cached fallback. It shows nothing. Try again shortly."}
        </p>
      </div>
    );
  }
  return (
    <ProvReceiptsScope registry={registry}>
      <section>
        <h2 className="text-sm font-semibold text-foreground">The two markets</h2>
        <ScopeNote scoped={scoped} noun={["market", "markets"]} className="mt-2" />
        <div className="mt-3 grid gap-3 lg:grid-cols-2" {...scoped.listProps}>
          {scoped.rows.map((market) => (
            <MarketCard
              deployment={deployment}
              key={market}
              chain={chain.markets.find((m) => m.market === market) ?? null}
              block={chain.blockNumber > 0 ? chain.blockNumber : null}
              book={book.markets.find((m) => m.market === market) ?? null}
            />
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-rb-500">
          Both markets mint against the same collateral, pETH, which ETH buys from the protocol&rsquo;s bonding curve at
          a price that rises as ETH enters it. They differ in the unit they price it in: USDp values it through the
          ETH/USD medianiser, GOLDp through ETH/USD and XAU/USD, so a GOLDp debt is a claim on ounces of gold. A
          medianiser asks its oracles that are flagged live; with none flagged live it answers its last accepted price.
          {xauFallback && (
            <span data-polaris-xau-fallback="">
              {" "}
              None of the XAU/USD medianiser&rsquo;s oracles is flagged live now, so the gold price is that
              medianiser&rsquo;s last accepted price.
            </span>
          )}{" "}
          The rate is a primary rate, which moves with mints and redemptions at the peg stability module (PSM), plus a
          secondary rate that rises with the market&rsquo;s debt-to-reserve ratio. A market whose reserve-to-debt ratio
          falls below 1.10 enters defensive mode: borrowing, withdrawing and closing with debt are blocked, and a new
          position needs 150% to open. The Earn Pool is what absorbs a liquidation&rsquo;s debt; each deposit in it is
          listed under{" "}
          <Link href={polarisPaths(deployment).deposits} className={INLINE_LINK}>
            Earn Pool
          </Link>
          . Floor Loans lend WETH against fpETH and are listed under{" "}
          <Link href={polarisPaths(deployment).loans} className={INLINE_LINK}>
            Floor Loans
          </Link>
          . fpETH is the floor part of pETH. Its price in WETH only rises, so a loan against it cannot be liquidated.
        </p>
      </section>
      <ProvenanceInfoTabs className="mt-6" />
    </ProvReceiptsScope>
  );
}
