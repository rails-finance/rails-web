"use client";

// The price strip's hand-over (rails-ops TO-DO-ui-jobs 430): on a page that
// draws a detail position card, the price strip (H7.2) and the recency stamp
// (H6) stand at the left of the card's heading row; on a page that draws none
// (an event page, a loading branch, a wallet overview of listing cards) they
// stay at the wallet heading's right end.
//
// `DetailTopRow` builds the strip and is a sibling of the card, so the context
// sits in the app layout: the row publishes its strip node, the card's heading
// row (`PositionCardStripSlot`) registers on mount and draws it, and the row
// reads whether a slot holds it. The first slot to register draws the strip;
// a second detail card on the page draws none. Rendered in the card, the
// strip's prices are in the card's receipts scope.
//
// One store object for the layout's life, read with `useSyncExternalStore`:
// the row republishes on every render and only the slot re-renders.
//
// The same store carries the other way the position's name: each detail
// card registers its `PositionName`, and the wallet heading's protocol row
// (protocol-row.tsx; ui-jobs 1066) reads the first card's as its segments. A
// first view publishes its heading's words to the row the same way.

import type { PositionName } from "@/lib/shared/position-name";
import type { ChainId } from "@/lib/shared/chains";
import type { Provenance } from "@/components/shared/provenance";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

/** The card's lifecycle as the protocol row draws it: the pill's word and
 *  tone, "open" for the OPEN pill. */
export interface TrailStatus {
  word: string;
  tone: "open" | "muted" | "danger" | "caution";
  tip?: string;
  /** The word's receipt, where the pill carried one (ui-jobs 747). */
  prov?: Provenance;
}

/** What the heading hands the card's ⋮ menu to open it from there: the
 *  trigger's content, the menu's accessible name and the rows before the
 *  card's (the status row). With `pill` the menu opens from the protocol
 *  row's ⋯ pill (ui-jobs 1066), named `label` and headed `pill`. */
export interface CardMenuCrumb {
  trigger?: (open: boolean) => ReactNode;
  label: string;
  top?: ReactNode;
  pill?: string;
}

/** The protocol row's words from a first view (ui-jobs 1066): the
 *  protocol, the position's name with the market's and ID's tips, the dot's
 *  status and the ⋯ pill. */
export interface ProtocolRowWords {
  protocol: { icon: string; text: ReactNode; label: string; tip?: string };
  /** The position's name, which the row reads into its segments as it reads
   *  a card's. */
  name?: PositionName;
  market: { text: ReactNode; label: string; tip?: string } | null;
  id: { text: ReactNode; label: string; tip?: string } | null;
  status: TrailStatus | null;
  menu: ReactNode;
}

/** The rows the protocol row adds to the ⋯ pill's menu (the wallet's
 *  protocols, H13.2), read by the card's and the first view's menus drawn
 *  inside the row. */
export const ProtocolRowMenuRows = createContext<((close: () => void) => ReactNode) | null>(null);

/** The card's protocol and chain, which the trail draws on a phone where
 *  the card's sidebar is a bare strip (C20.1, C20.2). */
export interface TrailMark {
  protocolId: string;
  protocolName: string;
  chainId: ChainId;
  chainName: string;
}

/** The card's ⋮ menu, drawn with a crumb's trigger. */
export type CardMenuRender = (crumb: CardMenuCrumb) => ReactNode;

interface StripStore {
  node: ReactNode;
  slots: string[];
  /** The detail cards' names, in mount order. */
  names: {
    id: string;
    name: PositionName;
    status: TrailStatus | null;
    mark: TrailMark | null;
    /** The card's chain, which names a position with no market. */
    chainName?: string;
  }[];
  /** The wallet headings whose trail names the page's position. */
  trails: string[];
  /** The detail cards' menus, by the card's id. */
  menus: Map<string, CardMenuRender>;
  /** The first view's heading words, while one is mounted. */
  words: ProtocolRowWords | null;
  /** The wallet heading's address, which the card's ⋮ carries copy and save
   *  for on a touch screen. */
  wallet: { wallet: string; bookmark: boolean } | null;
  /** What the server's render and the hydrating one learn as they render,
   *  read as the trail hooks' server snapshot so the first paint agrees
   *  with the client's (ui-jobs 856): a heading that will draw the trail,
   *  and the first detail card to name its position. */
  seed: { trail: boolean; name: string | null };
  listeners: Set<() => void>;
}

function createStore(): StripStore {
  return {
    node: null,
    slots: [],
    names: [],
    trails: [],
    menus: new Map(),
    words: null,
    wallet: null,
    seed: { trail: false, name: null },
    listeners: new Set(),
  };
}

const notify = (s: StripStore) => s.listeners.forEach((l) => l());

const PositionCardStripContext = createContext<StripStore | null>(null);

export function PositionCardStripProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);
  return <PositionCardStripContext.Provider value={store}>{children}</PositionCardStripContext.Provider>;
}

