"use client";

// A Compound V3 map page (ui-jobs 998) on Ethereum, Base or Arbitrum: the
// one map (components/protocol/compound/compound-v3-one-map.tsx) on the
// models the server built (lib/compound-v3/rail-map-page.ts
// `compoundOneState`), taking the whole page (app/(map), ui-jobs 1000) with
// its controls floating over it as the Aave V3 map page has them: the
// wallet's name and the way back to it top left, the recency by the Key;
// `?tx=`'s routes lit under the transaction's strip. The answer's lines (the
// events it reads, on Base how much of the Comets' history Rails holds, and
// what it does not count) are in the address's sheet. On Arbitrum, an
// address whose history Rails has not read draws no map: the answer's line,
// and a link to its positions, whose pages read it.

import Link from "next/link";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { RecencyStamp } from "@/components/shared/recency-stamp";
import { TxStrip } from "@/components/shared/rail-map/rail-map";
import { CompoundV3OneMap } from "@/components/protocol/compound/compound-v3-one-map";
import { compoundOneFocus } from "@/lib/compound-v3/rail-one-map";
import { compoundV3RailSetting } from "@/lib/compound-v3/rail-map-family";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { shortAddress } from "@/lib/shared/asset-roster";
import { railGapLine } from "@/lib/shared/rail-map/decision";
import type { RailLaneCoverage } from "@/lib/shared/rail-map/coverage";
import type { CompoundOneMapPageState } from "@/lib/compound-v3/rail-map-page";
import { walletHref } from "@/lib/wallet/wallet-filters";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its chain figures render inside the one map's sheets (RailOneMap), which hold their receipts";

/** The line over a fixture's map (lib/compound-v3/rail-map-fixture.ts), by chain. */
const FIXTURE_LINE = {
  ethereum: "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history.",
  base: "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Base.",
  arbitrum:
    "Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Arbitrum.",
};

/** The map and its lines' anatomy rows, by chain. */
const ethereumAnatomy = ["O12·compound-v3", "O12.1·compound-v3"] as const;
const baseAnatomy = ["O12·compound-v3-base", "O12.1·compound-v3-base"] as const;
const arbitrumAnatomy = ["O12·compound-v3-arbitrum", "O12.1·compound-v3-arbitrum"] as const;
const ANATOMY = { ethereum: ethereumAnatomy, base: baseAnatomy, arbitrum: arbitrumAnatomy };

const blockText = (b: string) => Number(b).toLocaleString("en-US");

/** The served line where the answer carries no events_note, by chain; on
 *  Base, with no balances read (balances-unavailable), no balances clause. */
function servedLine(chain: "ethereum" | "base" | "arbitrum", block: string, state: string | undefined): string {
  if (chain === "base")
    return `The map reads the Comets' events on Base through block ${block}${state ? `; balances are read through block ${state}` : ""}.`;
  if (chain === "arbitrum")
    return `The map reads Rails's stored Compound V3 history of this address on Arbitrum through block ${block}.`;
  return `The map reads Rails's Compound V3 event view, whose newest event is at block ${block}; events after it appear once the view is refreshed.`;
}

/** How much of the Comets' history Rails holds, from the lane's coverage. */
function coverageLine(c: RailLaneCoverage | null): string {
  if (c === null) return "Rails could not read how complete its record of the Comets is.";
  if (c.historyComplete) return "Rails holds the Comets’ events from their first blocks.";
  const at = (c.backfillNextBlock ?? c.deployBlock).toLocaleString("en-US");
  const to = c.backfillTo != null ? `, block ${c.backfillTo.toLocaleString("en-US")}` : "";
  return `Rails is still reading the Comets’ history and has reached block ${at}, so this map may miss events between that block and where the live index takes over${to}.`;
}

