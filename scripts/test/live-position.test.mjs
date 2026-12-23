// A position page's live chain read (hooks/useLivePosition.ts) and the state
// of its liquidation-price button (hooks/usePriceLevels.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { levelsRead } from "../../lib/shared/health-read-gate.ts";

const browser = await launch();
const js = browser ? await bundle("live-position.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function open(first) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const t = async (fn, ...args) => {
    await page.evaluate(([f, a]) => void window.t[f](...a), [fn, args]);
    await page.waitForTimeout(30);
    return page.evaluate(() => window.t.state());
  };
  return { ctx, t, first: await t("mount", first) };
}

test("the wait ends on an answer, on a stale one and on a throw", opts, async () => {
  for (const [answer, shown] of [
    [{ hf: 2 }, "2 settled"],
    [{ hf: 2, chainStale: true }, "- settled"],
    ["throws", "- settled"],
  ]) {
    const p = await open({ position: "a" });
    assert.equal(p.first.shown, "- waiting");
    assert.equal((await p.t("answer", "a", answer)).shown, shown);
    await p.ctx.close();
  }
});

test("a fixture stands in for the read, and a position with no name makes none", opts, async () => {
  const cases = [
    [{ position: "a", fixture: { hf: 3 } }, "3 settled"],
    [{ position: "a", fixture: null }, "- settled"],
    [{ position: null }, "- waiting"],
  ];
  for (const [asked, shown] of cases) {
    const p = await open(asked);
    assert.deepEqual([p.first.shown, p.first.reads], [shown, []]);
    await p.ctx.close();
  }
});

test("another position clears the last one's figures and drops its late answer", opts, async () => {
  const p = await open({ position: "a" });
  await p.t("answer", "a", { hf: 2 });
  assert.equal((await p.t("move", { position: "b" })).shown, "- waiting");
  await p.t("move", { position: "c" });
  assert.equal((await p.t("answer", "b", { hf: 9 })).shown, "- waiting");
  assert.equal((await p.t("answer", "c", { hf: 4 })).shown, "4 settled");
  await p.ctx.close();
});

test("the button is settled once asked and read", opts, async () => {
  const p = await open({ position: "a" });
  assert.equal((await p.t("answer", "a", { hf: 2 })).levels, "false false Bands");
  assert.equal((await p.t("ask")).levels, "true true Bands");
  await p.ctx.close();
});

test("the reads are in on a view, on none given, and where the page makes none", () => {
  assert.equal(levelsRead({ timeline: null }), false);
  assert.equal(levelsRead({ timeline: { health: {} } }), true);
  assert.equal(levelsRead({ timeline: { noLevels: true } }), true);
  assert.equal(levelsRead({ noReader: true, timeline: null }), true);
  assert.equal(levelsRead({ read: "reading", noReader: true, timeline: { health: {} } }), false);
});
