"use client";

// One Transmuter position, on the shared position page. The page above is a
// server component that has already read the position, its whole event stream
// and, once claimed, what the payout was worth; this hands them to the overview
// and the page's parts (transmuter-first-view.tsx, transmuter-position-page.tsx).
//
// Three things it keeps. Every figure is a Transmuter log, or arithmetic over
// logs and blocks. Maturity is a block, stated against the block the line is
// indexed to. And the position is a token that can be sold until the claim
// burns it, so after the claim the heading names who claimed.

import { useEffect, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { DetailMenu } from "@/components/shared/position-card";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { ExternalLink } from "lucide-react";
import type { Provenance } from "@/components/shared/provenance";
import { useWalletContext } from "@/components/nav/wallet-context";
import { useMountedNow } from "@/hooks/useMountedNow";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { TransmuterFirstView } from "@/components/protocol/alchemix/transmuter-first-view";
import {
  transmuterClaimedByPrefix,
  transmuterMaturityEstimate,
} from "@/components/protocol/alchemix/transmuter-position-card";
import { TransmuterPositionPage } from "@/components/protocol/alchemix/transmuter-position-page";
import { coordsForTransmuterLeg } from "@/components/protocol/alchemix/transmuter-event-card";
import { claimWorth } from "@/lib/alchemix/claim-payout";
import type { AlchemixCoords } from "@/lib/alchemix/event-provenance";
import { tellTransmuterEvent, transmuterExportEvents } from "@/lib/alchemix/export-events";
import { linesForChain, transmuterPositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { splitRidingTransfers } from "@/lib/alchemix/riding-transfers";
import { transmuterEarlyClaim } from "@/lib/alchemix/transmuter-early-claim";
import { TRANSMUTER_FIRST_VIEW as W } from "@/lib/alchemix/transmuter-first-view-words";
import type { TransmuterEvent } from "@/lib/alchemix/transmuter-lines";
import { TRANSMUTER_WORDS as TW } from "@/lib/alchemix/transmuter-words";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { alchemixMoved } from "@/lib/alchemix/moved";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { isTransmuterEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { TransmuterClaimValue } from "@/lib/sources/chain/alchemix-claim-value";
import type { AlchemixTransmuterPositionData } from "@/types/api/alchemix";
import { ALCHEMIX_TRANSMUTER_NOTES } from "@/lib/alchemix/receipt-notes";

// check:prov reads this.
const PROV_EXEMPT =
  "hands its receipts to the overview's FirstViewWithReceipts (transmuter-first-view.tsx), which holds the receipts scope its figures draw in";

/** The asset under each line's vault, at its decimals. */
const UNDERLYING_DECIMALS: Record<string, number> = { USDC: 6, WETH: 18 };

function claimValueProv(
  v: TransmuterClaimValue,
  mytSymbol: string,
  underlying: string,
  decimals: number,
  chainId: number,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    source: { block: v.block },
    contract: { name: `${mytSymbol} vault`, address: v.vault },
    words: ALCHEMIX_TRANSMUTER_NOTES.paidOutWorth,
    summary: `${underlying} the payout was worth — the ${mytSymbol} vault's convertToAssets of the ${mytSymbol} the claim paid out, at the claim's block`,
    via: `convertToAssets(${v.sharesRaw}) @ block ${v.block}: ${v.assetsRaw}`,
    verify: {
      kind: "recompute",
      text: `To check: ask any ${chainId === 1 ? "Ethereum" : "Base"} archive node for convertToAssets(${v.sharesRaw}) on ${v.vault} at block ${v.block}.`,
    },
    scaling: { raw: v.assetsRaw, from: "call", places: decimals, why: `${underlying} carries ${decimals} decimals` },
  };
}

export function TransmuterPositionView({
  deployment,
  position: p,
  claimValue = null,
  readAt = null,
}: {
  deployment: AlchemixDeployment;
  position: AlchemixTransmuterPositionData<BaseActivityEvent>;
  /** The payout's convertToAssets at the claim's block, read on the server. */
  claimValue?: TransmuterClaimValue | null;
  /** A fixture's clock, unix seconds; null reads the browser's. */
  readAt?: number | null;
}) {
  const holder = p.owner ?? p.claim?.claimer ?? null;
  const mytSymbol = p.claim?.claimed?.symbol ?? p.mytSymbol ?? "vault shares";
  const holders = useMemo(
    () => [p.creator, p.owner, p.claim?.claimer].flatMap((a) => (a ? [a.toLowerCase()] : [])),
    [p.creator, p.owner, p.claim?.claimer],
  );
  const mounted = useMountedNow();
  const now = readAt ?? mounted;
  const estimate = transmuterMaturityEstimate(p, now == null ? null : now * 1000);

  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (holder) setWallets([holder.toLowerCase()], {});
  }, [holder, setWallets]);

  const events = useMemo(() => p.events.filter(isTransmuterEvent) as TransmuterEvent[], [p.events]);
  const created = events.find((e) => e.context.data.eventType === "transmuter_position_created");
  const claimed = events.find((e) => e.context.data.eventType === "transmuter_position_claimed");
  const base: AlchemixCoords = { chainId: deployment.chainId, lineKey: p.lineKey, tokenId: p.nftId };

  // The NFT's mint rides on the deposit's card and its hand-over and burn on the
  // claim's, so the timeline counts those cards and not the transfers inside.
  const { drawn, ridersByTx } = useMemo(() => splitRidingTransfers(events, () => true), [events]);
  const tl = useTimelineEvents(drawn, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `alchemix-transmuter-${p.lineKey}-${p.nftId}`,
    protocolKey: "alchemix-v3",
    olderCount: p.eventsTruncated ? Math.max(0, p.eventCount - events.length) : 0,
  });
  const early = useMemo(() => transmuterEarlyClaim(p), [p]);

  // What the payout was worth (call 6): the claim block's convertToAssets.
  const underlying = linesForChain(deployment.chainId).find((l) => l.key === p.lineKey)?.underlying ?? null;
  const decimals = underlying ? UNDERLYING_DECIMALS[underlying] : undefined;
  const valued = claimValue && underlying && decimals != null ? { claimValue, underlying, decimals } : null;
  const worth = claimWorth(
    p.claim?.claimed?.raw,
    valued && { assetsRaw: valued.claimValue.assetsRaw, symbol: valued.underlying, decimals: valued.decimals },
  );

  const noun = POSITION_NOUN.alchemix;
  const named = { noun, id: p.nftId, market: alchemixMarketWord(p.syntheticSymbol, "transmuter") };
  const identityText = () => positionTitle("Alchemix", named);
  const name = positionName(named).text;
  const state =
    p.status === "claimed"
      ? ({ key: "claimed", word: TW.claimed, tone: "muted" } as const)
      : p.maturity.matured
        ? ({ key: "matured", word: W.matured, tone: "live" } as const)
        : ({ key: "vesting", word: TW.statusVesting, tone: "live" } as const);
  const opener = holder && p.creator && p.creator.toLowerCase() !== holder.toLowerCase() ? p.creator : null;

  return (
    <TransmuterPositionPage
      copies={{ tell: tellTransmuterEvent({ mytSymbol, ridersByTx, early }), position: identityText }}
      deployment={deployment}
      position={p}
      events={events}
      ridersByTx={ridersByTx}
      mytSymbol={mytSymbol}
      holders={holders}
      early={early}
      tl={tl}
      heading={
        <DetailTopRow
          closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
          session={deployment.session}
          wallet={holder}
          owner={{
            wallet: holder,
            chain: deployment.chainId,
            position: { market: named.market, id: p.nftId },
            prefix: p.owner ? undefined : <span>{transmuterClaimedByPrefix(p)}</span>,
          }}
          closed={p.status === "claimed"}
          tools={false}
          showPrices={false}
          showStamp={false}
        />
      }
      overview={
        <TransmuterFirstView
          p={p}
          coords={{
            stake: created ? coordsForTransmuterLeg(created) : base,
            claim: claimed ? coordsForTransmuterLeg(claimed) : null,
          }}
          estimate={estimate}
          worth={
            worth && !worth.unread && valued
              ? {
                  unread: false,
                  line: {
                    key: "worth",
                    symbol: worth.symbol,
                    amount: worth.amount,
                    exact: worth.exact,
                    usd: null,
                    prov: claimValueProv(
                      valued.claimValue,
                      mytSymbol,
                      valued.underlying,
                      valued.decimals,
                      deployment.chainId,
                    ),
                  },
                }
              : worth && { unread: true }
          }
          payoutToken={claimed?.flows.find((f) => f.tokenSymbol === mytSymbol)?.token}
          createdAt={created?.timestamp ?? null}
          claimedAt={claimed?.timestamp ?? null}
          readBlock={p.reducedToBlock}
          note={
            opener || p.owner ? (
              <p className="text-sm text-ink-body" data-transmuter-note="">
                {p.owner ? `${W.sold} ` : null}
                {opener
                  ? fillNodes(
                      W.openedBy,
                      {
                        who: (
                          <a
                            href={explorerUrl(deployment.chainId, "address", opener)}
                            target="_blank"
                            rel="noopener"
                            className="link-muted"
                          >
                            {opener.slice(0, 6)}…{opener.slice(-4)}
                          </a>
                        ),
                      },
                      "the Transmuter note",
                    )
                  : null}
              </p>
            ) : null
          }
          menu={
            <DetailMenu
              pill={{ noun }}
              menu={{
                leading: () => (
                  <FirstViewMenuRows
                    noun={noun}
                    status={state}
                    wallet={holder}
                    id={{ full: p.nftId, short: `#${p.nftId}` }}
                    pagePath={transmuterPositionPath(deployment, p.lineKey, p.nftId)}
                    identityText={identityText}
                    name={name}
                  >
                    {p.transmuterUrl ? (
                      <ToolsMenuItem
                        icon={<ExternalLink size={16} />}
                        title="The market's Transmuter"
                        subtitle="Open the contract on the explorer"
                        opensPage
                        onClick={() => window.open(p.transmuterUrl!, "_blank", "noopener")}
                      />
                    ) : null}
                  </FirstViewMenuRows>
                ),
                exports: positionExports({
                  title: identityText(),
                  status: state.word,
                  wallet: holder,
                  tl,
                  csvFilename: `alchemix-transmuter-${p.lineKey}-${p.nftId}.csv`,
                  moved: alchemixMoved,
                  // Base's page keeps the copy without them.
                  ...(deployment.chainId === MAINNET_CHAIN_ID
                    ? {
                        told: () =>
                          transmuterExportEvents(tl.sortedEvents, tl.eventNumberOf, { mytSymbol, ridersByTx, early }),
                      }
                    : {}),
                }),
              }}
              identityText={identityText}
              name={name}
            />
          }
        />
      }
    />
  );
}
