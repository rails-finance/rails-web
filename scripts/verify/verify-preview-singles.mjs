#!/usr/bin/env node
// Five single loads on a preview head, from ops's read of its difference
// (25 Dec 2026). Each view's /api reads stop at VIEW_MAX (30): the next is not
// sent and that case is NOT CHECKED.
//
// 1. The browser's queue for grouped reads (lib/shared/level-reads.ts `turn`):
//    one chain in the tab, shared by every family. Liquity V1's event reads
//    (lib/liquity-v1/use-event-read.ts) and LlamaLend's block reads
//    (hooks/useLlamalendFlows.ts) stop when the page is left (hooks/
//    useLeaveSignal.ts, 54ab427b4), which drops the groups behind the one in
//    flight and gives up the turn. A Liquity V1 Trove opens; while one of its
//    groups is in flight the page goes in the app to a LlamaLend position, and
//    the check is whether that page's first group waits behind the first page's.
//    A group aborted on leaving gave up its turn; one of the first page's
//    still sent after the link holds it (lib/queue-wait.mjs).
// 2. On that LlamaLend page, once it is quiet: at most 36 blocks it has not
//    stored are asked for (lib/llamalend/flows.ts LLAMALEND_BLOCK_READS, three
//    groups of 12). Under 36, every unstored block was asked for and the page
//    says of no event that it did not ask (lib/shared/not-asked.ts); at 36 the
//    Explanation counts the events it did not ask about, unless exactly 36
//    blocks were unstored, which a read from outside cannot tell. A page that
//    draws no Explanation ([data-llamalend-flows-note]) is NOT CHECKED.
// 3. An active Aave V3 core wallet: whether the Pool's read finds a debt its
//    events do not show (lib/unseen-debt.mjs), and whether the overview says so
//    of each such debt and of none where there is none. With one, a past figure
//    that counts it reads "—" with a reason naming the asset
//    (components/shared/unlisted-debt-context.tsx): the ROWS_3 newest rows'
//    Figures are opened for it, and NOT CHECKED where none of them says it.
// 4. Receipts' listed numbers (the `inputs=1` answers): a MakerDAO vault's rows
//    and a Morpho position's opened folder, read off each receipt's props as
//    verify-receipt-inputs does. A Maker receipt whose formula names an input
//    with no value FAILs; Morpho's folder numbers wait for the next api
//    release, so its receipts are printed, not judged. Lido's is
//    verify-lido-receipt-text.
// 5. Aave V3's USDC asset page loaded twice, each in a fresh browser context:
//    the time to its figures and its /api reads, cold then warm.
//
// Reads (by the code; manager 25 Dec): 7 views, each held to 30 /api. About 13
// for the Trove (its opening reads and its event reads 12 a request), 11 for
// the LlamaLend position (3 grouped block reads at most), 16 for the Aave V3
// wallet, about 9 and 10 for the Maker vault and the Morpho position, and 8 for
// each asset load: about 75 in all. A wallet with a debt its events miss adds
// what its opened events read.
//
// Usage: BASE=https://… node scripts/verify/verify-preview-singles.mjs [CASES=1,2,3,4,5]
import { tsImport } from "tsx/esm/api";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { askedOf } from "./lib/level-reads.mjs";
import { figuresText, openPaneTab, selectRow } from "./lib/event-pane.mjs";
import { WHOLE_GROUP, chooseGroup } from "./lib/group-rows.mjs";
import { queueWait, settleRead } from "./lib/queue-wait.mjs";
import { tally } from "./lib/tally.mjs";
import { unseenDebts } from "./lib/unseen-debt.mjs";

const { untracedInputs } = await tsImport("../../lib/shared/prov-untraced.ts", import.meta.url);

const ORIGIN = new URL(BASE).origin;
const VIEW_MAX = Number(process.env.VIEW_MAX ?? 30);
const CASES = new Set((process.env.CASES ?? "1,2,3,4,5").split(",").map((s) => s.trim()));
const TROVE = process.env.TROVE ?? "/ethereum/liquity-v1/0x04ca2a945ccba92ca2443024c07c99f81e71547f";
const LLAMA =
  process.env.LLAMA ??
  "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0xe32a8cf93af8661ec4708ef627b255801184ad2f";
