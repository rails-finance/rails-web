// The Compound V3 Arbitrum wallet overview: the holder strip
// (components/shared/holder-strip.tsx, through lib/compound-arbitrum/
// holder-strip.ts) above one Compound card per Comet the wallet has touched,
// each linking its market page — the Liquity V2 holder view's shape
// (rails-ops reference/arbitrum-position-first-lane.md). Server-rendered from
// the page's read; nothing here asks again.

import { cometUsdPrice } from "@/lib/compound/comet-usd";
import { HolderStrip, type HolderStripProps } from "@/components/shared/holder-strip";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { PriceStripAsset } from "@/components/shared/price-strip";
import type { CometMarket } from "@/lib/compound/asset-catalog";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import type { CompoundWalletChainResponse } from "@/lib/api/fetch-compound-wallet";
import { COMPOUND_ARBITRUM_PAGE } from "@/lib/compound-arbitrum/page-deployment";
import { COMPOUND_ARBITRUM_CHAIN_ID } from "@/lib/compound-arbitrum/asset-catalog";
import { FocusSourceGate } from "@/components/shared/aim-gate";
import { overviewCardFocusSource } from "@/lib/compound/overview-focus";
import type { CaptureSource } from "@/lib/shared/capture-source";
import { CompoundArbitrumOverviewCards, type OverviewCard } from "./overview-cards";

/** One Comet the wallet touched: `chain` where it holds something now, else
 *  the history names it. */
export interface OverviewMarket {
  market: CometMarket;
  chain: CompoundMarketChainResponse | null;
}

/** What the history leg says, for the words under the cards. */
export type OverviewHistory = "whole" | "not-whole" | "missing";

const W = COMPOUND_ARBITRUM_PAGE.words;

/** Every held asset at its Comet's price in dollars, once each. */
function stripAssets(head: CompoundWalletChainResponse | null): PriceStripAsset[] {
  if (!head) return [];
  const out: PriceStripAsset[] = [];
  const seen = new Set<string>();
  for (const p of head.positions) {
    const market = COMPOUND_ARBITRUM_PAGE.deployment.markets.find((m) => m.key === p.market);
    const assets = [
      ...(p.supplyBalanceRaw !== "0" || p.borrowBalanceRaw !== "0"
        ? [{ symbol: p.baseSymbol, address: market?.baseToken ?? "", price: p.basePrice }]
        : []),
      ...p.collateral.map((c) => ({ symbol: c.symbol, address: c.address, price: c.price })),
    ];
    for (const a of assets) {
      const addr = a.address.toLowerCase();
      // The Comet's price as shown, the WETH Comet's composed (ui-jobs 743).
      const u = cometUsdPrice(p, a.price, head.ethUsd);
      if (!addr || seen.has(addr) || !u) continue;
      seen.add(addr);
      out.push({ symbol: a.symbol, address: a.address, price: u.usd });
    }
  }
  return out;
}

export function CompoundArbitrumWalletOverview({
  wallet,
  head,
  markets,
  cards,
  strip,
  captureSource,
  history,
  untouched,
}: {
  wallet: string;
  /** Every Comet's answer; null where the read failed. */
  head: CompoundWalletChainResponse | null;
  /** Open first, then closed, roster order within each. */
  markets: OverviewMarket[];
  /** One per Comet, open first. */
  cards: OverviewCard[];
  /** Null when there are no cards. */
  strip: HolderStripProps | null;
  captureSource: CaptureSource;
  history: OverviewHistory;
  untouched: boolean;
}) {
  const scanned = head?.marketsScanned ?? COMPOUND_ARBITRUM_PAGE.deployment.markets.length;
  const historyLine =
    history === "missing"
      ? "The history has not answered yet, so a market this wallet has left may be missing; reload in a minute."
      : null;

  return (
    <div className="py-8 space-y-6">
      {/* Focus (ui-jobs 557): the wallet is held behind the gate when none of
          its Comets names a token in focus; the cards keep the ones that do. */}
      <FocusSourceGate
        source={cards.map((c) =>
          overviewCardFocusSource(
            COMPOUND_ARBITRUM_PAGE.deployment.markets.find((m) => m.key === c.key),
            c.live,
          ),
        )}
        chain={COMPOUND_ARBITRUM_CHAIN_ID}
        what="This wallet"
      >
        <DetailTopRow
          closing={{ off: "No prices are read at the closing row's block yet (standard 3.8).", standard: "S68" }}
          walletPage
          session="compound-v3-arbitrum"
          wallet={wallet}
          owner={{ wallet, chain: 42161, trail: compoundV3Trail(wallet, "arbitrum") }}
          assets={stripAssets(head)}
          closed={markets.length > 0 && markets.every((m) => m.chain == null)}
          tools={false}
        />

        {untouched ? (
          <div className="py-12 text-center text-rb-500">
            <p className="mb-1">{W.untouchedTitle}</p>
            <p className="text-sm">{W.untouchedBody(scanned)}</p>
          </div>
        ) : markets.length === 0 ? (
          <div className="py-12 text-center text-rb-500">
            {head ? (
              <>
                <p className="mb-1">{W.emptyNowTitle}</p>
                <p className="text-sm">
                  All {scanned} markets were asked, and none holds a balance, a debt or collateral for this address.{" "}
                  {history === "missing"
                    ? "Whether it ever did waits on the history, which has not answered yet."
                    : null}
                  {history === "not-whole" ? W.emptyNowHistory.notWhole : null}
                </p>
              </>
            ) : (
              <>
                <p className="mb-1">Couldn&apos;t read this wallet&apos;s positions.</p>
                <p className="text-sm">The Comets did not answer in time; reload to ask again.</p>
              </>
            )}
          </div>
        ) : (
          <section className="space-y-3">
            {strip && <HolderStrip {...strip} />}
            <CompoundArbitrumOverviewCards cards={cards} captureSource={captureSource} />
            {historyLine && <p className="text-sm text-rb-500">{historyLine}</p>}
          </section>
        )}
      </FocusSourceGate>

      <ProvInspectorLayer />
    </div>
  );
}
