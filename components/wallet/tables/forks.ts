// Ebisu and Asymmetry on the wallet page: their Troves over the listing's
// parts, with the branch prices and the LTV the page read, and their Stability
// Pool deposits, whose listings draw cards. No fork's pool is read for a
// deposit here, so its second column is what it was paid.

import { ASYMMETRY_POSITIONS_TABLE } from "@/components/protocol/asymmetry/positions-table";
import { EBISU_POSITIONS_TABLE } from "@/components/protocol/ebisu/positions-table";
import type { PositionsTableParts } from "@/components/shared/positions-table";
import { stateOf } from "@/components/wallet/wallet-position-card";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { liquityForkTableNotes } from "@/lib/shared/liquity-fork-notes";
import { isOff } from "@/lib/shared/feature-off";
import type { WalletPosition } from "@/lib/wallet/types";
import { amountOf, depositParts, heldOf, inside } from "./deposits";
import { cardOf, overWallet, risk, valued, walletUsd, type WalletTable } from "./parts";

type Fork = "ebisu" | "asymmetry";
const FORKS = {
  ebisu: { name: "Ebisu", stable: "ebUSD" },
  asymmetry: { name: "Asymmetry", stable: "USDaf" },
} as const;

function troves<T>(fork: Fork, table: PositionsTableParts<T>, rowOf: (p: WalletPosition) => T): WalletTable {
  const { measure } = table;
  const terms = liquityFamilyTerms(fork);
  const TABLE_NOTES = liquityForkTableNotes(FORKS[fork].stable, terms);
  const usd = walletUsd("collateralUsd", `the branch's price in ${FORKS[fork].name}'s price feed`);
  return {
    kind: fork,
    heading: "Troves",
    parts: valued(
      overWallet(table, rowOf, {
        risk: { ...risk(terms.ratio), note: TABLE_NOTES.ratio },
        // Interest stops when a branch is shut down.
        ...(isOff(measure)
          ? {}
          : {
              measure: {
                ...measure,
                of: (p: WalletPosition) => (p.status === "moved" || stateOf(p) ? null : measure.of(rowOf(p))),
              },
            }),
      }),
      {
        ...usd,
        of: (p) => (stateOf(p)?.record?.withdrawal ? null : usd.of(p)),
        missing: (p) =>
          stateOf(p)?.record?.withdrawal
            ? "The branch's pool holds 0 since its shutdown."
            : "No price was read for this branch.",
      },
    ),
  };
}

const deposit = (p: WalletPosition) => cardOf("fork-deposit")(p).row;

function deposits(fork: Fork): WalletTable {
  const { name, stable } = FORKS[fork];
  const TABLE_NOTES = liquityForkTableNotes(stable, liquityFamilyTerms(fork));
  const paid = { label: "Collateral paid in", title: "Collateral from liquidations this deposit was paid." };
  const collateral = (p: WalletPosition) => heldOf(deposit(p).collateral_type, deposit(p).coll_gain_raw, paid.title);
  return {
    kind: "fork-deposit",
    fork,
    heading: "Stability Pool deposits",
    parts: depositParts(deposit, {
      caption: `${name} Stability Pool deposits`,
      owner: (p) => deposit(p).depositor,
      tags: (p) => [deposit(p).collateral_type],
      sides: [
        inside({
          label: "Deposit",
          note: TABLE_NOTES.deposit,
          word: "deposited",
          symbol: stable,
          now: () => null,
          last: (p) => deposit(p).deposit_raw,
          total: (p) => deposit(p).deposited_raw,
          peak: { label: "Deposited", title: "Everything put into this deposit while it was open." },
          value: { none: `No ${name} deposit is priced here.`, standard: "S41" },
        }),
        {
          label: paid.label,
          note: TABLE_NOTES.depositCollateral,
          word: "paid in",
          empty: "None paid in",
          held: collateral,
          value: { none: `No ${name} deposit is priced here.`, standard: "S41" },
          peak: { ...paid, held: collateral },
        },
      ],
      measure: {
        label: `${stable} yield`,
        note: TABLE_NOTES.depositYield,
        of: (p) =>
          amountOf(stable, deposit(p).yield_gain_raw, "Yield paid at this deposit's deposits, withdrawals and claims."),
      },
    }),
  };
}

export const EBISU_WALLET_TABLES: readonly WalletTable[] = [
  troves("ebisu", EBISU_POSITIONS_TABLE, (p) => cardOf("ebisu")(p).row),
  deposits("ebisu"),
];
export const ASYMMETRY_WALLET_TABLES: readonly WalletTable[] = [
  troves("asymmetry", ASYMMETRY_POSITIONS_TABLE, (p) => cardOf("asymmetry")(p).row),
  deposits("asymmetry"),
];
