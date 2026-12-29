// A PWN loan's copy (ui-jobs 1244): the page's overview and what is under it,
// the loan's events in the page's sentences, one numbered table, and nothing
// asked for at the press (export-page.mjs). That an event's words equal its
// card's is pwn-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { copies, longer, section, told, wordRows } from "./export-page.mjs";

const tails = wordRows("pwn-export-tails.render.mjs", "--conditions=react-server");
const family = await copies("pwn-export.dom.tsx", "pwn");
const { opts, close, copyOf: copy } = family;
test.after(close);

/** The copy of a fixture's page. `cut` changes what the page was served. */
const copyOf = (name, cut, as = name) => copy(as, { ...tails[name], ...cut?.(structuredClone(tails[name])) });
const loan = (id) => () => ({ loan: id });

for (const { loanId } of tails.position.summaries)
  test(`loan ${loanId}: every event carries its sentences, under the overview`, opts, async () => {
    const md = await copyOf("position", loan(loanId), `loan-${loanId}`);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.ok(md.includes(`?loan=${loanId})`));
    assert.equal(told(md).length, md.match(/^\| \d+ \| /gm).length);
  });
test("repaid: every event carries its sentences, under the overview", opts, async () => {
  const md = await copyOf("repaid");
  assert.equal(told(md).length, 9);
  assert.equal(md.match(/^\| \d+ \| /gm).length, 9);
});

test("a figure the overview states is not repeated under it", opts, async () => {
  const md = await copyOf("repaid");
  assert.match(md, /^- \*\*Repaid:\*\* 1,490\.4 USDT/m);
  assert.doesNotMatch(md, /\*\*(Repayment owed|Fixed interest \(|Status:)/);
  assert.match(section(md, "Loan terms"), /\*\*Lender:\*\* 0x192512b381127ac8e4235c178bc2088aff4e575c/);
  assert.match(section(md, "Loan terms"), /\*\*Due \(extended\):\*\* 2024-06-15 10:21 UTC, moved 4 times/);
});

/** Loan 59, its deadline passed and its collateral claimed by the lender. */
const claimed = (more) => (t) => {
  const events = t.events.filter((e) => e.context.data.loanId === "59");
  const e = events.find((x) => x.context.data.eventType === "created");
  const at = e.timestamp + 86400 * 20;
  const data = { ...e.context.data, eventType: "claimed", defaulted: true, isOpen: false };
  const claim = {
    ...e,
    id: "claimed:x:1",
    action: "claimed",
    actionLabel: "Claimed",
    txHash: `0x${"c".repeat(64)}`,
    blockNumber: e.blockNumber + 9,
    timestamp: at,
  };
  const summaries = t.summaries
    .filter((x) => x.loanId === "59")
    .map((x) => ({ ...x, status: "defaulted", defaulted: true, closedAt: at, closedBlock: x.createdBlock + 9 }));
  return { loan: "59", summaries, events: [...events, { ...claim, ...more, context: { ...e.context, data } }] };
};

test("a default's row names the collateral taken and what was left unpaid", opts, async () => {
  const md = await copyOf("position", claimed({}), "claimed");
  assert.match(section(md, "Loan terms"), /contract sums it:\*\* 0\.020137 WETH over 14 days/);
  assert.doesNotMatch(section(md, "Loan terms"), /\*\*(Owed at the deadline|Credit advanced|Interest:|Status:)/);
  assert.match(
    md,
    /\[Claimed\].*FRENS #5984 taken by the lender, 0\.440137 WETH left unpaid — the loan expired unpaid \|/,
  );
  assert.match(told(md).at(-1), /At the deadline the loan owed/);
});

test("collateral whose amount was not read says so, and never 0", opts, async () => {
  const cut = (t) => {
    const served = claimed({})(t);
    const { data } = served.events.at(-1).context;
    Object.assign(data, { collateralCategory: "ERC20", collateralId: undefined, collateralAmount: undefined });
    return served;
  };
  assert.match(await copyOf("position", cut, "no-amount"), /FRENS \(amount not read\) taken by the lender/);
});

test("a token whose decimals are not read: the event keeps its place, and no amount reads 0", opts, async () => {
  const weth = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
  const md = await copyOf("position", claimed({ decimalsUnread: [{ address: weth, label: "WETH" }] }), "unread");
  assert.match(told(md).at(-1), /^- Not loaded: /m);
  assert.match(md, /FRENS #5984 taken by the lender, not loaded WETH left unpaid/);
});

test("reused collateral whose way back is still being read marks the creation", opts, async () => {
  const md = await copyOf(
    "position",
    (t) => {
      const { summaries, events } = claimed({})(structuredClone(t));
      const [prior] = summaries;
      const later = { ...prior, loanId: "90", status: "open", defaulted: false, closedAt: null, closedBlock: null };
      Object.assign(later, { createdAt: prior.closedAt + 86400, createdBlock: prior.createdBlock + 99 });
      const again = events.slice(0, 2).map((e) => ({
        ...{ ...e, id: `${e.id}:again`, txHash: `0x${"d".repeat(64)}`, blockNumber: later.createdBlock },
        ...{ timestamp: later.createdAt, context: { ...e.context, data: { ...e.context.data, loanId: "90" } } },
      }));
      return { loan: "90", summaries: [later, prior], events: [...events, ...again] };
    },
    "reused",
  );
  const [created] = told(md).filter((e) => /· Created loan/.test(e));
  assert.match(created, /\(some details not loaded\)$/m);
});

test("a long history the page holds the newest part of keeps its numbers", opts, async () => {
  const cutoffBlock = 19_000_000;
  const md = await copyOf(
    "repaid",
    ({ events }) => ({
      events: longer(events, 70),
      cutoffBlock,
      opening: {
        ...{ totalEvents: 1130, firstTimestamp: 1_600_000_000, lastTimestamp: 1_700_000_000, cutoffBlock },
        ...{ firstBlock: 1, lastBlock: 2, byAction: [], byDay: [], byAsset: null, actors: null, flows: null },
        omitted: [],
      },
    }),
    "long",
  );
  assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of /);
  assert.equal(told(md).length, 20);
});

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await copyOf("repaid");
  await family.sameEvents("repaid");
});
