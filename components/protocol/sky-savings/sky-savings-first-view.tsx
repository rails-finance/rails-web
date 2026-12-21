"use client";

// The Sky Savings position page's first view: Sky's slots for
// the shared first view (components/shared/first-view/), built from the
// position card's (`skySavingsCardSlots`), so the card's figures come across
// with their receipts. A position with no debt: the glance is the holder's
// share of the sUSDS vault (Miles, "share where it fits"), the vault's total
// the whole track and no mark. Sky has no activity map, so the map row draws
// no map and lists the position's events beside it.

import { type ReactNode } from "react";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { FirstView } from "@/components/shared/first-view/first-view";
import { FirstViewMapRow, type FirstViewMapWords } from "@/components/shared/first-view/map-row";
import { FirstViewEvents, firstViewRows, type FirstViewLineEvent } from "@/components/shared/first-view/events";
import { firstViewFromCard, type FirstViewGlance } from "@/components/shared/first-view/slots";
import { skySavingsCardSlots } from "@/components/protocol/sky-savings/sky-savings-position-card";
import { skySpine, type SkySavingsEvent } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatCompact } from "@/lib/shared/format-compact";
import { SKY_FIRST_VIEW } from "@/lib/sky-savings/first-view-words";
import { skyT1Caption } from "@/lib/sky-savings/event-label";
import type { SkyAsOf, SkyGate, SkyPosition } from "@/lib/sky-savings/types";

const RAY = BigInt(10) ** BigInt(27);

const MAP_WORDS: FirstViewMapWords = {
  mapTip: SKY_FIRST_VIEW.mapTip,
  fullMap: SKY_FIRST_VIEW.fullMap,
  unread: SKY_FIRST_VIEW.unread,
};

/** The holder's share of the vault: its shares over the vault's, the total
 *  supply the gate checked at the page's block. Both count shares, so the
 *  share price drops out. */
export function skyVaultGlance(p: SkyPosition, asOf: SkyAsOf, gate: SkyGate): FirstViewGlance {
  const supply = BigInt(gate.totalSupply);
  const held = BigInt(p.shares.raw);
  if (supply <= BigInt(0) || gate.block !== asOf.block)
    return { label: SKY_FIRST_VIEW.glance, tip: SKY_FIRST_VIEW.glanceTipUnread, share: null, mark: null };
  const share = Math.min(1, Math.max(0, Number((held * BigInt(1_000_000)) / supply) / 1_000_000));
  const total = asOf.chi ? Number((supply * BigInt(asOf.chi)) / RAY) / 1e18 : null;
  const part = share > 0 && share < 0.001 ? "under 0.1%" : `${(share * 100).toFixed(1)}%`;
  return {
    label: SKY_FIRST_VIEW.glance,
    tip: total != null ? SKY_FIRST_VIEW.glanceTip(part, formatCompact(total)) : SKY_FIRST_VIEW.glanceTipUnread,
    share,
    mark: null,
  };
}

export function SkySavingsFirstView({
  position,
  asOf,
  gate,
  events,
  priceAssets,
  priceReason,
  menu,
  detailHref,
}: {
  position: SkyPosition;
  asOf: SkyAsOf;
  gate: SkyGate;
  /** Newest first. */
  events: SkySavingsEvent[];
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
  /** The full page, its timeline included. */
  detailHref: string;
}) {
  // The card's figures bring their receipts; the scope gathers them.
  const registry = useReceiptRegistry();
  const card = skySavingsCardSlots({ p: position, asOf, surface: "detail" });
  if (card.surface !== "detail") return null;
  const lineEvents: FirstViewLineEvent[] = events.map((e) => ({
    id: e.id,
    lines: [],
    label: skyT1Caption(e.context.data),
    spine: skySpine(e.context.data, false),
    timestamp: e.timestamp,
  }));
  const rows = firstViewRows(lineEvents, null);
  const slots = firstViewFromCard(card, {
    hook: "sky-savings-first-view",
    noun: POSITION_NOUN["sky-savings"],
    heading: {
      protocol: { icon: "sky-savings", text: "Sky", label: "Sky", tip: SKY_FIRST_VIEW.protocolTip },
      market: { text: "sUSDS", label: SKY_FIRST_VIEW.marketLabel, tip: SKY_FIRST_VIEW.marketTip },
      // A position is its holder's address, which the heading above names.
      id: null,
      menu,
    },
    glance: skyVaultGlance(position, asOf, gate),
    headlines: ["worth", "earned"],
    figures: ["rate", "balance", "share-price"],
    foot: {
      readBlock: asOf.block,
      prices: { assets: priceAssets, reason: priceReason, subject: POSITION_NOUN["sky-savings"] },
    },
    map: (
      <FirstViewMapRow
        drawing={null}
        chosenHeading={SKY_FIRST_VIEW.events}
        chosen={
          <FirstViewEvents
            rows={rows}
            room={null}
            listKey="all"
            empty={SKY_FIRST_VIEW.eventsEmpty}
            whole={lineEvents}
            detail={{ href: detailHref, label: SKY_FIRST_VIEW.toFull }}
          />
        }
        mapHref={null}
        words={MAP_WORDS}
      />
    ),
  });
  return (
    <ProvReceiptsScope registry={registry}>
      <FirstView slots={slots} />
    </ProvReceiptsScope>
  );
}
