// Verify how an Ebisu or Asymmetry Trove's timeline states that the owner
// handed rate control to an interest-batch manager, a delegate (backend mig
// 152/153 → batch_manager on the events MVs). The rows stand beside a pane, so
// each states its word alone (rails-ops decision 0045).
//
// What it asserts, per specimen, in BOTH themes:
//   · a hand-over on an open Trove (setInterestBatchManager) reads "Rate to
//     Bolder": the manager's registry name (lib/shared/fork-batch-managers.ts)
//     where one is evidenced, the truncated 0x1234…abcd where none is, matching
//     the manager the API row carries
//   · an opening straight into a batch (openTroveAndJoinBatch) reads "Opened
//     trove"
//   · both draw the rate on a third-party leg, its figure in the party-pink
//     COMPUTED colour
//   · it is SCOPED: no other row reads "Rate to …", and a row carrying no
//     manager draws no third-party rate leg
//   · the pane's explanation of each says the rate is its delegate's
//
// Plus a NARROW-WIDTH pass (§2): the hand-over's word is the longest a rate row
// carries, so the risk is horizontal overflow, clipping, or a collision with the
// spine. That pass measures geometry: page scrollWidth, the word's box against
// its row's, and the word against the spine's drawing.
//
// Run: BASE=http://localhost:3007 node scripts/verify/verify-fork-delegate-chip.mjs
// Against the deployed preview (dev.rails.finance), the bypass header rides
// the browser context — see lib/host.mjs. RAILS_API_URL and API_BEARER_TOKEN
// come from .env.local, never printed — that read is a direct backend call,
// not through BASE, and carries no bypass header.

import { chromium } from "./lib/browser.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import { openPaneTab, paneBody, rowById, selectRow } from "./lib/event-pane.mjs";
import { BASE } from "./lib/host.mjs";
import { drawWholeList, restoreNearRows } from "../lib/timeline-draw.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
try {
  // A key already set in the environment wins; an empty one counts as unset, which process.loadEnvFile would not do.
  for (const [k, v] of Object.entries(parseEnv(readFileSync(path.join(REPO, ".env.local"), "utf8"))))
    if (!process.env[k]) process.env[k] = v;
} catch {
  /* the env must already carry RAILS_API_URL and API_BEARER_TOKEN */
}
const API = process.env.RAILS_API_URL;
const TOKEN = process.env.API_BEARER_TOKEN;
if (!API || !TOKEN) {
  console.error("needs RAILS_API_URL and API_BEARER_TOKEN (from .env.local)");
  process.exit(2);
}

const SPECIMENS = [
  {
    name: "ebisu WBTC — join + owner adjusts",
    path: "/ethereum/ebisu/WBTC/10430546781573984271232430163492407870250369747281491621041278404354507430384",
    api: "/api/ebisu/wbtc/10430546781573984271232430163492407870250369747281491621041278404354507430384/timeline",
  },
  {
    name: "ebisu LBTC — join, adjusts, then liquidation",
    path: "/ethereum/ebisu/LBTC/13394052393926264620262889431625395565724519184663421606841245358793097616197",
    api: "/api/ebisu/lbtc/13394052393926264620262889431625395565724519184663421606841245358793097616197/timeline",
  },
  {
    name: "ebisu LBTC — setInterestBatchManager",
    path: "/ethereum/ebisu/LBTC/104254006700864943255603234929125797097152208837729256885375646209538498275888",
    api: "/api/ebisu/lbtc/104254006700864943255603234929125797097152208837729256885375646209538498275888/timeline",
  },
  {
    name: "asymmetry ysyBOLD — join + set-manager + redemptions",
    path: "/ethereum/asymmetry/ysyBOLD/3457046546134533088834575299190675281071325494127881427191953071703289454996",
    api: "/api/asymmetry/ysybold/3457046546134533088834575299190675281071325494127881427191953071703289454996/timeline",
  },
];

// The hand-over. A manager's later rate change reads "Adjusted rate" and
// a removal "Ended delegation" (lib/shared/liquity-fork-head-words.ts).
const JOIN = "openTroveAndJoinBatch";
const HAND_OVER = "setInterestBatchManager";
/** The word's lead, `t1_rate_to` under `L1_words` in content/liquity-v2/event-prose.yaml. */
const RATE_TO = "Rate to";

let failures = 0;
function assert(c, m) {
  if (c) console.log("  ok:", m);
  else {
    console.log("  ❌ FAIL:", m);
    failures++;
  }
}

