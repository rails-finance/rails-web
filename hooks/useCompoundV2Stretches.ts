"use client";

// The account at the events a reader opens, on a Compound V2 page that opened on
// its days: a card's Figures are replayed from the events round it and where the
// server says the account stood before them (lib/compound-v2/flow-stretch.ts),
// with no read of the history. One read serves the events next to it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { CTokenLedgerData } from "@/components/shared/ctoken-event-ledger";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import { fetchCompoundV2State } from "@/lib/api/fetch-compound-v2-state";
import type { FolderPageResult } from "@/lib/api/fetch-timeline-folder";
import {
  compoundV2Opening,
  compoundV2StretchPrices,
  compoundV2StretchRows,
  eventsRound,
  type CompoundV2State,
} from "@/lib/compound-v2/flow-stretch";
import {
  ctokenEventStates,
  ctokenFlowReplay,
  ctokenFocusEvents,
  ctokenStretchTimeline,
  type CTokenFlowRow,
} from "@/lib/shared/ctoken-flows";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { flowModelOf } from "@/lib/shared/flows-timeline";
import type { FlowsRead } from "@/lib/shared/flows-read";

type Flows = ReturnType<typeof useCompoundV2Flows>;

/** What a card's ledger and Figures read. */
export interface CardAccount {
  focus: FlowFocusValue;
  ledger: CTokenLedgerData;
}

export interface CompoundV2Stretches {
  /** The account at an event, or where its read stands. */
  at: (id: string) => CardAccount | FlowsRead;
  /** Reads it, if it is not in hand. */
  read: (event: BaseActivityEvent) => void;
}

const StretchesContext = createContext<CompoundV2Stretches | null>(null);
export const CompoundV2StretchesProvider = StretchesContext.Provider;
export const useCompoundV2StretchesHere = () => useContext(StretchesContext);

interface Stretch {
  state: CompoundV2State;
  rows: CTokenFlowRow[];
}

/** Keeps the events a page has read by their number in the life, a group's
 *  among them. */
export function useNumberedEvents(
  list: { known: BaseActivityEvent[]; placed: { numbers: ReadonlyMap<string, number> } } | null,
) {
  const [held] = useState(() => ({ byId: new Map<string, number>(), byNumber: new Map<number, BaseActivityEvent>() }));
  const add = useCallback(
    (e: BaseActivityEvent, n: number) => {
      held.byId.set(e.id, n);
      held.byNumber.set(n, e);
    },
    [held],
  );
  const known = list?.known;
  const numbers = list?.placed.numbers;
  useEffect(() => {
    for (const e of known ?? []) {
      const n = numbers?.get(e.id);
      if (n != null) add(e, n);
    }
  }, [known, numbers, add]);
  const keep = useCallback(
    (got: FolderPageResult) => got.pages?.ordinals.forEach((n, i) => got.events[i] && add(got.events[i], n)),
    [add],
  );
  return { held, keep };
}

/** Null where the page holds its history, or the backend has no such read:
 *  the cards then read the history's replay. */
export function useCompoundV2Stretches({
  wallet,
  on,
  held,
  flows,
}: {
  wallet: string;
  on: boolean;
  held: ReturnType<typeof useNumberedEvents>["held"];
  flows: Flows;
}): CompoundV2Stretches | null {
  const { basis, askHistory: ask, focus } = flows;
  const { store } = focus;
  const [none, setNone] = useState(false);
  // Read anew when an answer lands: the cards ask again by event.
  const [landed, setLanded] = useState(0);
  const got = useRef(new Map<string, Stretch | "reading" | "failed">());

  const { askDaily } = basis;
  const read = useCallback(
    (event: BaseActivityEvent) => {
      const { id } = event;
      const was = got.current.get(id);
      if (was && was !== "failed") return;
      askDaily();
      const n = held.byId.get(id);
      const round = n == null ? [event] : eventsRound(held.byNumber, n);
      const mark = (events: readonly BaseActivityEvent[], to: Stretch | "reading" | "failed") => {
        for (const e of events) {
          const had = got.current.get(e.id);
          if (had == null || typeof had === "string") got.current.set(e.id, to);
        }
        setLanded((k) => k + 1);
      };
      mark(round, "reading");
      const load = async (events: readonly BaseActivityEvent[]): Promise<Stretch | null> => {
        const state = await fetchCompoundV2State(wallet, events[0].id, events[events.length - 1].id);
        if (!state) return null;
        const rows = compoundV2StretchRows(events, state);
        if (!rows) throw new Error("the stretch holds other events than the page's");
        return { state, rows };
      };
      load(round)
        .then((stretch) => {
          if (stretch) return mark(round, stretch);
          setNone(true);
          ask();
        })
        .catch((err) => {
          console.warn("The account at an event was not read:", err);
          mark(round, "failed");
        });
    },
    [wallet, held, askDaily, ask],
  );

  const { opts, settled, borrower } = basis;
  // One replay a stretch, for as long as the live read and the prices stand.
  const built = useMemo(() => {
    const made = new WeakMap<Stretch, CardAccount>();
    return (s: Stretch): CardAccount | null => {
      if (!opts) return null;
      const had = made.get(s);
      if (had) return had;
      const o = { ...opts, opening: compoundV2Opening(s.state, borrower) };
      const replay = ctokenFlowReplay(s.rows, o);
      const account: CardAccount = {
        focus: {
          store,
          model: flowModelOf(ctokenStretchTimeline(replay, o)),
          events: ctokenFocusEvents(replay),
          read: "done",
        },
        ledger: { states: ctokenEventStates(replay, o), brand: "Compound", pricesAt: compoundV2StretchPrices(s.rows) },
      };
      made.set(s, account);
      return account;
    };
  }, [opts, borrower, store]);

  return useMemo(
    () =>
      on && !none
        ? {
            read,
            at: (id) => {
              const s = got.current.get(id);
              if (s == null) return "reading";
              if (typeof s === "string") return s;
              return (settled ? built(s) : null) ?? "reading";
            },
          }
        : null,
    // `landed` stands for the answers in hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on, none, read, settled, built, landed],
  );
}
