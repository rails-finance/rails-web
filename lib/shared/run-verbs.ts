// A run card's verbs in words (components/shared/timeline-run-card.tsx): the
// past tense the group's sentence takes for a header verb, which legs repeat
// the verb before them, and the count chip's tooltip. Pure, so the tests read
// the words the card prints.

/** A header verb that is a participle or a noun phrase, in the past tense a
 *  sentence takes ("2 liquidations … paid off 15K USDC and took 10 WETH"). */
export const RUN_PAST_TENSE: Record<string, string> = {
  withdrawn: "withdrew",
  "written off": "wrote off",
  "debt cleared": "cleared",
  // Compound V3's absorb (ui-jobs 998).
  "debt paid off": "paid off",
  taken: "took",
};

/** A verb whose rows a count names by what happened, where "<verb> rows"
 *  does not read ("2 rows where the market paid off debt"). */
const ROWS_WHERE: Record<string, string> = {
  "debt paid off": "where the market paid off debt",
  taken: "where the market took collateral",
};

export function runPastTense(verb: string): string {
  const v = verb.toLowerCase();
  return RUN_PAST_TENSE[v] ?? v;
}

/** Whether leg `i` says its verb: a leg whose verb is the one before it
 *  drops it ("borrowed 400 GHO and 575 USDC"). */
export const runSaysVerb = (legs: readonly { verb: string }[], i: number): boolean =>
  i === 0 || legs[i - 1].verb !== legs[i].verb;

/** The sums as the sentence says them, with each amount as given:
 *  "paid off 15K USDC and took 10 WETH". */
export function runSumsWords(legs: readonly { verb: string; amount: string; symbol: string }[]): string {
  return legs
    .map((a, i) => `${runSaysVerb(legs, i) ? `${runPastTense(a.verb)} ` : ""}${a.amount} ${a.symbol}`)
    .join(" and ");
}

/** The count chip's tooltip: "2 repaid rows, …", or where the verb does not
 *  take "rows", "2 rows where the market paid off debt, …". */
export function runRowsTitle(n: number, verb: string): string {
  const count = n.toLocaleString("en-US");
  const where = ROWS_WHERE[verb.toLowerCase()];
  const rows = where ? `${count} ${n === 1 ? "row" : "rows"} ${where}` : `${count} ${verb.toLowerCase()} rows`;
  return `${rows}, grouped in this row; open it to see each`;
}
