"use client";

// A vault holding on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md), on every family: the vaults' parts, from what
// the route read (lib/vaults/holder-data.ts) and the family's terms
// (components/vaults/holder-terms.tsx).
//
// Every row is a `Transfer` the vault emitted about the address, with the
// balance replayed from those logs. A replay that does not give the vault's
// `balanceOf` to the wei draws no row and no chart, and the page says why
// (vault-holder-notice.tsx).

import { copiedCards } from "@/components/shared/event-copy-context";
import { useMemo } from "react";
import { DetailMenu } from "@/components/shared/position-card";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import type { VaultHolderTerms } from "@/components/vaults/holder-terms";
import { aaveHolderTerms } from "@/components/vaults/aave-holder-terms";
import { morphoHolderTerms } from "@/components/vaults/morpho-holder-terms";
import { yearnHolderTerms } from "@/components/vaults/yearn-holder-terms";
import { vaultFlowsExplanation } from "@/components/vaults/vault-flows-explanation";
import { VaultHolderFirstView, checkedOf } from "@/components/vaults/vault-holder-first-view";
import { vaultHistoryNotRead, vaultHolderNotice } from "@/components/vaults/vault-holder-notice";
import { vaultReadAfter } from "@/components/vaults/vault-read-after";
import { VaultTimelineRow } from "@/components/vaults/vault-timeline-row";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import {
  AAVE_VAULT_TIMELINE_KEY,
  aaveVaultTimelineRuns,
  vaultEventToActivity,
  vaultMoved,
} from "@/lib/aave-vaults/timeline-runs";
import { vaultFlowsContent } from "@/lib/shared/learn-more-content";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { HOLDING_NOUN } from "@/lib/shared/protocols";
import { boundaryFromVaultDrawn } from "@/lib/shared/timeline-boundary";
import type { VaultHolderEvent, VaultTimelineCoords } from "@/lib/shared/vault-holder-timeline";
import { vaultExplorer } from "@/lib/vaults/explorer";
import {
  unpackEvents,
  type VaultHolderData,
  type VaultHolderFacts,
  type VaultHolderFamily,
} from "@/lib/vaults/holder-data";
import { unreadPriceWords, vaultFocusEvents } from "@/lib/vaults/vault-flows";
import { HOLDER_FAMILY, HOLDER_WORDS } from "@/lib/vaults/holder-words";
import { Users, Vault } from "lucide-react";
import { searchedNameOf } from "@/lib/wallet/searched-name";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

const TERMS: Record<VaultHolderFamily, (f: VaultHolderFacts) => VaultHolderTerms> = {
  yearn: yearnHolderTerms,
  sgho: aaveHolderTerms,
  stata: aaveHolderTerms,
  "umbrella-stake": aaveHolderTerms,
  morpho: morphoHolderTerms,
};

