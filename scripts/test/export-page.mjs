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
  assert.equal(/ \(some details not loaded\)$/.test(head), md.includes("had not loaded every detail of this event"));
  assert.ok(md.includes(said.join("\n")), md);
}
export const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
export const told = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);

/** The browser over a family's entry; `opts` skips a test where none started. */
export async function copies(entry, prefix) {
  const browser = await launch();
  const js = browser ? await bundle(entry) : null;
  // Styled, since a figure's parts are told apart by how they are laid out.
  const css = browser ? await stylesheet(["../components", "../lib"]) : "";
  return {
    opts: { skip: browser ? false : "Chromium did not start" },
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
    /** The copy of the event `id` on the page `saved` mounts, taken from its
     *  menu beside the open pane, its rules checked. `reads`: how long the
     *  card's reads take to answer, or to fail; `figures`: Figures is opened. */
    async eventCopyOf(name, saved, id, { reads = 500, figures = true } = {}) {
      const { ctx, page } = await openPage(browser, { html: shell(css), js });
      page.setDefaultTimeout(10_000);
      await page.evaluate((x) => window.probe.mount(x), saved);
      const row = page.locator(`[data-event-id="${id}"]`).first();
      await row.waitFor({ state: "attached" });
      await page.waitForTimeout(1500);
      await row.locator("[data-pane-card]").first().click();
      const menu = page.getByRole("button", { name: "Event menu" }).last();
      await menu.waitFor();
      if (figures) await page.getByRole("tab", { name: "Figures" }).last().click();
      await page.waitForTimeout(reads);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${prefix}-${name}.png` });
      const before = await page.evaluate(() => window.probe.asked.length);
      await menu.click();
      await page.getByText("Copy for LLM", { exact: true }).first().click();
      await page.waitForFunction(() => window.probe.copied.length > 0);
      const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
      await ctx.close();
      if (process.env.OUT) writeFileSync(`${process.env.OUT}/${prefix}-event-${name}.md`, md);
      assert.deepEqual(asked, [], "nothing is asked for at the press");
      assert.match(
        md,
        /^# \S.*\n\n(- \*\*Event:\*\* [\d,]+\n)?- \*\*Date:\*\* .+\n- \*\*Block:\*\* [\d,]+\n- \*\*Transaction:\*\* 0x[0-9a-f]{64}\n- \*\*Rails page:\*\* http/,
      );
      assert.match(section(md, "What happened"), /^- \S/m);
      if (figures) assert.match(section(md, "Figures"), /^- \*\*/m);
      assert.ok(!/undefined|NaN|\[object|•|^- ,|not copied|no figure/m.test(md));
      assert.ok(Buffer.byteLength(md) < CEILING);
      return md;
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
