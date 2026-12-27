// Run by scripts/test/frankencoin-position-page.test.mjs through tsx (the
// parts are .tsx and import through `@/`): the overview, the notice and the
// Explanation's terms over each page fixture and under each live read,
// rendered on the server and printed as JSON.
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
const { FrankencoinPositionNotice } = await import(
  "../../components/protocol/frankencoin/frankencoin-position-notice.tsx"
);
const { FrankencoinFirstView } = await import("../../components/protocol/frankencoin/frankencoin-first-view.tsx");
const { FrankencoinFlowsNote, frankencoinFlowsContent } = await import(
  "../../components/protocol/frankencoin/frankencoin-flows-note.tsx"
);
const { mergeChainAndSummary, useFrankencoinCardSlots, viewFromChain, viewFromSummary } = await import(
  "../../components/protocol/frankencoin/frankencoin-position-card.tsx"
);
const { frankencoinChallenges } = await import("../../lib/frankencoin/challenges.ts");
const { frankencoinLifetimeDebt } = await import("../../lib/frankencoin/flows.ts");

const { frankencoinEventProse } = await import("../../lib/frankencoin/event-prose.ts");
const { frankencoinClosedNow, frankencoinPageFacts } = await import("../../lib/frankencoin/page-facts.tsx");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/frankencoin-position-page/${name}.json`, import.meta.url), "utf8"));
const h = React.createElement;
const clean = (html) => html.replace(/<!-- -->/g, "");
const DAY = 86_400;
const now = Date.now() / 1000;
const files = { sample: load("sample"), expired: load("expired"), closed: load("closed") };

const viewOf = (f, chain) =>
  chain ? mergeChainAndSummary(viewFromChain(chain), f.position) : viewFromSummary(f.position);
const parentOf = (f) => f.timeline.events.find((e) => e.actionType === "clone")?.context.data.original ?? null;

const notice = (f, chain, { events = f.timeline.events, settled = true, priceRaises = [], status } = {}) =>
  clean(
    renderToString(
      h(FrankencoinPositionNotice, {
        view: { ...viewOf(f, chain), ...(status ? { status } : {}) },
        chain,
        settled,
        challenges: frankencoinChallenges(events),
        priceRaises,
      }),
    ),
  );
const overview = (
  f,
  chain,
  { events = f.timeline.events, whole = true, pending = false, ending = null, view = {} } = {},
) => {
  const kinds = [...new Set(events.map((e) => e.actionType))];
  return clean(
    renderToString(
      h(FrankencoinFirstView, {
        v: { ...viewOf(f, chain), ...view },
        chain,
        chainPending: pending,
        events,
        historyComplete: whole,
        indexed: f.position,
        ending,
        cloneParent: parentOf(f),
        lifetimeDebt: whole ? frankencoinLifetimeDebt(events) : null,
        priceAssets: [],
        priceReason: "",
        menu: null,
        tl: {
          eventOptions: kinds.map((key) => ({ key, label: key })),
          visibleActionKeys: new Set(kinds),
          toggleHiddenAction: () => {},
          resetHiddenActions: () => {},
        },
      }),
    ),
  );
};
const note = (chain, clone = true) =>
  clean(renderToString(h(FrankencoinFlowsNote, { facts: null, collSymbol: "WETH", clone, chain })));

/** The sample with its running challenge begun `ago` days back, over a
 *  ten-day phase. */
const running = (ago) => {
  const f = files.sample;
  const at = now - ago * DAY;
  return f.timeline.events.map((e, i, all) => (i === all.length - 1 ? { ...e, timestamp: at } : e));
};
const { sample, expired, closed } = files;
// A second challenge beside it.
const two = running(3).concat({
  ...sample.timeline.events.at(-1),
  id: "challenge_started:x:1",
  timestamp: now - 2 * DAY,
  context: {
    protocol: "frankencoin",
    data: { ...sample.timeline.events.at(-1).context.data, challengeNumber: "20", challengeSize: "1" },
  },
});
const quiet = { ...sample.chain, challengedAmount: 0, challengedAmountRaw: "0" };
const past = (ago) => ({ ...expired.chain, expiration: now - ago * DAY });
const pause = { ...quiet, cooldownActive: true, cooldownUntil: now + 2 * DAY };
const denied = { status: "denied" };

/** The interest row's tip on an open position of each Hub. */
const rateTip = (hub) => {
  let tip = null;
  const Read = () => {
    const card = useFrankencoinCardSlots({
      v: { ...viewOf(sample, { ...quiet, hub }), hub },
      surface: "detail",
      cloneParent: null,
      ending: null,
      live: quiet,
      exports: null,
    });
    tip = card.panel.flat().find((r) => r.id === "interest").tip;
    return null;
  };
  renderToString(h(Read));
  return tip;
};

/** What each challenge sale's card says, by sentence id. */
const sales = (f) => {
  const events = f.timeline.events;
  const facts = {
    ...frankencoinPageFacts(events, f.chain.challengePeriod, f.chain.original),
    closedNow: frankencoinClosedNow(f.chain),
    terms: f.chain,
  };
  return events
    .filter((e) => e.context.data.eventType === "challenge_succeeded")
    .map((e) =>
      frankencoinEventProse({
        ctx: e.context.data,
        read: f.reads[e.id],
        facts,
        timestamp: e.timestamp,
        txHash: e.txHash,
        eventId: e.id,
      }).L4.map((s) => s.sentence_id),
    );
};

process.stdout.write(
  JSON.stringify({
    notice: {
      phaseOne: notice(sample, sample.chain, { events: running(3) }),
      phaseTwo: notice(sample, sample.chain, { events: running(13) }),
      zero: notice(sample, sample.chain, { events: running(23) }),
      two: notice(sample, { ...sample.chain, challengedAmount: 4 }, { events: two }),
      startUnread: notice(sample, sample.chain, { events: [] }),
      v1Capped: notice(sample, { ...sample.chain, hub: "v1", expiration: now - DAY }, { events: running(3) }),
      v1Past: notice(sample, { ...sample.chain, hub: "v1", expiration: now - 5 * DAY }, { events: running(3) }),
      v1Unread: notice(sample, { ...sample.chain, hub: "v1", expiration: null }, { events: running(3) }),
      quiet: notice(sample, quiet),
      waiting: notice(sample, null, { settled: false }),
      failed: notice(sample, null),
      closed: notice(closed, closed.chain),
      expiredFirst: notice(expired, past(3)),
      expiredSecond: notice(expired, past(13)),
      expiredZero: notice(expired, past(23)),
      expiredEmpty: notice(expired, { ...past(3), collateral: 0, collateralRaw: "0" }),
      expiredV1: notice(expired, { ...past(3), hub: "v1" }),
      raised: notice(sample, pause, { priceRaises: [pause.cooldownUntil - 3 * DAY] }),
      paused: notice(sample, pause),
      veto: notice(sample, { ...quiet, start: now + DAY }),
      disabled: notice(sample, { ...quiet, mintingDisabledForGood: true }),
      denied: notice(sample, { ...quiet, mintingDisabledForGood: true }, denied),
    },
    overview: {
      sample: overview(sample, sample.chain),
      quiet: overview(sample, quiet),
      windowed: overview(sample, sample.chain, { whole: false, events: sample.timeline.events.slice(-1) }),
      waiting: overview(sample, null, { pending: true }),
      // The index's row states neither side of the glance.
      waitingBare: overview(sample, null, { pending: true, view: { collateral: null, liqPrice: null } }),
      failedBare: overview(sample, null, { view: { collateral: null, liqPrice: null } }),
      owesOnly: overview(sample, { ...quiet, collateral: 0, collateralRaw: "0" }),
      noDebt: overview(sample, { ...quiet, minted: 0, mintedRaw: "0" }),
      expired: overview(expired, expired.chain),
      expiredEmpty: overview(
        expired,
        { ...expired.chain, collateral: 0, collateralRaw: "0", minted: 0, mintedRaw: "0" },
        {},
      ),
      denied: overview(sample, quiet, {
        view: denied,
        ending: { deniedAt: sample.position.openedAt + DAY, forcedAt: null, closedByChallenge: false },
      }),
      closed: overview(closed, closed.chain, {
        ending: { deniedAt: null, forcedAt: null, closedByChallenge: true },
      }),
      closedHolds: overview(
        closed,
        {
          ...closed.chain,
          collateral: 0.4,
          collateralRaw: "400000000000000000",
          minted: 25,
          mintedRaw: "25000000000000000000",
        },
        { ending: { deniedAt: null, forcedAt: null, closedByChallenge: true } },
      ),
      closedWindowed: overview(closed, closed.chain, { whole: false, events: closed.timeline.events.slice(-1) }),
    },
    rateTip: { v1: rateTip("v1"), v2: rateTip("v2") },
    help: { v1: frankencoinFlowsContent("v1"), v2: frankencoinFlowsContent("v2") },
    sales: {
      open: sales(sample),
      closed: sales(closed),
      expired: sales({ ...sample, chain: { ...sample.chain, expired: true } }),
    },
    note: {
      sample: note(sample.chain),
      v1: note({ ...sample.chain, hub: "v1" }),
      expired: note(expired.chain),
      unread: note(null),
    },
  }),
);
