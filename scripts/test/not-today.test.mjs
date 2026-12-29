// However the Lifetime flows chart is drawn (its line, its bars alone, a busy
// life's bars, the days while the rest is read, or nothing for a life of one
// day), the side panel and the timeline's row for today say what stands for
// balances of today that were not read (lifetime-flows-scrubber.tsx,
// `useNotToday`; ui-jobs 1301). Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("not-today.dom.tsx") : null;
after(() => browser?.close());

/** What each way of drawing puts on the page, so a case that stops being drawn
 *  its way fails here. */
const DRAWN = {
  line: { line: true, chart: true },
  bars: { line: false, chart: true },
  busy: { line: false, chart: true },
  days: { chart: true },
  "one day": { chart: false },
};

for (const [as, want] of Object.entries(DRAWN))
  test(`drawn as ${as}`, { skip: browser ? false : "Chromium did not start" }, async () => {
    const { page } = await openPage(browser, { html: shell(""), js });
    const draw = async (lastFrom) => {
      await page.evaluate(([a, l]) => window.t.draw(a, l), [as, lastFrom]);
      await page.waitForTimeout(50);
      return page.evaluate(() => ({
        said: document.querySelector("#said").textContent,
        row: document.querySelector("[data-pane-today] .pane-row-title").textContent,
        chart: document.querySelector("#chart").childElementCount > 0,
        line: document.querySelector("#chart [data-flows-combined]") != null,
      }));
    };
    const event = await draw("event");
    assert.equal(
      event.said,
      as === "one day" ? "As of 4 Oct '24 | At the last event" : "As of 12 Oct '24 | At the last event",
    );
    assert.equal(event.row, event.said.split(" | ")[0]);
    assert.equal(event.chart, want.chart);
    if (want.line != null) assert.equal(event.line, want.line);
    const estimated = await draw("estimated");
    assert.equal(estimated.said, "Today, estimated | Estimated from the last event");
    assert.equal(estimated.row, "Today, estimated");
    const read = await draw();
    assert.deepEqual([read.said, read.row], ["", "Up to date"]);
    await page.close();
  });
