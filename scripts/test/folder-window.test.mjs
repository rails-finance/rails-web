// A group of about 5,000 events opens with only the members near the window
// drawn, and a step, a jump and a link land on the right member, reading the
// ones not held first (components/shared/group-frame.tsx, group-list.ts,
// pane-select.tsx, pane-scroll.tsx). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { drawAllMembers, openGroup, restMembers } from "../verify/lib/group-rows.mjs";
import { drawnRows, exhaustPaging } from "../lib/timeline-draw.mjs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("folder-window.dom.tsx"),
  stylesheet(["../components/**/*.tsx", "../app/**/*.tsx", "../lib/**/*.tsx"]),
]);
const safari = await launch("webkit");
after(() => Promise.all([browser?.close(), safari?.close()]));
const skip = browser ? false : "no Chromium to launch";
const COUNT = 5050;
/** The most members drawn at once, whatever the group holds. */
const DRAWN = 80;

/** The newest row, a closed group, taller than an event. */
const TALL = "[data-flow-folder] { padding-bottom: 36px }";
/** Members of three heights, so the height a stand-in guesses is wrong. */
const UNEVEN = `[data-group-members] > [data-event-id*="5:"] { padding-bottom: 70px }
[data-group-members] > [data-event-id*="8:"] { padding-bottom: 31px }`;

async function open({
  paged = false,
  at,
  width = 1440,
  count = COUNT,
  sync = false,
  foot = false,
  loose = false,
  uneven = false,
  /** The list draws no rows ahead of the reader (`useRowsAhead`), which it does on an idle page. */
  busy = false,
  odd = false,
  /** How often the sample's events stand again on each side of the group. */
  mixed = 0,
  /** The browser it opens in. */
  engine = browser,
} = {}) {
  const { ctx, page } = await openPage(engine, {
    html: shell(css + (uneven ? UNEVEN : mixed ? TALL : "")),
    js,
    viewport: { width, height: width > 500 ? 900 : 640 },
  });
  if (sync)
    await page.evaluate(() => localStorage.setItem("timeline-display-v3", JSON.stringify({ syncTimeline: true })));
  if (busy) await page.evaluate(() => (window.requestIdleCallback = () => 0));
  await page.evaluate(
    ([n, p, k, ...more]) => window.t.mount(n, p, k == null ? "" : `?at=${encodeURIComponent(window.t.id(k))}`, ...more),
    [count, paged, at, foot, loose, odd, mixed],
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
        part: window.t.part() != null,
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
    hang: (on) => page.evaluate((h) => void (window.t.hang = h), on),
    release: () => page.evaluate(() => window.t.release()),
    sync: (on) => page.evaluate((s) => window.t.sync(s), on),
    /** Makes the 15 s a step waits for members last `ms`, and the 60 s a read
     *  has last `most`. */
    hurry: (ms, most = 60_000) =>
      page.evaluate(
        ([ms, most]) => {
          const { setTimeout: set } = window;
          window.setTimeout = (f, t, ...a) => set(f, t === 15_000 ? ms : t === 60_000 ? most : t, ...a);
        },
        [ms, most],
      ),
    /** Display's "Group like events". */
    group: (on) => page.evaluate((g) => window.t.group(g), on),
    /** Turns the grouping off and waits for the group's events. */
    show: async () => {
      await page.evaluate(() => window.t.group(false));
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

const waitSaid = (page) => page.evaluate(() => window.t.part().textContent);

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
    // The pane opens on Chart, and draws the figures once Figures is in view.
    await page.locator('[data-pane-head] [data-card-tab="figures"]').click();
    await page.waitForSelector("[data-group-ends]", { state: "attached" });
    const words = await page.evaluate(() => document.querySelector("[data-group-ends]").textContent);
    assert.match(words, /Before the first event\s*25.*Sums over 5,050 events.*After the last event\s*12\.5/s);
    assert.equal((await until((r) => r.waits === 0)).waits, 0);
    await ctx.close();
  }
});

