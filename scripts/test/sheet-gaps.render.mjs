// Prints the Risk and Limits an event's copy gives a sheet whose rows lack
// their figures (sheet-gaps.test.mjs).
const { sheetMarkdown } = await import("@/lib/shared/sheet-markdown");
const NEEDS = "It needs the factor at the event's block, which this page does not read.";
const read = { text: "2.1", info: {}, value: "2.1" };
const row = (label, value, more) => ({ key: label, label, value, tip: `What ${label} measures.`, ...more });
const copied = (rows, breakdown) =>
  sheetMarkdown({ sides: [], panels: [{ panel: "limits", rows, breakdown }] }).filter((l) => l.startsWith("- "));
process.stdout.write(
  JSON.stringify({
    one: copied([row("A", { none: "Not shown for past events" }, { absent: NEEDS }), row("B", read)]),
    several: copied(
      [
        row("A", { none: "Not shown for past events" }, { absent: NEEDS }),
        row("B", read),
        row("C", { none: "Not shown for past events" }, { absent: NEEDS }),
      ],
      [row("D", { none: "Not shown for past events" }, { absent: NEEDS })],
    ),
    apart: copied([
      row("A", { none: "Not read at this block" }),
      row("B", { none: "Not shown for past events" }),
      row("C", { none: "Not read at this block" }),
      row("D", { none: "Not shown for past events" }),
      row("E", { none: "Not read on this page" }),
    ]),
    reasons: copied([
      row("A", { none: "—", why: "One reason." }),
      row("B", { none: "—", why: "Another reason." }),
      row("C", { none: "—", why: "One reason." }),
      row("D", { none: "—" }),
    ]),
    unstated: copied([
      row("A", { none: "Not shown for past events" }, { absent: NEEDS }),
      row("B", { none: "Not shown for past events" }),
      row("C", { none: "Not shown for past events" }, { absent: NEEDS }),
      row("D", { none: "Not shown for past events" }),
    ]),
    pair: copied([
      row("A", { none: "Not shown for past events" }, { absent: NEEDS }),
      row("B", { none: "Not shown for past events" }),
    ]),
    comma: copied([row("Penalty, Earn Pool", { none: "Not read" }), row("B", { none: "Not read" })]),
  }),
);
