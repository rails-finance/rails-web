// The home page's "What Rails does" rail (components/home/stage-rail.tsx): its
// stations' words, icons and sizes, the lines and dots that join them, and the
// fork side by side at 390 px. Every read starts from the rail's list, so
// another list or line elsewhere on the page changes nothing here. Three page
// loads: light and dark at 1280, then the desktop dots at 1440.
//
//   BASE=http://localhost:3000 node scripts/verify/verify-stage-rail.mjs
//
// SHOT=/some/dir/name.png saves screenshots, each with its own suffix.
import { chromium } from "./lib/browser.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
async function shoot(target, suffix, opts) {
  if (!process.env.SHOT) return;
  const path = process.env.SHOT.replace(/(\.png)?$/i, `-${suffix}.png`);
  try {
    await target.screenshot({ path, ...opts });
  } catch (e) {
    console.log("  (screenshot skipped:", e.message, ")");
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error("ASSERT FAILED: " + msg);
  console.log("  ok:", msg);
}

const EXPECT_COPY = [
  "DeFi protocols run here as public contracts. Every deposit, loan and repayment is on the record.",
  "Rails reads every event in order and explains each in plain English.",
  "Rails asks those same contracts what the position holds and owes today.",
  "Lifetime totals are checked against live state. Anything that doesn’t reconcile is left out.",
  "Every figure shows its source, so you can check it on a block explorer that isn’t ours.",
];
// The first station names the launched production chains (roster order); the
// pin moves when a chain launches or is paused: Base and Arbitrum left it when
// they were paused (PAUSED_CHAINS, lib/shared/chains.ts).
const EXPECT_EYEBROWS = ["Ethereum", "Historic events", "Live state", "Reconciled", "On the page"];
// lucide adds a `lucide-<kebab>` class to the rendered <svg>.
const EXPECT_ICONS = ["lucide-box", "lucide-history", "lucide-radio", "lucide-circle-check", "lucide-layout-grid"];

const browser = await chromium.launch();

async function check(theme) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1600 }, colorScheme: theme });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
  await page.waitForTimeout(300);

  const h2 = page.getByRole("heading", { name: "What Rails does" });
  await h2.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);

  // Locate the rail via its section heading, not a station string — the
  // eyebrows are copy and have churned twice; the heading is stable.
  const ol = page.locator("section", { has: h2 }).locator("ol").first();
  // Station <li>s carry an eyebrow; the mobile connector <li>s are decorative.
  const stages = ol.locator("> li").filter({ has: page.locator("[data-station-eyebrow]") });
  assert((await stages.count()) === 5, "rail is a 5-stage <ol>");

  // Eyebrows (uppercase via CSS; DOM text is the raw string).
  const eyebrows = (await ol.locator("li [data-station-eyebrow]").allTextContents()).map((s) => s.trim());
  assert(JSON.stringify(eyebrows) === JSON.stringify(EXPECT_EYEBROWS), "eyebrows: " + eyebrows.join(" · "));

  // Copy strings, per station body.
  const bodies = (await page.locator("[data-station-line]").allTextContents()).map((s) =>
    s.replace(/\s+/g, " ").trim(),
  );
  for (let i = 0; i < EXPECT_COPY.length; i++) {
    assert(bodies[i] === EXPECT_COPY[i], `station ${i + 1} copy exact`);
  }

  // Each card is sized to the longer of its heading and its text (Miles, 5
  // Nov 2026), so heights differ by content; the fork pair shares one row
  // height, so its two cards match.
  const cardHeights = await ol.evaluate((el) =>
    Array.from(el.querySelectorAll("li > [data-station-toggle]")).map((d) =>
      Math.round(d.getBoundingClientRect().height),
    ),
  );
  assert(cardHeights.length === 5, `five station cards measured (got ${cardHeights.length})`);
  assert(cardHeights[1] === cardHeights[2], "the fork pair share one height: " + cardHeights.join(" · "));

  // Connector alignment — the whole point of the rail is that the line meets the
  // card it joins. Two things have broken this before: the overlay being sized
  // to a wrapper that also held the footer (it drew ~38px low), and the arms
  // using 25%/75% while the <ol> carries a 24px row gap (6px low). Assert the
  // overlay box matches the <ol> box, then that every horizontal run's centre
  // lands on a card centre.
  const align = await page.evaluate(() => {
    const ol = document.querySelector("[data-station-eyebrow]").closest("ol");
    const ov = Array.from(ol.parentElement.querySelectorAll('[aria-hidden="true"]')).find(
      (o) => typeof o.className === "string" && /lg:grid/.test(o.className),
    );
    const r = (el) => el.getBoundingClientRect();
    const centres = Array.from(ol.querySelectorAll("li > [data-station-toggle]")).map((d) =>
      Math.round(r(d).top + r(d).height / 2),
    );
    const runs = Array.from(ov.querySelectorAll("div"))
      .filter((d) => r(d).height <= 2 && r(d).width >= 8)
      .map((d) => Math.round(r(d).top));
    return {
      olH: Math.round(r(ol).height),
      ovH: Math.round(r(ov).height),
      orphans: runs.filter((y) => !centres.some((c) => Math.abs(c - y) <= 1)),
    };
  });
  assert(align.olH === align.ovH, `connector overlay is the rail's height (ol ${align.olH} / overlay ${align.ovH})`);
  assert(align.orphans.length === 0, "every connector run meets a card centre; strays at: " + align.orphans.join(", "));

  // Icons — each expected lucide class present inside the rail.
  const iconClasses = await ol.evaluate((el) =>
    Array.from(el.querySelectorAll("li > [data-station-toggle] svg")).map((s) => s.getAttribute("class") || ""),
  );
  for (const want of EXPECT_ICONS) {
    assert(
      iconClasses.some((c) => c.split(/\s+/).includes(want)),
      `icon ${want} rendered`,
    );
  }
  // The old icons must be gone.
  for (const gone of [
    "lucide-database",
    "lucide-git-merge",
    "lucide-list-check",
    "lucide-boxes",
    "lucide-radio-tower",
    "lucide-receipt",
  ]) {
    assert(!iconClasses.some((c) => c.split(/\s+/).includes(gone)), `old icon ${gone} removed`);
  }

  // Width: the What-Rails-Does <section> now matches the persona band width.
  const widths = await page.evaluate(() => {
    const bandH2 = Array.from(document.querySelectorAll("h2")).find((h) => /DeFi/.test(h.textContent || ""));
    const railH2 = Array.from(document.querySelectorAll("h2")).find(
      (h) => (h.textContent || "").trim() === "What Rails does",
    );
    // persona band inner container = the h2's grandparent (div.max-w-7xl)
    const persona = bandH2?.closest("div.max-w-7xl") || bandH2?.parentElement?.parentElement;
    const railSection = railH2?.closest("section");
    return {
      persona: persona ? Math.round(persona.getBoundingClientRect().width) : null,
      rail: railSection ? Math.round(railSection.getBoundingClientRect().width) : null,
      railClass: railSection ? railSection.className : null,
    };
  });
  console.log("    widths:", JSON.stringify(widths));
  assert(widths.railClass && /max-w-7xl/.test(widths.railClass), "rail section is max-w-7xl");
  assert(
    widths.persona && widths.rail && Math.abs(widths.persona - widths.rail) <= 2,
    "rail width == persona band width",
  );

  // The connector IS the design — assert computed style, not mere presence.
  // Grab the desktop overlay's straight-run line div and confirm it paints.
  const lineInfo = await page.evaluate(() => {
    // Find a desktop connector line: a thin div inside the aria-hidden lg overlay.
    const rail = document.querySelector("[data-station-eyebrow]").closest("ol").parentElement;
    const overlays = Array.from(rail.querySelectorAll('[aria-hidden="true"]'));
    let best = null;
    for (const ov of overlays) {
      if (!ov.className || typeof ov.className !== "string") continue;
      if (!/lg:grid/.test(ov.className)) continue;
      // horizontal line divs: height 1px, visible width, non-transparent bg.
      const lines = Array.from(ov.querySelectorAll("div"));
      for (const d of lines) {
        const r = d.getBoundingClientRect();
        const cs = getComputedStyle(d);
        if (r.height <= 2 && r.width >= 8 && cs.backgroundColor !== "rgba(0, 0, 0, 0)") {
          best = { w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor };
          break;
        }
      }
      if (best) break;
    }
    // Also grab an elbow border colour.
    let elbow = null;
    for (const ov of overlays) {
      if (!/lg:grid/.test(ov.className || "")) continue;
      const cand = Array.from(ov.querySelectorAll("div")).find((d) =>
        /rounded-tl-\[10px\]|rounded-tr-\[10px\]/.test(d.className),
      );
      if (cand) {
        const cs = getComputedStyle(cand);
        elbow = { borderTopColor: cs.borderTopColor, borderTopWidth: cs.borderTopWidth };
        break;
      }
    }
    return { best, elbow };
  });
  assert(lineInfo.best, "desktop connector has a painted horizontal line (computed bg, not transparent)");
  console.log("    line:", JSON.stringify(lineInfo.best), "elbow:", JSON.stringify(lineInfo.elbow));
  assert(
    lineInfo.elbow &&
      parseFloat(lineInfo.elbow.borderTopWidth) >= 1 &&
      lineInfo.elbow.borderTopColor !== "rgba(0, 0, 0, 0)",
    "desktop fork elbow has a painted rounded border",
  );

  // Node knockout halo present (boxShadow using the background var).
  const halo = await page.evaluate(() => {
    const rail = document.querySelector("[data-station-eyebrow]").closest("ol").parentElement;
    const dots = Array.from(rail.querySelectorAll("span:not(.rail-pulse)")).filter((s) =>
      /rounded-full/.test(s.className || ""),
    );
    for (const d of dots) {
      const cs = getComputedStyle(d);
      if (cs.boxShadow && cs.boxShadow !== "none") return cs.boxShadow;
    }
    return null;
  });
  assert(halo, "station node has a knockout halo boxShadow: " + halo);

  await shoot(page, `desktop-${theme}`, { clip: await clip(page, h2) });

  // Mobile: the fork rotates 90° CW — the two branch cards sit SIDE BY SIDE, and
  // the connector runs top→bottom. The desktop overlay is display:none here, so
  // the only visible rounded dots are the mobile connectors: one where each line
  // ENTERS a station (indexed, live, reconciled, frontend) — the chain is the
  // origin and carries none, so 4 in all.
  await page.setViewportSize({ width: 390, height: 1600 });
  await page.waitForTimeout(300);
  await h2.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const mob = await page.evaluate(() => {
    const rail = document.querySelector("[data-station-eyebrow]").closest("ol");
    const dots = Array.from(rail.querySelectorAll("span")).filter(
      (s) => /rounded-full/.test(s.className || "") && s.getBoundingClientRect().width > 0,
    );
    const cards = Array.from(rail.querySelectorAll(":scope > li")).filter((li) =>
      li.querySelector("[data-station-eyebrow]"),
    );
    const byName = (n) =>
      cards
        .find((c) => c.querySelector("[data-station-eyebrow]").textContent.toLowerCase().includes(n))
        .getBoundingClientRect();
    const idx = byName("historic events");
    const live = byName("live state");
    return { dotCount: dots.length, sameRow: Math.abs(idx.top - live.top) < 4, liveLeft: live.left < idx.left };
  });
  assert(mob.dotCount === 4, `mobile rail shows 4 station dots (got ${mob.dotCount})`);
  assert(mob.sameRow, "mobile fork cards sit side by side (shared row)");
  assert(mob.liveLeft, "mobile fork places Live state left of Historic events (90° CW rotation)");
  await shoot(page, `mobile-${theme}`, { clip: await clip(page, h2) });

  await page.close();
  console.log(`  [${theme}] PASS`);
}