const AAVE = process.env.AAVE ?? "/ethereum/aave-v3/0xc593352eefa7c45863525a3194870929fd6f5948";
const MAKER = process.env.MAKER ?? "/ethereum/makerdao/28699";
const MORPHO =
  process.env.MORPHO ??
  "/ethereum/morpho/ebd23a871b52e0a8c92bd719f4413600101b69e946cb72923b3a33fb5bc6ec85-0xebb870a0aaaa7bc55ead925d03a4af4a8db79a03";
const ASSET = process.env.ASSET ?? "/ethereum/aave-v3/assets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const RELEASE_MS = 500;
const ROWS_3 = 3;
/** A past figure's reason, and the overview's line for the same debt. */
const UNSEEN = "that the account's events do not show";
const UNSEEN_NOW = "that the events we hold do not show";
const LLAMA_READ = /^\/api\/chain\/llamalend\//;

const { check, skip, end } = tally();
const note = (s) => console.log(`  · ${s}`);

/** When a read ended, however it did (lib/queue-wait.mjs), or null. */
const endOf = (r) => r.done ?? r.aborted ?? r.broke ?? null;
const isGroup = (u) => u.searchParams.has("blocks") || u.searchParams.has("block");

/** A view's /api reads with their start and answer times (ms from `t0`), each
 *  held to VIEW_MAX; `phase` names the page a read belongs to. */
async function watched(page) {
  const w = { t0: Date.now(), phase: 1, reads: [], stopped: false };
  await page.route(
    (url) => url.origin === ORIGIN && url.pathname.startsWith("/api/"),
    (route) => {
      const mine = w.reads.filter((r) => r.phase === w.phase).length;
      if (mine >= VIEW_MAX) {
        w.stopped = true;
        return route.abort();
      }
      const req = route.request();
      w.reads.push({ phase: w.phase, url: new URL(req.url()), at: Date.now() - w.t0, done: null, req });
      return route.fallback();
    },
  );
  const settle = (req, failure) => {
    const r = w.reads.find((x) => x.req === req);
    if (r) settleRead(r, { at: Date.now() - w.t0, failure });
  };
  page.on("requestfinished", (req) => settle(req, null));
  page.on("requestfailed", (req) => settle(req, req.failure()?.errorText ?? "unknown"));
  return w;
}

/** Until every /api read has ended and none has started or ended for `quiet` ms,
 *  at most `cap` ms. */
async function quiet(page, w, { quiet: q = 3000, cap = 90_000 } = {}) {
  const start = Date.now();
  const lastMove = () => Math.max(0, ...w.reads.map((r) => Math.max(r.at, endOf(r) ?? 0))) + w.t0;
  while (Date.now() - start < cap) {
    await page.waitForTimeout(500);
    if (w.reads.every((r) => endOf(r) != null) && Date.now() - Math.max(lastMove(), start) >= q) return true;
  }
  return false;
}

async function open(ctx, path) {
  const page = await ctx.newPage();
  const w = await watched(page);
  let failed = "";
  const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 180_000 }).catch((e) => {
    failed = String(e.message ?? e).split("\n")[0];
    return null;
  });
  const ok = !!res && res.status() < 400 && new URL(page.url()).pathname === new URL(path, "http://x").pathname;
  return {
    page,
    w,
    res,
    ok,
    why: res ? `answered ${res.status()} at ${new URL(page.url()).pathname}` : `did not load: ${failed}`,
  };
}

/** Each receipt drawn now, off the figure's React props (verify-receipt-inputs). */
const drawn = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("span.prov-locate-box")].flatMap((el) => {
      const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      for (let f = key && el[key], i = 0; f && i < 12; f = f.return, i++) {
        const info = f.memoizedProps?.info;
        if (info?.kind && typeof info === "object")
          return info.formula || (info.rule && info.inputs?.length)
            ? [
                {
                  ...(info.formula ? { formula: info.formula } : { rule: info.rule }),
                  summary: info.summary ?? "",
                  rows: (info.inputs ?? []).map((x) => ({ label: x.label, value: x.value || "—" })),
                },
              ]
            : [];
      }
      return [];
    }),
  );
