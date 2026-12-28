// Liquity V2 on the wallet page: its Troves over the listing's parts, with the
// collateral's dollars and the LTV the wallet read gives, and its Stability
// Pool deposits, whose listing draws cards.

import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { stateOf } from "@/components/wallet/wallet-position-card";
import { depositNowFromChain } from "@/lib/liquity-v2/sp-math";
import type { LiquityV2DepositRow } from "@/lib/sources/api/liquity-v2-sp";
import { TABLE_NOTES } from "@/lib/liquity/receipt-notes";
import { LTV_LABEL } from "@/lib/liquity/ltv";
import { isOff } from "@/lib/shared/feature-off";
import type { WalletPosition } from "@/lib/wallet/types";
import { amountOf, depositParts, inside, partUsd, pending } from "./deposits";
import { cardOf, overWallet, risk, type WalletTable } from "./parts";

const troveOf = cardOf("liquity-v2");
const troves = overWallet(LIQUITY_V2_POSITIONS_TABLE, (p) => troveOf(p).row, {
  // The status says a Trove was passed on.
  tags: (p) => {
    const { tags } = LIQUITY_V2_POSITIONS_TABLE;
    return isOff(tags) ? [] : tags(troveOf(p).row).filter((t) => typeof t === "string");
  },
});
const [troveCollateral, troveDebt] = troves.sides;

const depositOf = cardOf("liquity-v2-deposit");
const deposit = (p: WalletPosition) => depositOf(p).row as LiquityV2DepositRow<string>;
const headOf = (p: WalletPosition) => {
  const { head } = depositOf(p);
  return head ? { ...depositNowFromChain(head), block: head.blockNumber } : null;
};

export const LIQUITY_V2_WALLET_TABLES: readonly WalletTable[] = [
  {
    kind: "liquity-v2",
    heading: "Troves",
    parts: {
      ...troves,
      sides: [
        {
          ...troveCollateral,
          value: {
            of: (p) => (stateOf(p)?.record?.withdrawal ? null : p.collateralUsd),
            title: "At a price worked out from Chainlink's feeds, read for this page.",
            missing: "The branch's pool holds 0 since its shutdown.",
          },
        },
        troveDebt,
      ],
      risk: { ...risk(LTV_LABEL), note: TABLE_NOTES.ltv },
      // Interest stops when a branch is shut down.
      measure: isOff(troves.measure)
        ? troves.measure
        : { ...troves.measure, of: ((of) => (p) => (stateOf(p) ? null : of(p)))(troves.measure.of) },
    },
  },
  {
    kind: "liquity-v2-deposit",
    heading: "Stability Pool deposits",
    parts: depositParts(deposit, {
      caption: "Liquity V2 Stability Pool deposits",
      owner: (p) => deposit(p).depositor,
      tags: (p) => [deposit(p).collateral_type],
      sides: [
        inside({
          label: "Deposit",
          note: TABLE_NOTES.deposit,
          word: "deposited",
          symbol: "BOLD",
          now: (p) => {
            const now = headOf(p);
            return now && { raw: now.now, block: now.block };
          },
          last: (p) => deposit(p).deposit_raw,
          total: (p) => deposit(p).deposited_raw,
          peak: { label: "Deposited", title: "Everything put into this deposit while it was open." },
          value: {
            of: (p) => partUsd(p, true),
            title: "At $1 each, the face Liquity V2 redeems BOLD at.",
            missing: "The deposit did not load.",
          },
        }),
        pending({
          label: "Pending collateral",
          note: TABLE_NOTES.pendingCollateral,
          symbol: (p) => deposit(p).collateral_type,
          now: (p) => {
            const now = headOf(p);
            return now && { raw: now.pendingColl, block: now.block };
          },
          paid: (p) => deposit(p).coll_gain_raw,
          peak: {
            label: "Collateral paid in",
            title: "Collateral from liquidations this deposit was paid while it was open.",
          },
          value: {
            of: (p) => partUsd(p, false),
            title: "At the branch's price in Liquity V2's price feed, read for this page.",
            missing: "No price was read for this branch.",
          },
        }),
      ],
      measure: {
        label: "BOLD yield",
        note: TABLE_NOTES.boldYield,
        of: (p) =>
          amountOf("BOLD", deposit(p).yield_gain_raw, "Yield paid at this deposit's deposits, withdrawals and claims."),
      },
    }),
  },
];
