// An amount a liquidation or a redemption took from its holder, and the debt it
// cleared, carry no sign in the CSV, the share picture or an export's Amounts, and
// say what happened (lib/shared/event-moves.ts, ui-jobs 1257). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { eventMoves } = await import("../../lib/shared/event-moves.ts");
const { eventsToCsv } = await import("../../lib/shared/events-to-csv.ts");
const { movedByEvent } = await import("../../lib/shared/moved-amount.ts");
const { eventCardModel } = await import("../../lib/share/event-model.ts");

const flow = (tokenSymbol, n, direction, more = {}) => ({
  token: "",
  tokenSymbol,
  tokenDecimals: 6,
  amount: String(n * 1e6),
  amountFormatted: n,
  direction,
  ...more,
});
const event = (protocol, data, flows, actionType = data.eventType ?? data.src) => ({
  id: "e",
  txHash: "0x1",
  blockNumber: 1,
  timestamp: 1_700_000_000,
  wallet: "0xw",
  etherscanUrl: "",
  actionType,
  actionLabel: "x",
  flows,
  context: { protocol, data },
});
/** The Token Flows cell, whichever column its protocol gives it. */
const cell = (e) => {
  const [head, row] = eventsToCsv([e]).split("\r\n");
  return row.split(",")[head.split(",").findIndex((h) => h.startsWith("Token Flows"))];
};
const liq = (more) => ({ eventType: "liquidation", ...more });
const COLL = flow("WETH", 2, "out");
const DEBT = flow("USDC", 3000, "out");
const SEIZED = "WETH 2 seized; USDC 3000 of debt cleared";