test(
  "a group's first and last events go by their order on the chain, where they share a second",
  { skip },
  async () => {
    const { ctx, page } = await open({ count: 300 });
    const ends = (ns) => page.evaluate((ns) => window.t.ends(ns), ns);
    assert.deepEqual(
      [await ends([1, 2, 3]), await ends([3, 2, 1])],
      [
        [1, 3],
        [1, 3],
      ],
    );
    await ctx.close();
  },
);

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
        const { ctx, page, step, until } = await open({ paged, at: 1000, sync });
        assert.equal((await until((r) => r.at === 1000 && r.seen)).at, 1000);
        // The page lands once more as its cover goes; a reader steps after that.
        await page.waitForFunction(() => document.querySelector("[data-page-cover]") == null);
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
  for (const [paged, sync] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    const { ctx, show, step, under, until } = await open({ paged, sync });
    await show();
    await under();
    await until((r) => r.at === "row");
    await step(1);
    const got = await until((r) => r.at === 1);
    assert.deepEqual([got.at, got.asked], [1, paged ? 11 : 1]);
    assert.ok(got.drawn <= DRAWN, `${got.drawn} drawn`);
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

for (const [sync, width] of [
  [false, 1440],
  [false, 390],
  [true, 1440],
])
  test(
    `grouping switched off and on keeps the reader's place, at ${width}${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { ctx, page, group, read, step, until } = await open({ paged: true, count: 900, sync, width });
      await step(-1);
      await until((r) => r.at === "group" && r.seen);
      await page.waitForTimeout(600);
      const top = () =>
        page.evaluate(() => Math.round(document.querySelector("[data-pane-at]").getBoundingClientRect().top));
      const was = await top();
      // The group is one row, which nothing opens, and its name says its size.
      const row = await page.evaluate(() => {
        const card = document.querySelector('[data-group-frame="whole"] [data-pane-card]');
        return {
          name: [card, ...card.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" | "),
          pills: document.querySelectorAll("[data-group-pill]").length,
        };
      });
      assert.match(row.name, /900 .*#/);
      assert.equal(row.pills, 0);
      const { asked } = await read();
      await group(false);
      assert.equal((await until((r) => r.at === 900)).at, 900);
      await page.waitForTimeout(600);
      assert.ok(Math.abs((await top()) - was) <= 2, `off: ${was} then ${await top()}`);
      assert.ok((await read()).asked <= asked + 1);
      await group(true);
      assert.equal((await until((r) => r.at === "group")).at, "group");
      await page.waitForTimeout(600);
      assert.ok(Math.abs((await top()) - was) <= 2, `on: ${was} then ${await top()}`);
      await ctx.close();
    },
  );

for (const [name, engine] of [
  ["Chromium", browser],
  ["WebKit", safari],
])
  test(
    `a group out of the window has the height of its events, not of a group's row, in ${name}`,
    { skip: engine ? false : `no ${name} to launch` },
    async () => {
      const high = [];
      for (const count of [100, 200]) {
        const { ctx, page } = await open({ count, mixed: 6, engine });
        await page.waitForFunction(() => document.querySelector("[data-page-cover]") == null);
        await page.evaluate(() => window.t.group(false));
        await page.waitForTimeout(400);
        high.push(
          await page.evaluate(() => [document.documentElement.scrollHeight, window.t.asked.map((a) => a.folder)]),
        );
        await ctx.close();
      }
      assert.deepEqual(
        high.map(([, asked]) => asked.includes("f1")),
        [false, false],
        "the group was read",
      );
      // An event with one flow stands 64 high, and 8 from the next.
      assert.equal(high[1][0] - high[0][0], 100 * 72);
    },
  );

for (const [name, engine] of [
  ["Chromium", browser],
  ["WebKit", safari],
])
  for (const [count, at] of [[150], [600], [150, 75]])
    test(
      `scrolling up into a group of ${count} read before passes each of its events in turn${at ? ", with a link's event in it" : ""}, in ${name}`,
      { skip: engine ? false : `no ${name} to launch` },
      async () => {
        const { ctx, page, until } = await open({ count, at, mixed: 12, engine });
        await page.waitForFunction(() => document.querySelector("[data-page-cover]") == null);
        if (at) await until((r) => r.at === at && r.seen);
        else await page.evaluate(() => window.t.group(false));
        const members = () =>
          page.evaluate(() => document.querySelectorAll("[data-group-members] [data-event-id]").length);
        const to = async (y) => {
          await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y);
          await page.waitForTimeout(500);
        };
        // The events over the group, a row of 72 each.
        const top = 12 * 17 * 72;
        const under = top + count * 72 + 3000;
        for (const by of [90, 400]) {
          await to(top + 2000);
          await page.waitForFunction(
            () => document.querySelectorAll("[data-group-members] [data-event-id]").length > 9,
          );
          if (!at) {
            await to(under + 8000);
            assert.ok((await members()) < 9, `the group is still drawn: ${await members()}`);
          }
          await to(under);
          const got = await page.evaluate(
            async ([by, count]) => {
              const seen = new Set();
              const jumps = [];
              let was = null;
              for (let i = 0; i < (count * 72 + 5000) / by; i++) {
                window.scrollBy({ top: -by, behavior: "instant" });
                await new Promise((go) => requestAnimationFrame(() => setTimeout(go)));
                const is = new Map();
                for (const el of document.querySelectorAll("[data-event-id]")) {
                  const r = el.getBoundingClientRect();
                  if (r.height === 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
                  is.set(el.dataset.eventId, r.top);
                  if (/^transfer_out:[^:]+:0x0/.test(el.dataset.eventId))
                    seen.add(parseInt(el.dataset.eventId.split(":")[2], 16));
                }
                const both = [...is].find(([id]) => was?.has(id));
                if (was && !both) jumps.push("no row in common");
                if (both && Math.abs(both[1] - was.get(both[0]) - by) > 2) jumps.push(both[1] - was.get(both[0]));
                was = is;
              }
              return { missed: Array.from({ length: count }, (_, i) => i + 1).filter((k) => !seen.has(k)), jumps };
            },
            [by, count],
          );
          assert.deepEqual(got, { missed: [], jumps: [] }, `by ${by}`);
        }
        await ctx.close();
      },
    );

test("a group left before its turn is not read, and one read at a time", { skip }, async () => {
  const { ctx, page } = await open({ count: 300 });
  assert.deepEqual(await page.evaluate(() => window.t.turns()), { asked: ["a", "c", "b"], most: 1 });
  await ctx.close();
});

test("a slow read is said to be, and the next group's still waits for it to end", { skip }, async () => {
  const { ctx, page, hurry } = await open({ count: 300 });
  await hurry(500);
  assert.deepEqual(await page.evaluate(() => window.t.slowTurn()), {
    slow: { asked: ["a"], a: "slow", b: "queued" },
    begun: { asked: ["a", "b"], b: "queued" },
    then: "slow",
  });
  await ctx.close();
});

test("a step into a group whose first read failed asks for it again", { skip }, async () => {
  const { ctx, page, fail, step, until } = await open({ paged: true });
  await fail();
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.part);
  assert.equal(await page.evaluate(() => window.t.part().dataset.groupPage), "failed");
  assert.match(await page.evaluate(() => window.t.part().textContent), /Try again/);
  await step(-1);
  assert.equal((await until((r) => r.at === COUNT)).at, COUNT);
  await ctx.close();
});

