// Run by scripts/test/polaris-sp-loan-spine.test.mjs through tsx (the cards
// are .tsx and import through `@/`): Earn Pool deposit and Floor Loan rows as
// timeline rows, printed as JSON.
import { createElement as h } from "react";
import { renderOnPolaris as renderToStaticMarkup } from "./polaris.providers.tsx";
import { OnChain } from "./family-links.providers.tsx";
import { InTimeline } from "./spine-flank-caption.providers.tsx";
import {
  PolarisDepositEventCard,
  PolarisLoanEventCard,
} from "@/components/protocol/polaris/polaris-sp-loan-event-cards";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const HOLDER = "0x" + "ab".repeat(20);
const base = (key) => ({
  deployment_id: "sepolia",
  event_key: key,
  block_number: "11700000",
  tx_index: 1,
  log_index: 1,
  tx_hash: "0x" + "1c".repeat(32),
  block_timestamp: "1763337600",
  tx_from: HOLDER,
  tx_gas_used: null,
  tx_gas_price: null,
  from_addr: null,
  to_addr: null,
});
const deposit = (key, over) => ({
  ...base(key),
  market: "usdp",
  token_id: "40",
  event_type: "deposit_operation",
  operation: 0,
  deposit_loss: "0",
  top_up_or_withdrawal: "0",
  stable_gain_since: "0",
  stable_gain_claimed: "0",
  bc_gain_since: "0",
  bc_gain_claimed: "0",
  new_deposit: "1401000000000000000000",
  stashed_bc_tokens: "0",
  snapshot_p: null,
  snapshot_s: null,
  snapshot_b: null,
  snapshot_scale: null,
  updated_log_index: 2,
  deposit_before: "0",
  deposited_to_here: "1401000000000000000000",
  withdrawn_to_here: "0",
  burned_to_here: "0",
  stable_gain_to_here: "0",
  stable_claimed_to_here: "0",
  bc_gain_to_here: "0",
  bc_claimed_to_here: "0",
  ...over,
});
const loan = (key, over) => ({
  ...base(key),
  loan_id: "63",
  event_type: "adjusted",
  borrower: HOLDER,
  coll_change: "0",
  debt_change: "0",
  debt_per_share: "1001177499566133510544067735",
  debt_per_share_block: null,
  debt_per_share_log_index: null,
  debt_per_share_tx_hash: null,
  floor_price: null,
  shares_change: null,
  coll_before: "1000000000000000000",
  coll_after: "1000000000000000000",
  shares_before: "1258819390376348410.508269561978931162",
  shares_after: "1258819390376348410.508269561978931162",
  net_borrowed_to_here: "1260301649662357011",
  debt_after: "1260301649662357011",
  ...over,
});

const rows = {
  provided: deposit("provided", { top_up_or_withdrawal: "1401000000000000000000" }),
  withdrawn: deposit("withdrawn", {
    operation: 1,
    top_up_or_withdrawal: "-25020000000000000000",
    stable_gain_since: "1657617857750591858",
    stable_gain_claimed: "1657617857750591858",
    bc_gain_since: "45167193637326000",
    bc_gain_claimed: "45167193637326000",
    deposit_before: "1401000000000000000000",
    new_deposit: "1375980000000000000000",
    withdrawn_to_here: "25020000000000000000",
  }),
  opened: loan("opened", {
    event_type: "opened",
    coll_change: "1000000000000000000",
    debt_change: "1260301649662357011",
    coll_before: "0",
    shares_before: "0",
  }),
  repaid: loan("repaid", { debt_change: "-25000000000000000" }),
};

const out = {};
for (const [k, row] of Object.entries(rows)) {
  const common = { row, isLast: false, eventNumber: 1, holder: HOLDER };
  out[k] = renderToStaticMarkup(
    h(
      OnChain,
      { chainId: SEPOLIA_CHAIN_ID },
      h(
        InTimeline,
        null,
        row.loan_id
          ? h(PolarisLoanEventCard, { ...common, previous: null })
          : h(PolarisDepositEventCard, { ...common, vaultHeld: false }),
      ),
    ),
  );
}
process.stdout.write(JSON.stringify(out));
