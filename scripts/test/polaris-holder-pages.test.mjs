// An Earn Pool deposit's, a Floor Loan's and a pETH account's page comes with
// its wallet's name, as a CDP's does (polaris-holder-name.test.mjs): the
// heading has it when the page first shows, and the browser does not ask for
// it (rails-ops ui-jobs 1212).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("polaris-holder-pages.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const HOLDER = "0x" + "ab".repeat(20);
const HASH = "0x" + "1c".repeat(32);
const SHARES = "1258819390376348410.508269561978931162";
const event = {
  ...{ deployment_id: "sepolia-2026-08", event_key: "one", block_number: "11700000", tx_index: 1, log_index: 1 },
  ...{ tx_hash: HASH, block_timestamp: "1763337600", tx_from: HOLDER, tx_gas_used: null, tx_gas_price: null },
  ...{ from_addr: null, to_addr: null },
};
const life = {
  ...{ deployment_id: "sepolia-2026-08", holder: HOLDER, status: "open", tx_count: 1 },
  ...{ last_block: "11700000", last_timestamp: "1763337600", last_tx_hash: HASH },
};
const read = {
  ...{ deployment_id: "sepolia-2026-08", served_thru_block: "11800000", totalEvents: 1 },
  pagination: { limit: 100, offset: 0, order: "desc" },
};
const nothing = (...keys) => Object.fromEntries(keys.map((k) => [k, "0"]));
const snapshot = { snapshot_p: `1${"0".repeat(36)}`, ...nothing("snapshot_s", "snapshot_b", "snapshot_scale") };
const DEPOSITED = `1401${"0".repeat(18)}`;
const COLL = `1${"0".repeat(18)}`;
const DEBT = "1260301649662357011";

const PAGES = {
  deposit: {
    holder: HOLDER,
    initial: {
      ...{ ...read, market: "usdp", token_id: "40" },
      rows: [
        {
          ...{ ...event, ...snapshot, market: "usdp", token_id: "40", event_type: "deposit_operation", operation: 0 },
          ...{ top_up_or_withdrawal: DEPOSITED, new_deposit: DEPOSITED, deposited_to_here: DEPOSITED },
          ...nothing("deposit_loss", "stable_gain_since", "stable_gain_claimed", "bc_gain_since", "bc_gain_claimed"),
          ...nothing("stashed_bc_tokens", "deposit_before", "withdrawn_to_here", "burned_to_here"),
          ...nothing("stable_gain_to_here", "stable_claimed_to_here", "bc_gain_to_here", "bc_claimed_to_here"),
          updated_log_index: 2,
        },
      ],
      position: {
        ...{ ...life, ...snapshot, market: "usdp", token_id: "40", vault_held: false, op_count: 1 },
        ...{ deposit_raw: DEPOSITED, deposited_raw: DEPOSITED, minted_block: "11700000", burned_block: null },
        ...{ first_block: "11700000", first_timestamp: "1763337600" },
        ...nothing("stashed_bc_raw", "withdrawn_raw", "burned_raw", "stable_gain_raw", "stable_claimed_raw"),
        ...nothing("bc_gain_raw", "bc_claimed_raw"),
      },
    },
  },
  loan: {
    holder: HOLDER,
    initial: {
      ...{ ...read, loan_id: "63", index: null },
      rows: [
        {
          ...{ ...event, loan_id: "63", event_type: "opened", borrower: HOLDER },
          ...{ coll_change: COLL, debt_change: DEBT, coll_before: "0", coll_after: COLL, shares_before: "0" },
          ...{ shares_change: SHARES, shares_after: SHARES, net_borrowed_to_here: DEBT, debt_after: DEBT },
          ...{ debt_per_share: "1001177499566133510544067735", debt_per_share_block: null, floor_price: null },
          ...{ debt_per_share_log_index: null, debt_per_share_tx_hash: null },
        },
      ],
      position: {
        ...{ ...life, loan_id: "63", borrower: HOLDER, coll_raw: COLL, shares_raw: SHARES, debt_at_index_raw: DEBT },
        ...{ net_borrowed_raw: DEBT, cost_raw: "0", opened_block: "11700000", opened_timestamp: "1763337600" },
        ...{ opened_tx_hash: HASH, closed_block: null, adjust_count: 0 },
      },
    },
  },
};
const peth = JSON.parse(readFileSync(new URL("../fixtures/polaris-peth/light-b6a329ca.json", import.meta.url), "utf8"));
PAGES.peth = { holder: peth.address, initial: peth };

async function open(name, came) {
  const { holder, initial } = PAGES[name];
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const named = () => page.evaluate(() => document.body.textContent.includes("holder.eth"));
  await page.evaluate((a) => window.t.mount(...a), [name, holder, initial, came]);
  const first = await named();
  // Past the names' batch.
  await page.waitForTimeout(600);
  const asked = (await page.evaluate(() => window.t.asked())).filter(
    (u) => /address-kind/.test(u) || (/\/api\/ens\//.test(u) && u.toLowerCase().includes(holder)),
  );
  const out = { first, later: await named(), asked };
  await ctx.close();
  assert.deepEqual(errors, []);
  return out;
}

for (const name of Object.keys(PAGES)) {
  test(`${name}: the name is there as the page shows, and nothing is asked`, opts, async () => {
    assert.deepEqual(await open(name, { name: "holder.eth" }), { first: true, later: true, asked: [] });
  });

  test(`${name}: a name the server did not have in time is not added`, opts, async () => {
    assert.deepEqual(await open(name, { name: undefined }), { first: false, later: false, asked: [] });
  });

  test(`${name}: without the page's facts the browser asks for the name`, opts, async () => {
    const { asked } = await open(name, null);
    assert.ok(asked.some((u) => /\/api\/ens\//.test(u)));
  });
}
