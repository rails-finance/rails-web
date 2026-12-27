// Run by scripts/test/polaris-map-menu-item.test.mjs through tsx (the cards
// are .tsx and import through `@/`): each Polaris card's ⋮ rows, with and
// without the header's wallet (ui-jobs 942), printed as JSON.
import { createElement as h } from "react";
import { POLARIS_2026_08, renderOnPolaris as renderToStaticMarkup } from "./polaris.providers.tsx";
import { CdpMenuRows } from "@/components/protocol/polaris/polaris-position-card";
import { LoanMenuRows } from "@/components/protocol/polaris/polaris-loan-card";
import { DepositMenuRows } from "@/components/protocol/polaris/polaris-deposit-card";
import { PethMenuRows } from "@/components/protocol/polaris/polaris-peth-card";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";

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
    // The address menu's Polaris rows (H13.6; ui-jobs 944): a position page,
    // the pETH account page and the map page.
    ownerRows: {
      position: polarisOwnerMenuItems(POLARIS_2026_08, W)?.map((i) => [i.key, i.href]),
      peth: polarisOwnerMenuItems(POLARIS_2026_08, W, undefined, false)?.map((i) => [i.key, i.href]),
      map: polarisOwnerMenuItems(POLARIS_2026_08, W, undefined, true, false)?.map((i) => [i.key, i.href]),
    },
  }),
);
