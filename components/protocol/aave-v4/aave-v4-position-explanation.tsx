"use client";

// The Explanation of Base's Aave V4 position card (zone Z1; Ethereum's page
// says these in its overview, its notice and its flows Explanation): a lead, then bullets
// under Holdings, Risk, Rate and History when two of them hold two or more
// bullets, the lead then standing as the first group's first bullet (rails-ops
// standards/prose-limits-and-zones.md 3.3). The words are
// content/aave-v4/event-prose.yaml's `position_words`; this file chooses which
// to say and draws each figure bold, with the receipt the card's cell gives
// the same figure (lib/aave-v4/position-provenance.ts). The mechanisms behind
// the figures (the collateral factor, the health factor, the risk premium,
// the spoke) are the card's "?" (`L5.position` in the same file).

import { fallText } from "@/lib/shared/price-fall";
import { type AaveV4UsdResult } from "@/lib/aave-v4/usd-receipt";
import { aaveV4SpokeSideUsd } from "@/lib/aave-v4/spoke-usd";
import { aaveV4NoFigureLine } from "@/lib/aave-v4/price-notes";
import { v4Apy } from "@/lib/aave-v4/rates";
import type { ReactNode } from "react";
import { type AaveSpokeCardInfo, liquidationBuffer, yearlyDebtCost } from "@/lib/aave-v4/spoke-cards";
import { fmtUsd, hfProseV4, fmtLiqPrice } from "@/lib/aave-v4/format";
import { formatCompact, factorText } from "@/lib/shared/format-compact";
import { useSpokeCollateralFactors } from "@/lib/aave-v4/use-spoke-collateral-factors";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { H, ProseExplainer } from "@/lib/shared/explainer-prose";
import { useEnsName } from "@/lib/ens/use-ens-names";
import type { ExternalActorSummary } from "@/lib/shared/external-actor";
import { positionWords, V4_WORDS } from "@/lib/aave-v4/event-templates";
import { positionNodes } from "@/lib/aave-v4/position-nodes";
import { interestBullet, joinSymbols, peaksBullet } from "@/components/protocol/aave-v4/aave-v4-position-lines";
import { arrangeByHeading } from "@/lib/shared/event-prose/nodes";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { useAaveV4BaseReserves, type AaveV4BaseReserves } from "@/lib/aave-v4/use-base-reserves";
import { aaveV4LiquidationTerms, aaveV4PastLinePlan } from "@/lib/aave-v4/liquidation-terms";
import { earlierTimes } from "@/lib/shared/latest-life";
import { liquidationNext, liquidationPct, sayKey } from "@/lib/shared/liquidation-next";
import {
  healthFactorProv,
  liqRatioProv,
  liqPriceProv,
  liqDropProv,
  COLL_USD_PROV,
  SUPPLY_USD_PROV,
  DEBT_USD_PROV,
  borrowRateProv,
  yearlyCostProv,
} from "@/lib/aave-v4/position-provenance";
import { printCount } from "@/lib/shared/plural";

const GROUPS = ["holdings", "risk", "rate", "history"] as const;
type Group = (typeof GROUPS)[number];
type Bullet = { group: Group; node: ReactNode };

