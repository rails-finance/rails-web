// The position copies' timeline tables: on a page, each action links to its
// Rails event page and the Transaction column goes; built without links, the
// table keeps the column (lib/shared/position-markdown.ts, `withEventLinks`).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { eventLands } from "../../lib/shared/event-landing.ts";
import { eventPageHref, positionPathOf, subjectQueryOf } from "../../lib/shared/event-page-href.ts";

registerAppResolver();
const { withEventLinks } = await import("../../lib/shared/position-markdown.ts");
const trove = await import("../../lib/liquity/trove-to-markdown.ts");
const aave = await import("../../lib/aave-v3/position-to-markdown.ts");

const ORIGIN = "https://dev.example";
const linkFor = (pathname, search = "") => {
  const path = positionPathOf(pathname);
  const subject = subjectQueryOf(search);
  return (id) => ORIGIN + eventPageHref(path, id, subject);
};
const tableRows = (lines) => lines.filter((l) => l.startsWith("|"));

test("the event page is found from the position page and from an event page", () => {
  assert.equal(positionPathOf("/ethereum/aave-v3/0xabc/event/0x1_2"), "/ethereum/aave-v3/0xabc");
  assert.equal(positionPathOf("/ethereum/aave-v3/0xabc"), "/ethereum/aave-v3/0xabc");
  assert.equal(subjectQueryOf("?market=prime&order=asc&epoch=2"), "market=prime&epoch=2");
  assert.equal(eventPageHref("/p", "0x1_2", "market=prime"), "/p/event/0x1_2?market=prime");
});

test("PWN: a loan's events keep the loan their position page was opened on, there and back", () => {
  const wallet = "/ethereum/pwn/0xabc";
  assert.equal(eventPageHref(wallet, "a:1", subjectQueryOf("?loan=20&order=asc")), `${wallet}/event/a%3A1?loan=20`);
  assert.equal(eventLands(`${wallet}/event/a%3A1`), true);
  assert.equal(positionPathOf(`${wallet}/event/a%3A1`), wallet);
  assert.equal(subjectQueryOf("?loan=20"), "loan=20");
});

const fixture = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v2-trove-page/sample.json", import.meta.url), "utf8"),
);
const troveEvents = [...fixture.timeline.events].sort((a, b) => a.timestamp - b.timestamp);
const trovePath = `/ethereum/liquity-v2/trove/WETH/${fixture.troveId}`;

test("Liquity V2: unlinked, the table keeps its Transaction column", () => {
  const rows = tableRows(trove.timelineTable(troveEvents, "WETH"));
  assert.equal(rows[0], "| # | Date | Action | Debt after (BOLD) | Collateral after (WETH) | Transaction |");
  assert.match(rows[2], /\| \[0x[0-9a-f]{8}…\]\(https:\/\/etherscan\.io\/tx\/0x[0-9a-f]{64}\) \|$/);
});

// The whole Copy Trove of the sample, recorded from the builder before the
// links came in (18edcf99e). A build with no page gives it byte for byte.
test("Liquity V2: built with no page, the whole copy is the one recorded before the links", () => {
  const recorded = readFileSync(new URL("../fixtures/liquity-v2-trove-page/sample.copy.md", import.meta.url), "utf8");
  const copy = trove.troveToMarkdown({
    trove: fixture.troves.data[0],
    prices: fixture.prices.data,
    debtInFront: null,
    trovesAhead: null,
    events: troveEvents,
    generatedAt: new Date("2026-12-21T00:00:00Z"),
  });
  assert.equal(copy, recorded);
});

test("Liquity V2: linked, each action links to its event page and the column goes", () => {
  const rows = tableRows(withEventLinks(linkFor(trovePath), () => trove.timelineTable(troveEvents, "WETH")));
  assert.equal(rows[0], "| # | Date | Action | Debt after (BOLD) | Collateral after (WETH) |");
  assert.equal(rows[1], "|---|------|--------|-------------------|------------------------|");
  const first = troveEvents[0];
  const cells = rows[2].split(" | ");
  assert.equal(cells[2], `[Open](${ORIGIN}${trovePath}/event/${encodeURIComponent(first.id)})`);
  assert.ok(rows.every((r) => !r.includes("etherscan")));
  assert.equal(rows.length, troveEvents.length + 2);
});

const aaveEvent = (n, eventType, amount) => ({
  id: `0x${String(n).repeat(64)}_${n}`,
  txHash: `0x${String(n).repeat(64)}`,
  etherscanUrl: `https://etherscan.io/tx/0x${String(n).repeat(64)}`,
  timestamp: 1_765_000_000 + n * 86_400,
  blockNumber: 23_000_000 + n,
  context: { protocol: "aave-v3", data: { eventType, reserveSymbol: "USDC", reserve: "USDC", amount } },
});
const aaveEvents = [aaveEvent(1, "supply", "1000"), aaveEvent(2, "borrow", "400")];
const note = { kind: "vault-terms", statement: "the reserve's terms changed", to: { block: 23_000_002 } };
const notes = new Map([[aaveEvents[1].id, [note]]]);
const aavePath = "/ethereum/aave-v3/0x00000000000000000000000000000000000000aa";

test("Aave V3 with a note: unlinked, the note follows the hash", () => {
  const rows = tableRows(aave.timelineTable(aaveEvents, undefined, notes));
  assert.equal(rows[0], "| # | Date | Action | Asset | Amount | Transaction |");
  assert.match(
    rows[3],
    /\| Borrow \| USDC \| 400 \| \[0x22222222…\]\(.+\) — vault note: the reserve's terms changed, at block 23,000,002 \|$/,
  );
});

test("Aave V3 with a note: linked, the note follows the action, and the market stays in the link", () => {
  const rows = tableRows(
    withEventLinks(linkFor(`${aavePath}/event/x`, "?market=prime&order=desc"), () =>
      aave.timelineTable(aaveEvents, undefined, notes),
    ),
  );
  assert.equal(rows[0], "| # | Date | Action | Asset | Amount |");
  assert.equal(rows[1], "|---|------|--------|-------|--------|");
  const href = (e) => `${ORIGIN}${aavePath}/event/${encodeURIComponent(e.id)}?market=prime`;
  assert.match(
    rows[2],
    new RegExp(`\\| \\[Supply\\]\\(${href(aaveEvents[0]).replace(/[.?]/g, "\\$&")}\\) \\| USDC \\| 1,000 \\|$`),
  );
  assert.ok(
    rows[3].endsWith(
      `| [Borrow](${href(aaveEvents[1])}) — vault note: the reserve's terms changed, at block 23,000,002 | USDC | 400 |`,
    ),
  );
});

test("the link lasts for one build only", () => {
  withEventLinks(linkFor(trovePath), () => trove.timelineTable(troveEvents, "WETH"));
  assert.match(tableRows(trove.timelineTable(troveEvents, "WETH"))[0], /Transaction \|$/);
});
