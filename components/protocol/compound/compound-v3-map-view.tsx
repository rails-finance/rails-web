"use client";

// How one address used Compound V3 on Ethereum, Base or Arbitrum (ui-jobs 963): the
// wallet heading and its trail (H13; "Compound V3 map" the protocol menu's
// first row, ticked here), then the rail map
// (components/shared/rail-map/rail-map.tsx, the Compound V3 family over the
// markets the server listed, on the chain's setting) on the model the server
// built (lib/compound-v3/rail-map.ts), as the Aave V4 map page draws it.
// Under the map, the answer's sentence on the events it reads, on Base how
// much of the Comets' history Rails holds, from the lane's coverage
// (`coverageLine`), and what the answer does not count, each with its
// reason. On Arbitrum, an address whose history Rails has not read draws no
// map: the answer's line, and a link to its positions, whose pages read it. `?market=<key>` opens a market's map; `?tx=<hash>` draws one
// transaction's.

import Link from "next/link";
import { Suspense, useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RailMap } from "@/components/shared/rail-map/rail-map";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import { compoundRailFamily, compoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import type { CompoundV3MapState } from "@/lib/compound-v3/rail-map-page";
import type { RailLaneCoverage } from "@/lib/shared/rail-map/coverage";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the rail map's pop-ups (RailMap), which hold their receipts";

/** The line over a fixture's map (lib/compound-v3/rail-map-fixture.ts), by chain. */
const COMPOUND_V3_FIXTURE_BANNER = {
  ethereum: "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history.",
  base: "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Base.",
  arbitrum:
    "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Arbitrum.",
};

/** The anatomy rows of the map and of the lines under it, by chain (each on a
 *  line naming anatomy, where scripts/anatomy-shots.mjs finds them). */
const ETHEREUM_ANATOMY = ["O12·compound-v3", "O12.1·compound-v3"] as const;
const BASE_ANATOMY = ["O12·compound-v3-base", "O12.1·compound-v3-base"] as const;
const ARBITRUM_ANATOMY = ["O12·compound-v3-arbitrum", "O12.1·compound-v3-arbitrum"] as const;
const ANATOMY = { ethereum: ETHEREUM_ANATOMY, base: BASE_ANATOMY, arbitrum: ARBITRUM_ANATOMY };

/** The served line where the answer carries no events_note. */
const servedLine = (block: string) =>
  `The map reads Rails's Compound V3 event view, whose newest event is at block ${block}; events after it appear once the view is refreshed.`;

/** Base's served line where the answer carries no events_note, in the
 *  server's words; with no balances read (balances-unavailable), no
 *  balances clause. */
const baseServedLine = (block: string, state: string | undefined) =>
  `The map reads the Comets' events on Base through block ${block}${state ? `; balances are read through block ${state}` : ""}.`;

/** Arbitrum's served line where the answer carries no events_note, in the
 *  server's words. */
const arbitrumServedLine = (block: string) =>
  `The map reads Rails's stored Compound V3 history of this address on Arbitrum through block ${block}.`;

const blockText = (b: string) => Number(b).toLocaleString("en-US");

/** The map's line on how much of the Comets' history Rails holds, from the
 *  lane's coverage (base_lending_coverage): the history read's block and the
 *  gap it leaves while it walks; null where the answer could not tell. */
function coverageLine(c: RailLaneCoverage | null): string {
  if (c === null) return "Rails could not read how complete its record of the Comets is.";
  if (c.historyComplete) return "Rails holds the Comets’ events from their first blocks.";
  const at = (c.backfillNextBlock ?? c.deployBlock).toLocaleString("en-US");
  const to = c.backfillTo != null ? `, block ${c.backfillTo.toLocaleString("en-US")}` : "";
  return `Rails is still reading the Comets’ history and has reached block ${at}, so this map may miss events between that block and where the live index takes over${to}.`;
}

export default function CompoundV3MapView({
  address,
  state,
  fixture = false,
  chain = "ethereum",
}: {
  address: string;
  state: CompoundV3MapState;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
  /** The deployment the map draws. */
  chain?: "ethereum" | "base" | "arbitrum";
}) {
  const registry = useReceiptRegistry();
  const setting = compoundV3RailSetting(chain);
  const ok = state.kind === "ok" ? state : null;
  const groups = ok?.groups ?? null;
  // One family object per markets list: the map keys its colours by it.
  const family = useMemo(() => (groups ? compoundRailFamily(groups, setting) : null), [groups, setting]);
  const reasons = ok?.notCounted.filter((x) => x.reason) ?? [];
  const base = chain === "base";
  const [mapRow, linesRow] = ANATOMY[chain];
  return (
    <div className="py-8 space-y-6" data-compound-v3-map-page="">
      <DetailTopRow
        session={setting.session}
        wallet={address}
        owner={{ wallet: address, pending: false, chain: setting.chainId, trail: compoundV3Trail(address, chain) }}
        // The recency alone over the map (ui-jobs 961).
        showPrices={false}
        tools={false}
      />
      {fixture && (
        <p
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          role="note"
          data-compound-v3-map-fixture=""
        >
          {COMPOUND_V3_FIXTURE_BANNER[chain]}
        </p>
      )}
      {/* One slot for both lines, so the tree keeps the shape React's ids
          are counted from on every chain. */}
      {state.kind === "unread" ? (
        <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
      ) : state.kind === "not_stored" ? (
        <section
          className="space-y-2 text-sm leading-relaxed text-rb-500"
          data-compound-v3-map-not-stored=""
          data-anatomy={mapRow}
        >
          <p>
            {state.reason ??
              "Rails has not read this address’s Compound V3 history on Arbitrum yet. Opening its position page reads and stores it."}
          </p>
          <p>
            <Link
              href={state.overviewHref}
              className="underline underline-offset-2 hover:text-rb-700 dark:hover:text-rb-300"
            >
              Open this address’s Compound V3 positions on Arbitrum
            </Link>
          </p>
        </section>
      ) : null}
      {ok && family && (
        <ProvReceiptsScope registry={registry}>
          <section
            data-compound-v3-map=""
            data-prov-scope="compound-v3-map"
            data-anatomy={mapRow}
            className="space-y-2"
          >
            {ok.model.gap != null && (
              <p className="text-sm leading-relaxed text-rb-500" data-compound-v3-map-gap={ok.model.gap}>
                {railGapLine(ok.model.gap)}
              </p>
            )}
            <Suspense fallback={null}>
              {/* A new transaction is a new map: its pop-up closes. */}
              <RailMap key={ok.model.tx?.hash ?? "all"} family={family} model={ok.model} address={address} />
            </Suspense>
          </section>
          <section className="space-y-3 text-sm leading-relaxed text-rb-500" data-anatomy={linesRow}>
            {(ok.eventsNote || ok.block) && (
              <p
                data-compound-v3-map-served={ok.block ?? ""}
                {...(ok.stateBlock ? { "data-compound-v3-map-state-block": ok.stateBlock } : {})}
              >
                {ok.eventsNote ??
                  (base
                    ? baseServedLine(
                        blockText(ok.block!),
                        ok.notCounted.some((x) => x.id === "balances-unavailable")
                          ? undefined
                          : ok.stateBlock && blockText(ok.stateBlock),
                      )
                    : chain === "arbitrum"
                      ? arbitrumServedLine(blockText(ok.block!))
                      : servedLine(blockText(ok.block!)))}
              </p>
            )}
            {ok.coverage !== undefined && <p data-compound-v3-map-coverage="">{coverageLine(ok.coverage)}</p>}
            {reasons.length > 0 && (
              <>
                <p>The list below names what this map does not count, each with the reason.</p>
                <ul className="list-disc space-y-1 pl-5" data-compound-v3-map-not-counted="">
                  {reasons.map((x) => (
                    <li key={x.id} data-not-counted={x.id}>
                      {x.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
