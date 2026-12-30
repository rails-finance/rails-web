// Leaving a page drops its grouped reads: the request under way ends, the
// groups behind it send nothing, and the next page's first group goes out at
// once (lib/shared/level-reads.ts, hooks/useLeaveSignal.ts). The parts run in
// Chromium with no network; without it they are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { cutGroups, noneUnread, readGroups } = await import("../../lib/shared/level-reads.ts");
const { loadFrankencoinEventReads, prefetchFrankencoinEventReads } = await import(
  "../../lib/frankencoin/use-event-read.ts"
);

const browser = await launch();
const js = browser ? await bundle("leave-reads.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

for (const family of ["liquity-v1", "frankencoin", "llamalend"])
  for (const move of ["show", "hand"])
    test(
      `${family}: ${move === "show" ? "the next page" : "another account on the page"} asks at once`,
      opts,
      async () => {
        const { page } = await openPage(browser, { html: shell(""), js });
        const t = (f, ...a) => page.evaluate(([f, a]) => window.t[f](...a), [f, a]);
        const sent = (n) => page.waitForFunction((n) => window.t.urls().length === n, n, { timeout: 5_000 });
        await t(move, family, "a");
        await sent(1);
        await t(move, family, "b");
        // Nothing has been answered: the old page held the queue.
        await sent(2);
        const urls = await t("urls");
        assert.match(urls[0], /a{40}/);
        assert.match(urls[1], /b{40}/);
        assert.equal(await t("ended"), 1);
        await t("leave");
        await page.waitForTimeout(100);
        assert.equal(await t("ended"), 2);
        assert.equal((await t("urls")).length, 2);
        await page.close();
      },
    );

test("one queue serves every family: from Liquity V1 to LlamaLend, the next page asks at once", opts, async () => {
  const { page } = await openPage(browser, { html: shell(""), js });
  const t = (f, ...a) => page.evaluate(([f, a]) => window.t[f](...a), [f, a]);
  const sent = (n) => page.waitForFunction((n) => window.t.urls().length === n, n, { timeout: 5_000 });
  await t("show", "liquity-v1", "a");
  await sent(1);
  await t("show", "llamalend", "b");
  await sent(2);
  const urls = await t("urls");
  assert.match(urls[0], /liquity-v1.*a{40}/);
  assert.match(urls[1], /llamalend.*b{40}/);
  assert.equal(await t("ended"), 1);
  await page.close();
});

test("new rows on the same reads keep the signal; a new name ends it", opts, async () => {
  const { page } = await openPage(browser, { html: shell(""), js });
  const t = async (f, ...a) => {
    const got = await page.evaluate(([f, a]) => window.t[f](...a), [f, a]);
    await page.waitForTimeout(10);
    return got;
  };
  await t("signal", "a");
  await t("signal", "a");
  assert.deepEqual(await t("signals"), { made: 1, ended: 0 });
  await t("signal", "b");
  assert.deepEqual(await t("signals"), { made: 2, ended: 1 });
  await t("leave");
  assert.deepEqual(await t("signals"), { made: 2, ended: 2 });
});

/** A fetch that answers nothing, until its request is ended. */
function silent(t) {
  const asked = [];
  t.mock.method(globalThis, "fetch", (url, init) => {
    asked.push(String(url));
    return new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new Error("aborted"))));
  });
  return asked;
}

test("a stopped read sends none of the groups behind the one under way, nor a second round", async (t) => {
  const asked = silent(t);
  const picks = Array.from({ length: 36 }, (_, i) => ({ blockNumber: i }));
  const f = {
    url: (ps) => ps.map((p) => p.blockNumber).join(","),
    name: (p) => String(p.blockNumber),
    held: () => null,
    keep: (_, b) => b,
  };
  const stop = new AbortController();
  // `live` never says so: the signal is enough.
  const got = readGroups(
    cutGroups(picks),
    f,
    () => true,
    () => {},
    noneUnread(),
    stop.signal,
  );
  await new Promise((go) => setTimeout(go, 5));
  assert.equal(asked.length, 1);
  stop.abort();
  assert.equal((await got).size, 0);
  assert.equal(asked.length, 1);
});

test("Frankencoin's reads ahead of its cards give way too", async (t) => {
  const asked = silent(t);
  const position = `0x${"d".repeat(40)}`;
  const rows = Array.from({ length: 24 }, (_, i) => {
    const txHash = `0x${String(i + 1).padStart(64, "0")}`;
    return {
      id: `mint:${txHash}:${i}`,
      txHash,
      blockNumber: 100 + i,
      context: { protocol: "frankencoin", data: { eventType: "mint", position, minted: "2", mintedBefore: "1" } },
    };
  });
  const stop = new AbortController();
  prefetchFrankencoinEventReads(rows, stop.signal);
  const next = new AbortController();
  const later = loadFrankencoinEventReads(rows.slice(0, 1), undefined, next.signal);
  await new Promise((go) => setTimeout(go, 5));
  assert.equal(asked.length, 1);
  stop.abort();
  await new Promise((go) => setTimeout(go, 5));
  assert.deepEqual(
    asked.map((u) => new URL(u, "http://x").searchParams.get("blocks").split(",").length),
    [12, 1],
  );
  next.abort();
  assert.equal((await later).get(rows[0].id), null);
});
