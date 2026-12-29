"use client";

// A timeline row whose card could not be drawn (part-fault.tsx): it keeps its
// place in the list with its date and its transaction, and beside a pane it is
// chosen as any row is, so the pane never keeps the row before's figures under it.

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight } from "lucide-react";
import { useChainId } from "@/lib/shared/chain-context";
import { useEventPane, useEventPaneState, useHeldFigures } from "@/components/shared/event-pane";
import { TxHashCell } from "@/components/shared/event-number-pill";
import { PART_FAULT, PartFaultLine } from "@/components/shared/part-fault";
import { useRowTarget } from "@/components/shared/row-target";
import { chainMeta, explorerUrl } from "@/lib/shared/chains";
import { momentWords } from "@/lib/shared/format-event";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";

const NO_PARTS: readonly FigurePart[] = [];

export interface FaultRowProps {
  /** Its card in the list: the event's id, or a group's. */
  id: string;
  /** The row's word, over the pane while it is chosen. */
  word: string;
  /** Unix seconds; a group's first and last. */
  from: number;
  to?: number;
  /** One transaction's row. */
  tx?: string | null;
  number?: number;
}

export function FaultRow({ id, word, from, to = from, tx, number }: FaultRowProps) {
  const pane = useEventPane();
  const chainId = useChainId();
  const chosen = useEventPaneState((s) => pane != null && s.card === id);
  const choose = () => {
    pane?.seekCard(id);
    pane?.set({ open: true });
  };
  const target = useRowTarget(choose);
  const explorer = W.view_explorer(chainMeta(chainId).explorerName);
  return (
    <div
      className={`spine-row relative${pane ? " evt-row evt-row-target spine-seg pane-row" : ""}`}
      data-fault-row=""
      data-event-number={number}
      data-prov-exempt=""
      {...(pane ? { "data-pane-card": id, "data-pane-selected": chosen ? "" : undefined, ...target } : {})}
    >
      <div className="spine-cell">
        {pane && (
          <button
            type="button"
            className="pointer-events-none absolute inset-0 z-20 rounded-xl"
            data-spine-toggle=""
            aria-label={`${word}, ${momentWords(from, to)}. ${PART_FAULT}`}
            aria-controls="event-pane-panel"
            aria-current={chosen ? "true" : undefined}
            onClick={choose}
          />
        )}
      </div>
      <div className={pane ? "pane-row-title" : "spine-content py-4 text-sm"} data-pane-title="">
        <div className="min-w-0 pb-3">
          <div>{PART_FAULT}</div>
          <div className="flex flex-wrap items-center gap-x-2.5 font-normal text-rb-500">
            <span>{momentWords(from, to)}</span>
            {tx && (
              <span className="relative z-30 inline-flex items-center gap-2.5">
                <TxHashCell txHash={tx} />
                <a
                  href={explorerUrl(chainId, "tx-logs", tx)}
                  target="_blank"
                  rel="noopener"
                  aria-label={explorer}
                  title={explorer}
                  onClick={(e) => e.stopPropagation()}
                  className="focus-ring inline-flex rounded-sm text-[var(--text-external)]"
                >
                  <ArrowUpRight size={14} aria-hidden />
                </a>
              </span>
            )}
          </div>
        </div>
      </div>
      {chosen && <InPane id={id} word={word} tx={tx ?? null} />}
    </div>
  );
}

function InPane({ id, word, tx }: { id: string; word: string; tx: string | null }) {
  const pane = useEventPane();
  const slots = useEventPaneState((s) => s.slots);
  useHeldFigures(NO_PARTS);
  useEffect(() => pane?.set({ tx }), [pane, tx]);
  return (
    <>
      {slots.title && createPortal(word, slots.title)}
      {slots.figures &&
        createPortal(
          <div data-pane-body={id}>
            <PartFaultLine />
          </div>,
          slots.figures,
        )}
    </>
  );
}
