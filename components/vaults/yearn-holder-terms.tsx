"use client";

// Yearn V3's terms on a holder's page (components/vaults/holder-terms.tsx).

import { Prov } from "@/components/shared/provenance";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { vaultEventContent } from "@/lib/shared/learn-more-content";
import { VAULT_TIMELINE_HORIZON } from "@/lib/shared/vault-holder-timeline";
import { HOLDING_REWARDS } from "@/lib/vaults/card-words";
import type { VaultHolderFacts } from "@/lib/vaults/holder-data";
import { yearnVaultHref } from "@/lib/vaults/routes";
import { yearnVaultSharePriceProv } from "@/lib/yearn/vault-provenance";
import {
  yearnVaultTimelineAccrualProv,
  yearnVaultTimelineAssetsProv,
  yearnVaultTimelineBalanceAfterProv,
  yearnVaultTimelineBalanceBeforeProv,
  yearnVaultTimelineGateProv,
  yearnVaultTimelineHorizonProv,
  yearnVaultTimelineSharePriceProv,
  yearnVaultTimelineSharesProv,
} from "@/lib/yearn/vault-timeline-provenance";

export const yearnHolderTerms = (f: VaultHolderFacts): VaultHolderTerms => ({
  session: "yearn",
  vaultHref: yearnVaultHref(f.vault.address),
  holderHref: yearnVaultHref(f.vault.address, f.holder),
  persistPrefix: "yearn-vault",
  learnMore: vaultEventContent("yearn"),
  rewards: HOLDING_REWARDS.yearn,
  row: {
    shares: yearnVaultTimelineSharesProv,
    balanceAfter: yearnVaultTimelineBalanceAfterProv,
    balanceBefore: yearnVaultTimelineBalanceBeforeProv,
    assets: yearnVaultTimelineAssetsProv,
    sharePrice: yearnVaultTimelineSharePriceProv,
  },
  sharePrice: (x) =>
    yearnVaultSharePriceProv({
      readBy: x.readBy,
      blockNumber: x.block,
      vault: x.vault.address,
      vaultName: x.vault.name,
      assetSymbol: x.asset.symbol,
    }),
  gate: yearnVaultTimelineGateProv,
  maxRows: VAULT_TIMELINE_HORIZON,
  horizon: yearnVaultTimelineHorizonProv,
  building: null,
  accrual: (coords) => (
    <Prov info={yearnVaultTimelineAccrualProv(coords)}>
      A strategy&rsquo;s report moves the share price over time, and is not an event of this address.
    </Prov>
  ),
});
