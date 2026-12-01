// Run by scripts/test/polaris-map-menu-item.test.mjs through tsx (the cards
// are .tsx and import through `@/`): each Polaris card's ⋮ rows, with and
// without the header's wallet (ui-jobs 942), printed as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CdpMenuRows } from "@/components/protocol/polaris/polaris-position-card";
import { LoanMenuRows } from "@/components/protocol/polaris/polaris-loan-card";
import { DepositMenuRows } from "@/components/protocol/polaris/polaris-deposit-card";
import { PethMenuRows } from "@/components/protocol/polaris/polaris-peth-card";

const W = "0xC513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const close = () => {};
const r = (c, p) => renderToStaticMarkup(h(c, { close, ...p }));
process.stdout.write(
  JSON.stringify({
    cdp: r(CdpMenuRows, { v: { market: "goldp", cdpId: "93277", owner: W } }),
    cdpNoOwner: r(CdpMenuRows, { v: { market: "goldp", cdpId: "93277", owner: null } }),
    loan: r(LoanMenuRows, { row: { loan_id: "28" }, wallet: W }),
    loanNoWallet: r(LoanMenuRows, { row: { loan_id: "28" } }),
    deposit: r(DepositMenuRows, { row: { market: "usdp", token_id: "7" }, wallet: W }),
    peth: r(PethMenuRows, { address: W.toLowerCase() }),
  }),
);
