// The browser entry census-age.test.mjs bundles, by `window.view`: the vault
// table's Holders column with a card's Holders headline and the listing's
// census line; the compare page; the 30-day strip; the wallet's vault cards.
// One vault for each date in `window.dates`.
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { CensusHeld } from "@/components/vaults/census-as-of";
import { VaultCensusLine } from "@/components/vaults/vault-census-line";
import { VaultCompare } from "@/components/vaults/vault-compare";
import { vaultHeads } from "@/components/vaults/vault-heads";
import { VaultIndexTable } from "@/components/vaults/vault-index-table";
import { VaultPositionCard } from "@/components/vaults/vault-position-card";
import { VaultStrip } from "@/components/vaults/vault-strip";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";
import type { CompareColumn } from "@/lib/vaults/compare-read";
import { toRow } from "@/lib/vaults/position-row";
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
const { dates, view } = window as unknown as { dates: (string | undefined)[]; view?: string };
const vaults = dates.map((d, i) => vault(i + 1, d));
const holder = (i: number) => `0x${String(i).repeat(40)}`;

const column = (v: VaultSummary): CompareColumn => ({
  key: `1:${v.address}`,
  href: "/v",
  name: v.name!,
  family: v.releaseLabel,
  chain: "Ethereum",
  vault: v,
  block: v.readAt.block,
  readAt: v.readAt.timestamp,
  lines: [],
  fees: { headline: null, sentence: "Not read.", read: false } as unknown as CompareColumn["fees"],
  feeProv: null,
  exposure: { kind: "rows", rows: [], more: 0 },
  holders: {
    kind: "donut",
    live: v.census!.live,
    top: [1, 2, 3].map((i) => ({ holder: holder(i), share: 0.2, shape: null })),
  },
  receipts: {},
  lineProvs: {},
});

/** A holding as the wallet page draws it from the census. */
const holding = (v: VaultSummary, i: number, valueUsdE8: string | null) =>
  toRow(
    {
      chainId: 1,
      vault: v.address,
      holder: holder(9),
      family: "morpho",
      symbol: "steakUSDC",
      shareDecimals: 18,
      balance: "96512345678901234567890",
      live: true,
      transferCount: 3,
      firstBlock: 24_000_000,
      lastBlock: 26_000_000,
      shape: null,
      shapeDetail: null,
      censusBlock: v.census!.atBlock,
      valueUsdE8,
      sharePpm: "4200",
    },
    1,
    {
      censusBlock: v.census!.atBlock,
      loadedAt: dates[i],
      pricedBlock: v.census!.atBlock,
      assetSymbol: "USDC",
    } as VaultCensusRow,
  );

const VIEWS: Record<string, () => ReactNode> = {
  compare: () => <VaultCompare columns={vaults.map(column)} />,
  strip: () => vaults.map((v) => <VaultStrip key={v.address} vault={v} strip={null} />),
  wallet: () =>
    vaults.map((v, i) => (
      <VaultPositionCard key={v.address} row={holding(v, i, i === 1 ? null : "9651234567890")} lane="census" />
    )),
};

// A card's links and menus read the app router.
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
createRoot(document.getElementById("root")!).render(
  view ? (
    <main className="space-y-6 p-4">
      <AppRouterContext.Provider value={router as never}>{VIEWS[view]()}</AppRouterContext.Provider>
    </main>
  ) : (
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
      {vaults.map((v) => (
        <p key={v.address} data-held={v.name}>
          <CensusHeld census={v.census!} />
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
    </main>
  ),
);
