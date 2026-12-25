// A group of about 5,000 events opens with only the members near the window
// drawn, and a step, a jump and a link land on the right member, reading the
// ones not held first (components/shared/group-frame.tsx, group-list.ts,
// pane-select.tsx, pane-scroll.tsx). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { drawAllMembers, openGroup, restMembers } from "../verify/lib/group-rows.mjs";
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

async function open({ paged = false, at, width = 1440, count = COUNT, sync = false, foot = false } = {}) {
  const { ctx, page } = await openPage(browser, {
    html: shell(css),
    js,
    viewport: { width, height: width > 500 ? 900 : 640 },
  });
  if (sync)
    await page.evaluate(() => localStorage.setItem("timeline-display-v3", JSON.stringify({ syncTimeline: true })));
  await page.evaluate(
    ([n, p, k, f]) => window.t.mount(n, p, k == null ? "" : `?at=${encodeURIComponent(window.t.id(k))}`, f),
    [count, paged, at, foot],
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

test("a step into a group whose first read failed asks for it again", { skip }, async () => {
  const { ctx, page, fail, step, until } = await open({ paged: true });
  await fail();
  await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
  await until((r) => r.part);
  assert.match(
    await page.evaluate(() => document.querySelector('[data-group-page="failed"]').textContent),
    /Try again/,
  );
  await step(-1);
  await until((r) => r.at === "group");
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
      await under();
      await until((r) => r.at === "row");
      await hurry(600);
      await hang(true);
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
      // Synced, the list draws down to the reader a batch at a time.
      const now = await until((r) => r.at === at && (!sync || r.drawn === 900));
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
      await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
      await until((r) => r.asked === 1);
      await step(-1);
      await until((r) => r.part);
      if (press) {
        await page.evaluate(() => document.querySelector('[data-group-page="failed"] button').click());
        assert.equal((await until((r) => !r.part)).part, false);
      }
      await release();
      const got = await until((r) => r.drawn > 0);
      assert.ok(got.drawn > 0);
      assert.equal(got.asked, 1);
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
      // The wait would have ended by now, and shown the part it gave up on.
      assert.deepEqual([now.at, now.part], [at, false]);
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

test("with the timeline synced, a step on from the last row drawn draws the rest of its group", { skip }, async () => {
  const { ctx, page, step, show, until } = await open({ count: 300, foot: true, sync: true });
  await show();
  const n = await page.evaluate(() => document.querySelectorAll("[data-group-members] > [data-event-id]").length);
  assert.ok(n < 300, `${n} drawn`);
  // Scrolled to the foot by the reader, with every row drawn above the line.
  const last = await page.evaluate(() => {
    const all = document.querySelectorAll("[data-group-members] > [data-event-id]");
    window.scrollTo(0, document.documentElement.scrollHeight);
    window.t.pane().step(-1);
    return parseInt(all[all.length - 1].dataset.eventId.split(":")[2], 16);
  });
  assert.equal((await until((r) => r.at === last - 1)).at, last - 1);
  await ctx.close();
});

test("a read given up on fails later: the group still offers it, and asks anew", { skip }, async () => {
  const { ctx, page, fail, hang, hurry, release, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(600);
  await hang(true);
  await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
  await until((r) => r.asked === 1);
  await step(-1);
  await until((r) => r.part);
  await fail();
  await release();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-group-page="failed"] button').click());
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 2);
  await ctx.close();
});

test("a verifier's group is drawn whole, or refused", { skip }, async () => {
  const group = async (o) => {
    const { page } = o;
    const frame = page.locator('[data-group-frame="closed"]').first();
    return { page, frame, el: await frame.elementHandle() };
  };
  // Read whole, and waited for.
  const all = await open({ count: 300 });
  await all.hang(true);
  const one = await group(all);
  const opening = openGroup(one.page, one.frame);
  await all.until((r) => r.asked === 1);
  await all.release();
  assert.equal(await opening, true);
  assert.equal((await all.read()).drawn, 300);
  await restMembers(one.page);
  await all.ctx.close();
  // A read that failed, one still out, and one with members left to read.
  for (const [how, why, of] of [
    ["fail", /did not load/, {}],
    ["hang", /still reading/, {}],
    ["show", /400 members not read/, { paged: true, count: 900 }],
  ]) {
    const o = await open(of);
    const { page, frame, el } = await group(o);
    if (how === "fail") await o.fail();
    if (how === "hang") await o.hang(true);
    if (how === "show") await o.show();
    else await openGroup(page, frame, { allMembers: false });
    await assert.rejects(drawAllMembers(page, el, { wait: 1500 }), why);
    if (of.paged) {
      await drawAllMembers(page, el, { held: true });
      assert.equal((await o.read()).drawn, 400);
    }
    await o.ctx.close();
  }
});

test("a read with no answer in a minute is given up, and Try again then asks anew", { skip }, async () => {
  const { ctx, page, hang, hurry, until } = await open({ paged: true });
  const again = () => page.evaluate(() => document.querySelector('[data-group-page="failed"] button').click());
  await hurry(500, 2500);
  await hang(true);
  await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
  assert.equal((await until((r) => r.part)).asked, 1);
  await hang(false);
  await again();
  const got = await until((r) => r.drawn > 0);
  assert.ok(got.drawn > 0);
  assert.equal(got.asked, 2);
  await ctx.close();
});

test("Try again on a read still out says again that it did not load", { skip }, async () => {
  const { ctx, page, hang, hurry, step, until } = await open({ paged: true });
  await step(-1);
  await until((r) => r.at === "group");
  await hurry(600);
  await hang(true);
  await page.evaluate(() => document.querySelector('[data-group-pill="closed"]').click());
  await until((r) => r.asked === 1);
  await step(-1);
  await until((r) => r.part);
  await page.evaluate(() => document.querySelector('[data-group-page="failed"] button').click());
  assert.equal((await until((r) => !r.part)).part, false);
  const got = await until((r) => r.part);
  assert.deepEqual([got.part, got.asked], [true, 1]);
  await ctx.close();
});

test("a new history's reads do not wait for one still out from the old", { skip }, async () => {
  const { ctx, page } = await open({ count: 300 });
  assert.deepEqual(await page.evaluate(() => window.t.twoTips()), ["first", "second"]);
  await ctx.close();
});