// The page reads the grouped history, where a run of batch-manager rate changes
// sits in a `batch_rate` folder and a run of redemptions in a `redemption`
// folder, at the index's floor (five transactions under rails-ops decision 0039,
// once the server carries it). With "Group like events" on, as the page opens, a
// folder is one row and the rows inside it are not drawn, so the
// expectation counts the rows that stand outside a folder, from the same grouped
// read the page makes.
async function apiRows(path) {
  const res = await fetch(`${API}${path}?group=1&shapes=1`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  if (!res.ok) throw new Error(`api ${res.status}`);
  const body = await res.json();
  if (body.grouped !== true) throw new Error("api answered ungrouped");
  return {
    rows: body.rows.flatMap((r) => (r.kind === "event" ? [r.event] : [])),
    folders: body.rows.filter((r) => r.kind === "folder").length,
  };
}

const trunc = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// The verifier's OWN statement of the fork name registry — a deliberate mirror
// of lib/shared/fork-batch-managers.ts, not an import of it. Asserting against
// an independently written expectation is the point: importing the map under
// test would make the assertion pass by construction. Managers absent here are
// expected to render as their truncated address (the unidentified Ebisu EOA
// 0x322efa… is the live case).
const NAMES = {
  "0x50bc0287b722929b3b8dc8582d50e08ffa0f6009": "Bolder",
  "0x50bc01bd11fe19d6f896518a7fa1ae413d8eab0f": "Bolder",
  "0x50bc02599ae74fde4ee2c769586626977ccccc05": "Bolder",
  "0x25bc01216b2602e80ab527ed73c7821ecb526586": "Bolder",
  "0x75bc029949c56ef36f68c6569e4f983be4697158": "Bolder",
  "0x25bc020c042ea6a5a5b93b847f17ccd003415e95": "Bolder",
  "0x50bc01e46710abaacf5db45f0838b9fe7b9aedef": "Bolder",
};
// What the word for `m` must read: its resolved name, else the truncated address.
const label = (m) => NAMES[m.toLowerCase()] ?? trunc(m);

/** The event's id as the page writes it (lib/sources/api/<fork>-timeline.ts). */
const eventId = (r) => `${r.tx_hash.startsWith("0x") ? r.tx_hash : `0x${r.tx_hash}`}-${r.log_index}`;

// Every row drawn: its word, whether a reader can see it, the rate legs by who
// set them, and the third-party figure's COMPUTED colour, since presence alone
// would not prove the party-pink tone.
async function drawnRows(page) {
  // Beside a pane a long list draws only the rows near the window: the whole
  // list is drawn for the read, and Sync goes back off for the selects after.
  const whole = await drawWholeList(page).catch((e) => ({
    synced: false,
    complete: false,
    error: e.message.split("\n")[0],
  }));
  const rows = await readRows(page);
  await restoreNearRows(page, whole.synced).catch(() => {});
  // A part of the rows would pass the checks on them: the run stops instead.
  if (whole.complete !== true)
    throw new Error(`drawnRows: the list did not draw whole (${whole.error ?? `${whole.drawn} of ${whole.loaded}`})`);
  return rows;
}
function readRows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-event-id]")].map((row) => {
      const title = row.querySelector("[data-pane-title]");
      const box = title?.getBoundingClientRect();
      let seen = !!box && box.width > 0 && box.height > 0;
      for (let el = title; el && seen; el = el.parentElement) seen = getComputedStyle(el).opacity !== "0";
      const legs = [...row.querySelectorAll("[data-spine-rate-leg]")];
      const party = legs.find((l) => l.getAttribute("data-spine-rate-leg") === "third-party");
      const figure = [...(party?.querySelectorAll("*") ?? [])]
        .filter((e) => /^[\d.]+%$/.test(e.textContent.trim()))
        .pop();
      return {
        id: row.getAttribute("data-event-id"),
        word: (title?.textContent ?? "").replace(/\s+/g, " ").trim(),
        seen,
        legs: legs.map((l) => l.getAttribute("data-spine-rate-leg")),
        color: figure ? getComputedStyle(figure).color : "",
      };
    }),
  );
}

