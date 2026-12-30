"use client";

// An Aave V3-family account's e-mode change as a timeline row of its own: the
// Pool's UserEModeSet log, which the page reads beside its timeline
// (lib/aave-v3/account-switches.ts; SparkLend, Seamless). The timeline's head
// reads "E-mode · <category>" or "E-mode off" (decision 0045,
// lib/aave-v3/head-words.ts); the event page's card names the new category and
// its limits at the switch's block. The cells state the category before →
// after and the health factor either side, read at blocks N−1 and N like every
// other row (ui-jobs 309).

import { CARD_READS } from "@/lib/shared/card-reads";
import type { BaseActivityEvent, EmodeSwitchFields, SparkContext } from "@/lib/shared/types/event-shape";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { emodeSwitchContent } from "@/lib/shared/learn-more-content";
import { healthFactorProv } from "@/lib/aave-v3/event-provenance";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { bpsPct } from "@/lib/aave-v3/position-state";
import { hfLabelV4 } from "@/lib/aave-v4/format";
import { healthFactorProse } from "@/lib/shared/health-factor-text";
import type { V3Coords } from "@/lib/aave-v3/event-provenance";
import type { V3PoolIdentity } from "@/lib/aave-v3/pool-context";
import { useAaveV3PositionState, useAccountReads } from "@/hooks/useAaveV3PositionState";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import { sparkEventState } from "@/lib/spark/event-state";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { aaveFamilyEmodeWords } from "@/lib/aave-v3/head-words";
import { aaveFamilyTerms } from "@/lib/aave-family/terms";
import { V3_HEAD_WORDS } from "@/lib/aave-v3/event-templates";
import { SPARK_HEAD_WORDS } from "@/lib/spark/event-templates";
import { useContext } from "react";
import { useTimelineEntry } from "@/components/shared/section-sidebar";
import { AAVE_ACCOUNT_NOTES, inModeTerm } from "@/lib/aave-family/receipt-notes";

type Switch = EmodeSwitchFields;

/** What the account read needs of a row that moved no reserve. */
const NO_RESERVE: SparkContext = { eventType: "emode", reserveSymbol: "", side: "supply", assetsDelta: "0" };

const name = (id: number, label: string | null): string => (id === 0 ? "none" : (label ?? `category ${id}`));

/** "Switched to ETH E-Mode: borrow up to 90.00%, liquidation at 93.00%", in
 *  the family's spelling (lib/aave-family/terms.ts). */
function headline(s: Switch, em: string): string {
  if (s.toId === 0) return `Left ${name(s.fromId, s.fromLabel)} ${em}: each asset's own limits`;
  const limits =
    s.ltvBps != null && s.liquidationThresholdBps != null
      ? `: borrow up to ${bpsPct(s.ltvBps)}, liquidation at ${bpsPct(s.liquidationThresholdBps)}`
      : "";
  return `Switched to ${name(s.toId, s.toLabel)} ${em}${limits}`;
}

function switchProv(
  s: Switch,
  coords: { txHash: string; blockNumber: number },
  pool: V3PoolIdentity,
  em: string,
): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words: inModeTerm(AAVE_ACCOUNT_NOTES.efficiencyModeSwitch, em),
    summary: `The position's ${em} category changed from ${name(s.fromId, s.fromLabel)} to ${name(s.toId, s.toLabel)} in this transaction.${s.toId !== 0 && s.ltvBps != null && s.liquidationThresholdBps != null ? ` At this block the category lent up to ${bpsPct(s.ltvBps)} of the collateral it covers and liquidated at ${bpsPct(s.liquidationThresholdBps)}.` : ""}`,
    contract: { name: pool.name, address: pool.address },
    source: { block: coords.blockNumber, txHash: coords.txHash },
    via: `Pool UserEModeSet log (categoryId ${s.toId}) in tx ${coords.txHash.slice(0, 10)}… at block ${coords.blockNumber}${s.toId !== 0 ? " · the category's figures read from the Pool at the block" : ""}`,
    rule: "the category this event set, and the one the event before it had",
  };
}

