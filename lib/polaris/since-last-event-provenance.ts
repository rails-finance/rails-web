// Receipts of a Polaris CDP's change since its last event
// (lib/polaris/since-last-touch.ts): the move in its equity, the part the pETH
// price made and each part built up since. The overview's tips state them.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { Provenance } from "@/components/shared/provenance";
import { POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisHeadFallbackNote } from "@/lib/polaris/price-notes";
import type { PolarisProtocolLegKey, PolarisSinceLastTouch } from "@/lib/polaris/since-last-touch";
import { formatExact } from "@/lib/utils/format";
import { POLARIS_CDP_NOTES } from "./receipt-notes";

const XAU_LEG = "XAU/USD medianiser";
const ETH_LEG = "ETH/USD medianiser";

/** A medianiser leg's head-block note suffix (ui-jobs 921). */
const headFallback = (w: PolarisSinceLastTouch, label: string): string =>
  label === XAU_LEG
    ? polarisHeadFallbackNote("xau", w.to.xauState)
    : label === ETH_LEG
      ? polarisHeadFallbackNote("eth", w.to.ethState)
      : "";

/** The feed's own legs at one end, as receipt inputs. Stated, never split into
 *  shares of the figure: apportioning one price move between three
 *  multiplicative legs is a choice of index, not a fact of the chain. */
function feedLegInputs(w: PolarisSinceLastTouch, market: "usdp" | "goldp") {
  const ends: Array<[string, number | undefined, number | undefined]> = [
    ["bonding-curve price", w.from.curve, w.to.curve],
    [ETH_LEG, w.from.ethUsd, w.to.ethUsd],
    ...(market === "goldp"
      ? ([[XAU_LEG, w.from.xauUsd, w.to.xauUsd]] as Array<[string, number | undefined, number | undefined]>)
      : []),
  ];
  return ends
    .filter(([, a, b]) => a != null && b != null)
    .map(([label, a, b]) => ({
      label,
      value: `${formatExact(a as number)} → ${formatExact(b as number)}`,
      kind: "chain-derived" as const,
      pclass: "oracle" as const,
      note: `a leg of previewPrice(); the feed's move is not apportioned between the legs${headFallback(w, label)}`,
    }));
}

export function sinceLastEventProvs(
  w: PolarisSinceLastTouch,
  market: PolarisMarket,
  stable: string,
): { feed: Provenance; total: Provenance; leg: (key: PolarisProtocolLegKey) => Provenance } {
  const feedProv: Provenance = {
    kind: "chain-derived",
    pclass: "oracle",
    summary:
      `What the market's price feed did to the collateral. The position's stated ` +
      `collateral does not change between events, so this is the whole of the feed's effect: the pETH price in ` +
      `${stable} at the end of the event's block (the oracle-at-block lane's previewPrice()) against the same feed ` +
      `read at the head block, times the collateral the chain recorded at that event.`,
    words: POLARIS_CDP_NOTES.equityFromPrice,
    formula: "collateral × (pETH now − pETH at the event)",
    inputs: [
      {
        label: "collateral at the event",
        value: formatExact(w.collAtTouch),
        kind: "chain",
        pclass: "state",
        note: "getCDP(id).coll: the slot written at the last event",
      },
      {
        label: `pETH in ${stable} at the event`,
        value: formatExact(w.from.pethInDebt),
        kind: "chain-derived",
        pclass: "oracle",
        note: `previewPrice() at the end of block ${w.from.block.toLocaleString("en-US")}`,
      },
      {
        label: `pETH in ${stable} now`,
        value: formatExact(w.to.pethInDebt),
        kind: "chain-derived",
        pclass: "oracle",
        note: `previewPrice() at block ${w.to.block.toLocaleString("en-US")}`,
      },
      ...feedLegInputs(w, market),
    ],
  };

  const priceNowInput = {
    label: `pETH in ${stable} now`,
    value: formatExact(w.to.pethInDebt),
    kind: "chain-derived" as const,
    pclass: "oracle" as const,
    note: "the feed the pETH legs are valued at",
  };
  const pendingNote = "not recorded until the position's next event adds it to the stated figures";
  /** One receipt per protocol leg: its getter, valued at the feed now. */
  const legProv = (key: PolarisProtocolLegKey): Provenance => {
    switch (key) {
      case "psm":
        return {
          kind: "chain-derived",
          pclass: "state",
          summary:
            `This position's net peg stability module (PSM) share. Its pro-rata share of every PSM mint and redemption since that event, valued ` +
            `at the feed now; its two sides can move in opposite directions. The docs call these the peg-defence fees. ` +
            `It is ${pendingNote}.`,
          words: POLARIS_CDP_NOTES.psmPendingValued,
          formula: "net PSM share, collateral side × pETH now − net PSM share, debt side",
          inputs: [
            {
              label: "net PSM share, collateral side",
              value: formatExact(w.raw.psmColl),
              kind: "chain",
              pclass: "state",
              note: `getCDPMintRedeemCollChange(id), in pETH, a view call at the head block ${w.to.block.toLocaleString("en-US")}`,
            },
            {
              label: "net PSM share, debt side",
              value: formatExact(w.raw.psmDebt),
              kind: "chain",
              pclass: "state",
              note: `getCDPMintRedeemDebtChange(id), in ${stable}, a view call at the head block ${w.to.block.toLocaleString("en-US")}`,
            },
            priceNowInput,
          ],
        };
      case "reward":
        return {
          kind: "chain-derived",
          pclass: "state",
          summary:
            `This position's pETH reward. The pETH the protocol has distributed to it in proportion to its debt since ` +
            `that event, valued at the feed now. The docs call it the pETH yield to minters. It is ${pendingNote}.`,
          words: POLARIS_CDP_NOTES.rewardPendingValued,
          formula: "pETH reward × pETH now",
          inputs: [
            {
              label: "pETH reward",
              value: formatExact(w.raw.reward),
              kind: "chain",
              pclass: "state",
              note: `getCDPBcTokenGain(id), in pETH, a view call at the head block ${w.to.block.toLocaleString("en-US")}`,
            },
            priceNowInput,
          ],
        };
      case "interest":
        return {
          kind: "chain",
          pclass: "state",
          summary: `Interest charged. The interest accrued on the debt since that event, ${pendingNote}.`,
          words: POLARIS_CDP_NOTES.interestPending,
          formula: "− interest charged",
          inputs: [
            {
              label: "interest charged",
              value: formatExact(-w.legs.interest),
              kind: "chain",
              pclass: "state",
              note: `getCDPAccruedInterest(id), in ${stable}, a view call at the head block ${w.to.block.toLocaleString("en-US")}`,
            },
          ],
        };
      case "stabilityGain":
        return {
          kind: "chain",
          pclass: "state",
          summary: `The stability gain. The Health Rate's credit against the debt since that event, ${pendingNote}.`,
          words: POLARIS_CDP_NOTES.stabilityGainPending,
          formula: "stability gain",
          inputs: [
            {
              label: "stability gain",
              value: formatExact(w.legs.stabilityGain),
              kind: "chain",
              pclass: "state",
              note: `getCDPAccruedStables(id), in ${stable}, a view call at the head block ${w.to.block.toLocaleString("en-US")}`,
            },
          ],
        };
    }
  };

  const totalProv: Provenance = {
    kind: "derived",
    summary:
      `The whole change in this position's equity at the feed since its ${w.sinceOpen ? "open" : "last event"}. The feed's ` +
      `effect plus the protocol's legs. Equity here is a valuation at a block.`,
    words: POLARIS_CDP_NOTES.equityMove,
    formula: "equity now − equity at the event",
    inputs: [
      {
        label: "equity at the event",
        value: formatExact(w.equityAtTouch),
        kind: "derived",
        note: "the stated slots at that block, at that block's feed",
      },
      {
        label: "equity now",
        value: formatExact(w.equityNow),
        kind: "chain-derived",
        pclass: "state",
        note: "getCDPEntireColl × previewPrice − getCDPEntireDebt at the head block; a debt below zero is owed to the holder",
      },
    ],
  };

  return { feed: feedProv, total: totalProv, leg: legProv };
}

