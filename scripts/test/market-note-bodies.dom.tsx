// The browser entry market-note-bodies.test.mjs bundles: one row for each kind
// of note whose words no saved page holds, from made-up notes put through the
// builders the pages use.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { morphoVaultTermsNotes } from "@/components/vaults/morpho-holder-terms";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { PolarisPsmGapRow } from "@/components/protocol/polaris/polaris-psm-gap-row";
import { LiquityV2DepositLiquidationsRow } from "@/components/protocol/liquity/sp-liquidations";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { MarketNoteRow } from "@/components/shared/market-note-row";
import { aaveVaultTermsNotes } from "@/components/vaults/aave-holder-terms";
import { ChainProvider } from "@/lib/shared/chain-context";
import type { MarketNote, PsmGapNote, SpLiquidationsNote } from "@/lib/shared/market-note";
import type { AaveVaultNote, MorphoVaultNote } from "@/lib/shared/vault-holder-timeline";

const JUN_24 = Date.UTC(2025, 5, 24, 9) / 1000;
const DAY = 86_400;
const coords = { chainId: 1, vault: `0x${"1".repeat(40)}`, shareSymbol: "SHARE", assetSymbol: "GHO" };
const log = (kind: string, fields: Record<string, string>) => ({
  kind,
  fields,
  blockNumber: 23_000_000,
  timestamp: JUN_24,
  txHash: `0x${kind}`,
});
const aave = (kind: string, fields: Record<string, string>) =>
  aaveVaultTermsNotes(coords, [log(kind, fields) as unknown as AaveVaultNote], "sGHO")[0];
const morpho = (kind: string, fields: Record<string, string>) =>
  morphoVaultTermsNotes(coords, [log(kind, fields) as unknown as MorphoVaultNote], "SHARE")[0];

const point = (block: number, timestamp: number) => ({
  block,
  timestamp,
  value: 0,
  txHash: `0x${block}`,
  logIndex: 1,
  wallet: "",
  kind: "adjust",
});
const between = { from: point(23_000_000, JUN_24), to: point(23_050_000, JUN_24 + 7 * DAY), marketAddress: "" };
const psm = {
  ...between,
  kind: "psm-gap",
  id: "psm",
  deployment: POLARIS_2026_08.apiId,
  market: "usdp",
  marketSymbol: "USDp",
  unitLabel: "USDp",
  cdpId: "1",
  trades: 12,
  ordinals: [40, 52],
  collShare: 0.5,
  debtShare: 900,
  priceAtTouch: 2000,
} as unknown as PsmGapNote;
const psmRow = (note: PsmGapNote) =>
  h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: h(PolarisPsmGapRow, { note }) });

const E18 = "000000000000000000";
const liquidation = (block: number, burned: string, gained: string) => ({
  block_number: String(block),
  block_timestamp: String(JUN_24 + DAY),
  tx_hash: `0x${block}`,
  tx_index: 1,
  log_index: 2,
  price: `2000${E18}`,
  pool_bold_before: "1",
  pool_debt_offset: "1",
  pool_coll_sent: "1",
  deposit_before: "1",
  bold_lost: `${burned}${E18}`,
  coll_gained: `${gained}${E18}`,
  coll_gained_value: `${Number(gained) * 2000}${E18}`,
  net: `${Number(gained) * 2000 - Number(burned)}${E18}`,
});
const stretch = (reconciles: boolean) =>
  ({
    ...between,
    kind: "sp-liquidations",
    id: `sp-${reconciles}`,
    branch: "rETH",
    marketSymbol: "rETH",
    unitLabel: "BOLD",
    branchCheck: null,
    stretch: {
      from: { event_key: "a", block_number: "23000000", block_timestamp: String(JUN_24), tx_hash: "0xa", deposit: "1" },
      to: {
        event_key: "b",
        block_number: "23050000",
        block_timestamp: String(JUN_24 + 7 * DAY),
        tx_hash: "0xb",
        deposit_loss: `${reconciles ? 5700 : 5800}${E18}`,
        coll_gain_since: `3${E18}`,
      },
      liquidations: [liquidation(23_010_000, "1900", "1"), liquidation(23_020_000, "3800", "2")],
      totals: { bold_lost: `5700${E18}`, coll_gained: `3${E18}`, coll_gained_value: `6000${E18}`, net: `300${E18}` },
      residual: { bold_lost: reconciles ? "0" : `100${E18}`, coll_gained: "0" },
      reconciles,
    },
  }) as unknown as SpLiquidationsNote;

const short = stretch(false);
const noLiquidation = { ...short, id: "sp-none", stretch: { ...short.stretch, liquidations: [] } };

const note = (n: MarketNote) => h(MarketNoteRow, { note: n });
const rows = {
  sghoRate: note(aave("target-rate", { newRate: "450" })),
  cooldown: note(aave("cooldown-config", { oldCooldown: "1728000", newCooldown: "604800" })),
  unstakeWindow: note(aave("unstake-window-config", { oldUnstakeWindow: "129600", newUnstakeWindow: "86400" })),
  morphoFee: note(morpho("fee", { newFee: "100000000000000000" })),
  morphoName: note(morpho("vault-name", { name: "Example USDC" })),
  morphoSymbol: note(morpho("vault-symbol", { symbol: "exUSDC" })),
  psm: psmRow(psm),
  psmGold: psmRow({ ...psm, id: "psmGold", market: "goldp", marketSymbol: "GOLDp", unitLabel: "GOLDp" }),
  psmRun: psmRow({ ...psm, id: "psmRun", priceAtTouch: null, members: [psm, { ...psm, id: "psm2" }] }),
  liquidations: h(LiquityV2DepositLiquidationsRow, { note: stretch(true) }),
  liquidationsNone: h(LiquityV2DepositLiquidationsRow, { note: noLiquidation }),
  liquidationsShort: h(LiquityV2DepositLiquidationsRow, { note: stretch(false) }),
};
createRoot(document.getElementById("root")!).render(
  h(
    ChainProvider,
    { chainId: 1 } as Parameters<typeof ChainProvider>[0],
    ...Object.entries(rows).map(([key, row]) => h("section", { key, id: key }, row)),
  ),
);
