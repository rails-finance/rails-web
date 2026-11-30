"use client";

// The Polaris map on a pETH account page (ui-jobs 873): the shared protocol
// map (components/shared/protocol-map/) on the Polaris layout, filled with
// this address's activity, in the places panel's frame, and its explanation
// drawer (lib/polaris/peth-map-explanation.ts). The address's box is its face
// (ui-jobs 927). The page holds the selection, which it shares with the
// timeline below.

import { useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  SectionCollapseScript,
  SectionCollapseToggle,
  useOpenOnAsk,
  useSectionCollapse,
} from "@/components/shared/section-collapse";
import { flowsCollapseKeyForPathname } from "@/lib/shared/flows-collapse-store";
import { ProtocolMap } from "@/components/shared/protocol-map/protocol-map";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { polarisModal, type PolarisL5Key } from "@/lib/polaris/event-templates";
import { pethMapExplanation } from "@/lib/polaris/peth-map-explanation";
import { pethMapExplainContext } from "@/lib/polaris/peth-map-context";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { Facehash } from "@/components/shared/facehash";
import { polarisPethAccountHref } from "@/lib/polaris/routes";
import { CARD_PAD_X, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { pethMapHolderName, PM, pmEdge, POLARIS_MAP_LAYOUT } from "@/lib/polaris/peth-map-layout";
import type { MapFill, MapSelection } from "@/lib/shared/protocol-map/types";

const MAP_TITLE = "Polaris map";

export function PolarisPethMap({
  address,
  fill,
  ledgerGap,
  selection,
  onSelect,
  onFilter,
  rowLabel,
  handAddedPlaces,
  onAt,
  onEdges,
  openAsks = 0,
}: {
  address: string;
  fill: MapFill;
  ledgerGap: "reading" | "too_heavy" | null;
  selection: MapSelection;
  onSelect: (s: MapSelection) => void;
  onFilter: (edgeId: string) => void;
  rowLabel: (rowId: string) => string | null;
  /** The drawer's links in place: land on an event, filter to arrows. */
  onAt?: (eventId: string) => void;
  onEdges?: (edgeIds: string[]) => void;
  /** Counts each "Show on the map" turned on; a new one opens a collapsed map. */
  openAsks?: number;
  /** DEV ONLY: rows whose places were added by hand (lib/polaris/peth-dev-cache.ts). */
  handAddedPlaces?: string[] | null;
}) {
  const { rows, total } = fill.counted;
  const registry = useReceiptRegistry();
  // The drawer's words (O8·polaris), from the fill alone.
  const explainCtx = useMemo(() => pethMapExplainContext(address), [address]);
  const explanation = useMemo(() => pethMapExplanation(fill, explainCtx), [fill, explainCtx]);
  // Without lines, the intro speaks of the boxes alone.
  const boxesOnly = fill.edgesUnknown === true || ledgerGap != null;
  // Collapsed by its heading as the Lifetime flows panel is (F1), under the
  // explorer's key and this section's name.
  const explorer = flowsCollapseKeyForPathname(usePathname());
  const collapseKey = explorer ? `${explorer}:peth-map` : null;
  const { collapsed, set: setCollapsed, sectionAttrs } = useSectionCollapse(collapseKey);
  useOpenOnAsk(openAsks, collapseKey, () => setCollapsed(false));
  return (
    // The flows section's bar, as the places panel above wears it.
    <SectionSidebar section="flows">
      <ProvReceiptsScope registry={registry}>
        <section
          className={`rounded-2xl bg-raised ${CARD_PAD_X} py-4`}
          data-peth-map=""
          data-prov-scope="peth-map"
          data-anatomy="O7·polaris"
          aria-labelledby="peth-map-heading"
          {...sectionAttrs}
          suppressHydrationWarning
        >
          <SectionCollapseScript collapseKey={collapseKey} />
          <div className="pointer-events-none relative z-10 flex min-h-[28px] items-center" data-peth-map-head="">
            {/* The heading holds the title alone; the toggle beside it says
              Show or Hide (F1's row). */}
            <h2
              id="peth-map-heading"
              className={collapseKey ? "sr-only" : `${SECTION_HEADING} pointer-events-auto text-rb-500`}
            >
              {MAP_TITLE}
            </h2>
            {collapseKey && (
              <SectionCollapseToggle
                title={MAP_TITLE}
                collapsed={collapsed}
                bodyId="peth-map-body"
                onToggle={() => setCollapsed(!collapsed)}
              />
            )}
          </div>
          <div id="peth-map-body" {...(collapseKey ? { "data-flows-body": "" } : {})}>
            <p className="mt-1 text-sm leading-relaxed text-rb-500">
              The map below draws each place this address dealt with directly: those it received from on the left, those
              it sent to on the right.{" "}
              {!boxesOnly &&
                fill.edges[pmEdge(PM.zap, PM.curve)] &&
                "The bonding curve sits under the zap router: this address’s zaps traded through it. "}
              {boxesOnly
                ? "Each box gives what sits there now, in its token."
                : "Each box gives what went each way and what sits there now, each in its token. Click a box or a timeline row to trace it."}
            </p>
            {ledgerGap != null && (
              <p className="mt-1 text-sm leading-relaxed text-rb-500">
                {ledgerGap === "too_heavy"
                  ? "This address has too many transactions for one page, so the map gives what each place holds now and draws no lines."
                  : "The history of this address is still being read, so the map gives what each place holds now and draws no lines."}
              </p>
            )}
            {ledgerGap == null && fill.edgesUnknown && (
              <p
                className="mt-1 text-sm leading-relaxed text-rb-500"
                data-peth-map-unserved=""
                data-anatomy="O7.1·polaris"
              >
                Where each transaction went is not read yet, so the map gives what each place holds now and draws no
                lines.
              </p>
            )}
            {ledgerGap == null && !fill.edgesUnknown && rows < total && fill.totals !== "ledger" && (
              <p className="mt-1 text-sm leading-relaxed text-rb-500">
                This address has {total.toLocaleString("en-US")} transactions. The map reads the newest{" "}
                {rows.toLocaleString("en-US")} and gives no amounts each way. A box&rsquo;s &ldquo;newest tx →&rdquo;
                link counts those; its &ldquo;in all&rdquo; line counts every one.
              </p>
            )}
            {ledgerGap == null && !fill.edgesUnknown && rows < total && fill.totals === "ledger" && (
              <p
                className="mt-1 text-sm leading-relaxed text-rb-500"
                data-peth-map-ledger=""
                data-anatomy="O7.3·polaris"
              >
                This address has {total.toLocaleString("en-US")} transactions. The amounts and counts in each box cover
                all of them. The timeline below lists the newest {rows.toLocaleString("en-US")}.
              </p>
            )}
            {/* A production build drops this block: NODE_ENV is inlined. */}
            {process.env.NODE_ENV !== "production" && handAddedPlaces && handAddedPlaces.length > 0 && (
              <div
                className="mt-3 rounded-xl border border-[var(--notice-caution-border)] bg-[var(--notice-caution-bg)] px-3 py-2 text-xs text-[var(--tone-caution-text)]"
                data-peth-map-dev-banner=""
                data-anatomy="O7.2·polaris"
              >
                <p className="font-semibold">Development only: places added by hand</p>
                <p className="mt-0.5">
                  The route does not send each row&rsquo;s place yet (ui-jobs 872). The list below names the{" "}
                  {handAddedPlaces.length} {handAddedPlaces.length === 1 ? "row" : "rows"} of {address} whose places
                  were added by hand.
                </p>
                <ul className="mt-1 font-mono">
                  {handAddedPlaces.map((tx) => (
                    <li key={tx}>
                      {tx} {rowLabel(tx) ? `(${rowLabel(tx)})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-4">
              <ProtocolMap
                layout={POLARIS_MAP_LAYOUT}
                fill={fill}
                selection={selection}
                onSelect={onSelect}
                onFilter={onFilter}
                holder={{
                  face: <Facehash address={address} size={44} />,
                  faceSmall: <Facehash address={address} size={22} />,
                  name: pethMapHolderName(address),
                  timelineHref: `${polarisPethAccountHref(address)}#peth-timeline`,
                  onAll: onEdges
                    ? () => {
                        onEdges([]);
                        document
                          .getElementById("peth-timeline")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    : undefined,
                }}
                onFilterEdges={onEdges}
                edgesHref={explainCtx.edgesHref}
                rowLabel={rowLabel}
                explanation={explanation}
                learnMore={(key) => <LearnMore inline content={polarisModal(key as PolarisL5Key)} />}
                explanationAnatomy="O8·polaris"
                onExplanationAt={onAt}
                onExplanationEdges={onEdges}
              />
            </div>
          </div>
        </section>
      </ProvReceiptsScope>
    </SectionSidebar>
  );
}
