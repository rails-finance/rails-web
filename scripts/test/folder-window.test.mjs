// A group of about 5,000 events opens with only the members near the window
// drawn, and a step, a jump and a link land on the right member, reading the
// ones not held first (components/shared/group-frame.tsx, group-list.ts,
// pane-select.tsx, pane-scroll.tsx). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("folder-window.dom.tsx"),
  stylesheet(["../components/**/*.tsx", "../app/**/*.tsx", "../lib/**/*.tsx"]),
]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";
const COUNT = 5050;
/** The most members drawn at once, whatever the group holds. */
const DRAWN = 80;

async function open({ paged = false, at, width = 1440, count = COUNT, sync = false } = {}) {
  const { ctx, page } = await openPage(browser, {
    html: shell(css),
    js,
    viewport: { width, height: width > 500 ? 900 : 640 },
  });
  if (sync)
    await page.evaluate(() => localStorage.setItem("timeline-display-v3", JSON.stringify({ syncTimeline: true })));
  await page.evaluate(
    ([n, p, k]) => window.t.mount(n, p, k == null ? "" : `?at=${encodeURIComponent(window.t.id(k))}`),
    [count, paged, at],
  );
  const read = () =>
    page.evaluate(() => {
      const card = document.querySelector("[data-pane-at]");
      const id = card?.closest("[data-event-id]")?.dataset.eventId;
      const box = card?.getBoundingClientRect();
      return {
        /** The chosen member's number in the group; "group" for its summary. */
        at: id?.startsWith("transfer_out") ? parseInt(id.split(":")[2], 16) : id ? "row" : card ? "group" : null,
        seen: box != null && box.top >= 0 && box.bottom <= window.innerHeight,
        drawn: document.querySelectorAll("[data-group-members] > [data-event-id]").length,
        elements: document.querySelectorAll("*").length,
        hidden: document.querySelectorAll("[data-group-collected] [data-event-id]").length,
        waits: document.querySelectorAll("[data-sheet-skeleton]").length,
        asked: window.t.asked.length,
        part: document.querySelector('[data-group-page="failed"]') != null,
        day: window.t.pane().glide().day,
      };
    });
  /** Reads until the page answers what is wanted of it, or 10 s are up. */
  const until = async (is) => {
    let got = await read();
    for (let i = 0; i < 100 && !is(got); i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    return got;
  };
  await until((r) => r.asked >= 0);
  return {
    ctx,
    page,
    read,
    until,
    step: (dir) => page.evaluate((d) => window.t.pane().step(d), dir),
    seek: (k) => page.evaluate((n) => window.t.pane().seek(window.t.day(n), "scroll"), k),
    fail: () => page.evaluate(() => void (window.t.fail = true)),
    /** Presses the group's pill and waits for its members. */
    show: async () => {
      await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
      return until((r) => r.drawn > 0);
    },
    /** Chooses the row under the group. */
    under: () =>
      page.evaluate(() => {
        const group = document.querySelector("[data-flow-folder]");
        const next = [...document.querySelectorAll("[data-pane-card]")].find(
          (c) => !group.contains(c) && group.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        window.t.pane().seekCard(next.dataset.paneCard);
      }),
  };
}
/** The newest member of a member's day. */
const newestOf = (page, k) =>
  page.evaluate(
    ([k, n]) => {
      let i = k;
      while (i < n && window.t.day(i + 1) === window.t.day(k)) i++;
      return i;
    },
    [k, COUNT],
  );

for (const width of [1440, 320])
  for (const paged of [false, true])
    test(
      `an open group of 5,050 draws the members near the window, at ${width}${paged ? ", read in pages" : ""}`,
      { skip },
      async () => {
        const { ctx, page, show, until, read } = await open({ width, paged });
        const before = await read();
        const first = await show();
        assert.ok(first.drawn <= DRAWN, `${first.drawn} drawn`);
        assert.ok(first.elements - before.elements < 5000, `${first.elements} elements`);
        assert.equal(first.hidden, 0);
        // Far down the list: the members there are drawn, and the first ones gone.
        const foot = await page.evaluate(() => {
          const r = document.querySelector("[data-group-members]").getBoundingClientRect();
          window.scrollTo(0, window.scrollY + r.top + r.height / 2);
          return r.height;
        });
        assert.ok(foot > 20_000);
        const inView = () =>
          page.evaluate(
            () =>
              [...document.querySelectorAll("[data-group-members] > [data-event-id]")].filter((e) => {
                const r = e.getBoundingClientRect();
                return r.bottom > 0 && r.top < window.innerHeight;
              }).length,
          );
        for (let i = 0; i < 50 && (await inView()) < 5; i++) await page.waitForTimeout(100);
        assert.ok((await inView()) >= 5);
        assert.ok((await until((r) => r.drawn <= DRAWN)).drawn <= DRAWN);
        await ctx.close();
      },
    );

test("a group of 5,050 states its balances and sums, and mounts no member for them", { skip }, async () => {
  for (const paged of [false, true]) {
    const { ctx, page, step, until } = await open({ paged });
    await step(-1);
    const got = await until((r) => r.at === "group");
    assert.deepEqual([got.hidden, got.asked], [0, 0]);
    await page.waitForSelector("[data-group-ends]", { state: "attached" });
    const words = await page.evaluate(() => document.querySelector("[data-group-ends]").textContent);
    assert.match(words, /Before the first event\s*25.*Sums over 5,050 events.*After the last event\s*12\.5/s);
    assert.equal((await until((r) => r.waits === 0)).waits, 0);
    await ctx.close();
  }
});

test("a group of 300 still reads its members' sheets", { skip }, async () => {
  const { ctx, page, step, until } = await open({ count: 300 });
  await step(-1);
  await until((r) => r.at === "group" && r.asked === 1 && r.waits === 0);
  assert.equal(await page.evaluate(() => document.querySelector("[data-group-ends]")), null);
  await ctx.close();
});

for (const sync of [false, true])
  test(
    `a link lands on its member and steps go on from it${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      for (const paged of sync ? [true] : [false, true]) {
        const { ctx, step, until } = await open({ paged, at: 1000, sync });
        assert.equal((await until((r) => r.at === 1000 && r.seen)).at, 1000);
        for (const [dir, k] of [
          [-1, 999],
          [1, 1000],
          [1, 1001],
        ]) {
          await step(dir);
          const got = await until((r) => r.at === k && r.seen);
          assert.deepEqual([got.at, got.seen], [k, true]);
        }
        await ctx.close();
      }
    },
  );

test("a jump to a day draws or reads the group down to it", { skip }, async () => {
  for (const paged of [false, true]) {
    const { ctx, page, seek, show, until } = await open({ paged });
    await show();
    const k = await newestOf(page, 3000);
    await seek(3000);
    const got = await until((r) => r.at === k && r.seen);
    assert.deepEqual([got.at, got.seen], [k, true]);
    // 500 to a page: the day is in the fifth.
    assert.equal(got.asked, paged ? 5 : 1);
    assert.ok(got.drawn <= DRAWN);
    await ctx.close();
  }
});

test("a jump to a day inside a closed group chooses the group", { skip }, async () => {
  const { ctx, page, seek, until } = await open();
  await seek(3000);
  const day = await page.evaluate(() => window.t.day(3000));
  const got = await until((r) => r.at === "group" && r.day === day);
  assert.deepEqual([got.at, got.day, got.asked], ["group", day, 0]);
  await ctx.close();
});

test("a step up into an open group reads its last members first", { skip }, async () => {
  for (const paged of [false, true]) {
    const { ctx, show, step, under, until } = await open({ paged });
    await show();
    await under();
    await until((r) => r.at === "row");
    await step(1);
    const got = await until((r) => r.at === 1);
    assert.deepEqual([got.at, got.asked], [1, paged ? 11 : 1]);
    await ctx.close();
  }
});

for (const sync of [false, true])
  test(
    `a page that does not load stops the step and says so, and the next press reads it${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { ctx, fail, show, step, under, until } = await open({ paged: true, count: 900, sync });
      await show();
      await under();
      await until((r) => r.at === "row");
      await fail();
      await step(1);
      const got = await until((r) => r.part);
      assert.deepEqual([got.at, got.part], ["row", true]);
      await step(1);
      assert.equal((await until((r) => r.at === 1)).at, 1);
      await ctx.close();
    },
  );

test("a group whose first read failed is shown once, then stepped past", { skip }, async () => {
  const { ctx, page, fail, read, step, until } = await open({ paged: true });
  await fail();
  await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
  await until((r) => r.part);
  await step(-1);
  await until((r) => r.at === "group");
  await step(-1);
  await page.waitForTimeout(400);
  assert.equal((await read()).at, "group");
  await step(-1);
  assert.equal((await until((r) => r.at === "row")).at, "row");
  await ctx.close();
});
