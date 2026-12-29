"use client";

// The Explanation pane (zone Z2) of a Frankencoin event: the generator's
// sentences (lib/frankencoin/event-prose.ts, its strings in
// content/frankencoin/event-prose.yaml), one bullet each, under the three event
// headings when two of them hold two or more bullets. Each figure the header,
// the cells or their receipts also print echoes that receipt. The "?" modal
// depends on the event's kind (lib/frankencoin/event-templates.ts).

import type { FrankencoinContext } from "@/lib/shared/types/event-shape";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { formatExact } from "@/lib/utils/format";
import { ProseSentenceText, type ProseEcho } from "@/components/shared/prose-sentence-text";
import {
  changeProv,
  moveOf,
  challengeFigureProv,
  challengeReceiptProv,
  forcedSaleProv,
  liqPriceAfterProv,
  receiptLegProv,
  type FrankencoinCoords,
} from "@/lib/frankencoin/event-provenance";
import { fmtFcPrice, fmtZchf, movedExact } from "@/lib/frankencoin/figures";
import type { FrankencoinEchoKey } from "@/lib/frankencoin/event-prose";
import { frankencoinSaid } from "@/lib/frankencoin/export-events";
import { frankencoinEventModal } from "@/lib/frankencoin/event-templates";
import { useFrankencoinEventRead, type FrankencoinEventRead } from "@/lib/frankencoin/use-event-read";
import { useFrankencoinPageFacts, type FrankencoinPageFacts } from "@/lib/frankencoin/page-facts";

export interface FrankencoinEventExplainerProps {
  ctx: FrankencoinContext;
  txHash?: string;
  blockNumber?: number;
  /** The event's unix time, for the dates a price raise sets. */
  timestamp?: number;
  /** The event id, whose log index isolates this event's receipt logs. */
  eventId?: string;
  /** The event page states the first sentence as its title: the pane leaves
   *  it out. */
  leadOnTitle?: boolean;
}

/** The event's "?" modal: by its kind, and whether a settlement row belongs
 *  to a forced sale. */
export function frankencoinLearnMoreContent(
  ctx: FrankencoinContext,
  facts?: FrankencoinPageFacts | null,
  txHash?: string,
): LearnMoreContent {
  const forcedTx = txHash != null && (facts?.txKinds[txHash] ?? []).includes("forced_sale");
  return frankencoinEventModal(ctx, forcedTx);
}

const num = (s?: string | null): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

/** The receipt each echoed figure registers against: the header's moved
 *  amounts and declared price, the receipt legs the debt lane's sub-line
 *  prints, and the challenge and sale figures the cells print (same
 *  vocabulary, coordinates and value, so the entry key matches). */
