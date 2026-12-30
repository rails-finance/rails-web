"use client";

// The MakerDAO PROTOCOL view (/makerdao/system) — the Vat's balance sheet,
// decomposed by ilk.
//
// The shipped exemplars are Aave's market roster and the Liquity family's branch
// rates + redemption queue. Neither shape survives contact with Maker, and this
// view is what's left once you ask what it could honestly assert:
//
//   • The Aave roster's spine is "utilisation drives the rate". Maker has no
//     depositors to draw from and no curve — `duty` is governance-set, Jug.base
//     is 0 — and `debt ÷ line` is a tautology wherever the DssAutoLine runs,
//     since it holds line at debt + gap. So there is no utilisation column here.
//     The ceiling gets a STATE instead, because "can more be drawn" is the real
//     question and its answer is a governance posture, not a market reading.
//   • The Liquity forks' spine is "borrowers set their rate, and the queue
//     orders by it". Maker has no redemptions and one duty per ilk that every
//     vault pays. No choice, nothing to order, no queue.
//   • Both molds also assume the rows are PEERS competing for one borrower.
//     Maker's aren't: ~94% of the debt is minted by modules no wallet can open a
//     vault in. Saying so IS the view — it's the reason /makerdao's roster is
//     thousands of vaults against a system of billions.
//
// So the three sections are the ones Maker does have: the Vat's own identity
// (checked live, exact), what mints the DAI, and every ilk on the terms
// governance set for it.
//
// Framing follows the house: present, don't rank. No score, no risk valence. The
// one red is the reconcile FAILING — a fact about this read not accounting for
// every DAI in existence, not a judgement about anyone's position.

