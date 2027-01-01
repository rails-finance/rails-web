// The verifiers' helpers for the tabs under Figures (scripts/verify/lib/event-pane.mjs), on a page that stands in
// for the pane: a tab or a switch the row does not have is reported within seconds of its figures being drawn, and
// one that comes with the figures is waited for. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { launch } from "./dom-harness.mjs";
import { openFigureTab, showSheetColumn } from "../verify/lib/event-pane.mjs";

const browser = await launch();
const skip = browser ? false : "no Chromium to launch";
test.after(() => browser?.close());

/** The pane with `first` drawn, and `then` in its place after `wait` ms. Each is the tabs under Figures, or null for
 *  no row of them, and what the figures hold. */
async function pane(first, then, wait = 3000) {
  const page = await browser.newPage();
  await page.setContent(`<div data-event-pane="figures"></div>`);
  await page.evaluate(
    ([first, then, wait]) => {
      const draw = ({ tabs, figures = "<div data-pane-body>1</div>", said = "" }) => {
        const buttons = (tabs ?? []).map((t) => `<button role="tab" data-card-tab="${t}">${t}</button>`).join("");
        const root = document.querySelector("[data-event-pane]");
        root.innerHTML = `${tabs ? `<div role="tablist" aria-label="Figures">${buttons}</div>` : ""}${said}
          <div data-pane-slot="figures">${figures}</div>`;
        root.querySelectorAll("button").forEach((b) =>
          b.addEventListener("click", () => {
            const pressed = b.closest("[data-sheet-column]") ? "aria-pressed" : "aria-selected";
            b.parentElement.querySelectorAll("button").forEach((o) => o.setAttribute(pressed, String(o === b)));
          }),
        );
      };
      draw(first);
      if (then) setTimeout(draw, wait, then);
    },
    [first, then, wait],
  );
  const from = Date.now();
  return { page, took: () => Date.now() - from };
}
const ALL = ["overview", "collateral", "debt"];
const WITHOUT = ["overview", "collateral", "risk"];
const READING = "<div data-pane-body><i data-sheet-skeleton></i></div>";

for (const [name, tabs] of [
  ["whose row has other tabs", WITHOUT],
  ["on a page with no tabs", null],
])
  test(`a missing tab ${name} is reported within seconds`, { skip }, async () => {
    const { page, took } = await pane({ tabs });
    assert.equal(await openFigureTab(page, "debt"), false);
    assert.ok(took() < 5000, `${took()} ms`);
    await page.close();
  });

for (const [name, first] of [
  ["whose figures are being read", { tabs: WITHOUT, figures: READING }],
  ["with one figure still a bar", { tabs: WITHOUT, figures: "<div data-pane-body><i data-pending-bar></i></div>" }],
  ["whose figures are not drawn", { tabs: WITHOUT, figures: "" }],
  [
    "of a day still loading",
    { tabs: null, figures: "", said: '<div role="status"><p data-pane-none>Loading this date\'s events…</p></div>' },
  ],
])
  test(`the tab of a row ${name} is waited for`, { skip }, async () => {
    const late = await pane(first, { tabs: ALL });
    assert.equal(await openFigureTab(late.page, "debt"), true);
    assert.ok(late.took() >= 3000, `${late.took()} ms`);
    await late.page.close();
    // And is missing once the figures are in without it.
    const none = await pane(first, { tabs: WITHOUT });
    assert.equal(await openFigureTab(none.page, "debt"), false);
    assert.ok(none.took() >= 5000 && none.took() < 8000, `${none.took()} ms`);
    await none.page.close();
  });

test("a tab that comes soon after the figures is waited for", { skip }, async () => {
  const { page } = await pane({ tabs: ["overview"] }, { tabs: WITHOUT }, 1000);
  assert.equal(await openFigureTab(page, "risk"), true);
  await page.close();
});

test("a sheet with no switch of columns is reported within seconds", { skip }, async () => {
  const columns = "<div data-sheet-column><button>Asset</button><button>USD</button></div>";
  const drawn = await pane({ tabs: ALL, figures: `<div data-pane-body>${columns}</div>` });
  assert.equal(await showSheetColumn(drawn.page, "usd"), true);
  await drawn.page.close();
  const none = await pane({ tabs: ALL });
  assert.equal(await showSheetColumn(none.page, "usd"), false);
  assert.ok(none.took() < 5000, `${none.took()} ms`);
  await none.page.close();
});
