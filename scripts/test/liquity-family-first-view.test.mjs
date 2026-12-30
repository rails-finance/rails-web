// The Liquity family's position overview on Ebisu, Asymmetry, Base Dollar
// and Liquity V1 (components/protocol/liquity-family/liquity-family-first-view.tsx):
// the card's amounts lead, its ratio, rate and panel rows fill the figures
// with "—" where the page has not read them, each deployment says its own
// ratio, and a closed Trove shows its outcome and peaks. The states are
// drawn in scripts/test/liquity-family-first-view.render.mjs, run through
// tsx because the components import through `@/`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-family-first-view.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const has = (state, words) => assert.ok(got[state].text.includes(words), `${state} lacks "${words}"`);
const lacks = (state, words) => assert.ok(!got[state].text.includes(words), `${state} has "${words}"`);

test("each fork's overview carries its own hook and draws no map row", () => {
  assert.match(got.asymmetryLive.html, /data-asymmetry-first-view=""/);
  assert.match(got.ebisuShut.html, /data-ebisu-first-view=""/);
  assert.match(got.basedollarUnread.html, /data-basedollar-first-view=""/);
  assert.match(got.v1Open.html, /data-liquity-v1-first-view=""/);
  const { shutOutcome: _outcome, carried: _, shutLevels: _levels, shutExport: _export, ...drawn } = got;
  // Liquity V2 has a map row.
  for (const [k, s] of Object.entries(drawn))
    if (!k.startsWith("v2")) assert.doesNotMatch(s.html, /data-first-view-map/, k);
});

test("an open Trove read live: the card's amounts lead and four figures follow", () => {
  assert.match(got.asymmetryLive.html, /data-first-view-headline="collateral"[\s\S]*data-first-view-headline="debt"/);
  has("asymmetryLive", "holds 0.059886 tBTC of collateral and 3.2K USDaf of debt");
  has("asymmetryLive", "its LTV is 54.5% and its interest rate is 5%");
  has("asymmetryLive", "Liquidates at");
  has("asymmetryLive", "~160.00");
});

test("each deployment states its ratio its docs' way", () => {
  // Asymmetry and Base Dollar: an LTV against the branch's Max LTV.
  has("asymmetryLive", "The orange mark is the borrow market's Max LTV, 83.33%");
  has("asymmetryLive", "(tBTC borrow market)");
  has("basedollarUnread", "The orange mark is the branch's Max LTV, 90.91%");
  // Ebisu: a collateralization ratio against its minimum.
  has("ebisuShut", "falls to the branch's Minimum Collateral Ratio (MCR), 135%");
  has("ebisuShut", "Its collateralization ratio is 183.3%");
  has("ebisuMcr115", "Minimum Collateral Ratio (MCR), 115%");
  // Liquity V1: one collateral, so no market, and its 110% minimum.
  has("v1Open", "falls to Liquity V1's Minimum Collateral Ratio (MCR), 110%");
  lacks("v1Open", "branch");
});

test("a figure with no value keeps its place and says why", () => {
  // No live read: no costs row in the card's panel.
  has("basedollarUnread", "Costs per year not read");
  // A shut-down Ebisu branch accrues no interest, and its pools are empty.
  has("ebisuShut", "Liquidation price branch shut down Costs per year branch shut down");
  has("v1Open", "Collateral ratio not read Room to borrow not read Liquidates at not read Debt in front not read");
  // A Trove redeemed to no debt.
  has("asymmetryNoDebt", "Costs per year no debt");
  lacks("asymmetryNoDebt", "—");
});

