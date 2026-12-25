// The browser entry census-age.test.mjs bundles: the vault table's Holders
// column, a vault card's Holders headline and the listing's census line, for
// one vault with an old census and one with today's.
import { createRoot } from "react-dom/client";
import { VaultCensusLine } from "@/components/vaults/vault-census-line";
import { vaultHeads } from "@/components/vaults/vault-heads";
import { VaultIndexTable } from "@/components/vaults/vault-index-table";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";
import type { VaultSummary } from "@/lib/vaults/summary";

const vault = (i: number, loadedAt: string | undefined): VaultSummary => ({
  chainId: 1,
  address: `0x${String(i).repeat(40)}`,
  family: "metamorpho",
  release: "v1.1",
  releaseLabel: "MetaMorpho V1.1",
  name: `Vault ${i}`,
  catalogName: null,
  symbol: `v${i}`,
  asset: { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6, named: true },
  shareDecimals: 18,
  totalAssets: { raw: "5000000000", value: 5000 },
  totalSupply: null,
  sharePrice: { raw: "1010000", value: 1.01 },
  lostAssets: null,
  steward: null,
  standing: [],
  createdBlock: null,
  census: { holders: 1234, live: 456 - i, sumMatches: true, atBlock: 26_300_000, loadedAt },
  readAt: { block: 26_390_000, timestamp: "2026-12-25T13:00:00Z" },
});
const dates = (window as unknown as { dates: (string | undefined)[] }).dates;
const vaults = dates.map((d, i) => vault(i + 1, d));

createRoot(document.getElementById("root")!).render(
  <main className="space-y-6 p-4">
    <VaultIndexTable
      rows={vaults}
      part="funded"
      initialSearch=""
      yieldOf={() => undefined}
      receiptsOf={() => ({})}
      hrefOf={(v) => `/v/${v.address}`}
      holdersHrefOf={(v) => `/h/${v.address}`}
      hooksOf={() => ({})}
    />
    {vaults.map((v) => (
      <p key={v.address} data-card={v.name}>
        {vaultHeads({ vault: v, holdersHref: null, receipts: {} }).find((h) => h.id === "holders")!.sub}
      </p>
    ))}
    <VaultCensusLine
      census={vaults.map(
        (v) =>
          ({
            participants: 1,
            liveCount: 1,
            censusBlock: v.census!.atBlock,
            loadedAt: v.census!.loadedAt,
          }) as VaultCensusRow,
      )}
      blockNumber={null}
    />
  </main>,
);