for (const sync of [false, true])
  test(
    `a step's wait ends, and says the events did not load${sync ? ", with the timeline synced" : ""}`,
    { skip },
    async () => {
      const { ctx, page, hang, hurry, read, release, show, step, under, until } = await open({
        paged: true,
        count: 900,
        sync,
      });
      await show();
      await hurry(600);
      await hang(true);
      await under();
      await until((r) => r.at === "row");
      await step(1);
      const { asked } = await until((r) => r.part);
      // The next step waits for the same read.
      await step(1);
      await until((r) => !r.part);
      await until((r) => r.part);
      assert.equal((await read()).asked, asked);
      // Its answer draws the members with no press, and the reader stays.
      const chosen = () => page.evaluate(() => document.querySelector("[data-pane-at]").getBoundingClientRect().top);
      const was = await chosen();
      const { at } = await read();
      await release();
      await page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
      const now = await until((r) => r.at === at);
      assert.deepEqual([now.at, now.part, now.asked], [at, false, asked]);
      await page
        .waitForFunction(
          (y) => Math.abs(document.querySelector("[data-pane-at]").getBoundingClientRect().top - y) < 2,
          was,
          { timeout: 3000 },
        )
        .catch(async () => assert.fail(`moved from ${was} to ${await chosen()}`));
      await step(1);
      assert.equal((await until((r) => r.at === 1)).at, 1);
      await ctx.close();
    },
  );

for (const press of [true, false])
  test(
    `a first read that does not answer ends too, and its answer ${press ? "to Try again" : "alone"} draws it`,
    { skip },
    async () => {
      const { ctx, page, hang, hurry, release, step, until } = await open({ paged: true });
      await step(-1);
      await until((r) => r.at === "group");
      await hurry(600);
      await hang(true);
      await page.evaluate(() => window.t.group(false));
      await until((r) => r.asked === 1);
      await step(-1);
      await until((r) => r.part);
      if (press) {
        await page.evaluate(() => window.t.part(" button").click());
        assert.equal((await until((r) => !r.part)).part, false);
      }
      await release();
      const got = await until((r) => r.drawn > 0);
      assert.ok(got.drawn > 0);
      // The press asks in the place of the read still out.
      assert.equal(got.asked, press ? 2 : 1);
      await ctx.close();
    },
  );

for (const [what, drop] of [
  ["Sync timeline is switched", (o) => o.sync(true)],
  ["a filter changes", (o) => o.page.evaluate(() => window.t.filter("borrow"))],
])
  for (const how of ["step", "jump"])
    test(`a ${how} still waiting when ${what} is not taken`, { skip }, async () => {
      const o = await open({ paged: true, count: 900 });
      await o.show();
      if (how === "step") {
        await o.under();
        await o.until((r) => r.at === "row");
      }
      await o.hurry(1200);
      await o.hang(true);
      const { asked } = await o.read();
      if (how === "step") await o.step(1);
      else await o.seek(1);
      await o.until((r) => r.asked > asked);
      await drop(o);
      await o.page.waitForTimeout(300);
      const { at } = await o.read();
      await o.page.waitForTimeout(1500);
      const now = await o.read();
      // The wait would have ended by now, and the step been taken past it.
      assert.equal(now.at, at);
      assert.notEqual(now.at, 1);
      assert.notEqual(await o.page.evaluate(() => document.querySelector("[data-pane-list]") == null), true);
      await o.ctx.close();
    });

test("Sync timeline switched on and off keeps the reader at their member", { skip }, async () => {
  const count = 1200;
  const { ctx, page, read, seek, show, sync, until } = await open({ count });
  await show();
  await seek(300);
  const k = (await until((r) => typeof r.at === "number" && r.seen)).at;
  assert.ok(k > 200 && k < 700, `member ${k}`);
  await sync(true);
  assert.equal((await until((r) => r.at === k && r.seen)).at, k);
  await page.waitForTimeout(800);
  assert.equal((await read()).at, k);
  await sync(false);
  const back = await until((r) => r.at === k && r.seen && r.drawn <= DRAWN);
  assert.deepEqual([back.at, back.seen], [k, true]);
  await ctx.close();
});

test("a reader who scrolled into a group keeps their place as Sync timeline goes on", { skip }, async () => {
  const { ctx, page, show, sync, until } = await open({ count: 1200 });
  await show();
  await page.evaluate(() => {
    const r = document.querySelector("[data-group-members]").getBoundingClientRect();
    window.scrollTo(0, window.scrollY + r.top + r.height / 2);
  });
  await page.waitForTimeout(500);
  /** The members in the window under the strip, the first and the last. */
  const seen = () =>
    page.evaluate(() => {
      const top = document.querySelector("[data-pane-strip]").getBoundingClientRect().bottom;
      const ks = [...document.querySelectorAll("[data-group-members] > [data-event-id]")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.top >= top - 1 && r.top < window.innerHeight;
        })
        .map((e) => parseInt(e.dataset.eventId.split(":")[2], 16));
      return [ks[0], ks.at(-1)];
    });
  const [was] = await seen();
  await sync(true);
  const got = await until((r) => typeof r.at === "number" && r.seen);
  assert.ok(Math.abs(got.at - was) <= 2, `${was} then ${got.at}`);
  await ctx.close();
});