test("a fork's figures hold a bar while its live read is out, and none once it has ended", () => {
  const bars = (name) => (got[name].html.match(/data-first-view-pending=""/g) ?? []).length;
  // The listing's price stands: the costs and the redemption queue wait.
  assert.equal(bars("asymmetryWaiting"), 3);
  has("asymmetryWaiting", "Its LTV is 54.5% and its interest rate");
  lacks("asymmetryWaiting", "—");
  // No price yet: the LTV and the glance wait too, and nothing says it is unavailable.
  assert.equal(bars("asymmetryWaitingUnpriced"), 5);
  lacks("asymmetryWaitingUnpriced", "unavailable");
  // The read ended without an answer.
  assert.equal(bars("asymmetryFailedUnpriced"), 0);
  // The collateral's dollars, the glance and the ratio give one reason.
  const says = (name, words) => {
    assert.match(got[name].html, new RegExp(`data-first-view-eyeball-unavailable="">${words}<`), name);
    assert.match(got[name].html, new RegExp(`<span class="text-rb-500">${words}</span>`), name);
  };
  says("asymmetryFailedUnpriced", "not read");
  lacks("asymmetryFailedUnpriced", "price unavailable");
  // Ebisu's emptied pools have no dollars line: the glance alone says it.
  assert.match(got.ebisuFailedUnpriced.html, /data-first-view-eyeball-unavailable="">not read</);
  says("asymmetryUnpriced", "price unavailable");
  assert.doesNotMatch(got.asymmetryFailedUnpriced.html, /bg-blue-500/);
  // Nothing owed: the collateral's bar stands whole with no price needed.
  assert.match(got.asymmetryNoDebt.html, /bg-blue-500" data-glance-track/);
  assert.doesNotMatch(got.asymmetryNoDebt.html, /data-first-view-eyeball-unavailable/);
  has("asymmetryFailedUnpriced", "3.2K USDaf of debt. Its interest rate is 5% .");
  has("asymmetryFailedUnpriced", "Costs per year not read");
  // A shut-down branch has no costs to wait for.
  assert.equal(bars("ebisuWaiting"), 0);
});

test("Liquity V1's glance waits on its read, then says whether the read or the price is missing", () => {
  const glance = (name) => {
    const { html } = got[name];
    return [
      /bg-blue-500" data-glance-track/.test(html),
      /<div class="mt-3[^>]*data-first-view-pending=""/.test(html),
      html.match(/data-first-view-eyeball-unavailable="">([^<]*)</)?.[1] ?? null,
    ];
  };
  assert.deepEqual(glance("v1Waiting"), [false, true, null]);
  assert.deepEqual(glance("v1Open"), [false, false, "not read"]);
  assert.deepEqual(glance("v1Unpriced"), [false, false, "price unavailable"]);
});

test("a closed Trove: outcome in the glance's place and its peaks", () => {
  assert.doesNotMatch(got.basedollarClosed.html, /data-first-view-eyeball/);
  has("basedollarClosed", "Peak collateral 0.08 Peak debt 4.1K Outcome Closed 17 Nov 2026");
  has("ebisuLiquidated", "Outcome Liquidated 2 Mar 2026");
  has("v1Redeemed", "Outcome Fully redeemed 21 Jan 2026");
  lacks("v1Redeemed", "Collateral ratio");
});

test("a closed Trove's lifetime figures come from its whole history", () => {
  // Last rate, redemptions, and the replay's interest: the debt
  // grew 80 BD between its events; the 20 BD fee is counted apart.
  lacks("basedollarClosed", "Open for");
  has("basedollarClosed", "It closed on 17 Nov 2026 , after 10 months .");
  has("basedollarClosed", "Last rate");
  has("basedollarClosed", "5.0%");
  has("basedollarClosed", "None");
  has("basedollarClosed", "Interest paid");
  has("basedollarClosed", "80 BD");
  has("basedollarClosed", "It also paid 20 BD of upfront fees when it borrowed.");
  // A liquidation: the collateral seized, its surplus in the tip.
  has("ebisuLiquidated", "Collateral seized");
  has("ebisuLiquidated", "0.004 LBTC over the debt's value was left for the owner to claim");
  // Liquity V1: no rate; redemptions and the borrowing fees.
  lacks("v1Redeemed", "Last rate");
  has("v1Redeemed", "3 · 11,000 LUSD");
  has("v1Redeemed", "Fees paid");
  has("v1Redeemed", "50 LUSD");
  // Unread, each figure keeps its place with a dash and says why.
  const unread = got.basedollarClosedUnread.text;
  assert.equal((unread.match(/whole history, so this figure is not shown\. —/g) ?? []).length, 3);
});

test("a liquidation with redistribution: cleared debt from its operation row, the replay's interest", () => {
  has("ebisuLiquidatedRedist", "It paid 40.00 ebUSD of interest.");
  has("ebisuLiquidatedRedist", "which cleared 4.2K ebUSD of debt and seized 0.08 LBTC of collateral");
  // Cleared debt and surplus carry receipts.
  assert.match(got.ebisuLiquidatedRedist.html, /data-prov[^>]*>4\.2K ebUSD/);
  // The surplus claim a year on does not lengthen the life.
  has("ebisuLiquidatedRedist", "40 days");
  // The claim row is in the history but not the life.
  has("ebisuLiquidatedRedist", "Told from its 2 events up to its end, of 3 in its history.");
});

test("an opening with no operation row leaves the interest unsaid, with why", () => {
  lacks("ebisuNoOpOpen", "of interest");
  has("ebisuNoOpOpen", "Not shown: an event's debt moved with no operation row to separate the interest from it. —");
});

test("the history is told from the events, with how much of it the page holds", () => {
  has("asymmetryLive", "This Trove on Asymmetry (tBTC borrow market) opened on 21 Jan 2026 with 0.08 tBTC");
  has("asymmetryLive", "It was redeemed once");
  has("asymmetryLive", "clearing 100.00 USDaf of its debt");
  // The replay to the last event: 280 before the rate change, 10 before the
  // redemption. The debt read live today is not counted.
  has(
    "asymmetryLive",
    "By its last event it had been charged 290.00 USDaf of interest and changed its interest rate once",
  );
  has("asymmetryLive", "Today it holds 0.059886 tBTC of collateral");
  has("asymmetryLive", "Told from all 3 of its events.");
  has("basedollarClosed", "It closed on 17 Nov 2026");
  // A liquidation with no operation row: what it seized alone, no interest.
  has(
    "ebisuLiquidated",
    "It was liquidated on 2 Mar 2026 , after 40 days , which seized 0.08 LBTC of collateral, leaving 0.004 LBTC",
  );
  lacks("ebisuLiquidated", "of interest");
  assert.match(got.ebisuLiquidated.text, /Interest paid Interest paid\.[^—]*—/);
  // Liquity V1's MCR, named in the glance's tip, is listed under it with its receipt.
  has("v1Open", "there the Trove can be liquidated. Minimum Collateral Ratio (MCR) 110%.");
  has("v1Redeemed", "It was redeemed 3 times");
  has("v1Redeemed", "It paid 50.00 LUSD of borrowing fees");
  has("v1Redeemed", "It closed on 21 Jan 2026");
  has("v1Redeemed", "when redemptions cleared the last of its debt");
  // Before the history is read, the summary says so.
  has("v1Reopened", "This Trove on Liquity V1 opened on 22 Dec 2025 with 12.50 ETH");
  has("v1Reopened", "it had paid 25.00 LUSD of borrowing fees");
  has("v1Reopened", "Told from the one event of its last opening, of 3 in its history.");
  has("v1ReopenedClosed", "60 days after it was last opened");
  has("basedollarUnread", "Its history is not read yet, so this tells today's figures alone.");
  has(
    "basedollarClosedUnread",
    "was closed on 17 Nov 2026 (opening not read). At its peak it held 0.08 WETH against 4.1K BD of debt.",
  );
  has("basedollarClosedUnread", "Its history is not read yet, so the figures that need it wait for it.");
});

test("a fork Trove's notice says what the reader is warned of, and is off with nothing to say", () => {
  assert.equal(got.noticeNone.text, "");
  has("noticeWarned", "so the next redemption on the branch takes it first");
  has("noticeWarned", "below its 150% Critical Collateral Ratio (CCR)");
  has("noticeWarned", "didn’t refresh on this load");
  has(
    "noticeSurplus",
    "0.004 LBTC ( $392.00 ) is left over from the liquidation, claimable with claimCollateral() by the wallet that owned the Trove.",
  );
  assert.equal(got.noticeClaimed.text, "");
  has(
    "noticeRedist",
    "0.0021 tBTC of collateral and 140.5 USDaf of debt from other Troves’ liquidations have reached this Trove",
  );
  has("noticeRedist", "the contract records them at the Trove’s next change");
});

test("a Liquity V1 Trove's notice: Recovery Mode, a liquidation open now, a Trove the chain has closed", () => {
  assert.equal(got.v1NoticeNone.text, "");
  has(
    "v1NoticeRedist",
    "0.31 ETH of collateral and 512.25 LUSD of debt from other Troves’ liquidations have reached this Trove",
  );
  has("v1NoticeRecovery", "142");
  has("v1NoticeRecovery", "145.0%");
  has("v1NoticeBand", "Recovery Mode lets the Trove be liquidated now");
  lacks("v1NoticeBand", "130.0%");
  assert.match(got.v1NoticeSuperseded.html, /data-trove-position-notice=""/);
});

test("a live Liquity V1 Trove's summary names both assets and holds no block element", () => {
  has("v1Live", "ETH of collateral");
  has("v1Live", "LUSD of debt; its collateral ratio is 640.4% and its room to borrow is 799.8K LUSD");
  const summary = /<p[^>]*data-first-view-summary[^>]*>(.*?)<\/p>/s.exec(got.v1Live.html)?.[1] ?? "";
  assert.ok(summary.length > 0);
  assert.doesNotMatch(summary, /<div/);
});

test("a Liquity V1 or fork Trove whose live read failed leaves no figure waiting", () => {
  for (const label of ["Collateral ratio", "Room to borrow", "Liquidates at", "Debt in front"])
    has("v1Unread", `${label} not read`);
  has("asymmetryUnread", "Costs per year not read");
  for (const k of ["v1Unread", "asymmetryUnread"])
    assert.doesNotMatch(got[k].html, /data-skel-bar|data-card-pending/, k);
});

test("a Liquity V1 Trove's tips say what its debt holds and how far ETH can fall", () => {
  assert.match(got.v1Live.html, /including the 200 LUSD liquidation reserve and the one-time borrowing fees/);
  has("v1Live", "ETH can fall 82% before liquidation.");
  // Recovery Mode with the Trove under the total ratio: it can be liquidated now.
  lacks("v1LiveBand", "before liquidation");
});

test("an ended Liquity V1 Trove says what its owner kept or claimed", () => {
  has("v1Kept", "The owner kept 9,750.00 LUSD: what it received less what it repaid.");
  has("v1KeptAll", "The owner kept the 10,750.00 LUSD received over the Trove's life.");
  has("v1KeptLess", "The owner repaid 2,100.00 LUSD over the Trove's life, 100.00 more than it received.");
  has("v1KeptNone", "The owner received and repaid 2,000.00 LUSD over the Trove's life.");
  has("v1RedeemedClaimed", "5.2 ETH was left over, and the owner claimed it on 27 Jan 2026.");
  lacks("v1Redeemed", "left over");
});

test("a liquidated Liquity V1 Trove: what was taken, or that the owner's part was not read", () => {
  has("v1Capped", "4.00 ETH over the debt's value was left for the owner to claim. 10.00 ETH");
  has("v1Capped", "seized 10.00 ETH of collateral, leaving 4.00 ETH for the owner to claim.");
  has("v1Kept", "Not shown: how much the liquidation set aside for the owner was not read. —");
  has("v1Kept", "14.00 ETH of collateral left it, and how much was set aside for the owner was not read.");
  lacks("v1Kept", "seized 14.00 ETH");
});

test("a redistribution of one side names that side alone", () => {
  has("noticeDebtAlone", "512.25 LUSD of debt from other Troves’ liquidations has reached this Trove.");
  lacks("noticeDebtAlone", "of collateral");
});

test("a day with no recorded price names whose price it would have been", () => {
  const { v1, v2 } = got.carried;
  assert.match(v1[0], /^Liquity V2's WETH branch has none for this day/);
  assert.match(v1[1], /^Liquity V2 WETH branch PriceFeed/);
  assert.match(v2[0], /^the branch's daily price has none for this day/);
});

test("A fork's glance tip lists its limit only where the branch's MCR has a recorded source", () => {
  has("asymmetryLive", "the Trove can be liquidated. Max LTV 83.33%.");
  // Basedollar's MCR read is dated by a day, with no block.
  has("basedollarUnread", "the Trove can be liquidated.");
  lacks("basedollarUnread", "Max LTV 90.91%.");
  // Ebisu's LBTC branch records no log that set its MCR.
  has("ebisuWaiting", "Minimum Collateral Ratio (MCR), 135%: there the Trove can be liquidated.");
  lacks("ebisuWaiting", "(MCR) 135%.");
});

test("Liquity V2: a delegate no longer maintained is said under the balances of an open Trove", () => {
  assert.match(got.v2Deprecated.html, /data-first-view-notice=""/);
  has("v2Deprecated", "The ARM delegate is no longer maintained");
  assert.doesNotMatch(got.v2Closed.html, /data-first-view-notice/);
  // A Trove redeemed to no debt says why it has no figures.
  has("v2NoDebt", "no debt");
  assert.doesNotMatch(got.v2NoDebt.html, /data-first-view-notice|>—</);
});

test("a Trove with nothing on one side says so in words", () => {
  has("v2NoDebt", "holds 10.00 wstETH of collateral and owes nothing.");
  has("asymmetryNoDebt", "of collateral and owes nothing.");
  assert.match(got.v2OwesOnly.text, /owes 12\.0K BOLD ?, with no collateral\./);
});

// Each figure's label and what stands under it, in the overview's order.
const figuresOf = (state) =>
  got[state].html
    .split('data-first-view-figure="')
    .slice(1)
    .map((part) => {
      const body = part.split('<div class="mt-1.5')[1];
      return [
        part.slice(0, part.indexOf('"')),
        body.startsWith(" flex")
          ? "bar"
          : body
              .slice(body.indexOf(">") + 1, body.indexOf("</div>"))
              .replace(/<[^>]+>/g, "")
              .trim(),
      ];
    });
const third = (state) => figuresOf(state).slice(4);
const QUEUE_UNREAD = "The redemption queue was not read, so this figure is not shown.";

test("an open Trove's third row is its place in the redemption queue", () => {
  assert.deepEqual(third("v2Queue"), [
    ["Debt in front", "2.7M BOLD"],
    ["Troves in front", "1,041"],
  ]);
  has("v2Queue", "The BOLD debt of the wstETH branch's Troves paying a lower interest rate.");
  assert.deepEqual(
    third("asymmetryLive").map(([label, value]) => [label, value.slice(0, 6)]),
    [
      ["Debt in front", "120.0K"],
      ["Troves in front", "14"],
    ],
  );
  // The front of the queue is a 0, stated.
  assert.deepEqual(third("v2QueueZero"), [
    ["Debt in front", "0 BOLD"],
    ["Troves in front", "0"],
  ]);
  assert.deepEqual(
    third("asymmetryQueueZero").map(([, value]) => value.replace(/[^\d.]+$/, "")),
    ["0", "0"],
  );
});

test("the queue's figures hold a bar while it is read, and a dash with the reason where it was not", () => {
  for (const state of ["v2QueueReading", "asymmetryWaiting"])
    assert.deepEqual(third(state), [
      ["Debt in front", "bar"],
      ["Troves in front", "bar"],
    ]);
  lacks("v2QueueReading", QUEUE_UNREAD);
  for (const state of ["v2QueueUnread", "asymmetryQueueUnread", "asymmetryUnread"]) {
    assert.deepEqual(
      third(state),
      [
        ["Debt in front", "—"],
        ["Troves in front", "—"],
      ],
      state,
    );
    has(state, QUEUE_UNREAD);
  }
});

test("a dormant Trove says how a redemption treats it, in the queue's place", () => {
  assert.deepEqual(third("v2DormantFirst"), [["Redemption", "Redeemed first"]]);
  assert.deepEqual(third("v2DormantOther"), [["Redemption", "Not redeemable"]]);
  for (const state of ["v2DormantUnread", "asymmetryDormantUnread"]) {
    assert.deepEqual(third(state), [["Redemption", "—"]], state);
    has(state, QUEUE_UNREAD);
  }
  assert.deepEqual(third("v2DormantReading"), [["Redemption", "bar"]]);
  assert.deepEqual(third("asymmetryDormantFirst"), [["Redemption", "Redeemed first"]]);
  assert.deepEqual(third("asymmetryDormantOther"), [["Redemption", "Not redeemable"]]);
  // The listing's debt can lag a borrow: until the live read lands, it alone
  // calls no Trove out of reach.
  assert.deepEqual(third("asymmetryLagging"), [["Redemption", "bar"]]);
  assert.deepEqual(third("asymmetryNoDebt"), [["Redemption", "no debt"]]);
});

test("a closed Trove, a shut-down branch and a caller with no read of the queue draw no third row", () => {
  for (const state of ["v2QueueClosed", "basedollarClosed", "ebisuShut", "v2Deprecated"])
    assert.equal(figuresOf(state).length, state.endsWith("Closed") ? 3 : 4, state);
});

test("where a delegate sets the rate, a line under it names them with their management fee", () => {
  const under = (state) =>
    (got[state].html.split('data-first-view-under="">')[1] ?? "").split('data-first-view-figure="')[0];
  const words = (state) =>
    under(state)
      .replace(/<svg.*?<\/svg>/g, "")
      .replace(/<[^>]+>/g, "");
  assert.match(words("v2Delegate"), /· 0\.1% management fee/);
  has("v2Delegate", "The yearly rate the Trove's delegate set");
  for (const state of ["v2Delegate", "asymmetryDelegate"])
    has(state, "The delegate charges the management fee, a yearly share of the debt, on top.");
  // A fee of 0 is stated; an unknown name is the address, shortened.
  assert.match(words("v2DelegateFree"), /^0x0000…00d1.*· 0% management fee/);
  assert.match(words("asymmetryDelegate"), /0x0000…00d1.*· 0\.25% management fee/);
  assert.match(words("asymmetryDelegateUnread"), /· —.* fee/);
  has("asymmetryDelegateUnread", "do not state the delegate's management fee");
  assert.match(words("asymmetryDelegateUnnamed"), /^Delegate· —/);
  // The name opens the address by a press or a key.
  assert.match(under("v2DelegateFree"), /role="button"[^>]*tabindex="0"|tabindex="0"[^>]*role="button"/);
  for (const state of ["v2OwnRate", "asymmetryLive", "v2QueueClosed"]) assert.equal(under(state), "", state);
  has("v2OwnRate", "The yearly rate the owner set.");
});

test("the tip of Debt in front holds the queue's share on V2 and the Troves in front on V1", () => {
  has("v2Queue", "Share of the queue in front");
  has("v2Queue", "Share of the queue in front 25.0%");
  lacks("v2QueueNoTotal", "Share of the queue in front");
  has("v1Live", "Troves in front 37.");
  has("v1TrovesUnread", "Troves in front not read");
  assert.equal(figuresOf("v1Live").length, 4);
});

test("a dormant Trove's notice says why, and what a redemption and the owner can do", () => {
  has("dormantFirst", "so the next redemption on the branch takes it first");
  has("dormantOther", "so no redemption reaches this one");
  has("dormantUnread", "A redemption reaches it only while it is the dormant Trove");
  for (const state of ["dormantFirst", "dormantOther", "dormantUnread"])
    has(state, "The owner can close it to take back the collateral and the 0.0375 ETH liquidation reserve");
  has("dormantNoDebt", "Closing the Trove returns the 1.5 WETH and the 0.0375 ETH liquidation reserve to the owner.");
});

test("collateral left to claim has its dollar value where a price is read", () => {
  has("v1Surplus", "2 ETH ( $6,000.00 ) is left over");
  has("v1SurplusUnpriced", "2 ETH is left over");
  has("noticeSurplusUnpriced", "0.004 LBTC is left over");
});

test("a fork's yearly cost holds the management fee, or says it does not", () => {
  const cost = (state) => figuresOf(state).find(([label]) => label === "Costs per year")[1];
  // 3,200 at 5% is 160; the 0.25% fee adds 8.
  assert.match(cost("asymmetryLive"), /^~160/);
  assert.match(cost("asymmetryDelegate"), /^~168/);
  has("asymmetryDelegate", "A year's interest and management fee at today's rates");
  assert.match(cost("asymmetryDelegateUnread"), /^~160/);
  has("asymmetryDelegateUnread", "The delegate's management fee isn't in it");
  lacks("asymmetryLive", "The delegate's management fee isn't in it");
});

test("a fork's ratio tip holds the room to borrow, and none without a price", () => {
  // 0.05988588 × 98,000 ÷ 1.1 − 3,201 = 2,134.3.
  has("asymmetryLive", "Room to borrow 2.1K USDaf");
  assert.equal(figuresOf("asymmetryLive").length, 6);
  lacks("asymmetryWaiting", "Room to borrow");
  lacks("ebisuShut", "Room to borrow");
});

test("a Trove on a shut-down V2 branch is told so, with no yearly cost and its liquidation still stated", () => {
  has("v2ShutNotice", "shut down on");
  has("v2ShutNotice", "The Trove can still be closed, liquidated or taken by shutdown redemptions");
  const drawn = Object.fromEntries(figuresOf("v2Shut"));
  assert.equal(drawn["Interest per year"], "branch shut down");
  // 12,000 BOLD on 10 wstETH at the branch's 120%: $1,440, against the contract's $3,000.
  assert.equal(drawn["Liquidates on a drop of"], "52%");
  has("v2Shut", "Interest stopped accruing then.");
  // Which price the figures use, and that it can differ.
  has("v2ShutNotice", "The contract’s price can differ from the market’s.");
  has("v2Shut", "It uses the price the wstETH branch's contracts take, which can differ from the market's.");
  lacks("asymmetryShutNotice", "can differ from the market");
  assert.equal(figuresOf("v2Shut").length, 4);
  // The contract's price unread: no distance is worked from the market's.
  assert.equal(Object.fromEntries(figuresOf("v2ShutUnread"))["Liquidates on a drop of"], "price unavailable");
});

test("the redemptions' net outcome names the contract's price on a shut-down branch", () => {
  const [live, shut] = got.shutOutcome;
  assert.match(live, /\+\$275\.00 at the latest block's price\.$/);
  assert.match(shut, /\+\$275\.00 at the contract's price now\.$/);
});

test("a shut-down Asymmetry branch keeps its liquidation price; Ebisu's emptied pools state none", () => {
  const drawn = Object.fromEntries(figuresOf("asymmetryShut"));
  // 3,201 × 1.2 ÷ 0.05988588, on a BTC branch of 120%.
  assert.match(drawn["Liquidates at"], /^\$64\.1K$/);
  assert.equal(drawn["Costs per year"], "branch shut down");
  has("asymmetryShutNotice", "The Trove can still be closed, liquidated or taken by shutdown redemptions");
  assert.equal(Object.fromEntries(figuresOf("ebisuShut"))["Liquidation price"], "branch shut down");
  assert.match(
    got.shutExport.ebisuReceipt,
    /pools have held no collateral since the admin's withdrawal at block 26,238,016\. No liquidation price is shown\.$/,
  );
});

test("the liquidation level runs past a shutdown with no interest added, and ends there only on an emptied branch", () => {
  const { on, emptied, atShut } = got.shutLevels;
  assert.equal(on.end, "today");
  assert.equal(emptied.end, "shutdown");
  assert.ok(Math.abs(on.last - atShut) < 0.01, `${on.last} against ${atShut}`);
  assert.ok(on.days > emptied.days);
  // The export states the LTV and the liquidation price by the same rule.
  assert.deepEqual([got.shutExport.live, got.shutExport.emptied], [2, 0]);
});

test("the forks' panel, which Basedollar's card draws as it stands, has a room row and no blank value", () => {
  assert.deepEqual(got.carried.panel.active, ["debt-in-front", "troves-in-front", "costs", "room-to-borrow"]);
  assert.deepEqual(got.carried.panel.zombie, ["redemption —", "costs", "room-to-borrow"]);
});