export function VaultHolderPositionPage({
  data: d,
  typedName,
}: {
  data: VaultHolderData;
  /** The ENS name or Basename the page's address was typed as; the heading
   *  shows it where the address's primary name is another or none. */
  typedName?: string | null;
}) {
  const { vault, asset, holder, block, timeline: life } = d;
  const terms = useMemo(() => TERMS[d.family](d), [d]);
  const coords = useMemo<VaultTimelineCoords>(
    () => ({
      chainId: 1,
      blockNumber: block,
      vault: vault.address,
      vaultName: vault.name,
      assetSymbol: asset.symbol,
      shareSymbol: vault.symbol,
      holder,
    }),
    [block, vault, asset.symbol, holder],
  );
  const events = useMemo(() => unpackEvents(d.events), [d.events]);
  // Rows run newest first, so the one before a row in time is the next.
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const earlierOf = useMemo(
    () => new Map<string, VaultHolderEvent | null>(events.map((e, i) => [e.id, events[i + 1] ?? null])),
    [events],
  );
  const activity = useMemo(() => events.map((e) => vaultEventToActivity(e, 1, holder)), [events, holder]);
  // The rows a very long life leaves on the server.
  const cut = life.coverage.drawn;
  const floor = life.coverage.logCountIsLowerBound;
  const tl = useTimelineEvents(activity, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    olderCount: cut ? cut.of - cut.rows : 0,
    olderCountIsFloor: floor,
    storageKey: `${terms.persistPrefix}-${vault.address}-${holder}`,
    protocolKey: AAVE_VAULT_TIMELINE_KEY,
  });
  const runs = useMemo(
    () =>
      aaveVaultTimelineRuns(byId, {
        shareUnit: vault.symbol,
        assetSymbol: asset.symbol,
        shareDecimals: d.shareDecimals,
        assetDecimals: asset.decimals,
      }),
    [byId, vault.symbol, asset, d.shareDecimals],
  );
  const boundary = useMemo(() => {
    const b = boundaryFromVaultDrawn(cut, floor);
    return b?.state ? { ...b, state: b.state.map((l) => ({ ...l, unit: vault.symbol })) } : b;
  }, [cut, floor, vault.symbol]);
  const notes = useMemo(
    () => terms.notes?.(coords, life.notes, vault.symbol),
    [terms, coords, life.notes, vault.symbol],
  );
  const scale = d.flows?.unit?.scale ?? 0;
  const after = useMemo(
    () => vaultReadAfter(byId, { shareSymbol: vault.symbol, assetSymbol: asset.symbol, scale }),
    [byId, vault.symbol, asset.symbol, scale],
  );

  const focusEvents = useMemo(
    () =>
      vaultFocusEvents(events, {
        assetSymbol: asset.symbol,
        shareDecimals: d.shareDecimals,
        assetDecimals: asset.decimals,
        scale,
        near: d.near,
      }),
    [events, asset, d.shareDecimals, scale, d.near],
  );
  const focus = useFlowFocusValue(useFlowFocusRoot(focusEvents), d.flows, "done");

  const open = BigInt(d.shares.raw) > BigInt(0);
  const noun = HOLDING_NOUN;
  const protocol = HOLDER_FAMILY[d.family].protocol.label;
  const identityText = () => positionTitle(protocol, { market: vault.symbol, noun, id: holder });
  const name = positionName({ market: vault.symbol, noun, id: holder }).text;
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun={noun}
            status={
              open
                ? { key: "open", word: "Open", tone: "live" }
                : { key: "closed", word: HOLDER_WORDS.closed, tone: "muted" }
            }
            wallet={holder}
            id={null}
            pagePath={terms.holderHref}
            identityText={identityText}
            name={name}
          >
            <ToolsMenuItem
              icon={<Vault size={16} />}
              title="Open the vault"
              subtitle={vault.name}
              href={terms.vaultHref}
              item="holder-vault"
            />
            {terms.holdersHref && (
              <ToolsMenuItem
                icon={<Users size={16} />}
                title="Every holder"
                subtitle={vault.name}
                href={terms.holdersHref}
                item="holder-vault-holders"
              />
            )}
          </FirstViewMenuRows>
        ),
        exports: positionExports({
          title: identityText(),
          status: open ? "Open" : HOLDER_WORDS.closed,
          wallet: holder,
          tl,
          csvFilename: `${terms.session}-vault-${vault.address}-${holder}.csv`,
          moved: (e) => vaultMoved(byId.get(e.id)!, vault.symbol, asset.symbol, d.withheld != null),
          historyNotRead: vaultHistoryNotRead(d, terms.maxRows),
        }),
      }}
      identityText={identityText}
      name={name}
    />
  );
  // The one price the vault states of a share, in its asset.
  const price = !d.withheld && d.sharePrice && d.sharePrice.value > 0 ? d.sharePrice.value : undefined;
  const priceAssets: LatestPriceAsset[] = [
    {
      symbol: vault.symbol,
      address: vault.address,
      price,
      unit: price ? asset.symbol : undefined,
      label: `One share in ${asset.symbol}, by the vault's conversion`,
      info: terms.sharePrice(d),
    },
  ];
  const priceReason = terms.priceReason ?? ORACLE_USD_REASON[terms.session];

  const timeline: PositionTimeline = {
    tl,
    runs,
    boundary,
    notes,
    closed: !open,
    liveWindow: { none: "A vault holding has no rate-change cooldown.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // The card-open memory's namespace, as the row spells it.
    persistKeyPrefix: `${terms.persistPrefix}:${vault.address}`,
    eventPage: (slot) =>
      vaultExplorer.eventPage({
        ...slot,
        family: terms.session,
        deployment: "ethereum",
        vaultName: vault.name,
        vault: vault.address,
        holder,
      }),
    emptyLabel: life.unread == null && life.coverage.logCount === 0 ? HOLDER_WORDS.neverHeld : HOLDER_WORDS.noEvent,
    renderCard: copiedCards({ position: identityText }, (row, meta) => {
      const event = byId.get(row.id);
      if (!event) return null;
      const earlier = earlierOf.get(event.id) ?? null;
      return (
        <VaultTimelineRow
          event={event}
          coords={coords}
          chainId={1}
          shareUnit={vault.symbol}
          assetSymbol={asset.symbol}
          vaultAddress={vault.address}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          earlier={earlier}
          near={d.near[event.id]}
          prov={terms.row}
          persistPrefix={terms.persistPrefix}
          learnMore={terms.learnMore}
          // A transfer whose two ends are this address moves nothing.
          icon={event.kind === "transfer-self" ? "no-change" : undefined}
          withheld={d.withheld}
          {...terms.rowExtras?.({ event, earlier, first: event === events[0], coords, shareUnit: vault.symbol })}
        />
      );
    }),
  };
  const why = vaultHolderNotice(d, coords, terms);
  const flows = d.economics?.flows;
  // The hooks the vault verifiers read, wei-exact. `contents`: no box of its own.
  const hooks = {
    "data-vault-block": block,
    "data-vault-timeline": holder,
    "data-shares-now-raw": d.shares.raw,
    "data-claim-now-raw": d.claim?.raw ?? "",
    "data-earned-status": d.history.earned.status,
    "data-vault-timeline-rows": events.length,
    "data-vault-timeline-notes": notes?.length ?? 0,
    ...(cut ? { "data-vault-timeline-of": cut.of } : {}),
    ...(life.history
      ? {
          "data-history-source": life.history.source,
          "data-history-cut": life.history.cut ?? "",
          "data-history-tail-rows": life.history.tailRows,
          "data-history-head-rows": life.history.headRows,
        }
      : {}),
    ...(flows
      ? {
          "data-vault-flows-tower": holder,
          "data-minted-raw": flows.mintedShares.toString(),
          "data-burned-raw": flows.burnedShares.toString(),
          "data-transferred-in-raw": flows.transferredInShares.toString(),
          "data-transferred-out-raw": flows.transferredOutShares.toString(),
          "data-deposited-assets-raw": flows.depositedAssets.toString(),
          "data-withdrawn-assets-raw": flows.withdrawnAssets.toString(),
          "data-assetless-rows": flows.counts.assetlessTransfers,
        }
      : {}),
    ...(d.history.earned.status === "ok"
      ? {
          "data-put-in-raw": d.history.earned.inRaw,
          "data-taken-out-raw": d.history.earned.outRaw,
          "data-earned-raw": d.history.earned.earnedRaw,
        }
      : {}),
  };
  return (
    <div className="contents" {...hooks}>
      <PositionPage
        heading={
          <DetailTopRow
            session={terms.session}
            fallbackHref={terms.vaultHref}
            wallet={holder}
            owner={{
              wallet: holder,
              searchedName: searchedNameOf(typedName),
              filterProtocol: null,
              position: { market: vault.symbol, noun },
            }}
            assets={priceAssets}
            priceReason={priceReason}
            tools={false}
            showPrices={false}
            showStamp={false}
          />
        }
        overview={
          <VaultHolderFirstView
            data={d}
            terms={terms}
            coords={coords}
            priceAssets={priceAssets}
            priceReason={priceReason}
            menu={menu}
          />
        }
        notice={
          why || terms.notice ? (
            <div className="space-y-2">
              {terms.notice}
              {why}
            </div>
          ) : null
        }
        focus={d.flows ? focus : null}
        map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
        activity={{ off: "The vault's changes have no tab yet.", standard: "S87" }}
        flows={
          d.withheld
            ? { none: "The vault's decimals and its asset's disagree, so no amount is charted.", standard: "S86" }
            : {
                read: "done",
                timeline: d.flows,
                over: () => undefined,
                after,
                explanation: d.economics
                  ? vaultFlowsExplanation(
                      d.economics,
                      { assetSymbol: asset.symbol, shareSymbol: vault.symbol, blockNumber: block },
                      terms.accrual(coords),
                      unreadPriceWords(d.near),
                      checkedOf(d, coords, terms),
                    )
                  : null,
                learnMore: vaultFlowsContent(asset.symbol, vault.symbol),
                againstHolding: {
                  off: "No against-holding line is stated for this position yet.",
                  standard: "S86",
                },
              }
        }
        around={null}
        timeline={timeline}
      />
    </div>
  );
}