/** The collateral ratio and the liquidation price at the last event, each with
 *  its receipt; the ratio in the contract's scale (1.15 = 115%). Null where the
 *  event left no debt. */
export function atLastEvent(
  d: PolarisDeployment,
  w: PolarisSinceLastTouch,
  market: PolarisMarket,
  stable: string,
  minimum: number,
): { ratio: number; ratioProv: Provenance; price: number; priceProv: Provenance } | null {
  if (!(w.debtAtTouch > 0) || !(w.collAtTouch > 0)) return null;
  const token = POLARIS_MARKET_CONFIG[market].stable;
  const contract = { name: `Polaris ${token.symbol} CDPManager`, address: d.contracts.markets[market].cdpManager };
  const coll = {
    label: "collateral",
    value: `${formatExact(w.collAtTouch)} pETH`,
    kind: "chain" as const,
    pclass: "state" as const,
    note: "getCDP(id).coll: the slot written at the last event",
  };
  const debt = {
    label: "debt",
    value: `${formatExact(w.debtAtTouch)} ${stable}`,
    kind: "chain" as const,
    pclass: "state" as const,
    note: "getCDP(id).debt: the slot written at the last event",
  };
  return {
    ratio: (w.collAtTouch * w.from.pethInDebt) / w.debtAtTouch,
    ratioProv: {
      kind: "chain-derived",
      pclass: "oracle",
      summary: `Collateral ratio at the last event. The collateral that event wrote times the market's pETH price in ${stable} at its block, over the debt it wrote.`,
      words: POLARIS_CDP_NOTES.ratioAtEvent,
      formula: "collateral × pETH at the event ÷ debt",
      contract,
      inputs: [
        coll,
        {
          label: `pETH in ${stable} at the event`,
          value: formatExact(w.from.pethInDebt),
          kind: "chain-derived",
          pclass: "oracle",
          note: `previewPrice() at the end of block ${w.from.block.toLocaleString("en-US")}`,
        },
        debt,
      ],
    },
    price: (w.debtAtTouch * minimum) / w.collAtTouch,
    priceProv: {
      kind: "chain-derived",
      pclass: "state",
      summary: `Liquidation price at the last event. The price of pETH, in ${stable}, at which the collateral and debt that event wrote meet the minimum ratio the market has now.`,
      words: POLARIS_CDP_NOTES.liquidationPriceAtEvent,
      formula: "debt × minimum ratio ÷ collateral",
      contract,
      inputs: [
        debt,
        {
          label: "minimum ratio",
          value: `${Math.round(minimum * 100)}%`,
          kind: "chain",
          pclass: "state",
          note: "MCR() at the head block",
        },
        coll,
      ],
    },
  };
}
