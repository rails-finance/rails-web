"use client";

// The account at the events a reader opens, on a Compound V2 page that opened on
// its days: a card's Figures are replayed from the events round it and where the
// server says the account stood before them (lib/compound-v2/flow-stretch.ts),
// with no read of the history. One read serves the events next to it.

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { CTokenLedgerData } from "@/components/shared/ctoken-event-ledger";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import { fetchCompoundV2EventPrices } from "@/lib/api/fetch-compound-v2-event-prices";
import { fetchCompoundV2State } from "@/lib/api/fetch-compound-v2-state";
import type { FolderPageResult } from "@/lib/api/fetch-timeline-folder";
import {
  compoundV2Opening,
  compoundV2PriceDays,
  compoundV2PricedRows,
  compoundV2StretchPrices,
  compoundV2StretchRows,
  compoundV2UnpricedPairs,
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
import { useOnLeave } from "@/hooks/useOnLeave";
import { notYet, type ReadWait } from "@/lib/shared/read-wait";
import { owes, stillOut, waitedRead, type ReadTerms, type WaitedRead } from "@/lib/shared/waited-read";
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
  /** Whether its read was made: until then `at` says "reading" too. */
  asked: (id: string) => boolean;
  /** Why its read has "failed", where the answer is still to come. */
  waitOf: (id: string) => ReadWait | undefined;
  /** Reads it, if it is not in hand. `pressed`: by the reader, which asks anew
   *  for one still out. */
  read: (event: BaseActivityEvent, pressed?: boolean) => void;
}

const StretchesContext = createContext<CompoundV2Stretches | null>(null);
export const CompoundV2StretchesProvider = StretchesContext.Provider;
export const useCompoundV2StretchesHere = () => useContext(StretchesContext);

/** How long a price read at an event's block may hold its figures. */
const PRICE_MS = 8_000;

/** A stretch's read with no answer in hand. */
interface Unread {
  is: "reading" | "failed";
  wait?: ReadWait;
  press?: () => void;
}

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
  // Ahead of a card's effect, which reads the events round it.
  useLayoutEffect(() => {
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
  pricedEvent,
  held,
  flows,
}: {
  wallet: string;
  on: boolean;
  /** The event the address names, whose price at its block is read where the
   *  server holds none. That can go to the archive, so no other event's is. */
  pricedEvent: string | null;
  held: ReturnType<typeof useNumberedEvents>["held"];
  flows: Flows;
}): CompoundV2Stretches | null {
  const { basis, askHistory: ask, focus } = flows;
  const { store } = focus;
  const [none, setNone] = useState(false);
  // Read anew when an answer lands: the cards ask again by event.
  const [landed, setLanded] = useState(0);
  const got = useRef(new Map<string, Stretch | Unread>());

  const [gone] = useState(() => new AbortController());
  useOnLeave(() => gone.abort());

  const { askDaily } = basis;
  const read = useCallback(
    (event: BaseActivityEvent, pressed = false) => {
      const { id } = event;
      const was = got.current.get(id);
      if (was && !("is" in was && was.is === "failed")) return;
      if (stillOut(was?.wait)) return pressed ? was?.press?.() : undefined;
      if (owes(was?.wait)) return;
      const n = held.byId.get(id);
      const round = n == null ? [event] : eventsRound(held.byNumber, n);
      const readsPrices = event.id === pricedEvent;
      askDaily(readsPrices ? compoundV2PriceDays(round) : undefined);
      const mark = (events: readonly BaseActivityEvent[], to: Stretch | Unread) => {
        for (const e of events) {
          const had = got.current.get(e.id);
          if (had == null || "is" in had) got.current.set(e.id, to);
        }
        setLanded((k) => k + 1);
      };
      const load = async (events: readonly BaseActivityEvent[], terms: ReadTerms): Promise<Stretch | null> => {
        const state = await fetchCompoundV2State(wallet, events[0].id, events[events.length - 1].id, terms);
        if (!state) return null;
        const rows = compoundV2StretchRows(events, state);
        if (!rows) throw new Error("the stretch holds other events than the page's");
        const pairs = readsPrices ? compoundV2UnpricedPairs(rows, event.txHash) : [];
        if (pairs.length === 0) return { state, rows };
        const got = await fetchCompoundV2EventPrices(pairs, new Set(pairs), AbortSignal.timeout(PRICE_MS)).catch(
          (err) => {
            console.warn("The price at an event's block was not read:", err);
            return { prices: new Map<string, number>(), none: new Set<string>() };
          },
        );
        return { state, rows: compoundV2PricedRows(rows, new Set(pairs), got) };
      };
      const one: WaitedRead<Stretch | null> = waitedRead(
        (terms) => load(round, terms),
        (wait) =>
          mark(round, wait ? { is: "failed", press: one.press, ...(notYet(wait) ? { wait } : {}) } : { is: "reading" }),
        gone.signal,
      );
      mark(round, { is: "reading" });
      one.done
        .then((stretch) => {
          if (stretch) return mark(round, stretch);
          setNone(true);
          ask();
        })
        .catch((err) => {
          if (!gone.signal.aborted) console.warn("The account at an event was not read:", err);
        });
    },
    [wallet, held, askDaily, ask, pricedEvent, gone],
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
        ledger: { states: ctokenEventStates(replay), brand: "Compound", pricesAt: compoundV2StretchPrices(s.rows) },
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
            asked: (id) => got.current.has(id),
            waitOf: (id) => {
              const s = got.current.get(id);
              return s && "is" in s ? s.wait : undefined;
            },
            at: (id) => {
              const s = got.current.get(id);
              if (s == null) return "reading";
              if ("is" in s) return s.is;
              return (settled ? built(s) : null) ?? "reading";
            },
          }
        : null,
    // `landed` stands for the answers in hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [on, none, read, settled, built, landed],
  );
}