/** What each family's row says, whichever way its flows point. */
const TAKEN = [
  [event("aave-v3", liq({ collateralSymbol: "WETH", reserveSymbol: "USDC" }), [COLL, DEBT]), SEIZED],
  [
    event(
      "aave-v3",
      liq({ collateralSymbol: "WETH", reserveSymbol: "USDC", liquidatedCollateralAmount: "2", debtToCover: "3000" }),
      [],
    ),
    SEIZED,
  ],
  [
    event("aave-v3", { eventType: "bad_debt_written_off", reserveSymbol: "USDC" }, [DEBT]),
    "USDC 3000 of debt written off",
  ],
  [event("spark", liq({ reserveSymbol: "USDC" }), [COLL, DEBT]), SEIZED],
  [
    event("spark", liq({ reserveSymbol: "WETH" }), [COLL, flow("WETH", 1, "out")]),
    "WETH 2 seized; WETH 1 of debt cleared",
  ],
  [
    event("compound-v2", liq({ marketSymbol: "USDC" }), [DEBT, flow("cETH", 9, "out")]),
    "USDC 3000 of debt cleared; cETH 9 seized",
  ],
  [event("compound-v2", { eventType: "seize_out" }, [flow("cETH", 9, "out")]), "cETH 9 seized"],
  [event("compound-v2", { eventType: "seize_burn" }, [flow("cETH", 9, "out")]), "cETH 9 seized"],
  [
    event("moonwell", liq({ marketSymbol: "USDC" }), [DEBT, flow("mWETH", 9, "out")]),
    "USDC 3000 of debt cleared; mWETH 9 seized",
  ],
  [
    event("compound", { eventType: "absorb_collateral", assetSymbol: "WETH" }, [flow("WETH", 2, "in")]),
    "WETH 2 seized",
  ],
  [event("compound", { eventType: "absorb_debt", assetSymbol: "USDC" }, [DEBT]), "USDC 3000 of debt cleared"],
  [event("fluid", { eventType: "liquidated", colDelta: "-2", borrowSymbol: "USDC" }, [COLL, DEBT]), SEIZED],
  [event("fluid", { eventType: "absorbed", colDelta: "0", borrowSymbol: "USDC" }, [DEBT]), "USDC 3000 of debt cleared"],
  [event("morpho", liq({ loanSymbol: "USDC" }), [COLL, flow("USDC", 3000, "in")]), SEIZED],
  [
    event("morpho", liq({ loanSymbol: "USDC" }), [COLL, flow("USDC", 3000, "in", { decimalsUnread: true })]),
    "WETH 2 seized; USDC not loaded",
  ],
  [
    event("makerdao", { eventType: "grab", collateralSymbol: "WETH" }, [COLL, flow("DAI", 9, "in")]),
    "WETH 2 seized; DAI 9 of debt cleared",
  ],
  [event("fx", liq({}), [COLL, flow("fxUSD", 9, "in")]), "WETH 2 seized; fxUSD 9 of debt cleared"],
  ...[{ role: "borrower" }, {}].map((by) => [
    event("llamalend", liq({ borrowedSymbol: "USDC", ...by }), [flow("WETH", 2, "in"), DEBT]),
    SEIZED,
  ]),
  // These rows carry no flows: the amounts are the event's fields.
  [
    event(
      "llamalend",
      liq({
        ...{ role: "borrower", collateralSymbol: "WETH", borrowedSymbol: "crvUSD" },
        ...{ collateralDelta: "-3.9", convertedTaken: "13000", debtDelta: "-20210.4" },
      }),
      [],
    ),
    "WETH 3.9 seized; crvUSD 13000 seized; crvUSD 20210.4 of debt cleared",
  ],
  [
    event(
      "llamalend",
      liq({
        ...{ role: "borrower", collateralSymbol: "WETH", borrowedSymbol: "crvUSD" },
        ...{ collateralDelta: "-3.9", convertedTaken: "0.000000000000000004", debtDelta: "-5" },
      }),
      [],
    ),
    "WETH 3.9 seized; crvUSD 5 of debt cleared",
  ],
  [event("dolomite", { eventType: "seize_out", marketSymbol: "WETH", weiDelta: "-3.777" }, []), "WETH 3.777 seized"],
  [event("dolomite", liq({ marketSymbol: "USDC", weiDelta: "5377.36" }), []), "USDC 5377.36 of debt cleared"],
  [event("dolomite", { eventType: "vaporize", marketSymbol: "USDC", weiDelta: "5" }, []), "USDC 5 of debt written off"],
  [
    event(
      "polaris",
      {
        ...{
          eventType: "liquidate",
          stableSymbol: "USDp",
          collLiquidated: "2.5",
          debtLiquidated: "1",
          collSurplus: "1",
        },
        raw: { debtLiquidated: "1000000000000000000", debtRedistributed: "500000000000000000" },
      },
      [],
    ),
    "pETH 2.5 seized; USDp 1.5 of debt cleared",
  ],
  ...[{ viewerRole: "borrower" }, {}].map((by) => [
    event("pwn", { eventType: "claimed", defaulted: true, ...by }, [COLL]),
    "WETH 2 taken by the lender",
  ]),
  [event("lido-lend", { src: "liquidation" }, [COLL]), "WETH 2 seized"],
  [event("lido-lend", { src: "settle", role: "borrower" }, [COLL]), "WETH 2 taken in settlement"],
  [
    event("liquity-v1", { eventType: "redemption", collDelta: "-2", debtDelta: "-3000.5" }, []),
    "ETH 2 redeemed; LUSD 3000.5 of debt cleared",
  ],
  [
    event("liquity-v1", { eventType: "liquidation", collDelta: "-2", debtDelta: "-3000.5" }, []),
    // No price and no receipt: how much stayed the owner's is not known.
    "ETH 2 left the position; LUSD 3000.5 of debt cleared",
  ],
  [
    event(
      "liquity-v1",
      {
        ...{ eventType: "liquidation", collDelta: "-2", debtDelta: "-3000.5" },
        eventRead: { liquidation: { share: "trove", surplusEth: "0.5" } },
      },
      [],
    ),
    "ETH 1.5 seized; ETH 0.5 set aside for the owner; LUSD 3000.5 of debt cleared",
  ],
  // The server gives this collateral "in" today (ui-jobs 1278); either way reads the same.
  ...["in", "out"].flatMap((way) => [
    [
      event("liquity-v2-troves", { eventType: "redemption", stateBefore: {}, stateAfter: {} }, [flow("WETH", 2, way)]),
      "WETH 2 redeemed",
    ],
    [
      event("liquity-v2-troves", { eventType: "liquidation", stateBefore: {}, stateAfter: {} }, [flow("WETH", 2, way)]),
      "WETH 2 seized",
    ],
  ]),
  ...["ebisu", "asymmetry", "basedollar"].flatMap((f) => [
    [
      event(f, { collateralSymbol: "WETH" }, [flow("WETH", 2, "in"), flow("USDx", 9, "out")], "redeemCollateral"),
      "WETH 2 redeemed; USDx 9 of debt cleared",
    ],
    [
      event(f, { collateralSymbol: "WETH" }, [flow("WETH", 2, "in"), flow("USDx", 9, "out")], "liquidate"),
      "WETH 2 seized; USDx 9 of debt cleared",
    ],
  ]),
];

