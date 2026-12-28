// A vault holding's page in words (components/vaults/vault-holder-first-view.tsx
// and its notice), and each family's protocol as the heading names it.

import type { VaultHolderFamily } from "@/lib/vaults/holder-data";

const MORPHO_TIP =
  "Morpho is a lending protocol of separate markets. A MetaMorpho vault lends its asset into several of them, chosen by the vault's curator.";
const AAVE = { icon: "aave-v3", text: "Aave V3", label: "Aave V3" };

/** The protocol the heading names, and what the vault is. */
export const HOLDER_FAMILY: Record<
  VaultHolderFamily,
  { protocol: { icon: string; text: string; label: string; tip: string }; kind: string }
> = {
  yearn: {
    protocol: {
      icon: "yearn",
      text: "Yearn V3",
      label: "Yearn V3",
      tip: "Yearn makes vaults that put one asset to work through strategies. What the strategies earn raises the price of the vault's shares.",
    },
    kind: "Yearn V3 vault",
  },
  sgho: {
    protocol: {
      ...AAVE,
      tip: "Aave is a lending protocol. GHO is its dollar token, and Savings GHO pays a rate on it.",
    },
    kind: "Savings GHO",
  },
  stata: {
    protocol: {
      ...AAVE,
      tip: "Aave is a lending protocol. A static aToken holds a supply on it, and the supply's interest raises the share's price.",
    },
    kind: "Static aToken",
  },
  "umbrella-stake": {
    protocol: {
      ...AAVE,
      tip: "Aave is a lending protocol. An Umbrella stake backs one of its assets, and Aave can use the stake to cover a shortfall in it.",
    },
    kind: "Umbrella stake token",
  },
  morpho: {
    protocol: { icon: "morpho", text: "Morpho", label: "Morpho", tip: MORPHO_TIP },
    kind: "MetaMorpho vault",
  },
};

export const HOLDER_WORDS = {
  marketTip: (kind: string, name: string, share: string, asset: string) =>
    `${name}, a ${kind}. Its shares are ${share}, and each one is worth a growing amount of ${asset} while the vault earns.`,
  glance: "Share of the vault",
  glanceTip: (part: string) =>
    `Everything the vault holds in blue, and this address's part of it in green: ${part}, by shares.`,
  glanceTipUnread: "Everything the vault holds in blue, and this address's part of it in green.",
  glanceTotal: "Vault total",
  outcome: "Outcome",
  outcomeTip: "This address holds none of the vault's shares now. The date is its last event.",
  closed: "Closed",
  never: "Never held",
  shares: "Shares held",
  sharesTip: (share: string) => `This address's balance of ${share}, by the vault's balanceOf at the page's block.`,
  sharePrice: "Share price",
  sharePriceTip: (share: string, asset: string) =>
    `What one ${share} is worth in ${asset}, by the vault's conversion at the page's block.`,
  withdraw: "Can withdraw now",
  withdrawTip: (asset: string) =>
    `The most ${asset} the vault would let this address withdraw at the page's block, by its maxWithdraw.`,
  endorsement: "Yearn's registry",
  endorsementTip:
    "Whether Yearn's registry of V3 vaults endorses this one at the page's block. Anyone can make a vault from Yearn's code, and Yearn can take an endorsement back.",
  endorsementUnread: "Yearn's registry did not answer for this vault just now.",
  vaultUnread: "The vault did not answer this just now.",
  since: "First event",
  sinceTip: "The day of this address's first deposit or transfer in this vault.",
  sinceUnread: "The time of this address's first event did not come back from Ethereum just now.",
  last: "Last event",
  noEvent: "No event is drawn for this address.",
  neverHeld: "This address has never held this vault's shares.",
} as const;
