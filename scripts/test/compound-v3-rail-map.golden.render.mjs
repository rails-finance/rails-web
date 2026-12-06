// Run by scripts/test/compound-v3-rail-map.golden.test.mjs through tsx: the
// Compound V3 Ethereum map's reads, page states, models, views and server
// renders over its fixtures (scripts/fixtures/compound-v3-rail-map/), printed
// as each one's SHA-256 over its JSON. The reads: each fixture's, the
// unserved one and the error. The models: each fixture's on the whole map and
// on every row's transaction. The views: the overview, shut and open, and
// every market's map, on the whole map and on each row's transaction. The
// renders: the page over each fixture, the overview and every market's map.
// Recorded from 07dae66e3, before the family took a deployment setting for
// Base (ui-jobs 963).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { CompoundV3RailPageTree } from "./compound-v3-rail-map.tree.tsx";
import { railViewStateOf } from "../../lib/shared/rail-map/build.ts";
import { compoundRailFamily } from "../../lib/compound-v3/rail-map-family.ts";
import { COMPOUND_V3_RAIL_UNSERVED, compoundV3FixtureRead } from "../../lib/compound-v3/rail-map-fixture.ts";
import { compoundV3MapState } from "../../lib/compound-v3/rail-map-page.ts";

const NAMES = ["borrower", "supplier", "funded", "transfers", "crossing", "too-heavy", "bad-debt"];
const fx = (n) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-rail-map/${n}.json`, import.meta.url), "utf8"));
const ADDRESS = "0x963000000000000000000000000000000000c307";

const reads = {};
const states = {};
const models = {};
const views = {};
const renders = {};
for (const n of NAMES) {
  const json = fx(n);
  const address = json.address ?? ADDRESS;
  const read = compoundV3FixtureRead(json);
  reads[n] = read;
  const txs = [null, ...(json.rows ?? []).map((r) => r.tx_hash)];
  for (const [i, tx] of txs.entries()) {
    const at = `${n}:${i === 0 ? "all" : `row${i - 1}`}`;
    const state = compoundV3MapState(address, read, tx);
    states[at] = state;
    if (state.kind !== "ok") continue;
    models[at] = state.model;
    const f = compoundRailFamily(state.groups);
    for (const [o, open] of [
      ["shut", false],
      ["open", true],
    ]) {
      const st = railViewStateOf(state.model, f.groups, f.groupRoutes, open);
      views[`${at}:${o}:overview`] = f.view(null, st);
      for (const g of f.groups) views[`${at}:${o}:${g.key}`] = f.view(g.key, st);
    }
  }
  const render = (market) =>
    renderToString(h(CompoundV3RailPageTree, { address, read, market, fixture: n === "borrower" }));
  renders[`${n}:overview`] = render(undefined);
  const s = compoundV3MapState(address, read, null);
  if (s.kind === "ok") for (const g of s.groups) renders[`${n}:${g.key}`] = render(g.key);
}
reads.unserved = COMPOUND_V3_RAIL_UNSERVED;
reads.error = compoundV3FixtureRead(fx("error"));
states.unserved = compoundV3MapState(ADDRESS, COMPOUND_V3_RAIL_UNSERVED, null);
states.error = compoundV3MapState(ADDRESS, null, null);
renders.unserved = renderToString(h(CompoundV3RailPageTree, { address: ADDRESS, read: COMPOUND_V3_RAIL_UNSERVED }));
renders.error = renderToString(h(CompoundV3RailPageTree, { address: ADDRESS, read: null }));

const sha = (o) =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, createHash("sha256").update(JSON.stringify(v)).digest("hex")]),
  );
process.stdout.write(
  JSON.stringify({
    reads: sha(reads),
    states: sha(states),
    models: sha(models),
    views: sha(views),
    renders: sha(renders),
  }),
);
