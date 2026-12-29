"use client";

// One Sky Savings event on the timeline: a Deposit, Withdrawal, Received, Sent
// or Transfer to self, from the sealed sUSDS ledger. The disclosure ladder
// (rails-ops standards/detail-page-anatomy.md):
//   T1 — the header. On the timeline (rails-ops decision 0045) the
//        past-participle kind, the other address as its clause (a transfer's
//        counterparty, who deposited when it was another address, the
//        recipient a withdrawal named) and the referral code a deposit
//        carried; the spine carries the amounts, a transfer's on the flank its
//        balance moved by. The event page's card keeps the verb and the
//        amounts, each unit named in words.
//   T2 — the opened card, a balance sheet (sky-savings-sheet.tsx); the cells below
//        stand for a kind the sheet cannot state: sUSDS held and its worth before → after as cells,
//        the interest earned to date and since the previous event under the
//        worth; one sUSDS's worth in the price row; the Savings Rate at the
//        event's block and the referral code as notes (ui-jobs 309).
//   T3 — the explanation of this event's figures (lib/sky-savings/explainer-clauses.tsx).
//   T4 — the lesson for the kind (lib/sky-savings/learn-more.ts).
//
// Spine: the wallet is on the left and the savings module on the right. A
// deposit sends USDS right and brings sUSDS left; a withdrawal the reverse. A
// transfer is custody (the paper plane): shares went to or came from another
// address and nothing crossed the module.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { EventCardPrice } from "@/components/shared/event-price-row";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import {
  compactAmount,
  PartyChip,
  signedDecimal,
  type ChainTruthDelta,
  type ChainTruthRowSpec,
  type ChainTruthStat,
} from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-cells";
import { ExactTip } from "@/components/shared/amount-text";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { Prov } from "@/components/shared/provenance";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { withRealMinus } from "@/lib/utils/format";
import type { BaseActivityEvent, SkySavingsContext } from "@/lib/shared/types/event-shape";
import { SUSDS, USDS } from "@/lib/sky-savings/constants";
import {
  annualRate,
  exact,
  fixed6,
  pct,
  pctString,
  rayExact,
  rayNumber,
  skyTransition,
  units,
} from "@/lib/sky-savings/math";
import {
  eventChiProv,
  eventCounterpartyProv,
  eventEarnedProv,
  eventInterestSinceProv,
  eventRateProv,
  eventReferralProv,
  eventSharesAfterProv,
  eventSharesBeforeProv,
  eventSharesProv,
  eventUsdsProv,
  eventValueProv,
  type SkyEventCoords,
} from "@/lib/sky-savings/provenance";
import { skySavingsSheet } from "@/components/protocol/sky-savings/sky-savings-sheet";
import { SKY_EVENT_LABEL, SKY_T1, skyT1Caption, skyT1Party } from "@/lib/sky-savings/event-label";
import { useEventPane } from "@/components/shared/event-pane";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { useContext } from "react";
import { skyEventContent } from "@/lib/sky-savings/learn-more";
import { skyEventBullets, skyInterestSince, type SkyPreviousEvent } from "@/lib/sky-savings/explainer-clauses";
import { formatCompact } from "@/lib/shared/format-compact";

export type SkySavingsEvent = BaseActivityEvent & { context: { protocol: "sky-savings"; data: SkySavingsContext } };

/** A signed raw difference as its exact decimal with a real minus. */
const signedExact = (v: bigint) => (v < BigInt(0) ? `−${exact(-v)}` : `+${exact(v)}`);
const signedCompact = (v: bigint) => {
  const n = units(v < BigInt(0) ? -v : v);
  return `${v < BigInt(0) ? "−" : "+"}${formatCompact(n)}`;
};

/** An event's spine column: the wallet on the left, the savings module on
 *  the right. A deposit sends USDS right and brings sUSDS left, a withdrawal
 *  the reverse; a transfer is the paper plane, its sUSDS on the flank the
 *  balance moved by. The timeline's card and the first view's list draw it. */