test(
  "with the timeline synced, a step lands on its row where its scrolls break off and the rows come late",
  { skip },
  async () => {
    const { ctx, page, show, step, under } = await open({ paged: true, count: 900, sync: true, uneven: true });
    // Each frame's work waits, and the first smooth scrolls stop half way.
    await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => window.setTimeout(() => frame(f), 80);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
      const to = window.scrollTo.bind(window);
      let cut = 3;
      window.scrollTo = (o) =>
        o.behavior === "smooth" && cut-- > 0 ? to({ top: (window.scrollY + o.top) / 2, behavior: "instant" }) : to(o);
    });
    await show();
    // Every row chosen on the way, and the most members drawn.
    await page.evaluate(() => {
      window.seen = { rows: [], drawn: 0 };
      new MutationObserver(() => {
        const id = document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.dataset.eventId;
        const n = document.querySelectorAll("[data-group-members] > [data-event-id]").length;
        window.seen.drawn = Math.max(window.seen.drawn, n);
        const row = id?.startsWith("transfer_out") ? parseInt(id.split(":")[2], 16) : id ? "row" : null;
        if (row != null && window.seen.rows.at(-1) !== row) window.seen.rows.push(row);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-pane-at"],
      });
    });
    await under();
    await page.waitForTimeout(1500);
    await step(1);
    await page.waitForFunction(() => window.seen.rows.at(-1) === 1, null, { timeout: 9000 });
    await page.waitForTimeout(1500);
    const { rows, drawn, off } = await page.evaluate(() => {
      const at = document.querySelector("[data-pane-at]").getBoundingClientRect().top;
      const strip = document.querySelector("[data-pane-strip]").getBoundingClientRect().bottom;
      const line = parseFloat(getComputedStyle(document.querySelector("[data-pane-list]"), "::before").height) || 0;
      return { ...window.seen, off: at - strip - line };
    });
    assert.deepEqual(rows, ["row", 1]);
    assert.ok(Math.abs(off) <= 2, `${off} px from the line`);
    assert.ok(drawn <= DRAWN, `${drawn} drawn`);
    await ctx.close();
  },
);

/** A step from the row under the group (`day`: a jump to that member's day)
 *  waits for members, and the reader scrolls by `by` meanwhile. `still`: the reader's system asks
 *  for less motion, so the browser's snapping does not hold the row. */