/** The health factor either side of the change, from the account's read; undefined where a side has none. */
export function emodeSwitchHealth(data: AaveV3PositionState): { before: number; after: number } | undefined {
  const state = sparkEventState(NO_RESERVE, undefined, data, undefined);
  return state?.before.hf != null && state.after.hf != null
    ? { before: state.before.hf, after: state.after.hf }
    : undefined;
}

/** The card's explanation, a sentence each. */
export function emodeSwitchSentences(s: Switch, em: string, hf: ReturnType<typeof emodeSwitchHealth>): string[] {
  const limits =
    s.ltvBps != null && s.liquidationThresholdBps != null
      ? ` (borrow up to ${bpsPct(s.ltvBps)}, liquidation at ${bpsPct(s.liquidationThresholdBps)})`
      : "";
  return [
    ...(s.toId !== 0
      ? [
          `The wallet chose the ${name(s.toId, s.toLabel)} ${em} category.`,
          `Collateral the category covers now counts at the category’s limits${limits} in place of each asset’s own, and the position may borrow only assets in the category.`,
        ]
      : [
          `The wallet left the ${name(s.fromId, s.fromLabel)} ${em} category: each asset counts at its own limits again.`,
        ]),
    ...(hf
      ? [
          `Nothing was supplied or borrowed; the health factor went from ${healthFactorProse(hf.before)} to ${healthFactorProse(hf.after)}.`,
        ]
      : []),
  ];
}

