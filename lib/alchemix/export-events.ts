// The newest events of an Alchemix position in its page's sentences, for the
// page's copy (lib/shared/position-exports.ts; ui-jobs 1244): the Alchemist's,
// a V2 account's and the Transmuter's. One transaction is one entry, as it is
// one card, under the numbers of the events it holds.

import { alchemixCardClauses } from "@/lib/alchemix/card-clauses";
import { alchemixCardProse, type AlchemixCardFacts } from "@/lib/alchemix/card-prose";
import { alchemixLegsLabel, transmuterLegsLabel } from "@/lib/alchemix/event-label";
import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import { ALCHEMIX_HEAD_WORDS, alchemixV2Kind } from "@/lib/alchemix/head-words";
import { alchemixMoved } from "@/lib/alchemix/moved";
import type { AlchemixReadingsBefore } from "@/lib/alchemix/readings";
import { logIndexOf, withRiders } from "@/lib/alchemix/riding-transfers";
import type { TransmuterEarlyClaim } from "@/lib/alchemix/transmuter-early-claim";
import { transmuterExplainerLines, type TransmuterEvent } from "@/lib/alchemix/transmuter-lines";
import { movedAmount as v2Moved, SYNTHETIC_DECIMALS, v2Sentence, type AlchemixV2Event } from "@/lib/alchemix/v2-lines";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import type { TellEvent } from "@/lib/shared/export-page";
import { movedAmount, type MovedAmount } from "@/lib/shared/moved-amount";
import { clauseWords } from "@/lib/shared/sentence-words";
import {
  isAlchemistEvent,
  isAlchemixV2Event,
  isTransmuterEvent,
  type BaseActivityEvent,
} from "@/lib/shared/types/event-shape";

type Told = Pick<ExportedEvent, "title" | "sentences">;
type NumberOf = (e: BaseActivityEvent) => number;

/** The newest events, a card's at a time; a card the cut would split comes whole. */
function byCard(
  held: readonly BaseActivityEvent[],
  numberOf: NumberOf,
  joins: (e: BaseActivityEvent) => boolean,
  tell: (events: BaseActivityEvent[]) => Told,
): ExportedEvent[] {
  const cards: BaseActivityEvent[][] = [];
  for (const e of held) {
    const last = cards[cards.length - 1];
    if (last && joins(e) && joins(last[0]) && last[0].txHash === e.txHash) last.push(e);
    else cards.push([e]);
  }
  let from = cards.length;
  for (let events = 0; from > 0 && events < EXPORT_SENTENCE_EVENTS; ) events += cards[--from].length;
  return cards.slice(from).map((events) => {
    const numbers = events.map(numberOf);
    // 0 is an event the timeline does not number.
    const [n, last] = [Math.min(...numbers) || null, Math.max(...numbers)];
    return { n, ...(n != null && last > n ? { last } : {}), timestamp: events[0].timestamp, ...tell(events) };
  });
}

const inLogOrder = <E extends BaseActivityEvent>(legs: E[]): E[] =>
  [...legs].sort((a, b) => logIndexOf(a) - logIndexOf(b));

/** A V2 event's word and sentence. `marked` names the version, where the timeline carries both. */
function tellV2(e: AlchemixV2Event, marked: boolean): Told {
  const kind = alchemixV2Kind(e.context.data);
  const said = v2Sentence(e, v2Moved(e.context.data));
  return {
    title: marked ? `${kind} ${ALCHEMIX_HEAD_WORDS.sep} ${ALCHEMIX_HEAD_WORDS.v2}` : kind,
    sentences: said == null ? null : [said],
  };
}

/** What an Alchemist position's page holds of its timeline (`useAlchemistPosition`). */
export interface AlchemistHeld extends Pick<AlchemixCardFacts, "mytSymbol" | "underlyingDecimals"> {
  siblingsByTx: ReadonlyMap<string, AlchemistEvent[]>;
  ridersByTx: Map<string, AlchemistEvent[]>;
  beforeByBlock: AlchemixReadingsBefore;
  lineBlocks: ReadonlySet<number>;
  underlyingUnit: AlchemixCardFacts["unit"];
}

/** One card's legs, in log order, in the words of its explanation. */
function tellLegs(legs: AlchemistEvent[], held: AlchemistHeld, notes: Set<string>): Told {
  const siblings = held.siblingsByTx.get(legs[0].txHash) ?? legs;
  const prose = alchemixCardProse(legs[0], {
    mytSymbol: held.mytSymbol,
    underlyingDecimals: held.underlyingDecimals,
    before: held.beforeByBlock.get(legs[0].context.data.stateAtBlockFromReading?.blockNumber ?? -1) ?? null,
    unit: held.underlyingUnit,
    lineEventInBlock: held.lineBlocks.has(legs[0].blockNumber),
  });
  return {
    title: alchemixLegsLabel(legs, siblings),
    sentences: clauseWords(alchemixCardClauses(legs, siblings, prose), notes),
  };
}