export function CompoundOneMapPage({
  address,
  state,
  chain,
  focus = null,
  fixture = false,
}: {
  address: string;
  state: CompoundOneMapPageState;
  chain: "ethereum" | "base" | "arbitrum";
  /** The page's `?focus=`. */
  focus?: string | null;
  /** The answer is a fixture's: the page says so. */
  fixture?: boolean;
}) {
  const registry = useReceiptRegistry();
  const ens = useEnsName(address);
  const setting = compoundV3RailSetting(chain);
  const back = walletHref(address, setting.session);
  const [mapRow, linesRow] = ANATOMY[chain];
  const corner = (
    <div className="space-y-1" data-compound-map-corner="">
      <p className="font-semibold text-foreground" data-compound-map-wallet={address}>
        {ens ?? shortAddress(address)}
      </p>
      <Link href={back} className="text-rb-500 hover:text-foreground" data-compound-map-back="">
        ← back to the wallet
      </Link>
    </div>
  );
  const ok = state.kind === "ok" ? state : null;
  // Why the map counts nothing, and that a fixture's rows are made up: over
  // the map at every width, in the strip's place.
  const gap = ok ? ok.model.gap : null;
  const lines =
    gap != null || fixture ? (
      <div className="space-y-1">
        {gap != null && (
          <p className="max-w-xs leading-relaxed text-ink-body" data-compound-v3-map-gap={gap}>
            {railGapLine(gap)}
          </p>
        )}
        {fixture && (
          <p className="text-ink-body" data-one-fixture="" data-compound-v3-map-fixture="">
            {FIXTURE_LINE[chain]}
          </p>
        )}
      </div>
    ) : null;
  const reasons = ok?.notCounted.filter((x) => x.reason) ?? [];
  const holderLines = ok ? (
    <section className="mt-4 space-y-3 text-sm leading-relaxed text-rb-500" data-anatomy={linesRow}>
      {(ok.eventsNote || ok.block) && (
        <p
          data-compound-v3-map-served={ok.block ?? ""}
          {...(ok.stateBlock ? { "data-compound-v3-map-state-block": ok.stateBlock } : {})}
        >
          {ok.eventsNote ??
            servedLine(
              chain,
              blockText(ok.block!),
              ok.notCounted.some((x) => x.id === "balances-unavailable")
                ? undefined
                : ok.stateBlock && blockText(ok.stateBlock),
            )}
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
  ) : null;
  const mark = ok?.mark ?? null;
  return (
    <div data-compound-v3-map-page={chain}>
      {state.kind === "unread" && (
        <div className="space-y-3 px-4 py-8 md:px-8">
          {corner}
          {lines}
          <p className="text-sm text-rb-500">The index did not answer for this address. Reload to try again.</p>
        </div>
      )}
      {state.kind === "not_stored" && (
        <section
          className="space-y-3 px-4 py-8 text-sm leading-relaxed text-rb-500 md:px-8"
          data-compound-v3-map-not-stored=""
          data-anatomy={mapRow}
        >
          {corner}
          {lines}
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
      )}
      {ok && (
        <ProvReceiptsScope registry={registry}>
          <section data-compound-v3-map="" data-prov-scope="compound-v3-map" data-anatomy={mapRow}>
            <CompoundV3OneMap
              one={ok.one}
              model={ok.model}
              parts={ok.parts}
              groups={ok.groups}
              address={address}
              focus={mark?.focus ?? compoundOneFocus(ok.one, focus)}
              marked={mark?.marked}
              corner={corner}
              recency={<RecencyStamp compact />}
              holderLines={holderLines}
              strip={
                mark?.tx || mark?.notice || lines ? (
                  <div className="space-y-2">
                    {mark?.tx ? (
                      <TxStrip
                        tx={mark.tx}
                        clearHref={`${compoundV3MapHref(address, chain)}`}
                        chainId={setting.chainId}
                        zapLine={null}
                      />
                    ) : mark?.notice ? (
                      <p className="text-ink-body" data-rail-tx-notice="">
                        {mark.notice}
                      </p>
                    ) : null}
                    {lines}
                  </div>
                ) : undefined
              }
              closeHref={back}
            />
          </section>
        </ProvReceiptsScope>
      )}
      <ProvInspectorLayer />
    </div>
  );
}