test("the CSV says what became of an amount taken, with no sign", () => {
  for (const [e, words] of TAKEN) assert.equal(cell(e), words, `${e.context.protocol} ${e.actionType}`);
});

test("the share picture and an export's Amounts say it too", () => {
  for (const [e] of TAKEN) {
    const name = `${e.context.protocol} ${e.actionType}`;
    const said = eventMoves(e).map((m) => m.as);
    for (const f of eventCardModel(e, { session: e.context.protocol, subject: "s" }).flows) {
      assert.equal(f.sign, "", name);
      if (f.amount !== "Not loaded") assert.ok(said.includes(f.as), name);
    }
    const amounts = movedByEvent(e);
    assert.ok(amounts.length > 0, name);
    for (const a of amounts) assert.equal(a.sign, undefined, name);
    assert.deepEqual(
      amounts.map((a) => a.as),
      said,
      name,
    );
  }
  const [picture] = eventCardModel(TAKEN[0][0], { session: "aave-v3", subject: "s" }).flows;
  assert.deepEqual(picture, { sign: "", amount: "2.00", symbol: "WETH", as: "seized" });
});

test("what a holder or a liquidator moved keeps its sign", () => {
  const signed = [
    [event("compound", { eventType: "supply" }, [flow("USDC", 5, "out")]), "USDC -5"],
    [event("compound-v2", { eventType: "seize_in" }, [flow("cETH", 9, "in")]), "cETH +9"],
    [event("dolomite", { eventType: "liquidation_payout" }, [flow("USDC", 5, "out")]), "USDC -5"],
    [
      event("llamalend", liq({ role: "self" }), [flow("WETH", 2, "in"), flow("crvUSD", 5, "out")]),
      "WETH +2; crvUSD -5",
    ],
    [event("llamalend", liq({ role: "liquidator" }), [flow("WETH", 2, "in"), DEBT]), "WETH +2; USDC -3000"],
    [event("pwn", { eventType: "claimed", defaulted: true, viewerRole: "lender" }, [flow("WETH", 2, "in")]), "WETH +2"],
    [event("lido-lend", { src: "settle", role: "lender" }, [COLL]), "WETH -2"],
    [
      event("ebisu", { collateralSymbol: "WETH" }, [flow("WETH", 2, "in"), flow("ebUSD", 5, "out")], "closeTrove"),
      "WETH +2; ebUSD -5",
    ],
  ];
  for (const [e, words] of signed) assert.equal(cell(e), words, `${e.context.protocol} ${e.actionType}`);
});

test("no saved event of a taking carries a sign", () => {
  const TAKING = /^(liquidat|absorb|grab$|redeem|redemption|seize_(out|burn))/;
  const OWN = /payout|seize_in/;
  let read = 0;
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    const c = o.context;
    if (o.actionType && c?.protocol && c.data && Array.isArray(o.flows)) {
      const kind = String(c.data.eventType ?? o.actionType);
      const byHolder = ["self", "liquidator"].includes(c.data.role) || c.protocol.startsWith("alchemix");
      // A receipt token's "redeem" is the holder's withdrawal.
      const withdrawal = kind === "redeem";
      if ((TAKING.test(kind) || TAKING.test(o.actionType)) && !OWN.test(kind) && !byHolder && !withdrawal) {
        read += eventMoves(o).length;
        for (const m of eventMoves(o)) assert.equal(m.sign, undefined, `${c.protocol} ${kind} ${o.id}`);
      }
    }
    for (const v of Object.values(o)) walk(v);
  };
  for (const name of readdirSync("scripts", { recursive: true })) {
    if (!name.endsWith(".json")) continue;
    const text = readFileSync(`scripts/${name}`, "utf8");
    if (text.includes('"actionType"')) walk(JSON.parse(text));
  }
  assert.ok(read > 500, `only ${read} amounts read`);
});