/** One of an Alchemist position's rows, as its card tells it. */
export const tellAlchemistEvent =
  (held: AlchemistHeld): TellEvent =>
  (e, notes, legs = [e]) =>
    isAlchemixV2Event(e)
      ? tellV2(e as AlchemixV2Event, true)
      : isAlchemistEvent(e)
        ? tellLegs(withRiders(inLogOrder(legs.filter(isAlchemistEvent)), held.ridersByTx), held, notes)
        : null;

/** An Alchemist position's, `events` oldest first, with the V2 account's among them. */
export function alchemistExportEvents(
  events: readonly BaseActivityEvent[],
  numberOf: NumberOf,
  held: AlchemistHeld,
  notes: Set<string>,
): ExportedEvent[] {
  const ofPosition = (e: BaseActivityEvent) => isAlchemistEvent(e) && e.context.data.scope === "position";
  return byCard(events, numberOf, ofPosition, (card) => {
    const [first] = card;
    if (isAlchemixV2Event(first)) return tellV2(first as AlchemixV2Event, true);
    if (!isAlchemistEvent(first)) return { title: first.actionLabel, sentences: null };
    return tellLegs(withRiders(inLogOrder(card as AlchemistEvent[]), held.ridersByTx), held, notes);
  });
}

const INCLUDED = " (the forced repayment's included)";

/** An event's amounts in the copy's table: a liquidation's row also names the
 *  debt it cleared, from the readings either side. */
export function alchemistListed(
  e: BaseActivityEvent,
  { siblingsByTx, beforeByBlock, lineBlocks }: Pick<AlchemistHeld, "siblingsByTx" | "beforeByBlock" | "lineBlocks">,
): MovedAmount[] {
  const moved = alchemixMoved(e);
  if (!isAlchemistEvent(e)) return moved;
  const { eventType, syntheticSymbol, stateAtBlockFromReading: at } = e.context.data;
  if (eventType !== "self_liquidated" && eventType !== "liquidated") return moved;
  const before = beforeByBlock.get(at?.blockNumber ?? e.blockNumber) ?? null;
  const siblings = siblingsByTx.get(e.txHash) ?? [e];
  const forced = siblings.filter((s) => s.context.data.eventType === "force_repay");
  // Another row of the block moved the debt between the readings too.
  const read = !lineBlocks.has(e.blockNumber) && before?.debtRaw != null && at?.debtRaw != null;
  const cleared = read ? BigInt(before.debtRaw!) - BigInt(at.debtRaw!) : null;
  const included = eventType === "self_liquidated" && forced.length > 0 ? INCLUDED : "";
  const apart = included
    ? BigInt(0)
    : forced.reduce((sum, s) => sum + BigInt(s.context.data.raw.amount ?? "0"), BigInt(0));
  return [
    ...moved.map((a) => ({ ...a, as: `taken${included}` })),
    movedAmount(syntheticSymbol, cleared == null ? null : (cleared - apart).toString(), SYNTHETIC_DECIMALS, {
      as: `of debt cleared${included}`,
    }),
  ];
}

/** A V2 account's, oldest first. */
export const alchemixV2ExportEvents = (events: readonly BaseActivityEvent[], numberOf: NumberOf): ExportedEvent[] =>
  byCard(
    events,
    numberOf,
    () => false,
    ([e]) => (isAlchemixV2Event(e) ? tellV2(e as AlchemixV2Event, false) : { title: e.actionLabel, sentences: null }),
  );

/** One of a V2 account's rows, as its card tells it. */
export const tellAlchemixV2Event: TellEvent = (e) =>
  isAlchemixV2Event(e) ? tellV2(e as AlchemixV2Event, false) : null;

/** What a Transmuter position's page holds of its timeline. */
interface TransmuterHeld {
  mytSymbol: string;
  ridersByTx: Map<string, TransmuterEvent[]>;
  early: TransmuterEarlyClaim | null;
}

function tellTransmuterLegs(legs: TransmuterEvent[], held: TransmuterHeld): Told {
  const claimed = legs.some((l) => l.context.data.eventType === "transmuter_position_claimed");
  const said = transmuterExplainerLines(legs, held.mytSymbol, claimed ? held.early : null);
  return { title: transmuterLegsLabel(legs), sentences: said.length > 0 ? said : null };
}

/** One of a Transmuter position's rows, as its card tells it. */
export const tellTransmuterEvent =
  (held: TransmuterHeld): TellEvent =>
  (e, _, legs = [e]) =>
    isTransmuterEvent(e)
      ? tellTransmuterLegs(
          withRiders(inLogOrder(legs.filter(isTransmuterEvent) as TransmuterEvent[]), held.ridersByTx),
          held,
        )
      : null;

/** A Transmuter position's, oldest first. */
export const transmuterExportEvents = (
  events: readonly BaseActivityEvent[],
  numberOf: NumberOf,
  held: TransmuterHeld,
): ExportedEvent[] =>
  byCard(events, numberOf, isTransmuterEvent, (card) =>
    isTransmuterEvent(card[0])
      ? tellTransmuterLegs(withRiders(inLogOrder(card as TransmuterEvent[]), held.ridersByTx), held)
      : { title: card[0].actionLabel, sentences: null },
  );
