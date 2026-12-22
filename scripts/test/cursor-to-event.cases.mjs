// Run by scripts/test/cursor-to-event.test.mjs through tsx (flow-day-mark.tsx
// is .tsx and imports through `@/`): `cursorToEvent` on a store in each state,
// and the stop the chart takes from the move, printed as JSON.
import * as React from "react";

globalThis.React = React;
const { cursorToEvent } = await import("../../components/shared/flow-day-mark.tsx");
const { createFlowFocusStore } = await import("../../lib/shared/flow-focus.ts");
const { stopForDay } = await import("../../lib/shared/flows-combined.ts");

const DAY = 86_400;
const START = 20_000;
const cursor = { endTs: (START + 9) * DAY - 1, word: "Today", live: true };
// A life of three stops and today's.
const stops = [{ stop: 0 }, { stop: 3 }, { stop: 5 }, { stop: 8, live: true }];
const open = (state, ts) => {
  const store = createFlowFocusStore();
  store.set(state);
  const before = store.get();
  cursorToEvent(store, ts);
  const { move, rewind, follow } = store.get();
  return {
    move,
    rewind,
    follow,
    untouched: store.get() === before,
    stop: move ? stopForDay(stops, Math.floor(move.ts / DAY) - START) : null,
  };
};
const on = (day) => (START + day) * DAY + 3_600;

console.log(
  JSON.stringify({
    noCursor: open({ cursor: null }, on(3)),
    following: open({ cursor, follow: true }, on(3)),
    before: open({ cursor }, on(-4)),
    moved: open({ cursor }, on(3)),
    again: open({ cursor, move: { ts: on(5), n: 6 } }, on(3)),
  }),
);
