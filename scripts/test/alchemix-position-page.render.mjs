// Run by scripts/test/alchemix-position-page.test.mjs through tsx (the parts
// are .tsx and import through `@/`): the overview with its note, and the
// notice, over each page fixture and under each reading, rendered on the
// server, and each one's marks and latest life, printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs); tsx requires them.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { alchemixEnded, AlchemixFirstView } = await import("../../components/protocol/alchemix/alchemix-first-view.tsx");
const { alchemixNote } = await import("../../components/protocol/alchemix/alchemix-overview-note.tsx");
const { AlchemixPositionNotice } = await import("../../components/protocol/alchemix/alchemix-position-notice.tsx");
const { WalletContextProvider } = await import("../../components/nav/wallet-context.tsx");
const { useAlchemistPosition } = await import("../../hooks/useAlchemistPosition.tsx");
const { alchemixLifeOf } = await import("../../lib/alchemix/life.ts");
const { alchemixFlowEvents, alchemixFlowMarks, alchemixFlowReplay, alchemixFlowTimeline } = await import(
  "../../lib/alchemix/flows.ts"
);
const { repaysAsRun } = await import("../../lib/alchemix/repay-credit.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { ALCHEMIX_ETHEREUM } = await import("../../lib/alchemix/lines.ts");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/alchemix-position-page/${name}.json`, import.meta.url), "utf8"));
const h = React.createElement;
const clean = (html) => html.replace(/<!-- -->/g, "");

const settled = (card) => ({ ...card, heads: card.heads.map((x) => ({ ...x, pending: false })) });

/** The overview and its note, as the page's client half puts them together. */
function Overview({ f, live, pending }) {
  const state = useAlchemistPosition({
    deployment: ALCHEMIX_ETHEREUM,
    lineKey: f.lineKey,
    tokenId: f.tokenId,
    position: f.position,
    events: f.timeline.events,
    totalEvents: f.timeline.events.length,
    lineEventWindow: f.timeline.lineEventWindow,
    initialLiveState: live,
    v2History: f.v2History,
    fixtureBound: f.bound,
  });
  const ended = alchemixEnded(f.position, live);
  const lifeRead = alchemixLifeOf(state.flows.replay, !ended);
  return h(AlchemixFirstView, {
    position: f.position,
    live,
    livePending: pending,
    // The hook's read ends in an effect, which a server render does not run.
    card: pending || live ? state.cardSlots : settled(state.cardSlots),
    life: lifeRead.life,
    mytSymbol: state.mytSymbol,
    underlyingSymbol: f.position.figures.collateral.underlying.symbol,
    now: Date.parse((live ?? f.live).readAt) / 1000,
    priceAssets: [],
    priceReason: "",
    menu: null,
    note: alchemixNote({ state, deployment: ALCHEMIX_ETHEREUM, lifeRead, ended, v2History: f.v2History }),
  });
}
const overview = (f, { live = f.live, pending = false } = {}) =>
  clean(renderToString(h(WalletContextProvider, null, h(Overview, { f, live, pending }))));
const notice = (live, { pending = false, refusedReason = null } = {}) =>
  clean(
    renderToString(
      h(AlchemixPositionNotice, {
        live,
        livePending: pending,
        refusedReason,
        coords: { chainId: 1, lineKey: "eth-alusd", tokenId: "99999901" },
      }),
    ),
  );

/** The fixture with its close made a liquidator's. */
const forced = (f) => ({
  ...f,
  timeline: {
    ...f.timeline,
    events: f.timeline.events.map((e) =>
      e.actionType === "self_liquidated"
        ? {
            ...e,
            actionType: "liquidated",
            actionLabel: "Liquidated",
            context: {
              ...e.context,
              data: { ...e.context.data, eventType: "liquidated", raw: { amount: "14000000000000000000" } },
            },
          }
        : e,
    ),
  },
});
/** The fixture with its close made a batch liquidation's, whose log names no
 *  position. */
const batched = (f) => {
  const close = f.timeline.events.find((e) => e.actionType === "self_liquidated");
  return {
    ...f,
    timeline: {
      ...f.timeline,
      events: f.timeline.events
        .filter((e) => e === close || e.txHash !== close.txHash)
        .map((e) =>
          e === close
            ? {
                ...e,
                actionType: "batch_liquidated",
                actionLabel: "Batch liquidated",
                context: {
                  ...e.context,
                  data: { ...e.context.data, eventType: "batch_liquidated", scope: "line", tokenId: null, raw: {} },
                },
              }
            : e,
        ),
    },
  };
};
/** The fixture with no share price in the readings at `blocks` (all of them where none is named). */
const unpriced = (f, ...blocks) => ({
  ...f,
  timeline: {
    ...f.timeline,
    events: f.timeline.events.map((e) => {
      const { stateAtBlockFromReading: read, ...data } = e.context.data;
      if (!read || (blocks.length && !blocks.includes(e.blockNumber))) return e;
      return {
        ...e,
        context: { ...e.context, data: { ...data, stateAtBlockFromReading: { ...read, sharePriceRaw: null } } },
      };
    }),
  },
});
/** The blocks whose reading holds shares. */
const held = (f) =>
  f.timeline.events.flatMap((e) =>
    Number(e.context.data.stateAtBlockFromReading?.collateralRaw) > 0 ? [e.blockNumber] : [],
  );
/** The fixture emptied by a redemption where its close stood. */
const redeemed = (f) => {
  const close = f.timeline.events.find((e) => e.actionType === "self_liquidated");
  const { tokenId, ...data } = close.context.data;
  const before = f.timeline.events
    .filter((e) => e.blockNumber < close.blockNumber && e.context.data.stateAtBlockFromReading?.status === "stated")
    .reduce((a, b) => (b.blockNumber > a.blockNumber ? b : a)).context.data.stateAtBlockFromReading;
  return {
    ...f,
    timeline: {
      ...f.timeline,
      events: f.timeline.events
        .filter((e) => e === close || e.txHash !== close.txHash)
        .map((e) =>
          e === close
            ? {
                ...e,
                actionType: "redemption",
                actionLabel: "Redemption",
                context: {
                  ...e.context,
                  data: {
                    ...data,
                    eventType: "redemption",
                    scope: "line",
                    tokenId: null,
                    raw: { swept: "true", amount: "505000000000000000000" },
                    debtClearedFromReadings: {
                      status: "stated",
                      amountRaw: before.debtRaw,
                      fromBlock: before.blockNumber,
                      atBlock: close.blockNumber,
                      reason: null,
                    },
                  },
                },
              }
            : e,
        ),
    },
  };
};
/** A batch liquidation with no reading of its own, a block before the
 *  redemption that reads the position empty. */
const batchUnread = (f) => {
  const emptied = redeemed(f);
  const last = emptied.timeline.events.find((e) => e.context.data.debtClearedFromReadings?.atBlock === e.blockNumber);
  const batch = {
    ...last,
    id: last.id.replace(/^0x./, "0xb"),
    txHash: last.txHash.replace(/^0x./, "0xb"),
    blockNumber: last.blockNumber - 1,
    timestamp: last.timestamp - 12,
    actionType: "batch_liquidated",
    context: {
      ...last.context,
      data: {
        ...last.context.data,
        eventType: "batch_liquidated",
        raw: {},
        debtClearedFromReadings: undefined,
        stateAtBlockFromReading: undefined,
      },
    },
  };
  return { ...emptied, timeline: { ...emptied.timeline, events: [...emptied.timeline.events, batch] } };
};
/** The reading at another collateralisation. */
const at = (live, ltv) => ({
  ...live,
  health: { ...live.health, collateralizationRaw: String(BigInt(Math.round(1e9 / ltv)) * BigInt(1e9)) },
});

const files = { sample: load("sample"), closed: load("closed"), reopened: load("reopened"), repaid: load("repaid") };
const { sample, closed, reopened, repaid } = files;
/** The open fixture with a balance the route rounds to 0. */
const nearEmpty = {
  ...sample.live,
  collateral: {
    ...sample.live.collateral,
    raw: "36000000000",
    formatted: 0,
    underlying: {
      ...sample.live.collateral.underlying,
      symbol: "WETH",
      decimals: 18,
      raw: "37100000000",
      formatted: 0,
    },
  },
};
const debtless = { ...sample.live, debt: { raw: "0", formatted: 0 } };
debtless.health = { ...sample.live.health, collateralizationRaw: null };

const DAY = 86_400;
const replayOf = (f) =>
  alchemixFlowReplay(alchemixFlowEvents(f.timeline.events, f.position.figures.collateral.underlying.decimals));
const events = sample.timeline.events;
const replay = replayOf(sample);
const opts = {
  underlyingSymbol: "USDC",
  mytSymbol: "mixUSDC",
  syntheticSymbol: "alUSD",
  now: Date.parse(sample.live.readAt) / 1000,
  open: true,
  live: {
    shares: Number(sample.live.collateral.raw) / 1e18,
    debt: Number(sample.live.debt.raw) / 1e18,
    sharePrice: Number(sample.live.collateral.underlying.sharePriceRaw) / 1e6,
    block: sample.live.asOfBlock,
  },
};
/** The strip's marks, each with its calendar day. */
const ticks = (t) => {
  if (!t) return null;
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => ticks(alchemixFlowMarks(replay, opts, new Set(list.map((e) => e.id))));

process.stdout.write(
  JSON.stringify({
    marks: {
      whole: ticks(alchemixFlowTimeline(replay, opts)),
      all: marks(events),
      redemptions: marks(events.filter((e) => e.actionType === "redemption")),
      none: marks([]),
    },
    life: {
      sample: alchemixLifeOf(replayOf(sample), true).life,
      closed: alchemixLifeOf(replayOf(closed), false).life,
      reopened: alchemixLifeOf(replayOf(reopened), true).life,
      repaid: alchemixLifeOf(replayOf({ ...repaid, timeline: { events: repaysAsRun(repaid.timeline.events) } }), false)
        .life,
      unreadRows: alchemixLifeOf(null, true).life,
      batched: alchemixLifeOf(replayOf(batched(closed)), false).life,
      batchedBefore: alchemixLifeOf(replayOf(batched(reopened)), true),
      redeemed: alchemixLifeOf(replayOf(redeemed(closed)), false).life,
      redeemedBefore: alchemixLifeOf(replayOf(redeemed(reopened)), true),
      batchUnread: alchemixLifeOf(replayOf(batchUnread(closed)), false).life,
      closedFirstUnpriced: alchemixLifeOf(replayOf(unpriced(closed, 25336000)), false).life,
      closedUnpriced: alchemixLifeOf(replayOf(unpriced(closed)), false).life,
      closedHeldUnpriced: alchemixLifeOf(replayOf(unpriced(closed, ...held(closed))), false).life,
      reopenedNear: alchemixLifeOf(replayOf(unpriced(reopened, 26048800)), true).life,
      endMissing: alchemixLifeOf(replayOf(sample), false).life,
    },
    overview: {
      closedFirstUnpriced: overview(unpriced(closed, 25336000)),
      closedUnpriced: overview(unpriced(closed)),
      closedHeldUnpriced: overview(unpriced(closed, ...held(closed))),
      sample: overview(sample),
      debtless: overview(sample, { live: debtless }),
      pending: overview(sample, { live: null, pending: true }),
      unread: overview(sample, { live: null }),
      closed: overview(closed),
      reopened: overview(reopened),
      repaid: overview(repaid),
      nearEmpty: overview(sample, { live: nearEmpty }),
      liquidated: overview(forced(closed)),
      batched: overview(batched(closed)),
      redeemed: overview(redeemed(closed)),
      redeemedBefore: overview(redeemed(reopened)),
      liquidatedBefore: overview(forced(reopened)),
    },
    notice: {
      calm: notice(sample.live),
      pending: notice(null, { pending: true }),
      unread: notice(null),
      overMax: notice(at(sample.live, 0.92)),
      atThreshold: notice(at(sample.live, 0.96)),
      refused: notice(sample.live, { refusedReason: "The index declined this position." }),
    },
  }),
);