import { TokenPairIcons } from "@/components/shared/token-pair-icons";
import {
  DATA_TABLE_PILL,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { serverReadAt, stampHeadRead, type ServerRead } from "@/lib/shared/server-head-read";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { RatioBar } from "@/components/shared/ratio-bar";
import {
  systemDebtProv,
  globalLineProv,
  globalFillProv,
  viceProv,
  vowSurplusProv,
  vowSinProv,
  vatLiveProv,
  reconcileProv,
  ilkDebtTotalProv,
  rosterProv,
  ilkDebtProv,
  ilkShareProv,
  ilkGroupProv,
  groupTotalProv,
  groupShareProv,
  userVaultShareProv,
  ceilingProv,
  availableProv,
  systemMatProv,
  systemFeeProv,
  systemDustProv,
  systemChopProv,
  systemOsmPriceProv,
  systemPriceCapProv,
  systemAuctionStopProv,
} from "@/lib/makerdao/system-provenance";
import { Stat } from "@/components/shared/stat";
import { ilkDebtMeta, type MakerIlkGroup } from "@/lib/makerdao/asset-catalog";
import { decimalSub, formatExactFromString, formatTinyNonZero, formatUsdValue, shiftDecimal } from "@/lib/utils/format";
import { priceDigits } from "@/lib/shared/price-operand";
import { figureReceipt, readReceipt } from "@/lib/shared/figure-receipt";
import type { MakerIlkRow, MakerSystemChainResponse, MakerCeilingState } from "@/lib/sources/chain/makerdao-system";
import { AmountText } from "@/components/shared/amount-text";
import { INLINE_LINK, INPLACE_TEXT } from "@/lib/shared/ui-grammar";
import { makerIlkHref } from "@/lib/makerdao/ilk-page";
import { usdPrice } from "@/lib/makerdao/price-format";

const DEBT_SYMBOL = "DAI";

// A percentage with the codebase's false-zero guard applied — a non-zero
// magnitude must never render as "0". `formatNumber` self-
// applies this, but a hand-rolled toFixed bypasses it, and this page has two
// places where it bites for real:
//   • the delisted ilks hold a wei of debt each, so their share of the system is
//     ~1e-26 — "0.0%" would say they hold nothing, when holding something is the
//     entire reason they are on the page.
//   • several wound-down ilks carry a duty a hair above 1 ray; "0.00%" would say
//     that debt is free.
const pctOf = (x: number, dp: number) => {
  const p = x * 100;
  const s = p.toFixed(dp);
  if (p !== 0 && parseFloat(s) === 0) return `${formatTinyNonZero(p)}%`;
  return `${s}%`;
};
const ratio = (x: number) => pctOf(x, 1);
const feePct = (x: number) => pctOf(x, 2);

// A price as the vault pages print it (usdPrice: three significant digits
// under $1, so LSEV2-SKY-A's cap and oracle read $0.0250 and $0.0447; ui-jobs
// 896), cents from $1 up.
const priceUsd = (x: number) => (x > 0 ? usdPrice(x, formatUsdValue) : formatUsdValue(x));

/** How the groups are titled and, more importantly, what they MEAN — the reason
 *  a 100% mat and a 0% fee on a $5bn row are not risk settings. */
const GROUP_META: Record<MakerIlkGroup, { label: string; blurb: string }> = {
  vault: {
    label: "Vaults",
    blurb:
      "The collateral types a wallet can open a vault in: lock collateral, draw DAI, pay the fee, get liquidated if the ratio slips. These are the only rows where the liquidation ratio, the fee and the dust floor are risk settings someone chose.",
  },
  psm: {
    label: "Peg stability modules",
    blurb:
      "Swap DAI for a stablecoin at par, 1:1, out of inventory the module holds. The DAI is minted the moment someone swaps in. Nobody borrows here, so the 100% ratio and 0% fee below are not lenient settings; they are the absence of a loan to price.",
  },
  allocator: {
    label: "Allocators",
    blurb:
      "Protocol-owned credit lines. Governance grants each allocator a ceiling and it mints DAI to fund strategies it operates. The same absence of risk settings as the PSM, for the same reason: no user is on the other side.",
  },
  rwa: {
    label: "Real-world assets",
    blurb:
      "A single token stands in for an off-chain credit agreement. The price is a nominal valuation governance posts, not a market quote, which is why these figures run to eight digits against one unit of collateral.",
  },
  d3m: {
    label: "Direct deposit",
    blurb:
      "D3M modules mint DAI into another lending protocol to target a rate there, unwinding as that rate moves. Teleport is the cross-domain fast-withdrawal ilk.",
  },
  delisted: {
    label: "Delisted",
    blurb:
      "Wound down and dropped from the IlkRegistry, but the Vat keeps an ilk's slot forever, and each of these still carries a wei of debt nobody will ever repay, since clearing it costs more gas than it settles. They are on this page because the Vat's identity does not close without them.",
  },
};

const CEILING_LABEL: Record<MakerCeilingState, string> = {
  auto: "Auto",
  fixed: "Fixed",
  stusds: "stUSDS",
  closed: "Closed",
  dormant: "Dormant",
};

/** Neutral chip — informational, never a valence. */
function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center ${DATA_TABLE_PILL} px-1.5 py-0.5 text-[11px] font-medium`}>
      {children}
    </span>
  );
}

// ── Section 1 — the Vat ──────────────────────────────────────────────────────

/** Every DAI in existence, against the one ceiling that isn't an artifact. */
function VatCard({ data, readBy }: { data: MakerSystemChainResponse; readBy?: ServerRead | null }) {
  return (
    <div className="rounded-xl bg-raised px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">The Vat</span>
        <span className="text-[11px] text-rb-500">
          <Prov info={stampHeadRead(vatLiveProv(), readBy)}>{data.live ? "live" : "shut down"}</Prov>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {/* The unit rides in the children throughout this view, so no `symbol`
            prop — the receipts row renders display + symbol and would double
            it. `value` still carries the exact figure behind the compact one. */}
        <Stat label="DAI in existence">
          <Prov {...readReceipt(stampHeadRead(systemDebtProv(), readBy), data.debtDai, data.exact?.debtDai)}>
            <AmountText value={data.debtDai} format="compact" /> {DEBT_SYMBOL}
          </Prov>
        </Stat>
        <Stat label="Global ceiling">
          <Prov {...readReceipt(stampHeadRead(globalLineProv(), readBy), data.lineDai, data.exact?.lineDai)}>
            <AmountText value={data.lineDai} format="compact" /> {DEBT_SYMBOL}
          </Prov>
        </Stat>
      </div>

      {data.globalFill != null && (
        <div className="mt-3">
          <RatioBar fill={Math.min(1, data.globalFill)} ticks={[]} />
          <div className="mt-1.5 text-[11px] text-rb-500">
            <Prov
              {...readReceipt(
                stampHeadRead(
                  globalFillProv(
                    priceDigits(data.debtDai, data.exact?.debtDai),
                    priceDigits(data.lineDai, data.exact?.lineDai),
                  ),
                  readBy,
                ),
                data.globalFill,
                undefined,
                { percent: true },
              )}
            >
              {ratio(data.globalFill)}
            </Prov>{" "}
            of the global ceiling drawn
          </div>
        </div>
      )}

      <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
        The Vat&apos;s internal ledger, not DAI&apos;s token supply: the ERC-20 figure is only the portion withdrawn
        through a Join. Governance sets the global ceiling directly, so unlike a per-ilk line it measures something. DAI
        and USDS are one unit in the Vat. This page labels LockStake collateral types&apos; debt USDS, the others DAI.
      </p>
    </div>
  );
}

/** The spine: the Vat's own identity, checked live and in full. */
function ReconcileCard({ data, readBy }: { data: MakerSystemChainResponse; readBy?: ServerRead | null }) {
  return (
    <div className="rounded-xl bg-raised px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">Every DAI accounted for</span>
        <span className="text-[11px] text-rb-500">
          <Prov
            info={stampHeadRead(
              rosterProv(data.ilks.filter((i) => i.cls != null).length, data.ilks.filter((i) => i.cls == null).length),
              readBy,
            )}
          >
            {data.ilks.length} collateral types
          </Prov>
        </span>
      </div>

      <div className="mt-3 space-y-1.5 text-xs tabular-nums">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-rb-500">every collateral type&apos;s debt, added up</span>
          <Prov
            {...readReceipt(
              stampHeadRead(ilkDebtTotalProv(data.ilks.length), readBy),
              data.ilkDebtTotalDai,
              data.exact?.ilkDebtTotalDai,
            )}
          >
            <AmountText value={data.ilkDebtTotalDai} format="compact" />
          </Prov>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-rb-500">+ uncollateralized</span>
          <Prov {...readReceipt(stampHeadRead(viceProv(), readBy), data.viceDai, data.exact?.viceDai)}>
            <AmountText value={data.viceDai} format="compact" />
          </Prov>
        </div>
        <div className="flex items-baseline justify-between gap-2 border-t border-rb-200 pt-1.5 dark:border-rb-700">
          <span className="text-foreground">= DAI in existence</span>
          <Prov {...readReceipt(stampHeadRead(systemDebtProv(), readBy), data.debtDai, data.exact?.debtDai)} echo>
            <AmountText value={data.debtDai} format="compact" />
          </Prov>
        </div>
      </div>

      <div className="mt-2.5 text-[11px] leading-relaxed">
        <Prov
          info={stampHeadRead(
            reconcileProv(data.reconciles, data.ilks.length, {
              debts: allDebtOf(data),
              unbacked: priceDigits(data.viceDai, data.exact?.viceDai),
              all: priceDigits(data.debtDai, data.exact?.debtDai),
            }),
            readBy,
          )}
        >
          {data.reconciles ? (
            <span className="text-rb-500">
              The parts add up to the total, checked to the last unit before anything is rounded.
            </span>
          ) : (
            <span className="text-red-500">
              Does not reconcile: <AmountText value={Math.abs(data.residualDai)} /> {DEBT_SYMBOL} of the Vat&apos;s
              total is unaccounted for below. A collateral type carrying debt is missing from this read.
            </span>
          )}
        </Prov>
      </div>
    </div>
  );
}

/** Where the uncollateralized DAI is charged. */
function VowCard({ data, readBy }: { data: MakerSystemChainResponse; readBy?: ServerRead | null }) {
  return (
    <div className="rounded-xl bg-raised px-4 py-3.5">
      <span className="text-xs font-semibold text-foreground">The Vow</span>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        <Stat label="Surplus buffer">
          <Prov
            {...readReceipt(stampHeadRead(vowSurplusProv(), readBy), data.vowSurplusDai, data.exact?.vowSurplusDai)}
          >
            <AmountText value={data.vowSurplusDai} format="compact" /> {DEBT_SYMBOL}
          </Prov>
        </Stat>
        <Stat label="Sin charged">
          <Prov {...readReceipt(stampHeadRead(vowSinProv(), readBy), data.vowSinDai, data.exact?.vowSinDai)}>
            <AmountText value={data.vowSinDai} format="compact" /> {DEBT_SYMBOL}
          </Prov>
        </Stat>
      </div>

      <p className="mt-2.5 text-[11px] leading-relaxed text-rb-500">
        Every DAI of the uncollateralized total is charged here as <code>sin</code> in the same call that mints it: a
        debt the protocol owes itself, from liquidation shortfalls and the savings rate&apos;s accrual. The surplus
        buffer, built from stability fees and penalties, is what heals it.
      </p>
    </div>
  );
}

// ── Section 2 — what mints the DAI ───────────────────────────────────────────

function CompositionBar({ data }: { data: MakerSystemChainResponse }) {
  // Neutral throughout: this is a composition, not a ranking. The vault segment
  // reads as the app's interaction blue only because it's the one that links.
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-rb-100 dark:bg-rb-800">
      {data.groups
        .filter((g) => (g.share ?? 0) > 0)
        .map((g) => (
          <div
            key={g.group}
            className={g.group === "vault" ? "bg-blue-500" : "bg-rb-300 dark:bg-rb-600"}
            style={{ width: `${(g.share ?? 0) * 100}%` }}
            title={`${GROUP_META[g.group].label}: ${ratio(g.share ?? 0)}`}
          />
        ))}
    </div>
  );
}

// ── Section 3 — the ilk roster ───────────────────────────────────────────────

/** The protocol an ilk wraps, by its name, for the row's second mark: a PSM
 *  is MakerDAO's own; a direct deposit or an allocator names the protocol it
 *  lends through; a Uniswap pool share names Uniswap. Null where none applies
 *  or the protocol has no mark. */
function ilkMarkSymbol(row: MakerIlkRow): string {
  // A PSM's gem is the stablecoin its name carries ("LITE-PSM-USDC-A" holds
  // USDC, though the registry's symbol reads "LITE"); PAX is now USDP.
  const psm = row.ilk.match(/^(?:LITE-)?PSM-([A-Z]+)-/)?.[1];
  if (psm) return psm === "PAX" ? "USDP" : psm;
  return row.collateralSymbol;
}

function ilkProtocol(ilk: string): string | null {
  if (/^(LITE-)?PSM-/.test(ilk)) return "makerdao";
  if (/^DIRECT-SPARK-MORPHO/.test(ilk)) return "morpho";
  if (/^DIRECT-(SPK-)?AAVE/.test(ilk)) return "aave-v3";
  if (/^(DIRECT-SPARK|ALLOCATOR-SPARK)/.test(ilk)) return "spark";
  if (/^DIRECT-COMPV2/.test(ilk)) return "compound-v2";
  if (/^GUNIV3/.test(ilk)) return "uniswap-v3";
  if (/^UNIV2/.test(ilk)) return "uniswap";
  return null;
}

/** Vat.Line − Vat.debt, in every digit where the read sent both. */
const globalRoomOf = (d: MakerSystemChainResponse): string => {
  const { lineDai, debtDai } = d.exact ?? {};
  return formatExactFromString(lineDai && debtDai ? decimalSub(lineDai, debtDai) : null, d.lineDai - d.debtDai);
};

/** What every collateral type owes, in every digit where the read sent them. */
const allDebtOf = (d: MakerSystemChainResponse): string => priceDigits(d.ilkDebtTotalDai, d.exact?.ilkDebtTotalDai);

/** The penalty in the Dog's chop (1.13 → 0.13). */
const penaltyOf = (chop?: string) => (chop ? decimalSub(chop, "1") : null);

function IlkRow({
  row,
  globalRoom,
  allDebt,
  readBy,
}: {
  row: MakerIlkRow;
  /** Vat.Line − Vat.debt, the room every ilk's Drawable is held to, as a receipt keys it. */
  globalRoom: string;
  /** What every collateral type owes, as a receipt keys it. */
  allDebt: string;
  readBy?: ServerRead | null;
}) {
  const debtDigits = shiftDecimal(row.debtRad, 45);
  const showPrice = row.priceUsd != null && (row.group === "vault" || row.group === "rwa");

  // A user vault type's whole row opens its ilk page (D4, ui-jobs 893).
  const href = row.userVaultType ? makerIlkHref(row.ilk) : undefined;

  // A LockStake ilk's figures are labelled USDS; the others stay unlabelled
  // under the page's DAI (ui-jobs 896).
  const unit = ilkDebtMeta(row.ilk).symbol;
  const rowUnit = unit !== DEBT_SYMBOL ? <> {unit}</> : null;
  return (
    <DataTableRow data-maker-ilk={row.ilk} href={href}>
      {/* Ilk */}
      <DataTableCell rowHeader className="min-w-0">
        <div className="flex items-center gap-2.5">
          <TokenPairIcons first={{ symbol: ilkMarkSymbol(row) }} protocol={ilkProtocol(row.ilk)} fixed />
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              {href ? (
                <DataTableRowLink href={href} className="truncate">
                  {row.ilk}
                </DataTableRowLink>
              ) : (
                <Prov info={stampHeadRead(ilkGroupProv(row.ilk, row.cls), readBy)}>
                  <span className="truncate text-foreground">{row.ilk}</span>
                </Prov>
              )}
              <span className="shrink-0 text-[11px] text-rb-500">{row.collateralSymbol}</span>
            </div>
            {showPrice && (
              <div className="mt-0.5 text-[11px] tabular-nums text-rb-500">
                <Prov
                  {...readReceipt(
                    stampHeadRead(
                      systemOsmPriceProv(
                        row.ilk,
                        row.collateralSymbol,
                        row.matRatio != null ? ratio(row.matRatio) : null,
                      ),
                      readBy,
                    ),
                    row.priceUsd as number,
                  )}
                >
                  {priceUsd(row.priceUsd as number)}
                </Prov>
                {row.priceCap && (
                  <>
                    {" "}
                    <Prov
                      {...readReceipt(
                        stampHeadRead(systemPriceCapProv(row.ilk, row.collateralSymbol), readBy),
                        row.priceCap.capUsd,
                        row.priceCap.capExact,
                      )}
                    >
                      <span>
                        capped at {priceUsd(row.priceCap.capUsd)} by governance
                        {row.priceCap.oracleUsd != null ? <>; oracle {priceUsd(row.priceCap.oracleUsd)}</> : null}
                      </span>
                    </Prov>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </DataTableCell>

      {/* Debt */}
      <DataTableCell label="Debt">
        <div className="tabular-nums text-foreground">
          <Prov
            {...readReceipt(
              stampHeadRead(ilkDebtProv(row.ilk, priceDigits(row.art, row.exact?.art), row.rate, unit), readBy),
              row.debtDai,
              debtDigits,
            )}
          >
            <AmountText value={row.debtDai} format="compact" />
            {rowUnit}
          </Prov>
        </div>
        {row.debtShare != null && row.debtShare > 0 && (
          <div className="mt-0.5 text-[11px] tabular-nums text-rb-500">
            <Prov
              {...readReceipt(
                stampHeadRead(ilkShareProv(row.ilk, priceDigits(row.debtDai, debtDigits), allDebt), readBy),
                row.debtShare,
                undefined,
                {
                  percent: true,
                },
              )}
            >
              {ratio(row.debtShare)}
            </Prov>
          </div>
        )}
      </DataTableCell>

      {/* Ceiling */}
      <DataTableCell label="Ceiling">
        <Prov info={stampHeadRead(ceilingProv(row.ilk, row.ceilingState), readBy)}>
          <Chip>{CEILING_LABEL[row.ceilingState]}</Chip>
        </Prov>
        {row.ceilingState !== "dormant" && row.ceilingState !== "closed" && (
          <div className="mt-0.5 text-[11px] tabular-nums text-rb-500">
            <Prov
              {...readReceipt(
                stampHeadRead(
                  availableProv(
                    row.ilk,
                    priceDigits(row.lineDai, row.exact?.lineDai),
                    priceDigits(row.debtDai, debtDigits),
                    globalRoom,
                  ),
                  readBy,
                ),
                row.availableDai,
                row.exact?.availableDai,
              )}
            >
              <AmountText value={row.availableDai} format="compact" />
              {rowUnit}
            </Prov>{" "}
            drawable
            {row.maxLineDai != null && (
              <>
                {" · "}
                <Prov
                  {...readReceipt(
                    stampHeadRead(ceilingProv(row.ilk, "auto"), readBy),
                    row.maxLineDai,
                    row.exact?.maxLineDai,
                  )}
                  echo
                >
                  <span>
                    up to <AmountText value={row.maxLineDai} format="compact" />
                    {rowUnit}
                  </span>
                </Prov>
              </>
            )}
          </div>
        )}
      </DataTableCell>

      {/* Fee */}
      <DataTableCell label="Fee" className="tabular-nums text-foreground">
        {row.stabilityFeeApr != null ? (
          <Prov {...figureReceipt(stampHeadRead(systemFeeProv(row.ilk), readBy), row.stabilityFeeApr * 100)}>
            {feePct(row.stabilityFeeApr)}
          </Prov>
        ) : (
          <span className="text-rb-400">—</span>
        )}
      </DataTableCell>

      {/* Liquidation — mat over chop */}
      <DataTableCell label="Liquidation">
        <div className="tabular-nums text-foreground">
          {row.matRatio != null ? (
            <Prov
              {...readReceipt(stampHeadRead(systemMatProv(row.ilk), readBy), row.matRatio, row.exact?.matRatio, {
                percent: true,
              })}
            >
              {ratio(row.matRatio)}
            </Prov>
          ) : (
            <span className="text-rb-400">—</span>
          )}
        </div>
        {row.chop != null && (
          <div className="mt-0.5 text-[11px] tabular-nums text-rb-500">
            <Prov
              {...readReceipt(
                stampHeadRead(systemChopProv(row.ilk), readBy),
                row.chop - 1,
                penaltyOf(row.exact?.chop),
                { percent: true },
              )}
            >
              +{feePct(row.chop - 1)}
            </Prov>{" "}
            penalty
          </div>
        )}
        {row.auctionStopped != null && row.auctionStopped > 0 && (
          <div className="mt-0.5 text-[11px] text-rb-500">
            <Prov
              info={stampHeadRead(systemAuctionStopProv(row.ilk, row.auctionStopped), readBy)}
              value={String(row.auctionStopped)}
            >
              auctions off
            </Prov>
          </div>
        )}
        {row.dustDai > 0 && (
          <div className="mt-0.5 text-[11px] tabular-nums text-rb-500">
            <Prov {...readReceipt(stampHeadRead(systemDustProv(row.ilk), readBy), row.dustDai, row.exact?.dustDai)}>
              <AmountText value={row.dustDai} format="compact" />
            </Prov>{" "}
            floor
          </div>
        )}
      </DataTableCell>
    </DataTableRow>
  );
}

function GroupSection({
  data,
  group,
  readBy,
}: {
  data: MakerSystemChainResponse;
  group: MakerIlkGroup;
  readBy?: ServerRead | null;
}) {
  const meta = GROUP_META[group];
  const total = data.groups.find((g) => g.group === group);
  const rows = useMemo(() => data.ilks.filter((r) => r.group === group), [data.ilks, group]);
  if (!total || rows.length === 0) return null;

  return (
    <div>
      {/* The group's head over its ilks on the house table (rails-ops ui-jobs
          539: D1, D6 cards below sm), unlinked, on the page's ground. */}
      <div className="mb-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs font-semibold text-foreground">{meta.label}</span>
          <span className="text-[11px] tabular-nums text-rb-500">
            <Prov
              {...readReceipt(
                stampHeadRead(groupTotalProv(meta.label.toLowerCase(), total.ilkCount), readBy),
                total.debtDai,
                total.exact?.debtDai,
              )}
            >
              <AmountText value={total.debtDai} format="compact" /> {DEBT_SYMBOL}
            </Prov>
            {total.share != null && (
              <span className="ml-1.5 text-rb-400">
                {/* Echo — the composition legend above owns this receipt. */}
                <Prov
                  {...figureReceipt(
                    stampHeadRead(
                      groupShareProv(
                        meta.label.toLowerCase(),
                        priceDigits(total.debtDai, total.exact?.debtDai),
                        allDebtOf(data),
                      ),
                      readBy,
                    ),
                    total.share * 100,
                  )}
                  echo
                >
                  {ratio(total.share)}
                </Prov>
              </span>
            )}
          </span>
        </div>
        <p className="mt-1.5 max-w-3xl text-[11px] leading-relaxed text-rb-500">{meta.blurb}</p>
      </div>

      <DataTable label={meta.label} stacked tableClassName="text-sm sm:min-w-[40rem]">
        <DataTableHead>
          <DataTableHeader label="Collateral type" />
          <DataTableHeader label="Debt" />
          <DataTableHeader label="Ceiling" />
          <DataTableHeader label="Fee" />
          <DataTableHeader label="Liquidation" />
        </DataTableHead>
        <DataTableBody>
          {rows.map((r) => (
            <IlkRow readBy={readBy} key={r.ilk} row={r} globalRoom={globalRoomOf(data)} allDebt={allDebtOf(data)} />
          ))}
        </DataTableBody>
      </DataTable>
    </div>
  );
}

// ── The view ─────────────────────────────────────────────────────────────────

const GROUPS: MakerIlkGroup[] = ["vault", "psm", "allocator", "rwa", "d3m", "delisted"];

export function MakerSystemView({ data }: { data: MakerSystemChainResponse }) {
  const readBy = serverReadAt(data.head, data.blockNumber);
  const registry = useReceiptRegistry();
  const [showAll, setShowAll] = useState(false);

  if (data.chainStale) {
    return (
      <div className="py-12 text-center text-rb-500">
        <p className="mb-1">Couldn&apos;t read MakerDAO&apos;s system state from chain.</p>
        <p className="text-sm">
          This view is a live contract read with no cached fallback, so when the read fails it shows nothing. Try again
          shortly.
        </p>
      </div>
    );
  }

  const vaultIlkCount = data.ilks.filter((r) => r.userVaultType).length;
  // The vaults are the point; the rest is the context that makes them
  // small. Show the first group and let the reader ask for the plumbing.
  const visible = showAll ? GROUPS : (["vault"] as MakerIlkGroup[]);

  return (
    <ProvReceiptsScope registry={registry}>
      <section>
        <h2 className="text-sm font-semibold text-foreground">The system</h2>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <VatCard readBy={readBy} data={data} />
          <ReconcileCard readBy={readBy} data={data} />
          <VowCard readBy={readBy} data={data} />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold text-foreground">What mints it</h2>
        <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-rb-500">
          Maker is not one market: it is a set of isolated collateral types that mint one currency against a shared
          ceiling. Most of them are not a place a wallet can borrow.
        </p>

        <div className="mt-3 rounded-xl bg-raised px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold text-foreground">
              {data.userVaultShare != null && (
                <Prov
                  {...figureReceipt(
                    stampHeadRead(
                      userVaultShareProv(
                        vaultIlkCount,
                        priceDigits(data.userVaultDebtDai, data.exact?.userVaultDebtDai),
                        allDebtOf(data),
                      ),
                      readBy,
                    ),
                    (data.userVaultShare ?? 0) * 100,
                  )}
                >
                  {ratio(data.userVaultShare)}
                </Prov>
              )}{" "}
              of Maker&apos;s debt is a user&apos;s vault
            </span>
            <span className="text-[11px] tabular-nums text-rb-500">
              <Prov
                {...readReceipt(
                  stampHeadRead(groupTotalProv("vaults", vaultIlkCount), readBy),
                  data.userVaultDebtDai,
                  data.exact?.userVaultDebtDai,
                )}
                echo
              >
                <AmountText value={data.userVaultDebtDai} format="compact" /> {DEBT_SYMBOL}
              </Prov>
            </span>
          </div>

          <div className="mt-3">
            <CompositionBar data={data} />
          </div>

          {/* The legend is where each group's share is FIRST stated, so these are
              the primary receipts; the group headers below echo them. */}
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
            {data.groups.map((g) => (
              <span key={g.group} className="inline-flex items-baseline gap-1.5 text-[11px] text-rb-500">
                <span
                  className={`inline-block h-1.5 w-1.5 shrink-0 translate-y-px rounded-full ${
                    g.group === "vault" ? "bg-blue-500" : "bg-rb-300 dark:bg-rb-600"
                  }`}
                />
                {GROUP_META[g.group].label}
                <span className="tabular-nums text-rb-400">
                  {g.share != null ? (
                    <Prov
                      {...figureReceipt(
                        stampHeadRead(
                          groupShareProv(
                            GROUP_META[g.group].label.toLowerCase(),
                            priceDigits(g.debtDai, g.exact?.debtDai),
                            allDebtOf(data),
                          ),
                          readBy,
                        ),
                        g.share * 100,
                      )}
                    >
                      {ratio(g.share)}
                    </Prov>
                  ) : (
                    "—"
                  )}
                </span>
              </span>
            ))}
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-rb-500">
            The rest is minted by modules. A Peg Stability Module (PSM) swaps DAI one for one with another stablecoin it
            holds. An Allocator is a credit line governance gives a Sky project to fund what it runs. A real-world-asset
            (RWA) type backs DAI with an off-chain loan, valued by governance. Those are Maker positions, but they are
            nobody&apos;s position: there is no owner, no health, nothing to explore. So{" "}
            <Link href="/ethereum/makerdao" className={INLINE_LINK}>
              the vault roster
            </Link>{" "}
            covers the {vaultIlkCount} collateral types above the line and states the rest here.
          </p>
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">The collateral types</h2>
          <button type="button" onClick={() => setShowAll((s) => !s)} className={`text-[11px] ${INPLACE_TEXT}`}>
            {showAll ? "Show vaults only" : `Show all ${data.ilks.length} collateral types`}
          </button>
        </div>
        <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-rb-500">
          Every collateral type on the terms governance set for it. There is no utilisation column. Maker mints DAI, so
          nothing here responds to how much is drawn. Where the DssAutoLine manages the ceiling it holds{" "}
          <code>line</code> just above debt, so <code>debt ÷ line</code> would only restate the gap.
        </p>
        <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-rb-500">
          Ceiling: Auto means the DssAutoLine raises and lowers it as debt moves; Fixed means governance set it and only
          a vote moves it; stUSDS means the stUSDS contract sets it from its deposits, under a governance cap; Closed
          means it is zero with debt still owed; Dormant means no ceiling and no debt.
        </p>

        <div className="mt-3 space-y-3">
          {visible.map((g) => (
            <GroupSection readBy={readBy} key={g} data={data} group={g} />
          ))}
        </div>
      </section>

      <ProvenanceInfoTabs className="mt-6" />
    </ProvReceiptsScope>
  );
}
