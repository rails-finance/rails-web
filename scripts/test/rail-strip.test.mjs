// The position map strip's crop (ui-jobs 987, lib/shared/rail-map/strip.ts)
// on the Liquity V2 one map's fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const Q = await import("../../lib/liquity-v2/rail-map.ts");
const O = await import("../../lib/liquity-v2/rail-one-map.ts");

const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}` };
const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-rail-map/${name}.json`, import.meta.url), "utf8"));
const cfg = Q.LIQUITY_V2_RAIL_CONFIG;
const oneJson = read("one-map");
const oneModel = Q.buildLiquityRailModel(Q.liquityRailAnswer(oneJson), CTX);
const oneState = O.liquityOneMapState(cfg, oneModel, oneJson._unserved_parties);
const one = O.liquityOneMapView(cfg, oneState);

const S = await import("../../lib/shared/rail-map/strip.ts");

test("strip: the Trove's branch band fills the wide strip, centred; the phone centres the Troves station", () => {
  const { shown, more } = S.railStripBands(one, ["weth"]);
  assert.deepEqual([shown.map((b) => b.key), more], [["weth"], 0]);
  const wide = S.railStripWide(one, shown);
  const b = shown[0].box;
  assert.equal(wide.z, Math.min(S.RAIL_STRIP.wide.zMax, (S.RAIL_STRIP.wide.h - 2 * S.RAIL_STRIP.wide.pad) / b.h));
  assert.equal(wide.at[1], b.y + b.h / 2);
  const phone = S.railStripPhone(one, "station:troves:weth", shown);
  assert.deepEqual(phone.at, one.stations.find((s) => s.select === "station:troves:weth").at);
  // The drawing's box spans the map either side of the point.
  const p = S.railStripPlace(one.size, phone, S.RAIL_STRIP.phone.h);
  assert.ok(p.x >= 0 && p.x + one.size.w * phone.z <= p.w);
  assert.equal(p.x + phone.at[0] * phone.z, p.w / 2);
});

test("strip: a pooled account shows its first band and counts the rest", () => {
  const { shown, more } = S.railStripBands(one, ["reth", "weth", "wsteth"], 1);
  assert.deepEqual([shown.map((b) => b.key), more], [["weth"], 2]);
});

test("strip: the still draws no counts and no numbers on its settings", () => {
  const v = S.railStripView(one);
  assert.equal(v.counts.length, 0);
  assert.ok(v.rates.every((r) => r.own === 0 && r.delegates.every((d) => d.n == null || d.n === 0)));
  assert.ok(v.parties.every((p) => p.n == null));
  assert.ok(one.counts.length > 0);
});

test("strip: a group's parts are its used lines, stations and settings", () => {
  const parts = S.railStripGroupParts(one, ["weth"]);
  assert.ok(
    parts.includes("route:borrow:weth") && parts.includes("station:troves:weth") && parts.includes("mark:rate:weth"),
  );
  assert.ok(!parts.includes("route:earn:weth"));
  assert.ok(!parts.some((p) => p.endsWith(":wsteth")));
});
