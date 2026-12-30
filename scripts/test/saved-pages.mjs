// The position pages as saved, one entry a family: the browser entry that
// mounts it (*-export.dom.tsx) and what its page is served from a fixture.
// `pages` names the fixtures: one open, and one closed or liquidated.
import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO } from "./dom-harness.mjs";
import { wordRows } from "./export-page.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const lib = (at) => import(path.join(REPO, "lib", at));
const file = (at) => path.join(REPO, "scripts/fixtures", `${at}.json`);
const read = (at) => JSON.parse(readFileSync(file(at), "utf8"));
const none = { initialCutoffBlock: null, initialOpening: null, initialGrouped: null };
const lending = {
  ...{ cutoffBlock: null, opening: null, grouped: null, place: null, whole: null, earlier: null },
  ...{ positionsFailed: false, sinceZero: null, lastLife: null, tooLong: false },
};

export const SAVED_PAGES = {
  "aave-v3": {
    pages: ["sample", "liquidated-last"],
    async served(name) {
      const { readAaveV3PageFixture } = await lib("aave-v3/position-page-fixture.ts");
      const { aaveFamilySeed, NO_PLACE } = await lib("aave-v3/family-place.ts");
      const at = `aave-v3-position-page/${name}`;
      const { wallet, market } = read(at);
      const r = await readAaveV3PageFixture(file(at), wallet, market);
      return {
        ...{ wallet: wallet.toLowerCase(), market, initialPosition: r.position },
        seed: aaveFamilySeed({ ...r, opening: null, ...NO_PLACE, positionsFailed: false }),
        ...{ fixtureChain: r.chain, fixtureFlows: r.flows ?? undefined, fixtureReads: r.reads ?? undefined },
      };
    },
  },
  "aave-v4": {
    pages: ["sample", "closed"],
    async served(name) {
      const { readAaveV4PageFixture } = await lib("aave-v4/position-page-fixture.ts");
      const at = `aave-v4-position-page/${name}`;
      const { wallet } = read(at);
      return { wallet, tail: await readAaveV4PageFixture(file(at), wallet, "Main") };
    },
  },
  alchemix: {
    pages: ["sample", "closed"],
    served(name) {
      const f = read(`alchemix-position-page/${name}`);
      const v3 = {
        ...{ lineKey: f.lineKey, tokenId: f.tokenId, position: f.position, events: f.timeline.events },
        ...{ totalEvents: null, lineScopedNote: null, lineEventWindow: f.timeline.lineEventWindow },
        ...{ initialLiveState: f.live, v2History: f.v2History, fixtureBound: f.bound },
      };
      return { v3 };
    },
  },
  "compound-v2": {
    pages: ["sample", "closed"],
    async served(name) {
      const { readCompoundV2PageFixture } = await lib("compound-v2/position-page-fixture.ts");
      const at = `compound-v2-position-page/${name}`;
      const { wallet } = read(at);
      const r = await readCompoundV2PageFixture(file(at), wallet);
      return {
        ...{ wallet, initialPosition: r.position, initialEvents: r.events, ...none, initialPlace: null },
        ...{ initialCutoffBlock: r.cutoffBlock, fixtureChain: r.chain, fixturePrices: r.prices, fixtureLife: r.life },
      };
    },
  },
  "compound-v3": {
    pages: ["sample", "closed"],
    async served(name) {
      const { readCompoundPageFixture } = await lib("compound/position-page-fixture.ts");
      const at = `compound-v3-position-page/${name}`;
      const { wallet, market } = read(at);
      const r = await readCompoundPageFixture(file(at), market, wallet);
      return {
        ...{ wallet, market, initialPosition: r.position, initialEvents: r.events, ...none },
        ...{ initialCutoffBlock: r.cutoffBlock, fixtureChain: r.chain, fixturePrices: r.prices },
      };
    },
  },
  dolomite: {
    pages: ["sample", "closed"],
    served(name) {
      const { owner, accountNumber, position, timeline, chain, prices } = read(`dolomite-position-page/${name}`);
      return {
        ...{ owner, accountNumber, initialPosition: position, initialEvents: timeline.events },
        ...{ initialCutoffBlock: null, initialOpening: null },
        ...{ fixtureChain: chain, fixturePrices: prices ?? { daily: {} } },
      };
    },
  },
  fluid: {
    pages: ["sample", "repaid", "past"],
    served: (name) => read(`fluid-position-page/${name}`),
  },
  frankencoin: {
    pages: ["sample", "closed"],
    served(name) {
      const { timeline, ...r } = read(`frankencoin-position-page/${name}`);
      return { ...r, events: timeline.events };
    },
  },
  fx: {
    pages: [0],
    served(i) {
      const f = JSON.parse(readFileSync(path.join(REPO, "scripts/verify/fixtures/fx-flows.json"), "utf8")).fixtures[i];
      return {
        ...{ slug: `${f.pool}-${f.id}`, resp: f.resp, reads: f.reads },
        terms: read("fx-position-page/open").reads.terms,
      };
    },
  },
  "lido-lend": {
    pages: ["sample", "closed"],
    served: (name) => read(`lido-lend-position-page/${name}`),
  },
  "liquity-fork": {
    pages: ["ebisu-sample", "ebisu-closed", "asymmetry-sample"],
    served(name) {
      const f = read(`liquity-fork-trove-page/${name}`);
      return {
        ...{ fork: name.split("-")[0], collateralType: f.collateralType, troveId: f.troveId },
        ...{ initialTrove: f.trove, initialEvents: f.events, initialChain: f.chain, ...none },
      };
    },
  },
  "liquity-v1": {
    pages: ["sample", "liquidated"],
    served: (name) => read(`liquity-v1-trove-page/${name}`),
  },
  "liquity-v1-pool": {
    pages: ["deposit-open", "deposit-closed", "stake-open", "stake-closed"],
    served: (name) => ({
      kind: name.split("-")[0],
      fixture: { ...read(`liquity-v1-pool-pages/${name}`), name },
    }),
  },
  "liquity-v2": {
    pages: ["sample", "liquidated"],
    async served(name) {
      const { readTroveFixture } = await lib("liquity/trove-page-fixture.ts");
      const at = `liquity-v2-trove-page/${name}`;
      const { collateralType, troveId } = read(at);
      return { collateralType, troveId, tail: await readTroveFixture(file(at), collateralType, troveId) };
    },
  },
  llamalend: {
    pages: ["sample", "closed"],
    async served(name) {
      const { readLlamalendPageFixture } = await lib("llamalend/position-page-fixture.ts");
      const at = `llamalend-position-page/${name}`;
      const { controller, user } = read(at);
      const r = await readLlamalendPageFixture(file(at), controller, user);
      return {
        ...{ controller, user, initialPosition: r.position, initialEvents: r.events },
        ...{ initialCutoffBlock: r.cutoffBlock, initialOpening: null, fixtureChain: r.chain, fixtureReads: r.reads },
      };
    },
  },
  makerdao: {
    pages: ["sample", "liquidated"],
    served(name) {
      const { timeline, ...r } = read(`makerdao-position-page/${name}`);
      return { ...r, events: timeline.events };
    },
  },
  maple: {
    pages: ["position"],
    async served(name) {
      const { readMapleFixture } = await lib("maple/position-page-fixture.ts");
      const at = `maple-position-page/${name}`;
      const { wallet } = read(at);
      const { tail, now } = await readMapleFixture(file(at), wallet);
      return {
        ...{ wallet, initialPosition: tail.position, initialPoolState: tail.poolState, initialEvents: tail.events },
        ...{ initialCutoffBlock: tail.cutoffBlock, initialOpening: tail.opening, initialGrouped: tail.grouped },
        readAt: now,
      };
    },
  },
  moonwell: {
    pages: ["sample", "closed"],
    async served(name) {
      const { readMoonwellPageFixture } = await lib("moonwell/position-page-fixture.ts");
      const at = `moonwell-position-page/${name}`;
      const { wallet } = read(at);
      return { wallet, tail: await readMoonwellPageFixture(file(at), wallet) };
    },
  },
  morpho: {
    pages: ["sample", "closed"],
    served(name) {
      const { positionId, position, timeline, chain, prices } = read(`morpho-position-page/${name}`);
      return {
        ...{ positionId, initialPosition: position, initialEvents: timeline.events, ...none },
        ...{ fixture: { chain, prices: prices ?? [] }, marketOracle: null },
      };
    },
  },
  pendle: {
    pages: ["sample", "closed"],
    served(name) {
      const { market, data } = read(`pendle-position-page/${name}`);
      return { market, data };
    },
  },
  pwn: {
    pages: ["position", "repaid"],
    served: (name) => (pwnTails ??= wordRows("pwn-export-tails.render.mjs", "--conditions=react-server"))[name],
  },
  "sky-savings": {
    pages: ["sample"],
    async served(name) {
      const { readSkyFixture } = await lib("sky-savings/position-page-fixture.ts");
      const at = `sky-savings-position-page/${name}`;
      return readSkyFixture(file(at), read(at).holder.toLowerCase());
    },
  },
  spark: {
    pages: ["sample", "liquidated-last"],
    served(name) {
      const { wallet, positions, timeline, chain, flows } = read(`spark-position-page/${name}`);
      const events = [...timeline.events].sort((a, b) => a.timestamp - b.timestamp);
      return {
        ...{ wallet, initialPosition: positions.data[0], seed: { events, ...lending } },
        ...{ fixtureChain: chain, fixtureFlows: flows },
      };
    },
  },
};
let pwnTails;