function echoFor(
  key: FrankencoinEchoKey,
  ctx: FrankencoinContext,
  coords: FrankencoinCoords,
  values: Record<string, string | number | null>,
  read: FrankencoinEventRead | null,
): ProseEcho | null {
  const sym = ctx.collateralSymbol;
  const n = (name: string) => Number(values[name]);
  const zchf = (name: string): ProseEcho["value"] => fmtZchf(n(name));
  const c = read?.challenge?.kind === "succeeded" ? read.challenge : null;
  const f = read?.forced ?? null;
  switch (key) {
    case "collateral":
      return {
        info: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        value: chainTruthDeltaValue(n("coll_change"), true, movedExact(ctx.collateral, ctx.collateralBefore)),
        symbol: sym,
      };
    case "minted": {
      const amount = values.minted != null ? n("minted") : n("repaid");
      return {
        info: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        value: chainTruthDeltaValue(amount, true, movedExact(ctx.minted, ctx.mintedBefore)),
        symbol: "ZCHF",
      };
    }
    case "price_after":
      return {
        info: liqPriceAfterProv(sym, ctx.collateralDecimals, coords, ctx.raw?.price),
        value: fmtFcPrice(num(ctx.liqPrice)),
      };
    case "received":
      return {
        info: receiptLegProv("received", coords, String(n("received"))),
        value: zchf("received"),
        symbol: "ZCHF",
      };
    case "interest":
      return {
        info: receiptLegProv("interest", coords, String(n("interest"))),
        value: zchf("interest"),
        symbol: "ZCHF",
      };
    case "paid":
      return { info: receiptLegProv("paid", coords, String(n("paid"))), value: zchf("paid"), symbol: "ZCHF" };
    case "reserve_returned":
      return {
        info: receiptLegProv("reserveReturned", coords, String(n("reserve_back"))),
        value: zchf("reserve_back"),
        symbol: "ZCHF",
      };
    case "size": {
      const stage = ctx.eventType === "challenge_averted" ? "averted" : "started";
      return {
        info: challengeFigureProv("size", stage, sym, coords, ctx.raw?.size),
        value: chainTruthDeltaValue(n("size"), true, ctx.challengeSize ?? undefined),
        symbol: sym,
      };
    }
    case "acquired":
      return {
        info: challengeFigureProv("acquiredCollateral", "succeeded", sym, coords, ctx.raw?.acquiredCollateral),
        value: chainTruthDeltaValue(n("acquired"), true, ctx.acquiredCollateral ?? undefined),
        symbol: sym,
      };
    case "bid":
      return {
        info: challengeFigureProv("bid", "succeeded", sym, coords, ctx.raw?.bid),
        value: chainTruthDeltaValue(n("bid"), true, ctx.bid ?? undefined),
        symbol: "ZCHF",
      };
    case "cleared_price":
      // A float quotient, at 15 significant digits as the cell's chip keys it.
      return {
        info: challengeReceiptProv("clearedPrice", sym, coords, formatExact(n("unit"))),
        value: formatExact(n("unit")),
      };
    case "shortfall":
      return c
        ? { info: challengeReceiptProv("shortfall", sym, coords, c.shortfall), value: c.shortfall, symbol: "ZCHF" }
        : null;
    case "owner_received":
      return c
        ? {
            info: challengeReceiptProv("ownerReceived", sym, coords, c.ownerReceived),
            value: c.ownerReceived,
            symbol: "ZCHF",
          }
        : null;
    case "debt_cleared":
      return c
        ? {
            info: challengeReceiptProv("debtCleared", sym, coords, c.debtCleared),
            value: c.debtCleared,
            symbol: "ZCHF",
          }
        : null;
    case "forced":
      return {
        info: forcedSaleProv(sym, coords, ctx.raw?.size),
        value: chainTruthDeltaValue(n("amount"), true, ctx.forcedSaleAmount ?? undefined),
        symbol: sym,
      };
    case "forced_cost":
      return f
        ? { info: challengeReceiptProv("forcedCost", sym, coords, f.cost), value: f.cost, symbol: "ZCHF" }
        : null;
    case "forced_reserve":
      return f
        ? {
            info: challengeReceiptProv("forcedReserveToBuyer", sym, coords, f.reserveToBuyer),
            value: f.reserveToBuyer,
            symbol: "ZCHF",
          }
        : null;
    case "forced_shortfall":
      return f
        ? { info: challengeReceiptProv("forcedShortfall", sym, coords, f.loss), value: f.loss, symbol: "ZCHF" }
        : null;
  }
}

/** The generator's sentences for the event and the echo each figure takes. */
function useFrankencoinProse(
  { ctx, txHash, blockNumber, timestamp, eventId }: FrankencoinEventExplainerProps,
  read: FrankencoinEventRead | null,
) {
  const coords: FrankencoinCoords = { txHash, blockNumber, position: ctx.position, hub: ctx.hub };
  const facts = useFrankencoinPageFacts();
  const { prose, runs } = frankencoinSaid({ ctx, read, facts, timestamp, txHash, eventId, blockNumber });
  const echo = (key: FrankencoinEchoKey) => echoFor(key, ctx, coords, prose.values, read);
  return { runs, echo };
}

/** The Explanation's first sentence as printed (the first run's first), for
 *  the event page's title (rails-ops decision 0045, "Ruled since"). */
export function FrankencoinExplainerLead(props: FrankencoinEventExplainerProps) {
  const { read } = useFrankencoinEventRead(props.ctx, props.txHash, props.eventId);
  const { runs, echo } = useFrankencoinProse(props, read);
  const lead = runs[0]?.sentences[0];
  return lead ? <ProseSentenceText s={lead} echo={echo} holderOf="frankencoin" /> : null;
}

export function FrankencoinEventExplainer(props: FrankencoinEventExplainerProps) {
  // The same receipt read the opened grid makes; one request serves both.
  const { read } = useFrankencoinEventRead(props.ctx, props.txHash, props.eventId);
  return <FrankencoinExplanation {...props} read={read} />;
}

/** The bullets with the event's read in hand; null while it is out. */
export function FrankencoinExplanation({
  read,
  ...props
}: FrankencoinEventExplainerProps & { read: FrankencoinEventRead | null }) {
  const { runs, echo } = useFrankencoinProse(props, read);
  const items = runs.flatMap((run, r) =>
    run.sentences.flatMap((s, i) => {
      if (props.leadOnTitle && r === 0 && i === 0) return [];
      const node = <ProseSentenceText key={s.sentence_id} s={s} echo={echo} holderOf="frankencoin" />;
      return [run.heading ? { group: run.heading, node } : node];
    }),
  );
  return <ProseExplainer items={items} />;
}
