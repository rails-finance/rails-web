"use client";

// The pane while the timeline's row for today is chosen (today-row.tsx): the
// page's overview figures, at the pane's size. A side of several assets has a
// tab with each of them, as an event's sheet does.

import { useId, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import {
  TODAY_CARD,
  useEventPane,
  useEventPaneState,
  useFigureTab,
  useHeldFigures,
} from "@/components/shared/event-pane";
import { AssetsPartBody, Figure, Glance, Headline, Range, Term } from "@/components/shared/first-view/first-view";
import { NOT_READ, type FirstViewSlots } from "@/components/shared/first-view/slots";
import { PartFault } from "@/components/shared/part-fault";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import type { FigurePart } from "@/lib/shared/figure-tabs";

/** The headlines a part's tab opens, by their hooks. */
const PART_OF: Record<string, FigurePart> = {
  collateral: "collateral",
  supplied: "collateral",
  debt: "debt",
  borrowed: "debt",
};

export function PaneToday({ slots }: { slots: FirstViewSlots }) {
  const pane = useEventPane();
  // A closed position has no reading of today: its last event stands first.
  const open = !slots.outcome;
  const has = pane != null && !pane.still && open;
  useLayoutEffect(() => {
    if (!has) return;
    pane.set({ today: true });
    return () => pane.set({ today: false });
  }, [pane, has]);
  const chosen = useEventPaneState((s) => s.card === TODAY_CARD);
  return has && chosen ? <Drawn slots={slots} /> : null;
}

/** The live read ended with no answer, by the overview: what a page with no
 *  chart has to go on. */
const notRead = ({ glance, headlines }: FirstViewSlots): boolean =>
  glance?.unavailable === NOT_READ || headlines.some((h) => h.unreadAssets != null);

function Drawn({ slots }: { slots: FirstViewSlots }) {
  const { headlines, glance, term, range, figures, more } = slots;
  const id = useId();
  const registry = useReceiptRegistry();
  const seats = useEventPaneState((s) => s.slots);
  const notToday = useEventPaneState((s) => s.notToday);
  const strip = useEventPaneState((s) => s.placeBy === "strip");
  const tab = useFigureTab() ?? "overview";
  const parts = headlines.flatMap((h) => {
    const part = PART_OF[h.hook];
    return part && h.assetsPart ? [{ part, body: h.assetsPart }] : [];
  });
  useHeldFigures([...new Set(parts.map((p) => p.part))]);
  return (
    <>
      {seats.title &&
        createPortal(
          notToday?.reading ?? (!strip && notRead(slots) ? "Not read today" : "Latest reading"),
          seats.title,
        )}
      {seats.figures &&
        createPortal(
          <ProvReceiptsScope registry={registry}>
            <div data-prov-scope="today" data-pane-body={TODAY_CARD}>
              <PartFault part="latest reading" on={[headlines, figures, tab]}>
                {tab === "overview" ? (
                  <div className="space-y-6 pt-1">
                    <div className="flex flex-wrap items-start gap-x-6 gap-y-6">
                      {headlines.map((h) => (
                        <div key={h.hook} className="grow basis-[calc(50%-0.75rem)]">
                          <Headline small headline={h} />
                        </div>
                      ))}
                    </div>
                    {term ? (
                      <Term topline term={term} />
                    ) : range ? (
                      <Range topline range={range} />
                    ) : (
                      glance && <Glance topline glance={glance} />
                    )}
                    <div className="grid grid-cols-2 gap-x-6 gap-y-6">
                      {figures.map((f) => (
                        <Figure topline key={f.label} figure={f} />
                      ))}
                    </div>
                    {more}
                  </div>
                ) : (
                  parts
                    .filter((p) => p.part === tab)
                    .map((p) => <AssetsPartBody key={p.body.label} id={`${id}-${p.part}`} part={p.body} />)
                )}
              </PartFault>
            </div>
          </ProvReceiptsScope>,
          seats.figures,
        )}
    </>
  );
}
