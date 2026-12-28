"use client";

// The Sky Savings position page's first view: Sky's slots for
// the shared first view (components/shared/first-view/), built from the
// position card's (`skySavingsCardSlots`), so the card's figures come across
// with their receipts. A position with no debt: the glance is the holder's
// share of the sUSDS vault (Miles, "share where it fits"), the vault's total
// the whole track and no mark.

import { type ReactNode } from "react";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { FirstViewWithReceipts, NoAmount } from "@/components/shared/first-view/card-extras";
import {
  NOT_READ,
  firstViewFromCard,
  glanceSharePct,
  type FirstViewGlance,
} from "@/components/shared/first-view/slots";
import { skySavingsCardSlots } from "@/components/protocol/sky-savings/sky-savings-position-card";
import { Prov } from "@/components/shared/provenance";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatCompact } from "@/lib/shared/format-compact";
import { SUSDS } from "@/lib/sky-savings/constants";
import { SKY_FIRST_VIEW } from "@/lib/sky-savings/first-view-words";
import { units } from "@/lib/sky-savings/math";
import { checkedBlockProv, sharesHeldProv, vaultShareProv, vaultTotalProv } from "@/lib/sky-savings/provenance";
import type { SkyAsOf, SkyGate, SkyPosition } from "@/lib/sky-savings/types";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

const RAY = BigInt(10) ** BigInt(27);

/** The holder's share of the vault: its shares over the vault's, the total
 *  supply the gate checked. Both count shares, so the share price drops out.
 *  The check runs behind the page's head, so the tip names its block where
 *  the two differ. */
export function skyVaultGlance(p: SkyPosition, asOf: SkyAsOf, gate: SkyGate): FirstViewGlance {
  const supply = BigInt(gate.totalSupply);
  const held = BigInt(p.shares.raw);
  if (supply <= BigInt(0))
    return {
      label: SKY_FIRST_VIEW.glance,
      tip: SKY_FIRST_VIEW.glanceTipUnread,
      share: null,
      unavailable: NOT_READ,
      mark: null,
    };
  const share = Math.min(1, Math.max(0, Number(held) / Number(supply)));
  const total = asOf.chi ? Number((supply * BigInt(asOf.chi)) / RAY) / 1e18 : null;
  const part = glanceSharePct(share);
  const totalInfo = vaultTotalProv(gate, asOf);
  return {
    label: SKY_FIRST_VIEW.glance,
    tip:
      total != null
        ? SKY_FIRST_VIEW.glanceTip(
            part,
            formatCompact(total),
            gate.block !== asOf.block ? gate.block.toLocaleString("en-US") : null,
          )
        : SKY_FIRST_VIEW.glanceTipUnread,
    ...(total != null && totalInfo
      ? { tipFigures: [{ label: SKY_FIRST_VIEW.glanceTotal, value: `${formatCompact(total)} USDS`, info: totalInfo }] }
      : {}),
    share,
    figure: { value: glanceSharePct(share), info: vaultShareProv(gate, asOf, p.shares.raw) },
    mark: null,
  };
}

/** An amount the headlines state with its receipt, said in the summary. */
const plain = (raw: string | undefined): ReactNode =>
  raw == null ? "—" : <span data-prov-exempt="">{formatCompact(units(raw))}</span>;

export function SkySavingsFirstView({
  position,
  asOf,
  gate,
  checkedInMore,
  priceAssets,
  priceReason,
  menu,
}: {
  position: SkyPosition;
  asOf: SkyAsOf;
  gate: SkyGate;
  /** The Lifetime flows are drawn, and their More states the gate's check. */
  checkedInMore: boolean;
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const card = skySavingsCardSlots({ p: position, asOf, surface: "detail" });
  if (card.surface !== "detail") return null;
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
    map: null,
  });
  const figure = (id: string) =>
    card.heads.find((h) => h.id === id)?.value ?? (card.panel ?? []).flat().find((r) => r.id === id)?.value ?? "—";
  const open = position.status === "open";
  // The headlines' token is USDS, so the balance names its own.
  const held = BigInt(position.shares.raw) > BigInt(0);
  const figures = slots.figures.map((f) =>
    f.label !== "Balance"
      ? f
      : {
          ...f,
          value: held ? (
            <>
              {f.value} {SUSDS.symbol}
            </>
          ) : (
            <Prov info={sharesHeldProv(position.holder, asOf.block, position.shares.raw)}>
              <NoAmount />
            </Prov>
          ),
        },
  );
  const below = position.earned != null && BigInt(position.earned.raw) < BigInt(0);
  const words = below
    ? open
      ? SKY_FIRST_VIEW.summaryOpenRounding
      : SKY_FIRST_VIEW.summaryClosedRounding
    : open
      ? SKY_FIRST_VIEW.summaryOpen
      : SKY_FIRST_VIEW.summaryClosed;
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        figures,
        summary: fillNodes(
          checkedInMore ? words : `${words} ${SKY_FIRST_VIEW.checked}`,
          {
            shares: figure("balance"),
            worth: plain(position.value?.raw),
            earned: plain(position.earned?.raw),
            rate: figure("rate"),
            checked: (
              <Prov info={checkedBlockProv(gate.block)} value={String(gate.block)}>
                {gate.block.toLocaleString("en-US")}
              </Prov>
            ),
          },
          "the Sky Savings overview's summary",
        ),
      }}
    />
  );
}