/** One dot on each fork card's left border at desktop width, none on the
 *  chain card's right border. */
async function checkDots() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(BASE, { waitUntil: "networkidle" });

  const geo = await page.evaluate(() => {
    const rail = document.querySelector("[data-station-eyebrow]").closest("ol");
    // Station <li>s only — skip the decorative mobile connector <li>s (no eyebrow).
    const cards = [...rail.querySelectorAll("li")]
      .filter((li) => li.querySelector("[data-station-eyebrow]"))
      .map((li) => {
        const eyebrow = li.querySelector("[data-station-eyebrow]").textContent.trim();
        return { eyebrow, rect: li.querySelector("[data-station-toggle]").getBoundingClientRect().toJSON() };
      });
    // Desktop dots = the rounded spans inside the lg-only overlay (hidden lg:grid).
    const overlay = rail.parentElement.querySelector('div[aria-hidden="true"].lg\\:grid');
    const dots = [...overlay.querySelectorAll("span:not(.rail-pulse)")]
      .map((s) => s.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => ({ cx: r.left + r.width / 2, cy: r.top + r.height / 2 }));
    return { cards, dots };
  });

  const card = (name) => geo.cards.find((c) => c.eyebrow.toLowerCase().includes(name)).rect;
  const chain = card("ethereum");
  const indexed = card("historic events");
  const live = card("live state");
  const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;
  const midY = (r) => r.top + r.height / 2;
  const dotOn = (x, y) => geo.dots.some((d) => near(d.cx, x) && near(d.cy, y));

  assert(geo.dots.length === 4, `desktop overlay has 4 dots (got ${geo.dots.length})`);
  assert(dotOn(indexed.left, midY(indexed)), "dot on HISTORIC EVENTS left middle border");
  assert(dotOn(live.left, midY(live)), "dot on LIVE STATE left middle border");
  assert(!dotOn(chain.right, midY(chain)), "no dot on ETHEREUM right middle border");
  await shoot(page.locator("ol", { has: page.locator("[data-station-eyebrow]") }), "dots");
  await page.close();
}

async function clip(page, h2) {
  const box = await h2.boundingBox();
  const vp = page.viewportSize();
  return { x: 0, y: Math.max(0, box.y - 24), width: vp.width, height: Math.min(vp.height, 1000) };
}

try {
  await check("light");
  await check("dark");
  await checkDots();
  console.log("\nALL CHECKS PASSED");
} catch (e) {
  console.error("\n" + e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
