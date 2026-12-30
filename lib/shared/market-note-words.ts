// What a market note says under its figures (components/shared/market-note-row.tsx):
// at most three short sentences, which say what moved and between which two of
// the position's events, who or what sets it, and what else the reader needs. A
// number the figures above state is not said again. The receipts say how each end
// was read (lib/<protocol>/market-note-provenance.ts).

import { formatDate, formatDayMonth } from "@/lib/date";
import {
  aaveFamilyEndLabel,
  formatRatePercent,
  makerRateEndLabel,
  polarisEndLabel,
  noteRateMove,
  type MarketNotePoint,
  type RateStepNote,
} from "@/lib/shared/market-note";

const join = (...said: (string | false | null | undefined)[]) => said.filter(Boolean).join(" ");

/** " on 24 Jun 2025", or nothing for an end with no time. */
const on = (p: MarketNotePoint) => (p.timestamp > 0 ? ` on ${formatDate(p.timestamp)}` : "");

/** What the rate did, by the test the title's word takes (`noteRateMove`), so a
 *  move the two decimals don't show is "changed" in both. */
function did(note: RateStepNote): { past: string; since: string } {
  const move = noteRateMove(note);
  if (move === "increased") return { past: "rose", since: "has risen" };
  if (move === "decreased") return { past: "fell", since: "has fallen" };
  if (note.from.value === note.to.value) return { past: "was the same", since: "has not moved" };
  const little = "changed by less than 0.01 percentage points";
  return { past: little, since: `has ${little}` };
}

/** The first sentence. A past note reads "… fell between this position's borrow
 *  on 24 Jun and its next event on 27 Jun 2025." A live one reads "… has fallen
 *  since this position's borrow on 24 Jun 2025." */
function step(note: RateStepNote, what: string, whose: string, end: (p: MarketNotePoint) => string): string {
  const { past, since } = did(note);
  const { from, to } = note;
  if (note.live) {
    return `${what} ${since} since ${whose} ${end(from)}${on(from)}.`;
  }
  // Events lie between the ends of a run stated as one note, so its later end is
  // named by what it was.
  const next = note.steps != null || note.grouped ? `its ${end(to)}` : "its next event";
  const [a, b] = [formatDate(from.timestamp), formatDate(to.timestamp)];
  if (from.timestamp > 0 && a === b) return `${what} ${past} between ${whose} ${end(from)} and ${next}, both on ${a}.`;
  const sameYear = to.timestamp > 0 && a.slice(-4) === b.slice(-4);
  const first = sameYear && from.timestamp > 0 ? ` on ${formatDayMonth(from.timestamp)}` : on(from);
  return `${what} ${past} between ${whose} ${end(from)}${first} and ${next}${on(to)}.`;
}

/** What moves a reserve's rate. On SparkLend, DAI's and USDS's follow a rate of
 *  Sky governance's (content/spark/event-prose.yaml, from Spark's docs). No
 *  source on record says what sets GHO's on Aave, so its note doesn't. */
function aaveFamilySetter(note: RateStepNote): string | null {
  const asset = note.marketSymbol;
  if (note.protocol === "spark") {
    const anchor = asset === "DAI" || asset === "USDS" ? ", around a rate Sky governance sets" : "";
    return `SparkLend sets it from how much of the ${asset} is lent out, across every borrower${anchor}.`;
  }
  return asset === "GHO" ? null : `Aave sets it from how much of the ${asset} is lent out, across every borrower.`;
}

function aaveFamilyWords(note: RateStepNote): string {
  const spark = note.protocol === "spark";
  const where = spark ? "SparkLend" : (note.marketName ?? "Aave V3");
  const act = note.side === "supply" ? "supplying" : "borrowing";
  const what = `The ${spark ? "APY" : "rate"} for ${act} ${note.marketSymbol} on ${where}`;
  return join(step(note, what, "this position's", aaveFamilyEndLabel), aaveFamilySetter(note));
}

function makerWords(note: RateStepNote): string {
  const { path } = note;
  const several = note.setsBetween == null || note.setsBetween > 1 || note.steps != null;
  return join(
    step(note, `${note.marketName ?? note.marketSymbol}'s stability fee`, "this vault's", makerRateEndLabel),
    "Governance sets it for every vault of this type.",
    note.owedNothing
      ? "The vault owed nothing at the time, so the change cost it nothing."
      : path &&
          several &&
          `${note.live ? "Since then it has" : "In between it"} ranged from ${formatRatePercent(path.min)} to ${formatRatePercent(path.max)} and averaged about ${formatRatePercent(path.average)}.`,
  );
}

function polarisWords(note: RateStepNote): string {
  return join(
    step(note, `The ${note.marketSymbol} market's primary rate`, "this position's", polarisEndLabel),
    "The market sets it by formula at every mint and redemption at the peg stability module (PSM).",
    note.interest && "The secondary rate is charged on top of it.",
  );
}

/** A rate note's explanation. */
export function rateStepWords(note: RateStepNote): string {
  if (note.protocol === "makerdao") return makerWords(note);
  if (note.protocol === "aave-v3" || note.protocol === "spark") return aaveFamilyWords(note);
  return polarisWords(note);
}