async function scrolledOn({ still = false, soon = false, sync = true, uneven = true, by = 40, day } = {}) {
  const o = await open({ paged: true, count: 900, sync, uneven });
  const { page, hang, show, step, under, until } = o;
  if (still) await page.emulateMedia({ reducedMotion: "reduce" });
  await show();
  await under();
  await until((r) => r.at === "row");
  // A wheel soon after a scroll the page made does not turn the snapping on.
  if (!soon) await page.waitForTimeout(500);
  await hang(true);
  const { asked } = await o.read();
  if (day) await o.seek(day);
  else await step(1);
  await until((r) => r.asked > asked);
  await page.mouse.move(300, 600);
  await page.mouse.wheel(0, by);
  await page.waitForTimeout(800);
  const row = () =>
    page.evaluate(() => {
      const group = document.querySelector("[data-flow-folder]");
      const c = [...document.querySelectorAll("[data-pane-card]")].find(
        (c) => !group.contains(c) && group.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
      return Math.round(c.getBoundingClientRect().top);
    });
  return { ...o, row };
}

for (const [how, was] of [
  ["", {}],
  [" once the reader scrolls soon after a step", { soon: true }],
  [" with nothing snapping", { still: true }],
])
  test(`with the timeline synced, a reader's row stays where members come in above it${how}`, { skip }, async () => {
    const { ctx, page, release, row } = await scrolledOn(was);
    const at = await row();
    await release();
    await page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
    await page.waitForTimeout(800);
    const now = await row();
    assert.ok(Math.abs(now - at) <= 2, `${at} then ${now}`);
    // Up through the group, no row moves but by the wheel.
    const moved = [];
    for (let i = 0; i < 12; i++) {
      const mark = await page.evaluate(() => {
        const el = [...document.querySelectorAll("[data-group-members] > [data-event-id]")].find(
          (e) => e.getBoundingClientRect().top > 420 && e.getBoundingClientRect().top < window.innerHeight,
        );
        return el && [el.dataset.eventId, el.getBoundingClientRect().top + window.scrollY, window.scrollY];
      });
      await page.mouse.wheel(0, -200);
      await page.waitForTimeout(350);
      if (!mark) continue;
      const by = await page.evaluate(
        (id) => document.querySelector(`[data-event-id="${id}"]`)?.getBoundingClientRect().top,
        mark[0],
      );
      if (by != null) moved.push(Math.round(by - (mark[1] - mark[2])));
    }
    assert.ok(moved.length >= 8, `${moved.length} read`);
    assert.ok(
      moved.every((m) => m > 100 && m < 300),
      moved.join(" "),
    );
    await ctx.close();
  });

for (const [how, was, event] of [
  ["a step", { by: 40 }, 1],
  ["a step whose first row has left the window", { by: 700 }, 1],
  ["a jump", { by: 40, day: 100 }, 100],
])
  test(`${how} that waited for members does not move a reader who scrolled`, { skip }, async () => {
    const { ctx, page, release } = await scrolledOn({ sync: false, uneven: false, ...was });
    // The chosen row where it is in the window, else the first there under the strip.
    const mark = await page.evaluate(() => {
      const seen = (c) => c && c.getBoundingClientRect().top > 60 && c.getBoundingClientRect().top < innerHeight;
      const at = document.querySelector("[data-pane-at]");
      const c = seen(at) ? at : [...document.querySelectorAll("[data-pane-card]")].find(seen);
      return [c.dataset.paneCard, c.getBoundingClientRect().top];
    });
    await release();
    await page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
    await page.waitForTimeout(800);
    const now = await page.evaluate(
      (id) => document.querySelector(`[data-pane-card="${CSS.escape(id)}"]`)?.getBoundingClientRect().top,
      mark[0],
    );
    assert.ok(Math.abs(now - mark[1]) <= 2, `${mark[1]} then ${now}`);
    // The pane shows the event asked for.
    const at = await page.evaluate(() => window.t.pane().get().events);
    const [want, days] = await page.evaluate(
      ([k, ids]) => [
        window.t.day(k),
        ids.filter((id) => id.startsWith("transfer_out")).map((id) => window.t.day(parseInt(id.split(":")[2], 16))),
      ],
      [event, at],
    );
    assert.deepEqual(days, [want]);
    await ctx.close();
  });

test("a filter taken off brings the chosen day's row into view after the reader scrolled", { skip }, async () => {
  const { ctx, page, until } = await open({ count: 900 });
  const filter = () => page.evaluate(() => window.t.filter("withdraw"));
  // The one event of its day, hidden, then its day chosen.
  const day = await page.evaluate(() => window.t.dayOf("withdraw"));
  await filter();
  await page.waitForTimeout(400);
  await page.evaluate((d) => window.t.pane().seek(d, "scroll"), day);
  await page.waitForTimeout(800);
  await page.mouse.move(300, 600);
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(500);
  await filter();
  const got = await until((r) => r.at === "row" && r.seen);
  assert.ok(got.seen);
  assert.match(
    await page.evaluate(() => document.querySelector("[data-pane-at]").closest("[data-event-id]").dataset.eventId),
    /^withdraw/,
  );
  await ctx.close();
});

test("events read as the reader comes to them leave the rows on screen where they stood", { skip }, async () => {
  const { ctx, page, show, hang, release, read, until } = await open({ paged: true, count: 900 });
  await show();
  const top = () =>
    page.evaluate(() => {
      const last = document.querySelector(`[data-event-id="${window.t.id(401)}"]`);
      return last && Math.round(last.getBoundingClientRect().top);
    });
  await hang(true);
  const { asked } = await read();
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      const part = document.querySelector('[data-group-page-side="older"]');
      window.scrollBy({ top: part.getBoundingClientRect().top - 400, behavior: "instant" });
    });
    await page.waitForTimeout(200);
  }
  await until((r) => r.asked > asked);
  const was = await top();
  assert.ok(was > 200 && was < 400, `the last member held at ${was}`);
  await release();
  await page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
  await page.waitForTimeout(400);
  assert.ok(Math.abs((await top()) - was) <= 2, `${was} then ${await top()}`);
  assert.equal((await read()).asked, asked + 1);
  await ctx.close();
});

for (const [name, engine] of [
  ["Chromium", browser],
  ["WebKit", safari],
])
  test(
    `a reader who scrolls as a group's events come in is not taken back, in ${name}`,
    { skip: engine ? false : `no ${name} to launch` },
    async () => {
      const { ctx, page, show, hang, release, read, until } = await open({ paged: true, count: 900, engine });
      await show();
      await hang(true);
      const { asked } = await read();
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => {
          const part = document.querySelector('[data-group-page-side="older"]');
          window.scrollBy({ top: part.getBoundingClientRect().top - 400, behavior: "instant" });
        });
        await page.waitForTimeout(200);
      }
      await until((r) => r.asked > asked);
      await page.waitForTimeout(600);
      const top = () =>
        page.evaluate(
          () => document.querySelector(`[data-event-id="${window.t.id(401)}"]`).getBoundingClientRect().top,
        );
      const was = await top();
      // React posts a message before it draws, so the reader scrolls in that gap.
      await page.evaluate(() => {
        const { postMessage } = MessagePort.prototype;
        window.by = 0;
        MessagePort.prototype.postMessage = function (...a) {
          if (window.by < 60) {
            window.by += 20;
            queueMicrotask(() => window.scrollBy({ top: 20, behavior: "instant" }));
          }
          return postMessage.apply(this, a);
        };
      });
      await release();
      await page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
      await page.waitForTimeout(400);
      const by = await page.evaluate(() => window.by);
      assert.ok(by > 0, "no scroll before a draw");
      assert.ok(Math.abs((await top()) - (was - by)) <= 2, `${was}, scrolled ${by}, then ${await top()}`);
      await ctx.close();
    },
  );