/** The receipts that fall short of an input, by the rule in lib/shared/prov-untraced.ts. */
function short(receipts) {
  const out = new Map();
  for (const r of receipts) {
    const rows = r.rows.filter((x) => !["block", "tx"].includes(x.label.toLowerCase()));
    const missing = r.formula
      ? untracedInputs(r.formula, rows.length ? rows : [{ label: "\u0000" }])
      : rows.filter((x) => x.value === "—").map((x) => x.label);
    if (missing.length) out.set(r.formula ?? r.rule, missing);
  }
  return out;
}

const browser = await chromium.launch();

// ── 1 and 2: the queue across an in-app link, then LlamaLend's block reads ──
if (CASES.has("1") || CASES.has("2")) {
  console.log(`\n1. The grouped reads' queue across an in-app link: ${TROVE} → ${LLAMA}`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const { page, w, ok, why } = await open(ctx, TROVE);
  if (!ok) skip("1. the Trove", why);
  else {
    // A group of the Trove's in flight: the link is followed then.
    const t = Date.now();
    let inFlight = null;
    while (!inFlight && Date.now() - t < 60_000 && !w.stopped) {
      inFlight = w.reads.find((r) => r.phase === 1 && isGroup(r.url) && endOf(r) == null) ?? null;
      if (!inFlight) await page.waitForTimeout(100);
    }
    const p1 = w.reads.filter((r) => r.phase === 1);
    note(`the Trove: ${p1.length} /api by then, ${p1.filter((r) => isGroup(r.url)).length} grouped`);
    const linked = inFlight
      ? await page
          .evaluate((to) => {
            const r = window.next?.router;
            if (!r?.push) return false;
            r.push(to);
            return true;
          }, LLAMA)
          .catch(() => false)
      : false;
    if (!inFlight)
      skip("1. the queue", "no grouped read of the Trove's was in flight within 60 s (its reads are stored)");
    else if (!linked) skip("1. the queue", "the page offers no in-app router to follow a link with");
    else {
      const at = Date.now() - w.t0;
      w.phase = 2;
      await page
        .waitForURL((u) => u.pathname === new URL(LLAMA, "http://x").pathname, { timeout: 30_000 })
        .catch(() => {});
      const settled = await quiet(page, w);
      const isLlama = (r) => isGroup(r.url) && LLAMA_READ.test(r.url.pathname);
      const first2 = w.reads.find((r) => r.phase === 2 && isLlama(r));
      // The Trove's groups sent after the link: ones the queue still held.
      const late = w.reads.filter((r) => r.phase === 2 && isGroup(r.url) && !isLlama(r));
      const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
      note(
        `link at ${sec(at)}; the Trove's group in flight then ${
          inFlight.done != null
            ? `answered at ${sec(inFlight.done)}`
            : inFlight.aborted != null
              ? `was aborted at ${sec(inFlight.aborted)}`
              : inFlight.broke != null
                ? `failed at ${sec(inFlight.broke)}`
                : "never ended"
        }; LlamaLend's first group started at ${first2 ? sec(first2.at) : "never"}`,
      );
      if (late.length) note(`${late.length} of the Trove's groups were sent after the link`);
      if (w.stopped) skip("1. the queue", `a view's ${VIEW_MAX} /api reads were spent`);
      else if (!first2) skip("1. the queue", "the LlamaLend page asked for no grouped read");
      else {
        const { waited, why } = queueWait({ befores: [inFlight, ...late], first: first2, releaseMs: RELEASE_MS });
        if (waited == null) skip("1. the queue", `${why}: not attributable`);
        else
          check("1. the second page's first grouped read does not wait behind the first page's", !waited, why) &&
            note(why);
      }

      // ── 2. LlamaLend's reads, on the page the link opened ──
      if (CASES.has("2")) {
        console.log(`\n2. LlamaLend's unstored blocks and their Explanation: ${LLAMA}`);
        const p2 = w.reads.filter((r) => r.phase === 2);
        const groups = p2.filter(isLlama);
        const names = new Set(groups.flatMap((r) => askedOf(r.url.toString())));
        note(`${p2.length} /api, ${groups.length} grouped, ${names.size} blocks asked for`);
        if (!settled) skip("2. the block reads", "the page was still reading after 90 s");
        else if (w.stopped) skip("2. the block reads", `the view's ${VIEW_MAX} /api reads were spent`);
        else check("2. at most 36 unstored blocks are asked for", names.size <= 36, `${names.size}`);
        // The Explanation is kept mounted behind its closed tab and a closed
        // <details>: read each paragraph's textContent, which hidden text is in.
        const NOTE = "main [data-llamalend-flows-note]";
        const noted = await page.locator(NOTE).count();
        const said = await page
          .$$eval(`${NOTE} p, ${NOTE} li`, (els) => els.map((e) => e.textContent ?? ""))
          .then((ps) =>
            ps
              .flatMap((t) => t.split(/(?<=[.!?])\s+/))
              .filter((s) =>
                /nearest price read within|did not ask for|no price read within|not read from the chain/i.test(s),
              )
              .map((s) => s.trim()),
          )
          .catch(() => null);
        for (const s of [...new Set(said ?? [])].slice(0, 6)) note(`says: ${s.slice(0, 200)}`);
        const notAsked = (said ?? []).some((s) => /did not ask for/i.test(s));
        if (!settled || w.stopped) skip("2b. what the page did not ask for", "the block reads were not checked");
        else if (noted === 0) skip("2b. what the page did not ask for", "the page draws no Explanation");
        else if (said == null) skip("2b. what the page did not ask for", "the Explanation could not be read");
        else if (names.size < 36)
          check(
            "2b. under 36 blocks asked for, the page says of no event that it did not ask",
            !notAsked,
            "a sentence says the page did not ask, though it asked for every unstored block",
          );
        else if (notAsked) check("2b. at 36 blocks, the Explanation counts the events it did not ask about", true);
        else
          skip(
            "2b. what the page did not ask for",
            "36 blocks asked for and no event left out: exactly 36 may have been unstored",
          );
      }
    }
  }
  await ctx.close();
}

// ── 3. Aave V3: a debt the events miss ──
if (CASES.has("3")) {
  console.log(`\n3. A debt the events do not show: ${AAVE}`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const { page, w, ok, why } = await open(ctx, AAVE);
  if (!ok) skip("3. the wallet", why);
  else {
    const settled = await quiet(page, w);
    const { read, symbols } = await page
      .evaluate(unseenDebts, "aave-v3-first-view")
      .catch(() => ({ read: null, symbols: null }));
    const lines = await page
      .locator("main")
      .evaluate((main, words) => {
        const says = (el) => (el.textContent ?? "").includes(words);
        return [...main.querySelectorAll("*")]
          .filter((el) => says(el) && ![...el.children].some(says))
          .map((el) => el.textContent.trim());
      }, UNSEEN_NOW)
      .catch(() => null);
    note(`${w.reads.length} /api on opening`);
    if (w.stopped) skip("3. the wallet", `its ${VIEW_MAX} /api reads were spent`);
    else if (!settled) skip("3. the wallet", "still reading after 90 s");
    else if (!read || symbols == null || lines == null)
      skip(
        "3. the debts the Pool's read finds",
        read === false ? "the page holds no Pool read" : "the page's tree could not be read",
      );
    else if (symbols.length === 0)
      check(
        "3. the Pool's read finds no debt the events miss, and the overview says of none",
        lines.length === 0,
        lines[0],
      );
    else {
      note(`the Pool's read finds debt in ${symbols.join(", ")} that the events do not show`);
      check(
        "3. the overview names each debt the events miss",
        symbols.every((x) => lines.some((l) => l.includes(x))),
        lines[0] ?? "no line says so",
      );
      // The reason is a tip's words in an event's Figures, kept there as hidden text.
      const ids = await page
        .locator("[data-event-id]")
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-event-id")));
      let reason = null;
      let opened = 0;
      for (const id of ids.slice(0, ROWS_3)) {
        if (reason || w.stopped) break;
        const text = (await selectRow(page, id).catch(() => false))
          ? (await openPaneTab(page, "figures"), await quiet(page, w), await figuresText(page, id).catch(() => null))
          : null;
        if (text == null) continue;
        opened++;
        reason =
          text.match(/The latest read finds debt in .{1,200}?that the account's events do not show/)?.[0] ?? null;
      }
      note(`${w.reads.length} /api with ${opened} event(s)' Figures opened`);
      if (reason)
        check(
          "3b. a past figure's reason names each debt",
          symbols.every((x) => reason.includes(x)),
          reason,
        );
      else
        skip(
          `3b. the reason "${UNSEEN}"`,
          w.stopped
            ? `the view's ${VIEW_MAX} /api reads were spent`
            : `not in the Figures of the ${opened} newest event(s) opened`,
        );
    }
  }
  await ctx.close();
}

// ── 4. Receipts' listed numbers ──
if (CASES.has("4")) {
  for (const [name, path, judged] of [
    ["MakerDAO", MAKER, true],
    ["Morpho (folder)", MORPHO, false],
  ]) {
    console.log(`\n4. ${name}'s receipts: ${path}`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    const { page, w, ok, why } = await open(ctx, path);
    if (!ok) {
      skip(`4. ${name}`, why);
      await ctx.close();
      continue;
    }
    await quiet(page, w);
    if (!judged) {
      const group = page.locator(WHOLE_GROUP).first();
      if ((await group.count()) === 0) note("no folder's row to choose");
      else if ((await chooseGroup(page, group)) == null) note("the folder's row was never chosen");
      else {
        await openPaneTab(page, "figures");
        await quiet(page, w);
      }
    }
    const receipts = await drawn(page);
    const s = short(receipts);
    note(`${w.reads.length} /api; ${receipts.length} receipts with a formula or a rule, ${s.size} short of an input`);
    for (const [entry, missing] of [...s].slice(0, 6)) note(`short: "${entry}" lacks ${missing.join(", ")}`);
    if (w.stopped) skip(`4. ${name}`, `its ${VIEW_MAX} /api reads were spent`);
    else if (receipts.length === 0) skip(`4. ${name}`, "no receipt with a formula or a rule was drawn");
    else if (judged)
      check(`4. every ${name} receipt lists the numbers its formula names`, s.size === 0, `${s.size} short`);
    else note("Morpho's folder numbers wait for the next api release: printed, not judged");
    await ctx.close();
  }
}

// ── 5. An asset page, cold then warm ──
if (CASES.has("5")) {
  console.log(`\n5. Aave V3's USDC asset page, cold then warm: ${ASSET}`);
  for (const pass of ["cold", "warm"]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    const t = Date.now();
    const { page, w, ok, why } = await open(ctx, ASSET);
    if (!ok) {
      skip(`5. ${pass}`, why);
      await ctx.close();
      continue;
    }
    const dom = Date.now() - t;
    const figures = await page
      .locator("main span.prov-locate-box")
      .first()
      .waitFor({ timeout: 60_000 })
      .then(
        () => Date.now() - t,
        () => null,
      );
    const settled = await quiet(page, w);
    note(
      `${pass}: the page at ${(dom / 1000).toFixed(1)} s, its first figure at ${
        figures == null ? "never" : `${(figures / 1000).toFixed(1)} s`
      }, ${w.reads.length} /api${settled ? "" : " (still reading at 90 s)"}`,
    );
    if (w.stopped) skip(`5. ${pass}`, `its ${VIEW_MAX} /api reads were spent`);
    else check(`5. ${pass}: the page draws its figures`, figures != null, "no figure within 60 s");
    await ctx.close();
  }
}

await browser.close();
end();
