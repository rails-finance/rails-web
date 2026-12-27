/* The rules that can cost a reader money, and where the page of an open
 * position says each: the Lifetime flows help, a figure's tip or the notice.
 * `wired` is the line that puts those words on the page. */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const said = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      path.join(REPO, "tsconfig.json"),
      path.join(REPO, "scripts/test/position-rules.render.mjs"),
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const PAGE = "components/protocol/";
const RULES = [
  {
    rule: "f(x): the keeper's bounty comes out of the position's collateral, at the pool's rates",
    words: said.fx.read.Bounties,
    says: /collateral pays the keeper 2\.5% over the debt repaid on a rebalance, 4% on a liquidation/,
    wired: [PAGE + "fx/position-page.tsx", "learnMore: fxFlowsContent(terms)"],
  },
  {
    rule: "f(x): what the pool charges for each act",
    words: said.fx.read.Fees,
    says: /0\.3% of a deposit, 0\.1% of a withdrawal, 0\.2% of a repayment and nothing on a borrow/,
    wired: ["app/(app)/ethereum/fx/[position]/position-view.tsx", "terms={terms}"],
  },
  {
    rule: "Alchemix: what a liquidation costs, and when it clears all the debt",
    words: said.alchemix.help.Liquidation,
    says: /costs 1\.5% of the collateral above the debt.*all the debt is cleared/,
    wired: [PAGE + "alchemix/position-page.tsx", "learnMore: ALCHEMIX_LIFETIME_FLOWS"],
  },
  {
    rule: "Alchemix: the liquidation figure's tip says the cost",
    words: said.alchemix.tip,
    says: /costs 1\.5% of the collateral above the debt/,
    wired: [PAGE + "alchemix/alchemix-first-view.tsx", "tip: W.dropTip"],
  },
  {
    rule: "Liquity V1: another Trove's debt can be passed to this one",
    words: said.liquityV1.help.Redistribution,
    says: /debt and ETH pass to the other Troves/,
    wired: [PAGE + "liquity-v1/position-page.tsx", 'learnMore: liquityV1Modal("flows")'],
  },
  {
    rule: "Liquity V1: Recovery Mode, before it is on",
    words: said.liquityV1.help["Recovery Mode"],
    says: /^if the total collateral ratio of all Troves falls below 150%.*can be liquidated above 110%/,
    wired: [PAGE + "liquity-v1/position-page.tsx", 'learnMore: liquityV1Modal("flows")'],
  },
  {
    rule: "Liquity V1: the liquidation price's tip says when Recovery Mode would apply",
    words: said.liquityV1.tip,
    says: /if the total collateral ratio of all Troves, 420(\.0+)?% now, falls below 150%/,
    wired: [PAGE + "liquity-v1/liquity-v1-risk-slot.tsx", 'id: "liquidates-at"'],
  },
  {
    rule: "Aave V3: with one asset on both sides, only interest moves the health factor",
    words: said.aaveV3["One asset on both sides"],
    says: /only interest moves the health factor/,
    wired: [PAGE + "aave-v3/position-page.tsx", "learnMore: aaveV3EconomicsContent("],
  },
  {
    rule: "Aave V4: a remainder under $1,000 is taken whole",
    words: said.aaveV4,
    says: /under \$1,000 of a debt or a collateral takes all of it/,
    wired: [PAGE + "aave-v4/aave-v4-position-notice.tsx", 'positionNodes("remainder_whole"'],
  },
  {
    rule: "Frankencoin V1: a mint pays at least 4 weeks' interest",
    words: said.frankencoin["Interest up front"],
    says: /for at least 4 weeks/,
    wired: [PAGE + "frankencoin/position-page.tsx", "frankencoinFlowsContent(view.hub)"],
  },
];

for (const { rule, words, says, wired } of RULES)
  test(rule, () => {
    assert.match(words ?? "", says);
    const [file, line] = wired;
    assert.ok(fs.readFileSync(path.join(REPO, file), "utf8").includes(line), `${file} no longer has: ${line}`);
  });

test("f(x): with the terms unread, the bounty and the fees are said with no rate", () => {
  for (const words of [said.fx.unread.Bounties, said.fx.unread.Fees]) {
    assert.ok(words);
    assert.doesNotMatch(words, /\d/);
  }
});

test("Liquity V1: the tip leaves Recovery Mode to the notice while it is on, and states no unread ratio", () => {
  assert.doesNotMatch(said.liquityV1.tipOn, /Recovery Mode/);
  assert.doesNotMatch(said.liquityV1.tipUnread, /Recovery Mode/);
});
