// Run by scripts/test/polaris-live-unread.test.mjs through tsx: an open Earn
// Pool deposit's and an open Floor Loan's card, while the live read runs and
// after it failed, printed as JSON.
import { createElement as h } from "react";
import { renderOnPolaris } from "./polaris.providers.tsx";
import { OnChain } from "./family-links.providers.tsx";
import { PolarisDepositCard } from "@/components/protocol/polaris/polaris-deposit-card";
import { PolarisLoanCard } from "@/components/protocol/polaris/polaris-loan-card";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const HOLDER = "0x" + "ab".repeat(20);
const both = { holder: HOLDER, status: "open", last_block: "11700000", last_timestamp: "1763337600", tx_count: 1 };
const deposit = { ...both, market: "usdp", token_id: "40", vault_held: false, deposit_raw: "1401000000000000000000" };
const loan = { ...both, loan_id: "63", borrower: HOLDER, coll_raw: "1", net_borrowed_raw: "1", cost_raw: "0" };
const draw = (Card, row, pending) =>
  renderOnPolaris(h(OnChain, { chain: SEPOLIA_CHAIN_ID }, h(Card, { row, wallet: HOLDER, now: null, pending })));

console.log(
  JSON.stringify(
    Object.fromEntries(
      [
        ["deposit", PolarisDepositCard, deposit],
        ["loan", PolarisLoanCard, loan],
      ].map(([k, Card, row]) => [k, { reading: draw(Card, row, true), failed: draw(Card, row, false) }]),
    ),
  ),
);