test(
  "with the timeline synced, a scroll by the page's own bar is not undone as members are drawn",
  { skip },
  async () => {
    const { ctx, page, until, step } = await open({ at: 1000, count: 1200, sync: true, uneven: true });
    await until((r) => r.at === 1000 && r.seen);
    await step(-1);
    await until((r) => r.at === 999 && r.seen);
    await page.waitForTimeout(600);
    // The bar moves the page with no wheel, touch or key, and the group draws members before the next frame.
    const { by, off } = await page.evaluate(async () => {
      const find = () => document.querySelector(`[data-event-id="${window.t.id(995)}"]`);
      const was = find().getBoundingClientRect().top;
      let by = 0;
      window.addEventListener("scroll", () => document.dispatchEvent(new CustomEvent("group-list")));
      for (let i = 0; i < 3; i++) {
        window.scrollBy({ top: 150, behavior: "instant" });
        by += 150;
        await new Promise((r) => requestAnimationFrame(r));
      }
      await new Promise((r) => setTimeout(r, 600));
      return { by, off: was - find().getBoundingClientRect().top };
    });
    assert.ok(Math.abs(off - by) <= 3, `scrolled ${by}, moved ${off}`);
    await ctx.close();
  },
);

test("with the timeline synced, a step up from the history's foot is to the next member", { skip }, async () => {
  const { ctx, step, show, until } = await open({ count: 300, foot: true, sync: true });
  assert.ok((await show()).drawn <= DRAWN);
  await step("oldest");
  assert.equal((await until((r) => r.at === 1 && r.seen)).at, 1);
  await step(1);
  assert.equal((await until((r) => r.at === 2)).at, 2);
  await ctx.close();
});

test("a filter that hides a group's newest event breaks the line over the rest", { skip }, async () => {
  const { ctx, page, step, until } = await open({ count: 6, foot: true, odd: true });
  try {
    await page.evaluate(() => window.t.filter("borrow"));
    await step("oldest");
    await until((r) => r.asked === 1);
    await page.waitForFunction(() => document.querySelectorAll('[data-event-id^="transfer_out:0xb397"]').length >= 5);
    const over = await page.evaluate(() => {
      const all = [...document.querySelectorAll("[data-event-id], [data-timeline-filter-gap]")];
      const top = all.findIndex((e) => parseInt(e.dataset.eventId?.split(":")[2] ?? "0", 16) === 5);
      return { top, mark: all[top - 1]?.hasAttribute("data-timeline-filter-gap") };
    });
    assert.ok(over.top > 0);
    assert.equal(over.mark, true);
  } finally {
    await ctx.close();
  }
});

test("the line ends once, at the list's last row", { skip }, async () => {
  const ends = (page) =>
    page.evaluate(() => {
      const drawn = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length > 0);
      const rows = drawn("[data-row-at]");
      const [end, disc] = [drawn("[data-spine-end]"), drawn("[data-spine-end-disc]")];
      const foot = (e) => e.getBoundingClientRect().bottom;
      return {
        ends: end.length,
        discs: disc.length,
        last: end.length > 0 && rows.every((r) => r.contains(end[0]) || foot(r) <= foot(end[0])),
      };
    });
  const once = { ends: 1, discs: 1, last: true };
  const foot = await open({ count: 6, foot: true, sync: true });
  try {
    await foot.page.waitForSelector("[data-spine-end]");
    assert.deepEqual(await ends(foot.page), once, "the oldest row a closed group");
    await foot.group(false);
    await foot.step("oldest");
    assert.equal((await foot.until((r) => r.at === 1)).at, 1);
    assert.deepEqual(await ends(foot.page), once, "the same group as its events");
    await foot.page.evaluate(() => window.t.filter("transfer_out"));
    await foot.page.waitForFunction(() => !document.querySelector("[data-group-frame]"));
    // A filtered list ends on the mark for the events it hides.
    assert.deepEqual(await ends(foot.page), { ...once, discs: 0 }, "the group filtered out");
  } finally {
    await foot.ctx.close();
  }
  // Open, a group ends the line only once its oldest event is in the list.
  const none = { ends: 0, discs: 0, last: false };
  const paged = await open({ count: 900, foot: true, paged: true });
  try {
    await paged.hang(true);
    await paged.group(false);
    await paged.until((r) => r.asked === 1);
    assert.deepEqual(await ends(paged.page), none, "events of the group not read");
    await paged.hang(false);
    await paged.release();
    await paged.until((r) => r.drawn > 0);
    // The first press goes to the oldest event read, the next reads on.
    await paged.step("oldest");
    await paged.until((r) => r.at === 401);
    assert.deepEqual(await ends(paged.page), none, "older events of the group not read");
    assert.match(
      await paged.page.evaluate(() => document.querySelector('[data-group-page-side="older"]').textContent),
      /400 older events not loaded/,
    );
    await paged.step("oldest");
    await paged.page.waitForFunction(() => document.querySelector("[data-group-page]") == null);
    await paged.until((r) => r.at === 1);
    assert.equal((await ends(paged.page)).discs, 1, "every event of the group read");
  } finally {
    await paged.ctx.close();
  }
  const batches = await open({ count: 150, foot: true });
  try {
    // A pane that stands still draws a group a batch at a time.
    await batches.page.evaluate(() => (window.t.pane().still = true));
    await batches.group(false);
    await batches.page.evaluate(() => document.querySelector("[data-group-page]").scrollIntoView());
    const more = batches.page.locator("[data-group-more] button");
    await more.waitFor();
    assert.deepEqual(await ends(batches.page), none, "events of the group still to show");
    while (await more.count()) await more.first().evaluate((b) => b.click());
    assert.deepEqual(await ends(batches.page), once, "every event of the group shown");
  } finally {
    await batches.ctx.close();
  }
  const top = await open({ count: 6, sync: true });
  try {
    await top.page.waitForSelector("[data-spine-end]");
    assert.deepEqual(await ends(top.page), once, "the oldest row an event");
  } finally {
    await top.ctx.close();
  }
  const long = await open({ count: 160, foot: true, loose: true, sync: true, busy: true });
  try {
    await long.page.waitForSelector("[data-event-id]");
    const { drawn, loaded } = await drawnRows(long.page);
    assert.ok(drawn < loaded, "a list drawn in part");
    assert.equal((await ends(long.page)).ends, 0, "the line runs on past the rows drawn");
    await exhaustPaging(long.page);
    assert.deepEqual(await ends(long.page), once, "the same list drawn whole");
  } finally {
    await long.ctx.close();
  }
});

