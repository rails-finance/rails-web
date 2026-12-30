// A Liquity V2 (or fork) stability-pool deposit's T2 as a balance sheet (rails-ops
// reference/app-anatomy.md, T2): the card's `sheet` slot, as Polaris's
// deposit fills it (components/protocol/polaris/polaris-sp-loan-sheet.ts).
// The rows carry no dollar price, so every side states its total in its asset
// (SHEET_NO_USD).
//
// The Deposit side is the index's identity, deposit before − burned + yield
// since + change − yield claimed = deposit after: the burn and the yield are
// the carry layer, the change and the claim the event's rows. The branch
// collateral paid in is the second side: stash before + paid in − claimed =
// stash after, the claim including the stash. No Risk or Limits panel: a
// deposit has no liquidation and no limit.

import { SHEET_NO_USD, SHEET_WORDS, type EventSheet, type SheetRow } from "@/components/shared/event-sheet";
import type { ProvInput, Provenance, ReceiptNote } from "@/components/shared/provenance";
import { formatNumber } from "@/lib/utils/format";
import { LIQUITY_V2_SP, spPoolOf, type SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import { exactUnits, sheetFigures, units } from "@/lib/liquity-v2/sp-math";
import { depositNotesOf, spTouchProv } from "@/lib/liquity-v2/sp-provenance";
import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";

const ZERO = BigInt(0);

const words = (S: string) => ({
  deposit: "Deposit",
  collPaid: (c: string) => `${c} paid in`,
  burned: "Burned since last event",
  yieldPaid: `${S} yield since last event`,
  deposited: "Deposited",
  withdrawn: "Withdrawn",
  yieldClaimed: `${S} yield claimed`,
  paidSince: "Paid in since last event",
  claimed: "Claimed",
});

const tips = (S: string) => ({
  deposit: `The deposit's ${S} in the pool: what this operation moved, from the pool's log, then the deposit after it, replayed from the operations.`,
  collPaid:
    "The collateral liquidations paid in to the deposit: what this operation paid in and claimed, then what stays stashed for a later claim.",
  depositLast: "The deposit the previous operation recorded.",
  burned:
    "The deposit liquidations used since the previous operation, written by this one: the DepositOperation's depositLossSinceLastOperation.",
  yieldPaid: `The ${S} yield the branch's interest paid the deposit since the previous operation: the DepositOperation's yieldGainSinceLastOperation.`,
  depositBefore: "The deposit just before this operation's change: the last event's, less the burn, plus the yield.",
  change: `The ${S} this operation moved, from the DepositOperation's topUpOrWithdrawal.`,
  yieldClaimed: `The ${S} yield this operation sent to the depositor; what it did not send joined the deposit.`,
  depositTotal:
    "The deposit after this operation, replayed from the operations: the deposit before it, less the loss, plus the change and the yield, less the yield claimed.",
  stashLast: "The collateral earlier operations left stashed.",
  collPaidIn:
    "The collateral liquidations paid the deposit since the previous operation: the DepositOperation's ethGainSinceLastOperation.",
  stashBefore:
    "The collateral stashed before this operation's claim: the last event's stash plus what liquidations paid.",
  collClaimed:
    "The collateral this operation sent to the depositor, the stash included: the DepositOperation's ethGainClaimed.",
  stashTotal:
    "The collateral left stashed for a later claim, replayed from the operations: the stash before this operation, plus what it paid in, less what it claimed.",
});

/** Each receipt's name, the head of its summary. */
const RECEIPT: Record<keyof ReturnType<typeof tips>, string> = {
  deposit: "Deposit",
  collPaid: "Collateral paid in",
  depositLast: "Deposit at the last event",
  burned: "Burned since last event",
  yieldPaid: "Yield since last event",
  depositBefore: "Deposit before this event",
  change: "Deposited or withdrawn",
  yieldClaimed: "Yield claimed",
  depositTotal: "Deposit after",
  stashLast: "Collateral stashed at the last event",
  collPaidIn: "Collateral paid in since last event",
  stashBefore: "Collateral before this event",
  collClaimed: "Collateral claimed",
  stashTotal: "Collateral stashed after",
};

const saidOf = (TIPS: ReturnType<typeof tips>, key: keyof ReturnType<typeof tips>): string => {
  const tip = TIPS[key];
  return `${RECEIPT[key]} — ${tip.charAt(0).toLowerCase()}${tip.slice(1)}`;
};

const fmt = (raw: bigint) => formatNumber(units(raw < ZERO ? -raw : raw));
const signedText = (raw: bigint) => `${raw < ZERO ? "−" : "+"}${fmt(raw)}`;
/** A figure the index replays (rails-server mig 491); the event emits none. */
const replayed = (
  summary: string,
  words: ReceiptNote,
  api: string,
  formula?: string,
  inputs?: ProvInput[],
): Provenance => ({
  words,
  kind: "derived",
  pclass: "indexed",
  summary,
  formula,
  inputs,
  via: `GET ${api}/stability-pool/timeline`,
});
const emitted = (label: string, raw: bigint): ProvInput => ({
  label,
  value: exactUnits(raw),
  kind: "chain",
  pclass: "emitted",
});
const indexed = (label: string, raw: bigint): ProvInput => ({
  label,
  value: exactUnits(raw),
  kind: "derived",
  pclass: "indexed",
});

/** The deposit after an operation, from the row's figures. */
export function spDepositAfterProv(
  row: LiquityV2DepositEventRow<string>,
  summary: string,
  dep: SpDeployment,
): Provenance {
  const N = depositNotesOf(dep, spPoolOf(dep, row.collateral_type).symbol);
  const { last, burned, change, yieldPaid, yieldClaimed } = sheetFigures(row);
  return replayed(summary, N.depositAfter, dep.api, "deposit at the last event − loss + change + yield − claimed", [
    indexed("deposit at the last event", last),
    emitted("loss", burned),
    emitted("change", change),
    emitted("yield", yieldPaid),
    emitted("claimed", yieldClaimed),
  ]);
}

type Figure = NonNullable<SheetRow["amount"]>;
const figure = (raw: bigint, text: string, symbol: string, address: string, info: Provenance): Figure => ({
  text,
  symbol,
  address,
  info,
  value: exactUnits(raw),
});

export function spDepositSheet(row: LiquityV2DepositEventRow<string>, dep: SpDeployment = LIQUITY_V2_SP): EventSheet {
  const branch = spPoolOf(dep, row.collateral_type);
  const c = branch.symbol;
  const S = dep.stable.symbol;
  const WORDS = words(S);
  const TIPS = tips(S);
  const said = (key: keyof typeof TIPS) => saidOf(TIPS, key);
  const N = depositNotesOf(dep, c);
  const log = (summary: string, note: ReceiptNote) =>
    spTouchProv(summary, row.tx_hash, row.block_number, row.collateral_type, dep, note);
  const b = (raw: bigint, text: string, info: Provenance) => figure(raw, text, S, dep.stable.address, info);
  const k = (raw: bigint, text: string, info: Provenance) => figure(raw, text, c, branch.collateralAddr, info);

  const { last, burned, yieldPaid, yieldClaimed, change, after, before, stashLast, paid, claimed, stash, stashBefore } =
    sheetFigures(row);

  const depositCarry: SheetRow[] = [];
  if (last > ZERO) {
    depositCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: b(last, fmt(last), replayed(said("depositLast"), N.depositLast, dep.api)),
      tip: TIPS.depositLast,
    });
    if (burned > ZERO)
      depositCarry.push({
        key: "burned",
        label: WORDS.burned,
        amount: b(-burned, `−${fmt(burned)}`, log(said("burned"), N.usedBefore)),
        tip: TIPS.burned,
      });
    if (yieldPaid > ZERO)
      depositCarry.push({
        key: "yield",
        label: WORDS.yieldPaid,
        amount: b(yieldPaid, `+${fmt(yieldPaid)}`, log(said("yieldPaid"), N.yieldIn)),
        tip: TIPS.yieldPaid,
      });
  }
  const depositRows: SheetRow[] = [];
  if (change !== ZERO)
    depositRows.push({
      key: "change",
      label: change > ZERO ? WORDS.deposited : WORDS.withdrawn,
      amount: b(change, signedText(change), log(said("change"), N.change)),
      tip: TIPS.change,
    });
  if (yieldClaimed > ZERO)
    depositRows.push({
      key: "yield-claimed",
      label: WORDS.yieldClaimed,
      amount: b(-yieldClaimed, `−${fmt(yieldClaimed)}`, log(said("yieldClaimed"), N.yieldOut)),
      tip: TIPS.yieldClaimed,
    });

  const collCarry: SheetRow[] = [];
  if (stashLast > ZERO || paid > ZERO) {
    collCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: k(stashLast, fmt(stashLast), replayed(said("stashLast"), N.stashLast, dep.api)),
      tip: TIPS.stashLast,
    });
    if (paid > ZERO)
      collCarry.push({
        key: "paid",
        label: WORDS.paidSince,
        amount: k(paid, `+${fmt(paid)}`, log(said("collPaidIn"), N.collIn)),
        tip: TIPS.collPaidIn,
      });
  }
  const collRows: SheetRow[] =
    claimed > ZERO
      ? [
          {
            key: "claimed",
            label: WORDS.claimed,
            amount: k(-claimed, `−${fmt(claimed)}`, log(said("collClaimed"), N.collOut)),
            tip: TIPS.collClaimed,
          },
        ]
      : [];

  return {
    sides: [
      {
        side: "collateral",
        id: "deposit",
        name: WORDS.deposit,
        tip: TIPS.deposit,
        icons: [S],
        carry: depositCarry,
        before:
          depositCarry.length > 1
            ? {
                key: "before",
                label: SHEET_WORDS.before,
                amount: b(
                  before,
                  fmt(before),
                  replayed(
                    said("depositBefore"),
                    N.depositBefore,
                    dep.api,
                    "deposit at the last event − burned + yield",
                    [
                      indexed("deposit at the last event", last),
                      emitted("burned", burned),
                      emitted("yield", yieldPaid),
                    ],
                  ),
                ),
                tip: TIPS.depositBefore,
              }
            : undefined,
        rows: depositRows,
        total: SHEET_NO_USD,
        totalAmount: b(after, fmt(after), spDepositAfterProv(row, said("depositTotal"), dep)),
        totalTip: TIPS.depositTotal,
      },
      {
        side: "debt",
        id: "coll-gains",
        name: WORDS.collPaid(c),
        tip: TIPS.collPaid,
        icons: [c],
        carry: collCarry,
        before:
          collCarry.length > 1
            ? {
                key: "before",
                label: SHEET_WORDS.before,
                amount: k(
                  stashBefore,
                  fmt(stashBefore),
                  replayed(said("stashBefore"), N.stashBefore, dep.api, "stash at the last event + paid in", [
                    indexed("stash at the last event", stashLast),
                    emitted("paid in", paid),
                  ]),
                ),
                tip: TIPS.stashBefore,
              }
            : undefined,
        rows: collRows,
        total: SHEET_NO_USD,
        totalAmount: k(
          stash,
          fmt(stash),
          replayed(said("stashTotal"), N.stashAfter, dep.api, "stash at the last event + paid in − claimed", [
            indexed("stash at the last event", stashLast),
            emitted("paid in", paid),
            emitted("claimed", claimed),
          ]),
        ),
        totalTip: TIPS.stashTotal,
      },
    ],
    panels: [],
  };
}