// oklch(L C H), lab(L a b) or rgb(r g b) → is this the party pink, not a neutral?
function isPink(color) {
  const ok = color.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (ok) {
    const chroma = Number(ok[2]);
    const hue = Number(ok[3]);
    // Party pink sits either side of the hue origin — Tailwind's pink-600
    // resolves near hue 0.6 in light, pink-400 near 350 in dark. A neutral
    // rb-* token is ~0 chroma, so chroma is what separates them.
    return chroma > 0.08 && (hue > 300 || hue < 30);
  }
  // A production build (`next build`) writes the theme colours as lab(L a b):
  // chroma is the length of (a, b), the hue its angle.
  const lab = color.match(/lab\(\s*([\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/);
  if (lab) {
    const a = Number(lab[2]);
    const b = Number(lab[3]);
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    return Math.hypot(a, b) > 20 && hue > -60 && hue < 30;
  }
  const rgb = (color.match(/\d+/g) || []).map(Number);
  return rgb.length >= 3 && rgb[0] > 140 && rgb[0] - rgb[1] > 40 && rgb[2] - rgb[1] > 20;
}

/** Open the page until every row in `ids` is drawn. */
async function load(page, path, ids) {
  for (let i = 0; i < 3; i++) {
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    const drawn = await page
      .waitForFunction(
        (ids) => {
          const has = new Set(
            [...document.querySelectorAll("[data-event-id]:has([data-pane-title])")].map((r) =>
              r.getAttribute("data-event-id"),
            ),
          );
          return has.size > 0 && ids.every((id) => has.has(id));
        },
        ids,
        { timeout: 45000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!drawn) continue;
    await page.waitForTimeout(1500);
    return true;
  }
  return false;
}

const browser = await chromium.launch();

console.log("\n════ §1 — word, colour, scope, explanation (1280px) ════");

const handOvers = {};
for (const spec of SPECIMENS) {
  console.log(`\n[${spec.name}]`);
  let rows, folders;
  try {
    ({ rows, folders } = await apiRows(spec.api));
  } catch (e) {
    console.log(`  ❌ FAIL: API unreachable (${e.message})`);
    failures++;
    continue;
  }

  // What SHOULD render, from the API rows.
  const expected = rows.filter((r) => r.batch_manager && (r.action === JOIN || r.action === HAND_OVER));
  const handed = expected.filter((r) => r.action === HAND_OVER);
  const unmanaged = new Set(rows.filter((r) => !r.batch_manager).map(eventId));
  handOvers[spec.path] = handed.map(eventId);
  console.log(
    `    api: ${rows.length} standing rows, ${folders} folders · ${expected.length} hand a rate over · ${unmanaged.size} carry no manager`,
  );
  // An empty expectation would leave every check below vacuously true.
  assert(expected.length > 0, "the specimen holds a standing row that hands the rate over");
  // A liquidation is is_batched=false → no manager, even on a Trove that was
  // batched. The delegate did not liquidate the Trove.
  assert(
    rows.filter((r) => r.action === "liquidate").every((r) => !r.batch_manager),
    "no liquidation row carries a manager",
  );

  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 2000 },
      colorScheme: scheme,
    });
    try {
      if (!(await load(page, spec.path, expected.map(eventId)))) {
        assert(false, `[${scheme}] page drew the rows that hand the rate over`);
        continue;
      }
      const drawn = await drawnRows(page);
      const byId = new Map(drawn.map((r) => [r.id, r]));
      for (const r of expected) {
        const got = byId.get(eventId(r));
        const want = r.action === JOIN ? "Opened trove" : `${RATE_TO} ${label(r.batch_manager)}`;
        assert(
          got.word === want && got.seen,
          `[${scheme}] ${r.action} reads "${want}" (${got.word}, seen ${got.seen})`,
        );
        assert(
          got.legs.includes("third-party"),
          `[${scheme}] its rate stands on a third-party leg (${got.legs.join()})`,
        );
        assert(isPink(got.color), `[${scheme}] its rate renders party-pink (${got.color})`);
      }
      const named = drawn.filter((r) => r.word.startsWith(`${RATE_TO} `));
      assert(
        named.length === handed.length && named.every((r) => handed.some((h) => eventId(h) === r.id)),
        `[${scheme}] "${RATE_TO} …" stands on the hand-over rows alone (${named.length} of ${handed.length})`,
      );
      const strays = drawn.filter((r) => unmanaged.has(r.id) && r.legs.includes("third-party"));
      assert(
        strays.length === 0,
        `[${scheme}] no row without a manager draws a third-party rate leg (${strays.map((r) => r.word).join(", ")})`,
      );

      if (scheme === "light")
        for (const r of expected) {
          const id = eventId(r);
          const shown = (await selectRow(page, id)) && (await openPaneTab(page, "explanation"));
          const text = shown ? await paneBody(page, "explanation", id).innerText() : "";
          assert(
            /delegate[’']s [\d.]+% rate|rate set by its delegate, /.test(text),
            `the explanation of ${r.action} says the rate is its delegate's (${text.replace(/\s+/g, " ").slice(0, 120)})`,
          );
        }

      assert(
        (await page.locator("text=/Application error|Unhandled Runtime/i").count()) === 0,
        `[${scheme}] no runtime error`,
      );
      await page.screenshot({
        path: `/tmp/delegate-chip-${spec.path.split("/")[2]}-${spec.path.split("/")[4].slice(0, 6)}-${scheme}.png`,
        fullPage: false,
      });
    } finally {
      await page.close();
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// §2 — NARROW WIDTHS
//
// Presence proves nothing here: a word can render and still push the page
// sideways. These are geometry assertions, on both sides of the 640px (sm)
// breakpoint.

const NARROW = [
  { w: 390, label: "390px (phone)" },
  { w: 600, label: "600px (just below sm)" },
  { w: 640, label: "640px (sm)" },
];

// The specimens with a hand-over row, on Ebisu and Asymmetry.
const NARROW_SPECIMENS = [SPECIMENS[2], SPECIMENS[3]];

/** The hand-over row's word against its row, the spine's drawing and the page. */
const geometry = (page, id) =>
  rowById(page, id).evaluate((el) => {
    const de = document.documentElement;
    const title = el.querySelector("[data-pane-title]");
    const spine = el.querySelector('[data-anatomy="L3"]');
    const row = el.querySelector("[data-pane-card]");
    // The word's ink, line by line: the title's box runs to the row's end.
    const range = document.createRange();
    range.selectNodeContents(title);
    const ink = range.getBoundingClientRect();
    const box = title.getBoundingClientRect();
    const rb = row.getBoundingClientRect();
    const sb = spine.getBoundingClientRect();
    return {
      pageScroll: de.scrollWidth,
      pageClient: de.clientWidth,
      word: title.textContent.trim(),
      ink: { x: ink.x, right: ink.right, width: ink.width },
      box: { x: box.x, right: box.right },
      row: { x: rb.x, right: rb.right },
      spineRight: sb.right,
    };
  });

console.log("\n════ §2 — narrow widths: overflow, clipping, collisions ════");

for (const spec of NARROW_SPECIMENS) {
  console.log(`\n[${spec.name}]`);
  const id = handOvers[spec.path]?.[0];
  if (!id) {
    assert(false, "the specimen holds a hand-over row to measure");
    continue;
  }
  for (const { w, label } of NARROW) {
    for (const scheme of ["light", "dark"]) {
      const page = await browser.newPage({
        viewport: { width: w, height: 1600 },
        colorScheme: scheme,
      });
      try {
        if (!(await load(page, spec.path, [id]))) {
          assert(false, `[${label} ${scheme}] page drew the hand-over row`);
          continue;
        }
        const g = await geometry(page, id);
        assert(g.word.startsWith(`${RATE_TO} `) && g.ink.width > 0, `[${label} ${scheme}] the row reads "${g.word}"`);
        // The headline risk: the page must never scroll sideways.
        assert(
          g.pageScroll <= g.pageClient,
          `[${label} ${scheme}] page does not scroll sideways (scrollWidth ${g.pageScroll} ≤ clientWidth ${g.pageClient})`,
        );
        assert(
          g.ink.x >= g.row.x - 0.5 && g.ink.right <= g.row.right + 0.5,
          `[${label} ${scheme}] the word stays inside its row (${Math.round(g.ink.x)}–${Math.round(g.ink.right)} within ${Math.round(g.row.x)}–${Math.round(g.row.right)})`,
        );
        assert(g.ink.right <= g.box.right + 0.5, `[${label} ${scheme}] the word is not clipped (stays legible)`);
        assert(
          g.ink.x >= g.spineRight - 0.5,
          `[${label} ${scheme}] the word clears the spine's drawing (${Math.round(g.ink.x)} from ${Math.round(g.spineRight)})`,
        );
        if (scheme === "light")
          await page.screenshot({ path: `/tmp/delegate-chip-narrow-${w}-${spec.path.split("/")[2]}.png` });
      } finally {
        await page.close();
      }
    }
  }
}

await browser.close();
if (failures > 0) {
  console.log(`\n❌ ${failures} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\n✅ all delegate checks passed");
}