const arrange = (bullets: Bullet[]) => {
  const heading: Record<Group, string> = {
    holdings: positionWords("heading_holdings"),
    risk: positionWords("heading_risk"),
    rate: positionWords("heading_rate"),
    history: positionWords("heading_history"),
  };
  return arrangeByHeading(bullets, GROUPS, (g) => heading[g]);
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The given assets' collateral factors on this spoke ("sUSDe at 92% and USDe
 *  at 93%"), and the one factor when there is one asset. Null when none is known. */
function cfList(symbols: string[], cfs: Map<string, number>): { text: string; single: number | null } | null {
  const known = symbols.filter((sym) => cfs.has(sym));
  if (known.length === 0) return null;
  const parts = known.map((sym) =>
    positionWords("cf_item", { symbol: aaveV4DisplaySymbol(sym), cf: factorText(cfs.get(sym)!) }),
  );
  const text =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} ${V4_WORDS.and} ${parts[parts.length - 1]}`;
  return { text, single: known.length === 1 && symbols.length === 1 ? cfs.get(known[0])! : null };
}

const usd = (n: number) => fmtUsd(n).display;

/** A read of the open position: a lead on what it holds and owes, then one
 *  bullet per fact under its heading. Every figure is read from the
 *  AaveSpokeCardInfo the card already computed. */
function openBullets(
  spoke: AaveSpokeCardInfo,
  baseReserves: AaveV4BaseReserves | null,
): { lead: ReactNode; bullets: Bullet[] } {
  const bullets: Bullet[] = [];
  const add = (group: Group, key: string, node: ReactNode | null) => {
    if (node) bullets.push({ group, node: <span key={key}>{node}</span> });
  };
  // Any live debt counts, priced or not, so "no debt" is said only at none.
  const supplyOnly = !spoke.owes;
  const supplyStr = joinSymbols(spoke.supplyingSymbols);
  const borrowStr = joinSymbols(spoke.borrowingSymbols);
  const supply_usd = <H>{explainUsd(aaveV4SpokeSideUsd(spoke, "supply"), spoke.totalSupplyUsd, SUPPLY_USD_PROV)}</H>;
  const debt_usd = <H>{explainUsd(aaveV4SpokeSideUsd(spoke, "debt"), spoke.totalDebtUsd, DEBT_USD_PROV)}</H>;
  const name = (s: string) => <span className="text-foreground/90 font-medium">{s}</span>;

  // Where a side has no figure its headline says why, and the lead names the
  // assets alone.
  const noPrices = (["supply", "debt"] as const).some((side) => {
    const r = aaveV4SpokeSideUsd(spoke, side);
    return r != null && r.prov == null;
  });

  // Its tokens would stand in for the dollars while the prices are out.
  const interest = spoke.oracleRead || spoke.interestPnl?.olderLeftOut ? interestBullet(spoke.interestPnl) : null;

  let lead: ReactNode;
  if (supplyOnly) {
    lead = supplyStr
      ? noPrices
        ? positionNodes("lead_supply_unpriced", { supply_assets: name(supplyStr) })
        : positionNodes("lead_supply", { supply_usd, supply_assets: name(supplyStr) })
      : positionNodes("lead_supply_bare", { supply_usd });
    add("holdings", "interest", interest);
    add("risk", "no-risk", positionNodes("no_debt"));
    if (spoke.borrowingPowerUsd > 1)
      add("risk", "power", positionNodes("capacity_no_debt", { capacity: usd(spoke.borrowingPowerUsd) }));
    add("history", "peaks", peaksBullet(spoke, true));
    add("history", "record", recordBullet(spoke));
    return { lead, bullets };
  }

  // The card's Collateral cell: the supplies enabled as collateral.
  const collStr = joinSymbols(spoke.supplyBreakdown.collateralSymbols);
  const coll_usd = (
    <H>{explainUsd(aaveV4SpokeSideUsd(spoke, "collateral"), spoke.supplyBreakdown.collateralUsd, COLL_USD_PROV)}</H>
  );
  lead =
    !supplyStr && borrowStr && spoke.totalSupplyUsd <= 0
      ? positionNodes("lead_debt_only", { debt_assets: name(borrowStr) })
      : (noPrices || spoke.collateralUnclear) && supplyStr && borrowStr
        ? positionNodes("lead_unpriced", { supply_assets: name(supplyStr), debt_assets: name(borrowStr) })
        : collStr && borrowStr
          ? positionNodes("lead", {
              coll_usd,
              coll_assets: name(collStr),
              debt_usd,
              debt_assets: name(borrowStr),
            })
          : positionNodes("lead_bare", { coll_usd, debt_usd });

  // ── Holdings ──
  add("holdings", "interest", interest);

  // ── Risk ──
  if (spoke.healthFactor != null) {
    const hf = (
      <H>
        <Prov info={healthFactorProv(spoke)}>{hfProseV4(spoke.healthFactor)}</Prov>
      </H>
    );
    add("risk", "hf", positionNodes("hf_only", { hf }));
  }
  const buf = liquidationBuffer(spoke);
  const single = buf.single;
  if (buf.atLine) {
    if (buf.sameAsset) add("risk", "liq", positionNodes("at_line_same"));
    else if (buf.borrowedCollateral) add("risk", "liq", positionNodes("at_line_borrowed"));
    else if (single?.against)
      add(
        "risk",
        "liq",
        positionNodes("at_line_against", {
          liq_symbol: aaveV4DisplaySymbol(single.symbol),
          against_symbol: aaveV4DisplaySymbol(single.against.symbol),
        }),
      );
    else if (single) add("risk", "liq", positionNodes("at_line", { liq_symbol: aaveV4DisplaySymbol(single.symbol) }));
    else add("risk", "liq", positionNodes("at_line_basket"));
  } else if (buf.dropPct != null && !buf.liquidatable) {
    const drop = (
      <H>
        <Prov info={liqDropProv(spoke.healthFactor)}>{fallText(buf.dropPct / 100)}</Prov>
      </H>
    );
    if (single?.against) {
      // Collateral and debt move together in dollars: the runway is read
      // against the debt asset.
      const debtSym = aaveV4DisplaySymbol(single.against.symbol);
      add(
        "risk",
        "liq",
        positionNodes("liq_against", {
          liq_symbol: aaveV4DisplaySymbol(single.symbol),
          against_symbol: debtSym,
          drop,
          liq_ratio: (
            <H>
              <Prov
                info={liqRatioProv(
                  aaveV4DisplaySymbol(single.symbol),
                  debtSym,
                  single.against.ratio,
                  spoke.healthFactor,
                )}
              >
                {single.against.liqRatio.toLocaleString("en-US", { maximumFractionDigits: 4 })} {debtSym}
              </Prov>
            </H>
          ),
        }),
      );
    } else if (single)
      add(
        "risk",
        "liq",
        positionNodes("liq_single", {
          liq_symbol: aaveV4DisplaySymbol(single.symbol),
          drop,
          liq_price: (
            <H>
              <Prov info={liqPriceProv(aaveV4DisplaySymbol(single.symbol), single.currentPrice, spoke.healthFactor)}>
                {fmtLiqPrice(single.liqPrice)}
              </Prov>
            </H>
          ),
        }),
      );
    else add("risk", "liq", positionNodes("liq_basket", { drop }));
  }
  // Room to borrow counts every debt, so none is stated while one has no
  // price; the debt's headline names it.
  if (spoke.borrowingPowerUsd > 1 && aaveV4SpokeSideUsd(spoke, "debt")?.prov !== null)
    add("risk", "power", positionNodes("capacity", { capacity: usd(spoke.borrowingPowerUsd) }));

  // ── Rate ──
  if (spoke.latestBorrowRate != null) {
    const rate = (
      <H>
        <Prov info={borrowRateProv(spoke.latestBorrowRate / 100)}>
          {(v4Apy(spoke.latestBorrowRate / 100) * 100).toFixed(2)}%
        </Prov>
      </H>
    );
    const y = yearlyDebtCost(spoke);
    const yearly =
      y && y.amount > 0 ? (
        <H>
          <Prov info={yearlyCostProv(spoke, spoke.latestBorrowRate / 100)}>{formatCompact(y.amount)}</Prov>{" "}
          {aaveV4DisplaySymbol(y.symbol)}
        </H>
      ) : null;
    // The rate names its asset where the position has borrowed more than one.
    const sym =
      (spoke.debtReserveHistory.length > 1 || spoke.latestBorrowRateAt) && spoke.latestBorrowRateSymbol
        ? `${aaveV4DisplaySymbol(spoke.latestBorrowRateSymbol)}${spoke.latestBorrowRateAt ?? ""}`
        : null;
    add(
      "rate",
      "rate",
      sym
        ? yearly
          ? positionNodes("rate_sym_yearly", { rate_symbol: sym, rate, yearly })
          : positionNodes("rate_sym", { rate_symbol: sym, rate })
        : yearly
          ? positionNodes("rate", { rate, yearly })
          : positionNodes("rate_plain", { rate }),
    );
  }

  // ── History ──
  add("history", "peaks", peaksBullet(spoke, true));
  add("history", "record", recordBullet(spoke));
  // A debt asset owed earlier and owed no more.
  const gone = spoke.debtReserveHistory.filter((r) => !spoke.borrowingSymbols.includes(r.symbol));
  if (gone.length > 0 && spoke.borrowingSymbols.length > 0 && !spoke.wasLiquidated)
    add(
      "history",
      "debt-mix",
      positionNodes("debt_mix", { gone_assets: joinSymbols(gone.map((r) => r.symbol)), debt_assets: borrowStr }),
    );
  // Past the line, said last so the room is known: four bullets in Risk with
  // the lead where it sits first there, eight in the pane with the lead
  // (prose-limits Z1).
  const pastRoom = () => {
    const risk = bullets.filter((b) => b.group === "risk").length;
    const leadInRisk = !bullets.some((b) => b.group === "holdings");
    return Math.min(4 - risk - (leadInRisk ? 1 : 0), 8 - 1 - bullets.length);
  };
  // Past the line on Base, where the hub page's reserve read carries the
  // spoke's liquidation terms (ui-jobs 908). Ethereum keeps the line
  // above until its terms are read. The bonus is stated as the reserves'
  // current terms, which a position's own dynamic config key can differ from
  // (ui-jobs 914 reads the position's); the dust rule, Aave's fee and the curve's maximum are the
  // card's "?" (L5.position, form past_line).
  const terms =
    buf.liquidatable && baseReserves && spoke.healthFactor != null && spoke.heldReserves
      ? aaveV4LiquidationTerms(baseReserves, spoke.name, spoke.heldReserves, spoke.healthFactor)
      : null;
  if (terms) {
    const oneBonus = liquidationPct(terms.bonusNow.min) === liquidationPct(terms.bonusNow.max);
    const terms0 = { who: "not_borrower", repay: "to_target", pause: null } as const;
    const next = liquidationNext({
      ...terms0,
      bonus: oneBonus
        ? { kind: "up_to", max: terms.bonusNow.max }
        : { kind: "range", min: terms.bonusNow.min, max: terms.bonusNow.max },
      pause:
        terms.spokeStop || terms.paused.length > 0
          ? { state: "on", count: terms.spokeStop ? 1 : terms.paused.length }
          : { state: "off" },
    });
    // aaveV4PastLinePlan says which of the three fit the room.
    const stopped = terms.spokeStop != null || terms.paused.length > 0;
    const plan = aaveV4PastLinePlan(pastRoom(), stopped);
    if (plan.next)
      add(
        "risk",
        "next",
        positionNodes(sayKey(liquidationNext({ ...terms0, bonus: null }).key, ["next_not_borrower_to_target"]), {
          target: terms.targetHealthFactor.toFixed(2),
        }),
      );
    if (plan.bonus) {
      const bonusId = `bonus_${oneBonus ? "up_to" : "range"}${terms.rising ? "_rising" : ""}`;
      add(
        "risk",
        "bonus",
        positionNodes(sayKey(bonusId, ["bonus_up_to", "bonus_up_to_rising", "bonus_range", "bonus_range_rising"]), {
          bonus: next.vars.bonus,
          bonus_min: next.vars.bonus_min,
          bonus_max: next.vars.bonus_max,
        }),
      );
    }
    // A halted or inactive spoke stops every liquidation on it, so it is the
    // one pause stated.
    const pauseId =
      terms.spokeStop === "halted"
        ? "pause_spoke_halted"
        : terms.spokeStop === "inactive"
          ? "pause_spoke_inactive"
          : next.pauseKey;
    if (pauseId && plan.pause)
      add(
        "risk",
        "pause",
        positionNodes(
          sayKey(pauseId, ["pause_off", "pause_on_one", "pause_on_some", "pause_spoke_halted", "pause_spoke_inactive"]),
          { paused_syms: joinSymbols(terms.paused), spoke: spoke.name },
        ),
      );
  }
  return { lead, bullets };
}

/** The record's count: the transactions, and the liquidations beside them. */
function recordBullet(spoke: AaveSpokeCardInfo): ReactNode | null {
  const tx_count = <H>{spoke.txCount.toLocaleString("en-US")}</H>;
  if (spoke.wasLiquidated && spoke.liquidationCount > 0)
    return spoke.liquidationCount === 1
      ? positionNodes("record_liq_one", { tx_count })
      : positionNodes("record_liq", { tx_count, liq_count: <H>{printCount(spoke.liquidationCount)}</H> });
  if (spoke.txCount > 1) return positionNodes("record", { tx_count });
  if (spoke.txCount === 1) return positionNodes("record_one");
  return null;
}

/**
 * The open position's explanation panel. The spoke's mechanics (hub and
 * spoke, collateral factor, health factor, risk premium) are the "?" modal's.
 */

/** A figure the Explanation quotes: the card's, from its receipt (the sum of
 *  the shown products) where the chain and oracle reads have landed; the
 *  events' figure at the oracle map's prices before then; no figure where an
 *  asset has no on-chain price (ui-jobs 743). */
function explainUsd(r: AaveV4UsdResult | null | undefined, fallback: number, plain: Provenance): ReactNode {
  if (r == null) return <Prov info={plain}>{usd(fallback)}</Prov>;
  if (r.prov == null) return <span data-prov-exempt="">{aaveV4NoFigureLine(r)}</span>;
  return <Prov info={r.prov}>{usd(r.usd)}</Prov>;
}

export function AaveV4PositionExplanation({
  spoke,
  embedded = false,
  externalActivity,
}: {
  spoke: AaveSpokeCardInfo;
  /** When true, drop the panel chrome (bg / rounding / padding) so the
   *  explanation can sit inside a host container that already provides it. */
  embedded?: boolean;
  /** Who executed this spoke position's events, reduced over the spoke-scoped
   *  history the page already holds. Omit to skip the operator bullet: the
   *  multi-spoke selectors and the listing cards have no event stream in hand. */
  externalActivity?: ExternalActorSummary;
}) {
  const leadName = useEnsName(externalActivity?.actors[0]?.address ?? null);
  // Only past the line: the reserve notice's read, shared.
  // The pane asks itself only where the store is empty or old (the notice
  // is not mounted over a stale chain read).
  const deployment = useAaveV4Deployment();
  const wantsTerms = liquidationBuffer(spoke).liquidatable;
  const baseReserves = useAaveV4BaseReserves(wantsTerms ? deployment.apiRoot : null, { fetch: "stale" });
  const { lead, bullets } = openBullets(spoke, baseReserves);

  // The position managers that sent events on this spoke: the spoke's `caller`
  // against the owner, reduced over the spoke's history by the page. The
  // bullet carries its denominator, the events recorded on this spoke.
  const ext = externalActivity;
  if (ext && ext.external > 0) {
    const external = ext.external.toLocaleString("en-US");
    const total = ext.total.toLocaleString("en-US");
    const one = ext.actors.length === 1 ? ext.actors[0] : null;
    bullets.push({
      group: "history",
      node: (
        <span key="operators">
          {one
            ? positionNodes("operators_one", { external, total, actor: leadName ?? short(one.address) })
            : positionNodes("operators", { external, total })}
        </span>
      ),
    });
  }

  return (
    <div
      className={
        // Muted body prose (text-rb-500) so the <H> highlights on key figures
        // stand out. No heading inside the pane (charter §4).
        embedded
          ? "text-sm text-rb-500 space-y-3"
          : "rounded-lg bg-rb-100 dark:bg-rb-950 px-4 py-3 text-sm text-rb-500 space-y-3"
      }
    >
      <ProseExplainer paragraph={lead} items={arrange(bullets)} />
    </div>
  );
}

/** A closed spoke position, from its recorded history. The lead says how its
 *  latest life ended: by the seizure, by the owner after seizures, or by the
 *  owner alone; an earlier life's liquidations are a line of their own. */
export function AaveV4ClosedExplanation({ spoke, embedded = false }: { spoke: AaveSpokeCardInfo; embedded?: boolean }) {
  // Whether the position ever borrowed, in tokens (`debtReserveHistory`).
  const supplyOnly = spoke.debtReserveHistory.length === 0;
  const cfsNow = useSpokeCollateralFactors(spoke.name);
  // Today's factors: the page reads none at the blocks the position was open.
  const perAsset = supplyOnly ? null : cfList(spoke.suppliedSymbolsEver, cfsNow);
  const { earlier, borrowed, liquidations: seizures } = spoke.ending;
  const lead = spoke.endedByLiquidation
    ? positionNodes("closed_lead_seized", { spoke: spoke.name })
    : spoke.ending.liquidated
      ? positionNodes("closed_lead_after_liq", { spoke: spoke.name })
      : supplyOnly
        ? positionNodes("closed_lead_owner_supply", { spoke: spoke.name })
        : borrowed === false || (borrowed == null && earlier)
          ? positionNodes("closed_lead_owner_last_supply", { spoke: spoke.name })
          : positionNodes("closed_lead_owner", { spoke: spoke.name });

  const bullets: Bullet[] = [];
  const add = (group: Group, key: string, node: ReactNode | null) => {
    if (node) bullets.push({ group, node: <span key={key}>{node}</span> });
  };
  if (seizures > 0)
    add(
      "history",
      "seizures",
      seizures === 1
        ? positionNodes(earlier ? "seizure_one_last" : "seizure_one")
        : positionNodes(earlier ? "seizures_last" : "seizures", { liq_count: <H>{printCount(seizures)}</H> }),
    );
  if (earlier) {
    const { count, when } = earlierTimes(earlier);
    const liq_times = (
      <>
        {count != null && <H>{printCount(count)}</H>}
        {when}
      </>
    );
    add("history", "earlier", <span data-aave-v4-earlier="">{positionNodes("liquidated_before", { liq_times })}</span>);
  }
  add("history", "peaks", peaksBullet(spoke, false));
  if (perAsset) {
    const coll_symbol = aaveV4DisplaySymbol(spoke.suppliedSymbolsEver[0]);
    const cf = perAsset.single != null ? factorText(perAsset.single) : null;
    add(
      "history",
      "collateral-factor",
      cf ? positionNodes("cf_now", { coll_symbol, cf }) : positionNodes("cf_now_many", { cf_list: perAsset.text }),
    );
  }

  return (
    <div
      className={
        embedded
          ? "text-sm text-rb-500 space-y-3"
          : "rounded-lg bg-rb-100 dark:bg-rb-950 px-4 py-3 text-sm text-rb-500 space-y-3"
      }
    >
      <ProseExplainer paragraph={lead} items={arrange(bullets)} />
    </div>
  );
}