export function skySpine(c: SkySavingsContext, isLast: boolean): SpineColumnProps {
  const kind = c.eventType;
  const t = skyTransition(c);
  const sharesMoved = units(t.sharesDelta);
  const tokens: SpineTokenRow[] = [];
  if (kind === "deposit" || kind === "withdrawal") {
    tokens.push({
      symbol: USDS.symbol,
      address: USDS.address,
      direction: kind === "deposit" ? "right" : "left",
      value: units(t.usds),
      side: "collateral",
    });
    tokens.push({
      symbol: SUSDS.symbol,
      address: SUSDS.address,
      direction: sharesMoved < 0 ? "right" : "left",
      value: Math.abs(sharesMoved),
      side: "collateral",
    });
  } else if (kind === "received" || kind === "sent") {
    tokens.push({
      symbol: SUSDS.symbol,
      address: SUSDS.address,
      badge: "send",
      direction: kind === "sent" ? "left" : "right",
      value: Math.abs(sharesMoved),
      verb: kind === "sent" ? SKY_T1.legSent : SKY_T1.legReceived,
      side: "collateral",
    });
  }
  return kind === "self" || tokens.length === 0 ? { icon: "no-change", isLast } : { tokens, isLast };
}

export function SkySavingsEventCard({
  event,
  isLast,
  eventNumber,
  previous,
}: {
  event: SkySavingsEvent;
  isLast?: boolean;
  eventNumber?: number;
  /** The holder's event before this one: null for the first, undefined when
   *  it is older than the rows the page holds. */
  previous?: SkyPreviousEvent | null;
}) {
  const c = event.context.data;
  const toCells = useStatCells(true);
  const coords: SkyEventCoords = { block: event.blockNumber, txHash: event.txHash, holder: c.holder };
  const kind = c.eventType;
  const t = skyTransition(c);
  const sharesMoved = units(t.sharesDelta);
  // Each amount's digits come from its 18-decimal integer, as the cells' and the sheet's do.
  const sharesRaw = exact(t.sharesDelta);
  const usdsMoved = units(t.usds);
  const sharesProv = eventSharesProv(
    coords,
    kind,
    (t.sharesDelta < BigInt(0) ? -t.sharesDelta : t.sharesDelta).toString(),
  );
  const usdsProv = eventUsdsProv(
    coords,
    kind,
    c.usds,
    c.usdsSource,
    c.chi,
    (t.sharesDelta < BigInt(0) ? -t.sharesDelta : t.sharesDelta).toString(),
  );
  const rateText = pct(annualRate(c.ssr));
  const isTransfer = kind === "received" || kind === "sent";

  // ── T1 ────────────────────────────────────────────────────────────────────
  const deltas: ChainTruthDelta[] = [];
  if (kind === "deposit" || kind === "withdrawal") {
    const usdsSigned = kind === "deposit" ? usdsMoved : -usdsMoved;
    // Each amount names its unit in words beside its mark: at ≥sm the figure
    // rides the spine and the words stay in the header.
    deltas.push({
      value: usdsSigned,
      raw: signedDecimal(usdsSigned, exact(t.usds)),
      symbol: USDS.symbol,
      address: USDS.address,
      prov: usdsProv,
      label: kind === "deposit" ? "USDS in" : "USDS out",
      axisVerb: true,
    });
    deltas.push({
      value: sharesMoved,
      raw: sharesRaw,
      symbol: SUSDS.symbol,
      address: SUSDS.address,
      prov: sharesProv,
      label: kind === "deposit" ? "sUSDS minted" : "sUSDS burned",
      axisVerb: true,
    });
  } else if (isTransfer) {
    // A transfer moves sUSDS only; its worth in USDS rides beside it.
    deltas.push({
      value: sharesMoved,
      raw: sharesRaw,
      symbol: SUSDS.symbol,
      address: SUSDS.address,
      prov: sharesProv,
      suffix: SUSDS.symbol,
    });
    deltas.push({
      value: usdsMoved,
      raw: exact(t.usds),
      symbol: USDS.symbol,
      address: USDS.address,
      prov: usdsProv,
      label: "worth",
      suffix: USDS.symbol,
      noSpineCounterpart: true,
    });
  }

  const holder = c.holder.toLowerCase();
  const other = c.counterparty?.toLowerCase() ?? null;
  const party: ChainTruthRowSpec["party"] =
    isTransfer && other
      ? { prefix: kind === "sent" ? "to" : "from", address: other, prov: eventCounterpartyProv(coords, kind) }
      : kind === "deposit" && other && other !== holder
        ? { prefix: "for this address by", address: other, prov: eventCounterpartyProv(coords, kind) }
        : kind === "withdrawal" && other && other !== holder
          ? { prefix: "to", address: other, prov: eventCounterpartyProv(coords, kind) }
          : undefined;
  const referralProv = c.referral != null ? eventReferralProv(coords, c.referral) : null;
  // The referral code rides the header's trailing chip, as an echo of the
  // code's receipt in the opened card.
  const ratioChip =
    referralProv && c.referral != null
      ? { text: `Referral ${c.referral}`, value: String(c.referral), prov: referralProv }
      : undefined;
  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const paned = useEventPane() != null;
  const t1Party = skyT1Party(c);
  const spec: ChainTruthRowSpec = page
    ? {
        sameBlock: {
          off: "No same-block place is stated for this family's events yet.",
          standard: "S104",
        },
        label: SKY_EVENT_LABEL[kind],
        custody: isTransfer,
        custodyLabel: isTransfer,
        deltas,
        party,
        ratioChip,
      }
    : {
        sameBlock: {
          off: "No same-block place is stated for this family's events yet.",
          standard: "S104",
        },
        label: SKY_T1.kind[kind],
        deltas: [],
        clauses: t1Party && party ? [<PartyChip key="party" party={{ ...party, prefix: t1Party.lead }} />] : undefined,
        ratioChip,
      };

  // ── T2 ────────────────────────────────────────────────────────────────────
  const sharesChanged = t.sharesDelta !== BigInt(0);
  const since = skyInterestSince(c, previous);
  // Omitted where the balance was empty in between (nothing to earn).
  const sinceRaw = since != null && previous && since !== BigInt(0) ? since : null;
  const held: ChainTruthStat = {
    label: "sUSDS held",
    value: exact(t.sharesAfter),
    symbol: SUSDS.symbol,
    address: SUSDS.address,
    prov: eventSharesAfterProv(coords, c.sharesAfter),
    changed: sharesChanged,
    transition: sharesChanged
      ? {
          before: formatCompact(units(t.sharesBefore)),
          beforeExact: exact(t.sharesBefore),
          beforeProv: eventSharesBeforeProv(coords, t.sharesBefore.toString()),
          change: signedCompact(t.sharesDelta),
          changeExact: signedExact(t.sharesDelta),
          changeProv: sharesProv,
        }
      : undefined,
  };
  const worth: ChainTruthStat = {
    label: "Worth in USDS",
    value: exact(t.valueAfter),
    symbol: USDS.symbol,
    address: USDS.address,
    prov: eventValueProv(coords, "after", c.valueAfter, c.sharesAfter, c.chi),
    changed: sharesChanged,
    transition: sharesChanged
      ? {
          before: formatCompact(units(t.valueBefore)),
          beforeExact: exact(t.valueBefore),
          beforeProv: eventValueProv(coords, "before", t.valueBefore.toString(), t.sharesBefore.toString(), c.chi),
          change: signedCompact(t.valueAfter - t.valueBefore),
          changeExact: signedExact(t.valueAfter - t.valueBefore),
          changeProv: eventValueProv(coords, "after", c.valueAfter, c.sharesAfter, c.chi),
        }
      : undefined,
    // A deposit, withdrawal or transfer moves USDS in or out at the share
    // price of its block, so interest earned stands still across it; what
    // moved it is the time since the previous event. Its lines stand muted.
    interestSincePrevious:
      sinceRaw != null && previous
        ? {
            value: exact(sinceRaw),
            display: fixed6(sinceRaw),
            after: previous.rateChanges
              ? `, across ${previous.rateChanges.count} Savings Rate change${previous.rateChanges.count === 1 ? "" : "s"}, ${pctString(previous.rateChanges.from)} → ${pctString(previous.rateChanges.to)}`
              : undefined,
            prov: eventInterestSinceProv(
              coords,
              sinceRaw.toString(),
              previous.blockNumber,
              previous.ctx.valueAfter,
              t.valueBefore.toString(),
            ),
          }
        : undefined,
  };
  const earnedExact = withRealMinus(exact(t.earnedAfter));
  const [heldCell, worthCell] = toCells([
    { ...held, key: "held" },
    { ...worth, key: "worth", inputs: ["held"] },
  ]);
  worthCell.sub = [
    {
      content: (
        <>
          Interest earned since the first event:{" "}
          <Prov info={eventEarnedProv(coords, "after", c.earnedAfter)} value={earnedExact} symbol={USDS.symbol}>
            <ExactTip
              always
              // A first deposit's one wei of rounding reads 0.000 here; T3
              // states it.
              text={
                t.earnedAfter < BigInt(0) && t.earnedAfter > BigInt(-1_000_000) ? "0.000" : compactAmount(earnedExact)
              }
              exact={earnedExact}
              symbol={USDS.symbol}
            />
          </Prov>{" "}
          {USDS.symbol}
        </>
      ),
    },
    ...(worthCell.sub ?? []),
  ];
  const cells: EventCellSpec[] = [heldCell, worthCell];
  const chiText = rayNumber(c.chi).toFixed(6);
  // One sUSDS's worth in USDS at the block, in the price row.
  const price: EventCardPrice = {
    prices: [],
    figures: [
      {
        key: "chi",
        label: "1 sUSDS =",
        symbol: USDS.symbol,
        address: USDS.address,
        text: chiText,
        unit: USDS.symbol,
        info: eventChiProv(coords, c.chi, c.usdsSource === "log"),
        value: rayExact(c.chi),
        title: "One sUSDS worth in USDS at this block",
      },
    ],
  };
  const notes = (
    // Beside the timeline the pane gives the edge the sheet and the price row stand on.
    <div className={`flex flex-wrap gap-x-4 pb-2 text-xs text-rb-500 ${paned ? "" : "px-5"}`} data-sky-notes="">
      <span>
        Savings Rate{" "}
        <Prov info={eventRateProv(coords, c.ssr, rateText)} value={rateText}>
          <span>{rateText}</span>
        </Prov>
      </span>
      {referralProv && c.referral != null ? (
        <span>
          Referral code{" "}
          <Prov info={referralProv} value={String(c.referral)}>
            <span className="tabular-nums text-foreground">{c.referral}</span>
          </Prov>
        </span>
      ) : null}
    </div>
  );

  // ── the spine ─────────────────────────────────────────────────────────────
  const spine = skySpine(c, !!isLast);
  const bullets = skyEventBullets(c, previous);

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "sky-savings",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head: spec,
    caption: page ? SKY_EVENT_LABEL[kind] : skyT1Caption(c),
    // A transfer received: the sender acted (ui-jobs 304).
    actor: kind === "received" ? { byOwner: false } : undefined,
    cells,
    // T2 as a balance sheet (ui-jobs 330); undefined leaves the cells.
    sheet: skySavingsSheet({ c, coords, previous, sinceRaw }),
    ledgers: { off: "Sky Savings' cells draw no ledger: no ledger provider is built for them yet.", standard: "S129" },
    notes,
    price,
    explainer: {
      body: bullets.length > 1 ? <ProseExplainer items={bullets.slice(1)} /> : null,
      first: bullets[0],
    },
    learnMore: <LearnMore inline content={skyEventContent(kind)} />,
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}