function useSubscribe(store: StripStore | null) {
  return useCallback(
    (listener: () => void) => {
      if (!store) return () => {};
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    [store],
  );
}

/** DetailTopRow's half: publishes `node` (null for nothing to show) and
 *  returns whether a card's heading row draws it. False on the server and
 *  until a card mounts, so the heading draws the strip until then. */
export function usePublishPositionCardStrip(node: ReactNode): boolean {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  // Every render: the node is new each time.
  useLayoutEffect(() => {
    if (!store) return;
    store.node = node;
    notify(store);
  });
  useEffect(() => {
    if (!store) return;
    return () => {
      store.node = null;
      notify(store);
    };
  }, [store]);
  return useSyncExternalStore(
    subscribe,
    () => (store ? store.slots.length > 0 : false),
    () => false,
  );
}

/** The card's half: the strip, where this card is the first detail card to
 *  mount on the page; else nothing. */
export function PositionCardStripSlot({ children }: { children: (strip: ReactNode) => ReactNode }) {
  const store = useContext(PositionCardStripContext);
  const id = useId();
  const subscribe = useSubscribe(store);
  useLayoutEffect(() => {
    if (!store) return;
    store.slots.push(id);
    notify(store);
    return () => {
      store.slots = store.slots.filter((s) => s !== id);
      notify(store);
    };
  }, [store, id]);
  const node = useSyncExternalStore(
    subscribe,
    () => (store && store.slots[0] === id ? store.node : null),
    () => null,
  );
  return node ? children(node) : null;
}

/** The detail card's half of the name: registers `name` and the card's
 *  lifecycle while the card is mounted, kept current as they change. */
export function usePublishPositionCardName(
  name: PositionName | undefined,
  status: TrailStatus | null,
  mark: TrailMark | null = null,
  chainName?: string,
): string {
  const store = useContext(PositionCardStripContext);
  const id = useId();
  const text = name?.text;
  const word = status?.word;
  const tone = status?.tone;
  const tip = status?.tip;
  // Seeded in render: the heading renders above the card, so the server's
  // paint knows which card the trail names (ui-jobs 856).
  if (store && name && store.seed.name == null) store.seed.name = id;
  useLayoutEffect(() => {
    if (!store || !name) return;
    store.names = [...store.names.filter((n) => n.id !== id), { id, name, status, mark, chainName }];
    notify(store);
    return () => {
      store.names = store.names.filter((n) => n.id !== id);
      notify(store);
    };
    // The name and status are new objects each render; their words are
    // what change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, id, text, word, tone, tip, mark?.protocolId, mark?.chainId, chainName]);
  return id;
}

/** The detail card's menu, republished on every render (its closures are
 *  new each time); null for none. */
export function usePublishPositionCardMenu(id: string, render: CardMenuRender | null) {
  const store = useContext(PositionCardStripContext);
  useLayoutEffect(() => {
    if (!store) return;
    if (render) store.menus.set(id, render);
    else if (!store.menus.delete(id)) return;
    notify(store);
  });
  useEffect(() => {
    if (!store) return;
    return () => {
      if (store.menus.delete(id)) notify(store);
    };
  }, [store, id]);
}

/** The first view's half of the protocol row: its words, republished on
 *  every render (the menu is new each time). */
export function usePublishProtocolRowWords(words: ProtocolRowWords) {
  const store = useContext(PositionCardStripContext);
  useLayoutEffect(() => {
    if (!store) return;
    store.words = words;
    notify(store);
  });
  useEffect(() => {
    if (!store) return;
    return () => {
      store.words = null;
      notify(store);
    };
  }, [store]);
}

/** The protocol row's half: the first view's words, or null. */
export function useProtocolRowWords(): ProtocolRowWords | null {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => store?.words ?? null,
    () => null,
  );
}

/** The wallet heading's half of its address: published while it is read. */
export function usePublishHeadingWallet(wallet: string | null | undefined, bookmark: boolean) {
  const store = useContext(PositionCardStripContext);
  useLayoutEffect(() => {
    if (!store || !wallet) return;
    store.wallet = { wallet, bookmark };
    notify(store);
    return () => {
      store.wallet = null;
      notify(store);
    };
  }, [store, wallet, bookmark]);
}

/** The card menu's half: the heading's address, or null. */
export function useHeadingWallet(): { wallet: string; bookmark: boolean } | null {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => store?.wallet ?? null,
    () => null,
  );
}

/** The wallet heading's half: the menu of the card the trail names. */
export function usePositionCardMenu(): CardMenuRender | null {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => (store ? (store.menus.get(store.names[0]?.id ?? "") ?? null) : null),
    () => null,
  );
}

/** The wallet heading's half: the first detail card's name and lifecycle,
 *  or null while none is mounted (and on the server). */
export function usePositionCardName(): {
  name: PositionName;
  status: TrailStatus | null;
  mark: TrailMark | null;
  chainName?: string;
} | null {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => store?.names[0] ?? null,
    () => null,
  );
}

/** The wallet heading's half of the hand-over the other way: while `on`, the
 *  heading's trail names the page's position and its lifecycle, so a detail
 *  card leaves its name (the tag) and its pill out of its heading row
 *  (ui-jobs 856). */
export function useRegisterPositionTrail(on: boolean) {
  const store = useContext(PositionCardStripContext);
  const id = useId();
  // Seeded in render, for the cards' server snapshot (ui-jobs 856).
  if (store && on) store.seed.trail = true;
  useLayoutEffect(() => {
    if (!store || !on) return;
    store.trails = [...store.trails, id];
    notify(store);
    return () => {
      store.trails = store.trails.filter((t) => t !== id);
      notify(store);
    };
  }, [store, id, on]);
}

/** The card's half: whether a wallet heading's trail names this card's
 *  position (the first detail card to name one). False on a page with no
 *  wallet heading; the server and hydration read the render's seed. */
export function usePositionTrailNamed(id: string): boolean {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => (store ? store.trails.length > 0 && store.names[0]?.id === id : false),
    () => (store ? store.seed.trail && store.seed.name === id : false),
  );
}

/** Whether a wallet heading draws the trail on the page: the page's strip
 *  then stands under the heading, and no card draws it. */
export function usePositionTrailDrawn(): boolean {
  const store = useContext(PositionCardStripContext);
  const subscribe = useSubscribe(store);
  return useSyncExternalStore(
    subscribe,
    () => (store ? store.trails.length > 0 : false),
    () => store?.seed.trail ?? false,
  );
}
