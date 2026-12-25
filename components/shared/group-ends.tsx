"use client";

// The Figures tab of a group whose sheet is not read from its members' cards:
// the balances before its first event and after its last, and between them the
// sums over it. "—" stands where an end's balance is not in hand.

import { useCallback, useState, type ReactNode } from "react";
import { ExactTip } from "@/components/shared/amount-text";
import { useUnseenDebt, type UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { SheetCollectContext, type CollectedCard, type GroupLane } from "@/components/shared/group-sheet";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import type { GroupEnd } from "@/lib/shared/group-ends";
import { fmtHeaderMagnitude } from "@/lib/shared/spine-format";
import { formatUnitsExact } from "@/lib/utils/format";

export const GROUP_ENDS_WORDS = {
  before: "Before the first event",
  after: "After the last event",
  sums: (n: number) => `Sums over ${n.toLocaleString("en-US")} events`,
};

/** An end's figure: its amount in token units, with its receipt. */
interface EndFigure {
  value: string;
  info: Provenance;
}
interface EndRow {
  key: string;
  symbol: string;
  address?: string | null;
  before: EndFigure | null;
  after: EndFigure | null;
  side: GroupEnd["side"];
  /** The token or market the row's state names. */
  asset?: string | null;
  atBlock?: boolean;
  /** Why an end that read 0 states nothing. */
  why?: string;
}

const sideWord = { collateral: "supplied", debt: "owed" };

const fromState = (e: GroupEnd, [lo, hi]: [number, number]): EndRow => {
  const at = (raw: string | null, when: "before" | "after"): EndFigure | null => {
    if (raw == null) return null;
    const event = `event #${when === "before" ? lo : hi}, the group's ${when === "before" ? "first" : "last"}`;
    return {
      value: formatUnitsExact(raw, e.decimals),
      info: {
        kind: "chain",
        pclass: "indexed",
        summary: e.orPrincipal
          ? `${e.symbol} ${sideWord[e.side]}. The amount the index stores just ${when} ${event}: the token balance at that block, or, where that was not read, the principal worked out from the events, which leaves out interest.`
          : `${e.symbol} ${sideWord[e.side]}. The balance just ${when} ${event}, as the index stores it with that event.`,
      },
    };
  };
  return {
    key: `${e.side} ${e.symbol}`,
    symbol: e.symbol,
    address: e.address,
    side: e.side,
    asset: e.asset,
    atBlock: e.atBlock,
    before: at(e.before, "before"),
    after: at(e.after, "after"),
  };
};

const fromCards = (first: CollectedCard | undefined, last: CollectedCard | undefined): EndRow[] => {
  const rows = new Map<string, EndRow>();
  const add = (l: GroupLane, end: "before" | "after") => {
    const got = l[end];
    if (!got) return;
    const key = `${l.side} ${l.symbol}`;
    const row = rows.get(key) ?? {
      key,
      symbol: l.symbol,
      address: l.address,
      side: l.side,
      asset: l.address,
      before: null,
      after: null,
    };
    rows.set(key, { ...row, [end]: { value: got.value, info: got.prov } });
  };
  for (const l of first?.lanes ?? []) add(l, "before");
  for (const l of last?.lanes ?? []) add(l, "after");
  return [...rows.values()];
};

/** A debt the live read finds and the events do not show reads "—" at an end
 *  where they say 0. */
export const endsUnseen = (rows: EndRow[], unseen: UnseenDebt | null): EndRow[] =>
  rows.map((r) => {
    if (!unseen || r.side !== "debt" || r.atBlock || !unseen.has({ key: r.asset, symbol: r.symbol })) return r;
    const known = (f: EndFigure | null) => (f && Number(f.value) === 0 ? null : f);
    return { ...r, before: known(r.before), after: known(r.after), why: unseen.why };
  });

/** The cards of a group's first and last events, out of sight, for the
 *  balances they state. */
function EndCards({
  first,
  last,
  onCards,
}: {
  first: ReactNode;
  last: ReactNode;
  onCards: (end: "first" | "last", card: CollectedCard) => void;
}) {
  const one = useCallback((c: CollectedCard) => (onCards("first", c), () => {}), [onCards]);
  const two = useCallback((c: CollectedCard) => (onCards("last", c), () => {}), [onCards]);
  return (
    <div hidden data-group-collected="ends">
      <SheetCollectContext.Provider value={one}>{first}</SheetCollectContext.Provider>
      <SheetCollectContext.Provider value={two}>{last}</SheetCollectContext.Provider>
    </div>
  );
}

function EndLine({ word, rows, end }: { word: string; rows: EndRow[]; end: "before" | "after" }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-group-end={end}>
      <span className="text-rb-500">{word}</span>
      {rows.length === 0 && (
        <Prov
          info={{
            kind: "derived",
            summary: `${word}. Not stated: this page does not hold the event that states the balance.`,
          }}
        >
          <span className="font-bold text-foreground">{NO_FIGURE}</span>
        </Prov>
      )}
      {rows.map((r) => {
        const f = r[end];
        return (
          <span key={r.key} className="inline-flex items-center gap-1.5">
            {f ? (
              <Prov value={f.value} symbol={r.symbol} info={f.info}>
                <span className="font-bold text-foreground">
                  <ExactTip text={fmtHeaderMagnitude(Number(f.value), r.symbol)} exact={f.value} symbol={r.symbol} />
                </span>
              </Prov>
            ) : (
              <Prov
                info={{
                  kind: "derived",
                  summary: r.why
                    ? `${r.symbol} owed. ${r.why}`
                    : `${r.symbol}. Not stated: the group's ${end === "before" ? "first" : "last"} event does not state this balance.`,
                }}
              >
                <span className="font-bold text-foreground">{NO_FIGURE}</span>
              </Prov>
            )}
            <TokenChipIcon symbol={r.symbol} address={r.address ?? undefined} size={16} />
          </span>
        );
      })}
    </div>
  );
}

export function GroupEnds({
  ends,
  range,
  members,
  count,
  children,
}: {
  ends?: GroupEnd[];
  /** The group's event numbers, lowest and highest. */
  range: [number, number] | null;
  /** Its first and last events' cards, where they are held. */
  members?: { first: ReactNode; last: ReactNode } | null;
  /** The events the sums cover. */
  count: number;
  /** The sums. */
  children: ReactNode;
}) {
  const [cards, setCards] = useState<{ first?: CollectedCard; last?: CollectedCard }>({});
  const onCards = useCallback(
    (end: "first" | "last", c: CollectedCard) => setCards((had) => ({ ...had, [end]: c })),
    [],
  );
  const stated = ends && range ? ends.map((e) => fromState(e, range)) : [];
  const rows = endsUnseen(
    stated.length > 0 ? stated : members ? fromCards(cards.first, cards.last) : [],
    useUnseenDebt(),
  );
  return (
    <div className="flex flex-col gap-2 px-5 pt-3 pb-4" data-anatomy="L6.2" data-group-ends="">
      {stated.length === 0 && members && <EndCards first={members.first} last={members.last} onCards={onCards} />}
      <EndLine word={GROUP_ENDS_WORDS.before} rows={rows} end="before" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-group-sums="">
        <span className="text-rb-500" data-prov-exempt="">
          {GROUP_ENDS_WORDS.sums(count)}
        </span>
        {children}
      </div>
      <EndLine word={GROUP_ENDS_WORDS.after} rows={rows} end="after" />
    </div>
  );
}
