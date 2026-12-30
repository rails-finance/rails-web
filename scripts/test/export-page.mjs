// The lending families' copy tests' shared half (ui-jobs 1244): a position's
// page over a fixture, its copy taken by pressing the menu's row, and what
// every such copy keeps to. A family's page is mounted by its *.dom.tsx entry
// (export-page-mount.tsx). OUT=<dir> writes each copy there.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CEILING = 40_000;

/** Each run of words the page holds under "More" and in its notice, figures aside, is in the copy. */
const missing = (md, pane) => {
  const plain = (s) =>
    s
      .replace(/[^a-zA-Z’' ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const under = plain(md);
  return pane.map(plain).filter((s) => s.split(" ").length > 3 && !under.includes(s));
};
/** The text nodes under "More" and in the page's notice, buttons and marks aside; none where the page has neither. */
const underMore = (page) =>
  page.locator("body").evaluate((body) => {
    const out = [];
    for (const pane of body.querySelectorAll(
      "[data-more-pane],[data-position-notice],[data-trove-position-notice],[data-maker-vault-notice]",
    )) {
      const walk = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
      while (walk.nextNode())
        if (!walk.currentNode.parentElement.closest("button,svg,.sr-only,[role=tooltip],[data-prov-hidden]"))
          out.push(walk.currentNode.textContent);
    }
    return out;
  });

/** An event's copy gives it the words `page`, its part of the position's copy, does. */
export function sameEvent(md, page) {
  const [head, , ...said] = page.trimEnd().split("\n");
  const title = head
    .replace(/ \(some details not loaded\)$/, "")
    .split(" · ")
    .slice(2)
    .join(" · ");
  assert.ok(md.startsWith(`# ${title}, `), `${title}\n${md}`);
  assert.ok(md.includes(said.join("\n")), md);
}
export const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
export const told = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);

/** What every event's copy keeps to. */
export function goodEvent(md) {
  assert.match(
    md,
    /^# \S.*\n\n- \*\*Event:\*\* [\d,–]+ of [\d,]+, counted from the first\n- \*\*Date:\*\* .+\n- \*\*Block:\*\* [\d,]+\n- \*\*Transaction:\*\* 0x[0-9a-f]{64}\n- \*\*Event page:\*\* http\S+\/event\/\S+\n- \*\*Position page:\*\* http\S+\n/,
  );
  assert.match(section(md, "What happened"), /^- \S/m);
  assert.match(section(md, "Figures"), /^- \*\*/m);
  assert.ok(!/undefined|NaN|\[object|•|^- ,|not copied|:\*\* no figure/m.test(md));
  assert.ok(Buffer.byteLength(md) < CEILING);
}

/** An event's Copy for LLM: at the foot of the pane beside the timeline, else in
 *  the ⋮ of the event's page, opened. */
async function eventCopy(page, paned = true) {
  if (paned) return page.locator("[data-pane-foot] [data-copy-llm]").last();
  await page.getByRole("button", { name: "Event menu" }).last().click();
  return page.locator('[data-menu-item="copy-for-llm"]').first();
}

/** The browser over a family's entry; `opts` skips a test where none started. */
export async function copies(entry, prefix, engine = "chromium") {
  const browser = await launch(engine);
  const js = browser ? await bundle(entry) : null;
  // Styled, since a figure's parts are told apart by how they are laid out.
  const css = browser ? await stylesheet(["../components", "../lib"]) : "";
  /** The page and the copy last taken of each name. */
  const kept = new Map();
  return {
    opts: { skip: browser ? false : `${engine} did not start` },
    close: () => browser?.close(),
    /** The copy of the page `saved` mounts, its rules checked. */
    async copyOf(name, saved) {
      const { ctx, page } = await openPage(browser, { html: shell(css), js });
      page.setDefaultTimeout(10_000);
      await page.evaluate((x) => window.probe.mount(x), saved);
      await page.locator("[data-event-id]").first().waitFor({ state: "attached" });
      await page.waitForTimeout(1500);
      const pane = await underMore(page);
      const before = await page.evaluate(() => window.probe.asked.length);
      await page.getByRole("button", { name: "Share and export" }).first().click();
      await page.getByText("Copy as Markdown for LLMs").first().click();
      await page.waitForFunction(() => window.probe.copied.length > 0);
      const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
      await ctx.close();
      if (process.env.OUT) writeFileSync(`${process.env.OUT}/${prefix}-${name}.md`, md);
      kept.set(name, { saved, md });
      assert.deepEqual(asked, [], "nothing is asked for at the press");
      // The overview's sentences say their figures as drawn, each token once.
      const said = [...md.matchAll(/^## (?:Overview|More)$[^]*?(?=^## |(?![^]))/gm)]
        .flatMap(([part]) => part.split("\n"))
        .filter((l) => !l.startsWith("- **"));
      assert.ok(said.length > 0);
      assert.deepEqual(
        said.filter((l) => /[1-9][\d,]*\.\d{7,}|\b0\.0*[1-9]\d{6,}|\d[KMB]? (\S+) \1(?=[\s.,;)]|$)/.test(l)),
        [],
      );
      assert.ok(!/undefined|NaN|\[object|•|^- ,/m.test(md));
      assert.deepEqual(missing(md, pane), []);
      assert.ok(Buffer.byteLength(md) < CEILING, `${Buffer.byteLength(md)} bytes`);
      const overview = section(md, "Overview");
      assert.ok(overview.length > 80);
      // Two figures, or a figure and its reason, never run together.
      assert.doesNotMatch(overview, /\d[KMBT]?[+$]|—[A-Z]/);
      assert.ok(told(md).every((e) => /^- \S/m.test(e)));
      return md;
    },
    /** The page `saved` mounts before its Learn more is opened, what that
     *  says, and what the press asked for. */
    async learnMore(saved) {
      const { ctx, page } = await openPage(browser, { html: shell(css), js });
      page.setDefaultTimeout(10_000);
      await page.evaluate((x) => window.probe.mount(x), saved);
      const words = page.locator("[data-learn-more-words]").first();
      await words.waitFor();
      await page.waitForTimeout(1500);
      const [drawn, before] = await page.evaluate(() => [document.body.textContent, window.probe.asked.length]);
      await words.click();
      const said = await page.getByRole("dialog").last().textContent();
      const asked = await page.evaluate((n) => window.probe.asked.slice(n), before);
      await ctx.close();
      return { drawn, said, asked };
    },
    /** The copies of up to `most` events of the page `saved` mounts, a copy a
     *  kind of event, its rules checked, with its number and the words the
     *  open pane draws beside it. */
    async eventCopies(name, saved, most = 6) {
      const { ctx, page } = await openPage(browser, { html: shell(css), js });
      page.setDefaultTimeout(20_000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const mount = async (x) => {
        await page.evaluate((x) => window.probe.mount(x), x);
        await page.locator("[data-event-id]").first().waitFor({ state: "attached" });
        await page.waitForTimeout(1500);
      };
      await mount(saved);
      const rows = page.locator("[data-event-id]");
      const ids = await rows.evaluateAll((all) => all.map((el) => el.getAttribute("data-event-id")));
      // A page with no pane beside its timeline copies an event on its page.
      const paned = (await page.locator("[data-pane-card]").count()) > 0;
      const got = [];
      for (const id of ids.slice(0, 40)) {
        if (got.length === most) break;
        if (paned) await page.locator(`[data-event-id="${id}"] [data-pane-card]`).first().click();
        else {
          await page.goto("http://dom.test/");
          await mount({ ...saved, eventId: id });
        }
        // A row of several events is no event's: its pane links to none, and copies none.
        if (paned && (await page.locator('[data-pane-slot="copies"]').count()) === 0) continue;
        await (await eventCopy(page, paned)).click();
        await page.waitForFunction(() => window.probe.copied.length > 0);
        const md = await page.evaluate(() => window.probe.copied.pop());
        await page.keyboard.press("Escape");
        const kind = md.match(/^# (.*?), /)[1];
        if (got.some((g) => g.kind === kind)) continue;
        const n = md.match(/\*\*Event:\*\* ([\d,–]+) of/)?.[1];
        if (process.env.OUT) writeFileSync(`${process.env.OUT}/${prefix}-event-${name}-${n}.md`, md);
        const drawn = await page.locator("body").evaluate((body) => body.textContent);
        goodEvent(md);
        got.push({ kind, n, md, drawn });
      }
      await ctx.close();
      assert.deepEqual(errors, []);
      assert.ok(got.length > 0, `no event of ${ids.length} rows was copied`);
      return got;
    },
    /** Each kind of event of the page `name` was copied from has, in its copy,
     *  the words the page's copy gives it. A page copied elsewhere comes as
     *  what mounts it and its copy. */
    async sameEvents(name, { saved, md } = kept.get(name)) {
      const pages = new Map(told(md).map((p) => [p.match(/^### ([\d,–]+) · /)?.[1], p]));
      const got = (await this.eventCopies(name, saved)).filter(({ n }) => pages.has(n));
      assert.ok(got.length > 0, "none is among the page's");
      for (const one of got) sameEvent(one.md, pages.get(one.n));
      return got;
    },
    /** What the browser's clipboard holds after Copy for LLM on the event `id`,
     *  whose reads are still to be made, pasted into a text area. */
    async pasted(saved, id) {
      const at = { origin: "https://dom.test", query: "?clipboard" };
      const { ctx, page } = await openPage(browser, { html: shell(css), js, ...at });
      page.setDefaultTimeout(20_000);
      await page.evaluate((x) => window.probe.mount(x), saved);
      const row = page.locator(`[data-event-id="${id}"]`).first();
      await row.waitFor({ state: "attached" });
      await page.waitForTimeout(1500);
      await row.locator("[data-pane-card]").first().click();
      const item = await eventCopy(page);
      await item.click();
      await item.getByText("Copying…").waitFor();
      await item.getByText("Copied", { exact: true }).waitFor();
      await page.evaluate(() => {
        document.body.innerHTML = "<textarea></textarea>";
        document.querySelector("textarea").focus();
      });
      await page.keyboard.press("ControlOrMeta+V");
      const text = await page.locator("textarea").inputValue();
      await ctx.close();
      return text;
    },
    /** The copy of the event `id` on the page `saved` mounts, taken from its
     *  open pane's foot, its rules checked, with the words the button
     *  says from the press on. The pane opens on its chart, so the press makes
     *  the reads Figures makes; `figures` opens Figures first; `refused`: the
     *  clipboard refuses the first press. */
    async eventCopyOf(name, saved, id, { figures = false, refused = false } = {}) {
      const { ctx, page } = await openPage(browser, { html: shell(css), js });
      page.setDefaultTimeout(20_000);
      await page.evaluate((x) => window.probe.mount(x), saved);
      const row = page.locator(`[data-event-id="${id}"]`).first();
      await row.waitFor({ state: "attached" });
      await page.waitForTimeout(1500);
      await row.locator("[data-pane-card]").first().click();
      if (figures) {
        await page.getByRole("tab", { name: "Figures" }).last().click();
        await page.waitForTimeout(2500);
      }
      const item = await eventCopy(page);
      if (refused) {
        await page.evaluate(() => (window.probe.refuse = true));
        await item.click();
        await item.getByText("Not copied. Press again.").waitFor();
        await page.evaluate(() => (window.probe.refuse = false));
      }
      await item.click();
      const says = [await item.innerText()];
      const early = await page.evaluate(() => window.probe.copied.length);
      await page.waitForFunction(() => window.probe.copied.length > 0);
      await item.getByText("Copied", { exact: true }).waitFor();
      const [md, asked] = await page.evaluate(() => [window.probe.copied.pop(), window.probe.asked]);
      await ctx.close();
      if (process.env.OUT) writeFileSync(`${process.env.OUT}/${prefix}-event-${name}.md`, md);
      if (!early) assert.match(says[0], /Copying…/, "the button says Copied only once it is");
      goodEvent(md);
      assert.match(md, /^Links: \[[^\]]+\]\(https:/m);
      return { md, asked, waited: !early };
    },
  };
}

/** A fixture's events repeated to `n`, each its own block and transaction. */
export const longer = (events, n) =>
  Array.from({ length: n }, (_, i) => ({
    ...events[i % events.length],
    blockNumber: 25_000_000 + i,
    timestamp: 1_787_000_000 + i * 3600,
    id: `0x${String(i).padStart(64, "0")}-1`,
    txHash: `0x${String(i).padStart(64, "0")}`,
  }));

/** The rows a family's *.render.mjs prints: each event's sentences as its card draws them and as the copy has them. */
export const wordRows = (render, ...flags) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        ...flags,
        "--require",
        "./scripts/test/yaml-require.cjs",
        "--import",
        "tsx",
        "--no-warnings",
        `scripts/test/${render}`,
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  );

/** Every kind was compared, and every event's words are its card's. */
export function sameWords(got, { least, kinds }) {
  assert.ok(got.count >= least, `${got.count} rows`);
  assert.deepEqual(
    kinds.filter((k) => !got.kinds.includes(k)),
    [],
  );
  assert.deepEqual(got.empty, []);
  assert.deepEqual(got.differ, []);
}

const DAY = 86_400;
/** `events` as the index groups a longer history: `count` more inside one group after the first `at`. */
export const grouped = (events, at, count) => {
  const [a, b] = [events[at - 1], events[at]];
  const folder = {
    responseId: "0",
    ...{ kind: "mixed", count, txCount: count, ordinalFirst: at + 1, ordinalLast: at + count },
    ...{ firstAt: a.timestamp + 1, lastAt: b ? b.timestamp - 1 : a.timestamp + 2 },
    ...{ firstBlock: a.blockNumber, lastBlock: b?.blockNumber ?? a.blockNumber + 1 },
    ...{ legs: [], counts: [{ key: "mint", count }], other: 0, stateBefore: null, stateAfter: null },
    ...{ flows: [], actors: null, cells: null },
    byDay: [{ key: String(Math.floor(a.timestamp / DAY) * DAY), count }],
  };
  const rowPlan = events.map(() => ({ kind: "event" }));
  rowPlan.splice(at, 0, { kind: "folder", folder });
  return { grouped: true, rowPlan, eventsServed: events.length + count, boundBy: null, events, cutoffBlock: null };
};
