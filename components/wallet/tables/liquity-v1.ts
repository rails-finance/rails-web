// Liquity V1 on the wallet page: its Troves over the listing's parts, with the
// ETH price and the ratio the page read, and its Stability Pool deposit and
// LQTY stake, whose listings draw cards.

import { LIQUITY_V1_POSITIONS_TABLE } from "@/components/protocol/liquity-v1/positions-table";
import { depositNowFromChain } from "@/lib/liquity-v1/sp-math";
import { V1_TABLE_NOTES } from "@/lib/liquity-v1/receipt-notes";
import { stakeNowFromChain } from "@/lib/liquity-v1/staking-math";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { NATIVE } from "@/lib/shared/asset-roster";
import type { WalletPosition } from "@/lib/wallet/types";
import { amountOf, atBlock, depositParts, inside, partUsd, pending } from "./deposits";
import { cardOf, overWallet, risk, valued, walletUsd, type WalletTable } from "./parts";

const ONE_EACH = { none: "A wallet has one deposit and one stake.", standard: "S23" } as const;
const ETH_PRICE = "At the ETH price in Liquity V1's price feed, read for this page.";
const NO_ETH_PRICE = "No ETH price was read.";
const ethUsd = (p: WalletPosition) => p.usdParts?.find((x) => x.label.startsWith("ETH "))?.usd;

const deposit = (p: WalletPosition) => cardOf("liquity-v1-deposit")(p).row;
const depositNow = (p: WalletPosition) => {
  const { head } = cardOf("liquity-v1-deposit")(p);
  return head ? { ...depositNowFromChain(head), block: head.blockNumber } : null;
};
const stake = (p: WalletPosition) => cardOf("liquity-v1-stake")(p).row;
const stakeNow = (p: WalletPosition) => {
  const { head } = cardOf("liquity-v1-stake")(p);
  return head ? { ...stakeNowFromChain(head), block: head.blockNumber } : null;
};

export const LIQUITY_V1_WALLET_TABLES: readonly WalletTable[] = [
  {
    kind: "liquity-v1",
    heading: "Troves",
    parts: valued(
      overWallet(LIQUITY_V1_POSITIONS_TABLE, (p) => cardOf("liquity-v1")(p).row, {
        noun: "Trove",
        risk: { ...risk(ratioLabel("cdp")), note: V1_TABLE_NOTES.ratio },
      }),
      walletUsd("collateralUsd", "the ETH price in Liquity V1's price feed", NO_ETH_PRICE),
    ),
  },
  {
    kind: "liquity-v1-deposit",
    heading: "Stability Pool deposits",
    parts: depositParts(deposit, {
      caption: "Liquity V1 Stability Pool deposits",
      noun: "Deposit",
      owner: (p) => deposit(p).depositor,
      tags: ONE_EACH,
      sides: [
        inside({
          label: "Deposit",
          note: V1_TABLE_NOTES.deposit,
          word: "deposited",
          symbol: "LUSD",
          now: (p) => {
            const now = depositNow(p);
            return now && { raw: now.now, block: now.block };
          },
          last: (p) => deposit(p).deposit_raw,
          total: (p) => deposit(p).deposited_raw,
          peak: { label: "Deposited", title: "Everything put into this deposit while it was open." },
          value: {
            of: (p) => partUsd(p, true),
            title: "At $1 each, the face Liquity V1 redeems LUSD at.",
            missing: "The deposit did not load.",
          },
        }),
        pending({
          label: "Pending ETH",
          note: V1_TABLE_NOTES.depositEth,
          symbol: () => "ETH",
          address: NATIVE,
          now: (p) => {
            const now = depositNow(p);
            return now && { raw: now.pendingEth, block: now.block };
          },
          paid: (p) => deposit(p).eth_gain_raw,
          peak: { label: "ETH paid", title: "ETH from liquidations this deposit was paid while it was open." },
          value: { of: ethUsd, title: ETH_PRICE, missing: NO_ETH_PRICE },
        }),
      ],
      measure: {
        label: "LQTY paid",
        note: V1_TABLE_NOTES.lqtyPaid,
        of: (p) =>
          amountOf("LQTY", deposit(p).lqty_gain_raw, "Paid at this deposit's deposits, withdrawals and claims."),
      },
    }),
  },
  {
    kind: "liquity-v1-stake",
    heading: "LQTY stakes",
    parts: depositParts(stake, {
      caption: "Liquity V1 LQTY stakes",
      noun: "Stake",
      owner: (p) => stake(p).staker,
      tags: ONE_EACH,
      sides: [
        {
          ...inside({
            label: "Stake",
            note: V1_TABLE_NOTES.stake,
            word: "staked",
            symbol: "LQTY",
            now: (p) => {
              const now = stakeNow(p);
              return now && { raw: now.stake, block: now.block };
            },
            last: (p) => stake(p).stake_raw,
            total: (p) => stake(p).staked_raw,
            peak: { label: "Staked", title: "Everything staked while it was open." },
            value: { none: "No LQTY price was read.", standard: "S41" },
          }),
        },
        pending({
          label: "Pending ETH",
          note: V1_TABLE_NOTES.stakeEth,
          symbol: () => "ETH",
          address: NATIVE,
          now: (p) => {
            const now = stakeNow(p);
            return now && { raw: now.pendingEth, block: now.block };
          },
          paid: (p) => stake(p).eth_gain_raw,
          peak: { label: "ETH paid", title: "Redemption fees this stake was paid while it was open." },
          value: { of: ethUsd, title: ETH_PRICE, missing: NO_ETH_PRICE },
        }),
      ],
      measure: {
        label: "LUSD fees",
        note: V1_TABLE_NOTES.lusdFees,
        of: (p) => {
          const now = stakeNow(p);
          if (now) return amountOf("LUSD", now.pendingLusd, `Borrowing fees owed to this stake. ${atBlock(now.block)}`);
          return p.status === "open"
            ? null
            : amountOf("LUSD", stake(p).lusd_gain_raw, "Borrowing fees this stake was paid while it was open.");
        },
      },
    }),
  },
];