test("an idle page draws a synced list ahead to 400 rows and no further", { skip }, async () => {
  const { ctx, page } = await open({ count: 900, loose: true, sync: true });
  try {
    await page.waitForSelector("[data-event-id]");
    // The count has settled once it stands for 3 s, the longest a turn waits for an idle page.
    let now = await drawnRows(page);
    for (let stood = 0, left = 120; stood < 12 && left > 0; left--) {
      await page.waitForTimeout(250);
      const next = await drawnRows(page);
      stood = next.drawn === now.drawn ? stood + 1 : 0;
      now = next;
    }
    assert.equal(now.drawn, 400);
    assert.ok(now.loaded >= 900, `${now.loaded} loaded`);
  } finally {
    await ctx.close();
  }
});

test("a history the page opens on whole draws, however many rows it has", { skip }, async () => {
  // Until the page is hydrated, and with the timeline synced, the list draws its first 50 rows.
  for (const [width, sync] of [
    [1440, false],
    [1440, true],
    [390, false],
  ]) {
    const { ctx, page } = await open({ count: 134, loose: true, width, sync });
    try {
      const { drawn, loaded } = await drawnRows(page);
      const said = JSON.stringify({ width, sync, drawn, loaded });
      assert.ok(drawn > 0, said);
      assert.ok(loaded >= 134, said);
      await exhaustPaging(page);
      if (sync) assert.equal((await drawnRows(page)).drawn, loaded, said);
    } finally {
      await ctx.close();
    }
  }
});

test("a read given up on fails later: the group still offers it, and asks anew", { skip }, async () => {
  const { ctx, page, fail, hang, hurry, release, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(600);
  await hang(true);
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.asked === 1);
  await step(-1);
  await until((r) => r.part);
  await fail();
  await release();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.t.part(" button").click());
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 2);
  await ctx.close();
});

test("a verifier's group is drawn whole, or refused", { skip }, async () => {
  // Beside a pane a group is one row, and its events are rows with the grouping off.
  const group = async (o) => {
    assert.equal(await openGroup(o.page, o.page.locator("[data-group-frame]").first(), { tries: 1 }), false);
    await o.group(false);
    return o.page.locator('[data-group-frame="open"]').first().elementHandle();
  };
  // Read whole, and waited for.
  const all = await open({ count: 300 });
  await all.hang(true);
  const opening = drawAllMembers(all.page, await group(all));
  await all.until((r) => r.asked === 1);
  await all.release();
  await opening;
  assert.equal((await all.read()).drawn, 300);
  await restMembers(all.page);
  await all.ctx.close();
  // A read that failed, one still out, and one with members left to read.
  for (const [how, why, of] of [
    ["fail", /did not load/, {}],
    ["hang", /still reading/, {}],
    ["show", /400 members not read/, { paged: true, count: 900 }],
  ]) {
    const o = await open(of);
    if (how === "fail") await o.fail();
    if (how === "hang") await o.hang(true);
    const el = await group(o);
    if (how === "show") await o.until((r) => r.drawn > 0);
    await assert.rejects(drawAllMembers(o.page, el, { wait: 1500 }), why);
    if (of.paged) {
      await drawAllMembers(o.page, el, { held: true });
      assert.ok((await o.read()).drawn >= 400);
    }
    await o.ctx.close();
  }
});

test("a read with no answer in a minute is given up, and Try again then asks anew", { skip }, async () => {
  const { ctx, page, hang, hurry, until } = await open({ paged: true });
  const again = () => page.evaluate(() => window.t.part(" button").click());
  await hurry(500, 2500);
  await hang(true);
  await page.evaluate(() => window.t.group(false));
  assert.equal((await until((r) => r.part)).asked, 1);
  await hang(false);
  await again();
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 2);
  await ctx.close();
});

test("a group's place says only that its events load, until 15 s are up", { skip }, async () => {
  const { ctx, page, hang, hurry, read, until } = await open({ paged: true });
  await hurry(3000);
  await hang(true);
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.asked === 1);
  await page.waitForTimeout(1500);
  assert.equal((await read()).part, false);
  assert.match(await page.evaluate(() => document.querySelector("[data-group-wait]").textContent), /Loading events/);
  assert.equal((await until((r) => r.part)).part, true);
  await ctx.close();
});

test("Try again on a read still out asks in its place, three times in all", { skip }, async () => {
  const { ctx, page, hang, hurry, read, release, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(600);
  await hang(true);
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.asked === 1);
  await step(-1);
  await until((r) => r.part);
  await page.evaluate(() => window.t.part(" button").click());
  assert.equal((await until((r) => !r.part)).part, false);
  assert.equal((await until((r) => r.part)).asked, 2);
  await page.evaluate(() => window.t.part(" button").click());
  await until((r) => !r.part);
  assert.equal((await until((r) => r.part)).asked, 3);
  // Its asks are made: the answer is waited for, and a step does not ask.
  assert.equal(await page.evaluate(() => window.t.part(" button")), null);
  assert.match(await waitSaid(page), /not read yet\. The server is slow to answer\./);
  assert.equal(await page.evaluate(() => window.t.part().dataset.groupPage), "waiting");
  await step(-1);
  assert.equal((await read()).asked, 3);
  await release();
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 3);
  await ctx.close();
});

