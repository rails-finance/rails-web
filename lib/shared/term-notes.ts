// The short notes behind a marked term in a position's text (ui-jobs 1245),
// each written once so a term reads the same on every page. The text says what
// happened to this position; the note says how the term works, one idea in
// about three short sentences; the "?" explains the whole mechanism.

export interface TermNote {
  title: string;
  text: string;
}

export const TERM_NOTES = {
  /** `valued`: the figures are in dollars. `atEvents`: every flow has its own
   *  block's price. */
  lifetimeFlows: ({ valued, atEvents }: { valued: boolean; atEvents: boolean }): TermNote => ({
    title: "Lifetime flows",
    text: [
      "Everything that came into the position and everything that left it, since its first event.",
      ...(valued
        ? [
            atEvents
              ? "Each amount is valued at the oracle price when it moved."
              : "Each amount is valued at the oracle price when it moved, or at the latest price where that one is missing.",
            "What is held now is valued at the latest price.",
          ]
        : ["What came in, plus interest, less what left is what is held now."]),
    ].join(" "),
  }),
  priceMoves: (): TermNote => ({
    title: "Price moves",
    text: "What the tokens gained or lost in value while they were in the position. It is the gap between their value when they moved in or out and the value of what is held now. The bars show it together with interest, as Market move and interest.",
  }),
} satisfies Record<string, (facts: never) => TermNote>;