export function AaveFamilyEmodeSwitchCard({
  event,
  sw: s,
  pool,
  persistPrefix,
  isLast,
  eventNumber,
  market,
  hfFormat = hfLabelV4,
}: {
  event: BaseActivityEvent;
  sw: EmodeSwitchFields;
  /** The Pool the receipts name. */
  pool: V3PoolIdentity;
  /** The timeline's card-state key prefix ("spark", "aave-v3"). */
  persistPrefix: string;
  isLast?: boolean;
  eventNumber?: number;
  /** Where the account around this transaction can be read at N−1 and N
   *  (hooks/useAaveV3PositionState: "spark", "seamless", "base", or an Aave V3
   *  Ethereum market); unset where another of the owner's transactions shares
   *  the block. */
  market?: string;
  /** The explorer's health-factor format (Seamless: the Aave V3 family's
   *  four decimals below 1.1); SparkLend's by default. */
  hfFormat?: (hf: number | null) => string;
}) {
  // The switch's log carries no entry of its own: the product disc takes the
  // entry its transaction's other rows declare (anatomy P3.1.1).
  useTimelineEntry(event.id, { wallet: event.wallet, txHash: event.txHash });
  const here = useAaveV3PositionState({ wallet: event.wallet, market, block: event.blockNumber, txHash: event.txHash });
  useAccountReads(here, null, false, CARD_READS.aaveSwitch);
  const read =
    here?.status === "ready"
      ? {
          status: "ready" as const,
          raw: here.data,
          state: sparkEventState(NO_RESERVE, undefined, here.data, undefined),
        }
      : {
          status: here?.status ?? ("off" as const),
          lasting: here?.status === "unavailable" ? here.lasting : undefined,
          raw: undefined,
          state: undefined,
        };
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber };
  const protocol = pool.protocol === "Seamless" ? "seamless" : /spark/i.test(pool.name) ? "spark" : "aave";
  const em = aaveFamilyTerms(protocol === "aave" ? "aave-v3" : protocol).emode;
  const v3Coords: V3Coords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    stateRead: "chain-at-block",
    pool,
  };
  const entering = s.toId !== 0;
  const state = read.status === "ready" ? read.state : undefined;
  const acc = read.raw?.account;

  // The switch's one figure, from the log: the category before → after.
  const emodeCell: EventCellSpec = {
    kind: "stat",
    key: "emode",
    label: em,
    changed: true,
    value: {
      before: { text: s.fromId === 0 ? "None" : name(s.fromId, s.fromLabel), info: switchProv(s, coords, pool, em) },
      after: { text: s.toId === 0 ? "None" : name(s.toId, s.toLabel), info: switchProv(s, coords, pool, em) },
    },
  };
  // The health factor either side, from the account read at N−1 and N: the
  // same collateral counted at the category's limits.
  const hfCell: EventCellSpec | null =
    state && acc && (state.before.hf != null || state.after.hf != null)
      ? {
          kind: "stat",
          key: "health-factor",
          label: "Health factor",
          changed: state.before.hf !== state.after.hf,
          inputs: ["emode"],
          value: {
            before:
              state.before.hf !== state.after.hf
                ? {
                    text: hfFormat(state.before.hf),
                    value: state.before.hf == null ? "∞" : hfFormat(state.before.hf),
                    info: healthFactorProv("before", v3Coords, {
                      wad: acc.before.healthFactor,
                      collateralBase: acc.before.totalCollateralBase,
                      debtBase: acc.before.totalDebtBase,
                      thresholdBps: acc.before.liquidationThresholdBps,
                    }),
                  }
                : undefined,
            after: {
              text: hfFormat(state.after.hf),
              value: state.after.hf == null ? "∞" : hfFormat(state.after.hf),
              info: healthFactorProv("after", v3Coords, {
                wad: acc.after.healthFactor,
                collateralBase: acc.after.totalCollateralBase,
                debtBase: acc.after.totalDebtBase,
                thresholdBps: acc.after.liquidationThresholdBps,
              }),
            },
          },
        }
      : null;
  // The timeline's head is words; the event page's card keeps its headline.
  const page = useContext(EventPageContext) != null;
  const words = aaveFamilyEmodeWords(s.toId, s.toLabel, protocol === "spark" ? SPARK_HEAD_WORDS : V3_HEAD_WORDS);
  const sep = (protocol === "spark" ? SPARK_HEAD_WORDS : V3_HEAD_WORDS).sep;

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: persistPrefix,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    // The e-mode stack, the switch's mark on the timeline (decision 0075).
    spine: { icon: "emode", mark: "emode", iconDirection: entering ? "up" : "down", isLast: !!isLast },
    head: page
      ? {
          sameBlock: {
            off: "No same-block place is stated for this family's events yet.",
            standard: "S104",
          },
          label: em,
          deltas: [],
          note: (
            <span data-emode-switch="">
              <Prov info={switchProv(s, coords, pool, em)}>{headline(s, em)}</Prov>
            </span>
          ),
        }
      : {
          sameBlock: {
            off: "No same-block place is stated for this family's events yet.",
            standard: "S104",
          },
          label: words.kind,
          deltas: [],
          clauses: words.category
            ? [
                <span key="category" data-emode-switch="">
                  <Prov info={switchProv(s, coords, pool, em)}>{words.category}</Prov>
                </span>,
              ]
            : undefined,
        },
    caption: page ? em : words.category ? `${words.kind} ${sep} ${words.category}` : words.kind,
    cells: hfCell ? [emodeCell, hfCell] : [emodeCell],
    ledgers: { none: `an ${em} switch moves no reserve`, standard: "S129" },
    notes:
      read.status === "loading" ? (
        <div className="px-5 pb-2 text-xs text-rb-500" data-spark-account-state="loading">
          Reading the position before and after this transaction…
        </div>
      ) : read.status === "unavailable" && !read.lasting ? (
        <div className="px-5 pb-2 text-xs text-rb-500" data-spark-account-state="unread">
          The position before and after this transaction was not read. Reload to try again.
        </div>
      ) : undefined,
    explainer: {
      body: (
        <p className="text-sm leading-relaxed">
          {emodeSwitchSentences(s, em, read.raw && emodeSwitchHealth(read.raw)).join(" ")}
        </p>
      ),
    },
    learnMore: <LearnMore inline content={emodeSwitchContent(protocol)} />,
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}