test("a busy server is named, and is asked no sooner than it allows", { skip }, async () => {
  const { ctx, page, hurry, read, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(300);
  await page.evaluate(() => void (window.t.busy = 4));
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.part);
  assert.match(await waitSaid(page), /not read yet\. The server is busy\. Try again in \d s/);
  const top = () =>
    page.evaluate(() => document.querySelector("[data-group-wait]").nextElementSibling?.getBoundingClientRect().top);
  const was = await top();
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.t.part(" button").click());
    await step(-1);
  }
  assert.equal((await read()).asked, 1);
  assert.equal(await top(), was);
  // Once it answers, the read already waiting draws the events.
  await page.evaluate(() => void (window.t.busy = undefined));
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 2);
  await ctx.close();
});

test("a read given up inside the server's wait still keeps to it", { skip }, async () => {
  const { ctx, page, hurry, read, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(300, 1200);
  await page.evaluate(() => void (window.t.busy = 5));
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.part);
  await page.waitForTimeout(1500);
  assert.match(await waitSaid(page), /not read yet\. The server is busy\. Try again in \d s/);
  await page.evaluate(() => window.t.part(" button").click());
  assert.equal((await read()).asked, 1);
  await page.evaluate(() => void (window.t.busy = undefined));
  await page.waitForFunction(() => window.t.part(" button")?.textContent === "Try again");
  await page.evaluate(() => window.t.part(" button").click());
  assert.equal((await until((r) => r.drawn > 0)).asked, 2);
  await ctx.close();
});

test("reads used up for the day are said, with no way to ask", { skip }, async () => {
  const { ctx, page, read, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await page.evaluate(() => void (window.t.busy = 7200));
  await page.evaluate(() => window.t.group(false));
  await until((r) => r.part);
  assert.equal(await page.evaluate(() => window.t.part().dataset.groupPage), "later");
  assert.match(await waitSaid(page), /not read yet\. Rails has used up its reads until \d\d:\d\d UTC\.\s*$/);
  await step(-1);
  assert.equal((await read()).asked, 1);
  await ctx.close();
});

test("a group's card says why its events are out, and keeps its height", { skip }, async () => {
  const { ctx, page, hang, hurry, release, step, until } = await open({ count: 300 });
  await hang(true);
  await hurry(3000);
  await step(-1);
  await until((r) => r.at === "group");
  await page.locator('[data-pane-head] [data-card-tab="figures"]').click();
  await page.waitForSelector("[data-group-summary] [data-sheet-skeleton]");
  assert.equal(await page.locator("[data-group-wait-note]").count(), 0);
  const height = () =>
    page.evaluate(() => document.querySelector("[data-group-summary]").getBoundingClientRect().height);
  const was = await height();
  const note = page.locator("[data-group-wait-note]").first();
  await note.waitFor({ timeout: 5000 });
  assert.match(await note.textContent(), /not read yet\. The server is slow to answer\. Try again/);
  assert.equal(await height(), was);
  await release();
  await page.waitForFunction(() => document.querySelector("[data-group-wait-note]") == null);
  await until((r) => r.waits === 0);
  await ctx.close();
});

test("a new history's reads do not wait for one still out from the old", { skip }, async () => {
  const { ctx, page } = await open({ count: 300 });
  assert.deepEqual(await page.evaluate(() => window.t.twoTips()), ["first", "second"]);
  await ctx.close();
});

test("a changed history stops a group's read, and leaving the page a link's too", { skip }, async () => {
  const { ctx, page } = await open({ count: 300 });
  const { changed, linked, left } = await page.evaluate(() => window.t.stops());
  // The link's event is asked for again in the new history, and that read stops too.
  assert.deepEqual(changed, ["a"]);
  assert.deepEqual(linked, ["a", "e"]);
  assert.deepEqual(left, ["a", "e", "e"]);
  await ctx.close();
});

test("a link's event is found in the history shown, whichever was asked first", { skip }, async () => {
  const { ctx, page } = await open({ count: 300 });
  assert.deepEqual(await page.evaluate(() => window.t.linkMoves(false)), {
    asked: 2,
    early: null,
    got: "new",
    unread: false,
    old: null,
  });
  // Not before the server's wait is over: the event is said to be unread.
  assert.deepEqual(await page.evaluate(() => window.t.linkMoves(true)), {
    asked: 1,
    early: null,
    got: null,
    unread: true,
    old: null,
  });
  await ctx.close();
});

test("a day in a group still being read is said to be, until that read has ended", { skip }, async () => {
  const { ctx, page, hang, hurry, seek, show, until } = await open({ paged: true, count: 900 });
  await show();
  await hurry(400, 1500);
  await hang(true);
  const before = () => page.evaluate(() => window.t.pane().get().before);
  await seek(1);
  await until((r) => r.part);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.t.part().dataset.groupPage), "waiting");
  assert.equal(await before(), "reading");
  await page.waitForFunction(() => window.t.part().dataset.groupPage === "failed");
  assert.equal(await before(), "failed");
  await ctx.close();
});
