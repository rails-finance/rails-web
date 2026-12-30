// A Polaris Earn Pool deposit's and a Floor Loan's T2 as a balance
// sheet (rails-ops reference/app-anatomy.md, T2): the card's `sheet` slot, as
// the CDP card fills it (polaris-sheet.ts). The rows' figures are raw integers
// from the index; no row carries a dollar price, so every side states its
// total in its asset (SHEET_NO_USD), as Maple's and Morpho's do.
//
// DEPOSIT. The index's identity, deposit before + change − burned + gain
// paid − gain claimed = deposit after (lib/polaris/sp-loan-math.ts), is the
// Deposit side: the burn and the gain are the carry layer, the change and the
// claim the event's rows. The pETH paid in is the second side: stash
// before + paid − claimed = stash after. No Risk or Limits panel: a deposit
// has no liquidation and no limit.
//
// LOAN. Collateral in fpETH and Debt in WETH, the fees since the previous
// touch as the Debt side's carry. No Risk panel: the loans manager has no
// liquidation. Limits holds the floor the debt borrows against.

import { POLARIS_DEPOSIT_EVENT_NOTES, POLARIS_LOAN_EVENT_NOTES } from "@/lib/polaris/receipt-notes";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import {
  SHEET_NO_USD,
  SHEET_WORDS,
  type EventSheet,
  type SheetRow,
  type SheetStat,
} from "@/components/shared/event-sheet";
import type { ProvInput, Provenance, ReceiptNote } from "@/components/shared/provenance";
import { formatNumber, numberText, shiftDecimal } from "@/lib/utils/format";
import { FPETH, PETH, POLARIS_MARKET_CONFIG, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import { atFloor, big, exactUnits, feeAtTouch, units } from "@/lib/polaris/sp-loan-math";
import { loanIndexProv, touchProv } from "@/lib/polaris/sp-loan-provenance";
import type { PolarisDepositEventRow, PolarisLoanEventRow } from "@/lib/sources/api/polaris-sp-loans";

const ZERO = BigInt(0);

const WORDS = {
  deposit: "Deposit",
  pethGains: "pETH paid in",
  burned: "Burned by liquidations",
  yieldPaid: (stable: string) => `${stable} gain paid in`,
  deposited: "Deposited",
  withdrawn: "Withdrawn",
  returned: "Returned",
  yieldClaimed: (stable: string) => `${stable} gain claimed`,
  pethPaid: "Paid in by liquidations",
  claimed: "Claimed",
  fees: "Fees since last event",
  borrowed: "Borrowed",
  repaid: "Repaid",
  floor: "Floor price",
  atFloor: "Collateral at the floor",
  index: "Debt per share",
};

const TIPS = {
  deposit:
    "The deposit's stablecoin in the pool: what this operation moved, then the deposit it recorded, from the pool's logs.",
  pethGains:
    "The pETH liquidations paid in to the deposit: what this operation paid in and claimed, then what stays stashed for a later claim.",
  depositLast: "The deposit the previous event recorded: the previous event's DepositUpdated newDeposit.",
  burned:
    "The deposit liquidations used since the previous event, written by this one: the DepositOperation's depositLossSinceLastOperation.",
  yieldPaid:
    "The stablecoin gain paid to the deposit since the previous event: the DepositOperation's stableTokenGainSinceLastOperation.",
  depositBefore: "The deposit just before this operation's change: the previous event's, less the burn, plus the gain.",
  change: "The stablecoin this operation moved, from the DepositOperation's topUpOrWithdrawal.",
  yieldClaimed: "The stablecoin gain this operation paid out to the holder; the rest stays in the deposit.",
  depositTotal: "The deposit after this operation, from the DepositUpdated's newDeposit.",
  stashLast:
    "The pETH earlier operations left unclaimed: the stash after this one, less what it paid, plus what it claimed.",
  pethPaid:
    "The pETH liquidations paid the deposit since the previous event: the DepositOperation's bcTokenGainSinceLastOperation.",
  stashBefore:
    "The pETH stashed before this operation's claim: the previous event's stash plus what liquidations paid.",
  pethClaimed: "The pETH this operation paid out to the holder.",
  stashTotal: "The pETH left stashed for a later claim, from the DepositUpdated's stashedBcTokens.",
  collLast: "The loan's fpETH the previous event left: the collateral before that event plus its signed change.",
  coll: "The fpETH this event moved, from the loans manager's log.",
  collTotal: "The loan's fpETH after this event: the collateral before it plus the signed change.",
  debtLast: "The debt the previous event left: its shares at the debt per share then in force, rounded up.",
  fees: "The fees the reserve charged since the previous event: the shares before this event at its debt per share, less the debt the previous event left.",
  debtBefore: "The debt just before this event: the last event's debt plus the fees since.",
  debt: "The WETH this event borrowed or repaid, from the loans manager's log.",
  debtTotal: "The loan's shares after this event at the debt per share in force, rounded up.",
  floor: "The bonding curve's floor price the loans manager logged with the debt per share in force at this event.",
  atFloor: "The loan's fpETH after this event at the floor price: what the collateral is worth in WETH at the floor.",
  index: "The reserve's debt per share in force at this event, from the last FeesAccrued at or before it.",
};

/** Each receipt's name, the head of its summary. */
const RECEIPT: Partial<Record<keyof typeof TIPS, string>> = {
  atFloor: "Collateral at the floor",
  burned: "Burned by liquidations",
  change: "Deposited or withdrawn",
  coll: "Collateral moved",
  collLast: "Collateral at the last event",
  collTotal: "Collateral after",
  debt: "Borrowed or repaid",
  debtBefore: "Debt before this event",
  debtLast: "Debt at the last event",
  debtTotal: "Debt after",
  depositBefore: "Deposit before this event",
  depositLast: "Deposit at the previous event",
  depositTotal: "Deposit after",
  fees: "Fees since last event",
  floor: "Floor price",
  index: "Debt per share",
  pethClaimed: "pETH claimed",
  pethPaid: "pETH paid in by liquidations",
  stashBefore: "pETH paid in, before this event",
  stashLast: "pETH stashed at the previous event",
  stashTotal: "pETH stashed after",
  yieldClaimed: "Gain claimed",
  yieldPaid: "Gain since the previous event",
};

/** Each receipt's words. */
const NOTES: Partial<Record<keyof typeof TIPS, ReceiptNote>> = {
  depositLast: POLARIS_DEPOSIT_EVENT_NOTES.last,
  burned: POLARIS_DEPOSIT_EVENT_NOTES.used,
  yieldPaid: POLARIS_DEPOSIT_EVENT_NOTES.yield,
  depositBefore: POLARIS_DEPOSIT_EVENT_NOTES.before,
  change: POLARIS_DEPOSIT_EVENT_NOTES.moved,
  yieldClaimed: POLARIS_DEPOSIT_EVENT_NOTES.yieldClaimed,
  depositTotal: POLARIS_DEPOSIT_EVENT_NOTES.after,
  stashLast: POLARIS_DEPOSIT_EVENT_NOTES.pethLast,
  pethPaid: POLARIS_DEPOSIT_EVENT_NOTES.pethPaid,
  stashBefore: POLARIS_DEPOSIT_EVENT_NOTES.pethBefore,
  pethClaimed: POLARIS_DEPOSIT_EVENT_NOTES.pethClaimed,
  stashTotal: POLARIS_DEPOSIT_EVENT_NOTES.pethAfter,
  coll: POLARIS_LOAN_EVENT_NOTES.heldMoved,
  collLast: POLARIS_LOAN_EVENT_NOTES.heldLast,
  collTotal: POLARIS_LOAN_EVENT_NOTES.heldAfter,
  debt: POLARIS_LOAN_EVENT_NOTES.owedMoved,
  debtLast: POLARIS_LOAN_EVENT_NOTES.owedLast,
  debtTotal: POLARIS_LOAN_EVENT_NOTES.owedAfter,
  fees: POLARIS_LOAN_EVENT_NOTES.fees,
  debtBefore: POLARIS_LOAN_EVENT_NOTES.debtJustBefore,
  floor: POLARIS_LOAN_EVENT_NOTES.floor,
  atFloor: POLARIS_LOAN_EVENT_NOTES.collateralAtFloor,
};

/** A receipt's summary: its name, then the tip. */
const summaryOf = (key: keyof typeof TIPS): string => {
  const tip = TIPS[key];
  return `${RECEIPT[key] ?? key} — ${tip.charAt(0).toLowerCase()}${tip.slice(1)}`;
};

const fmt = (raw: bigint) => formatNumber(units(raw < ZERO ? -raw : raw));
/** The floor at four places; a change that rounds to nothing there is not drawn. */
const floorText = (raw: bigint) => numberText(units(raw), { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const signedText = (raw: bigint) => `${raw < ZERO ? "−" : "+"}${fmt(raw)}`;
/** A figure worked out from the timeline's rows, with the rows it is worked out from. */
const derived = (
  of: "stability-pool" | "reserve-loans",
  key: keyof typeof TIPS,
  formula?: string,
  inputs?: ProvInput[],
): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  words: NOTES[key],
  summary: summaryOf(key),
  formula,
  inputs,
  via: `GET /api/polaris/${of}/timeline`,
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
/** A loan's debt at an event: its shares at the index in force there. */
const SHARES_AT_INDEX = "shares × debt per share, rounded up";
const sharesAtIndex = (shares: string | null, index: string | null, name = "shares"): ProvInput[] => [
  indexed(name, big(shares)),
  { label: "debt per share", value: index ? shiftDecimal(index, 27) : "—", kind: "chain", pclass: "emitted" },
];

type Figure = NonNullable<SheetRow["amount"]>;
const figure = (raw: bigint, text: string, symbol: string, address: string, info: Provenance): Figure => ({
  text,
  symbol,
  address,
  info,
  value: exactUnits(raw),
});

/** The deposit's sheet; none on a transfer, which keeps its cells. */
export function polarisDepositSheet(d: PolarisDeployment, row: PolarisDepositEventRow): EventSheet | undefined {
  if (row.event_type === "transfer") return undefined;
  const stable = POLARIS_MARKET_CONFIG[row.market].stable;
  const log = (key: keyof typeof TIPS) =>
    touchProv(d, summaryOf(key), row.tx_hash, row.block_number, "pool", row.market, NOTES[key]);
  const s = (raw: bigint, text: string, info: Provenance) =>
    figure(raw, text, stable.symbol, d.contracts.markets[row.market].stable, info);
  const p = (raw: bigint, text: string, info: Provenance) =>
    figure(raw, text, PETH.symbol, d.contracts.tokens.peth, info);

  const last = big(row.deposit_before);
  const burned = big(row.deposit_loss);
  const yieldPaid = big(row.stable_gain_since);
  const yieldClaimed = big(row.stable_gain_claimed);
  const change = big(row.top_up_or_withdrawal);
  const after = big(row.new_deposit);
  const before = last - burned + yieldPaid;

  const depositCarry: SheetRow[] = [];
  if (last > ZERO) {
    depositCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: s(last, fmt(last), derived("stability-pool", "depositLast")),
      tip: TIPS.depositLast,
    });
    if (burned > ZERO)
      depositCarry.push({
        key: "burned",
        label: WORDS.burned,
        amount: s(-burned, `−${fmt(burned)}`, log("burned")),
        tip: TIPS.burned,
      });
    if (yieldPaid > ZERO)
      depositCarry.push({
        key: "yield",
        label: WORDS.yieldPaid(stable.symbol),
        amount: s(yieldPaid, `+${fmt(yieldPaid)}`, log("yieldPaid")),
        tip: TIPS.yieldPaid,
      });
  }
  const depositRows: SheetRow[] = [];
  if (change !== ZERO)
    depositRows.push({
      key: "change",
      label: change > ZERO ? WORDS.deposited : WORDS.withdrawn,
      amount: s(change, signedText(change), log("change")),
      tip: TIPS.change,
    });
  if (yieldClaimed > ZERO)
    depositRows.push({
      key: "yield-claimed",
      label: WORDS.yieldClaimed(stable.symbol),
      amount: s(-yieldClaimed, `−${fmt(yieldClaimed)}`, log("yieldClaimed")),
      tip: TIPS.yieldClaimed,
    });

  const paid = big(row.bc_gain_since);
  const claimed = big(row.bc_gain_claimed);
  const stash = big(row.stashed_bc_tokens);
  const stashLast = stash - paid + claimed;
  const pethCarry: SheetRow[] = [];
  if (stashLast > ZERO || paid > ZERO) {
    pethCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: p(
        stashLast,
        fmt(stashLast),
        derived("stability-pool", "stashLast", "unclaimed after − paid + claimed", [
          emitted("unclaimed after", stash),
          emitted("paid", paid),
          emitted("claimed", claimed),
        ]),
      ),
      tip: TIPS.stashLast,
    });
    if (paid > ZERO)
      pethCarry.push({
        key: "paid",
        label: WORDS.pethPaid,
        amount: p(paid, `+${fmt(paid)}`, log("pethPaid")),
        tip: TIPS.pethPaid,
      });
  }
  const pethRows: SheetRow[] =
    claimed > ZERO
      ? [
          {
            key: "claimed",
            label: WORDS.claimed,
            amount: p(-claimed, `−${fmt(claimed)}`, log("pethClaimed")),
            tip: TIPS.pethClaimed,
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
        icons: [stable.symbol],
        carry: depositCarry,
        before:
          depositCarry.length > 1
            ? {
                key: "before",
                label: SHEET_WORDS.before,
                amount: s(
                  before,
                  fmt(before),
                  derived(
                    "stability-pool",
                    "depositBefore",
                    "deposit at the previous event − used by liquidations + yield",
                    [
                      indexed("deposit at the previous event", last),
                      emitted("used by liquidations", burned),
                      emitted("yield", yieldPaid),
                    ],
                  ),
                ),
                tip: TIPS.depositBefore,
              }
            : undefined,
        rows: depositRows,
        total: SHEET_NO_USD,
        totalAmount: s(after, fmt(after), log("depositTotal")),
        totalTip: TIPS.depositTotal,
      },
      {
        side: "debt",
        id: "peth-gains",
        name: WORDS.pethGains,
        tip: TIPS.pethGains,
        icons: [PETH.symbol],
        carry: pethCarry,
        before:
          pethCarry.length > 1
            ? {
                key: "before",
                label: SHEET_WORDS.before,
                amount: p(
                  stashLast + paid,
                  fmt(stashLast + paid),
                  derived("stability-pool", "stashBefore", "unclaimed at the previous event + paid", [
                    indexed("unclaimed at the previous event", stashLast),
                    emitted("paid", paid),
                  ]),
                ),
                tip: TIPS.stashBefore,
              }
            : undefined,
        rows: pethRows,
        total: SHEET_NO_USD,
        totalAmount: p(stash, fmt(stash), log("stashTotal")),
        totalTip: TIPS.stashTotal,
      },
    ],
    panels: [],
  };
}

/** The loan's sheet; none on a transfer, which keeps its cells. */
export function polarisLoanSheet(
  d: PolarisDeployment,
  row: PolarisLoanEventRow,
  previous: PolarisLoanEventRow | null,
): EventSheet | undefined {
  if (row.event_type === "transfer") return undefined;
  const log = (key: keyof typeof TIPS) =>
    touchProv(d, summaryOf(key), row.tx_hash, row.block_number, "loans", undefined, NOTES[key]);
  const c = (raw: bigint, text: string, info: Provenance) =>
    figure(raw, text, FPETH.symbol, d.contracts.tokens.fpeth, info);
  const w = (raw: bigint, text: string, info: Provenance) =>
    figure(raw, text, POLARIS_WETH.symbol, d.contracts.tokens.weth, info);

  const collChange = big(row.coll_change);
  const collAfter = big(row.coll_after);
  const collBefore = big(row.coll_before);
  const collCarry: SheetRow[] =
    previous && collBefore > ZERO
      ? [
          {
            key: "last",
            label: SHEET_WORDS.last,
            amount: c(collBefore, fmt(collBefore), derived("reserve-loans", "collLast")),
            tip: TIPS.collLast,
          },
        ]
      : [];
  const collRows: SheetRow[] =
    collChange !== ZERO
      ? [
          {
            key: "coll",
            label: collChange > ZERO ? WORDS.deposited : WORDS.returned,
            amount: c(collChange, signedText(collChange), log("coll")),
            tip: TIPS.coll,
          },
        ]
      : [];

  const debtChange = big(row.debt_change);
  const debtAfter = big(row.debt_after);
  const fee = feeAtTouch(row, previous);
  const debtCarry: SheetRow[] = [];
  let debtBefore: SheetRow | undefined;
  if (previous && big(previous.debt_after) > ZERO) {
    const last = big(previous.debt_after);
    debtCarry.push({
      key: "last",
      label: SHEET_WORDS.last,
      amount: w(
        last,
        fmt(last),
        derived(
          "reserve-loans",
          "debtLast",
          SHARES_AT_INDEX,
          sharesAtIndex(previous.shares_after, previous.debt_per_share),
        ),
      ),
      tip: TIPS.debtLast,
    });
    if (fee != null && fee > ZERO) {
      debtCarry.push({
        key: "fees",
        label: WORDS.fees,
        amount: w(
          fee,
          `+${fmt(fee)}`,
          derived("reserve-loans", "fees", "shares before × debt per share, rounded up − debt at the last event", [
            ...sharesAtIndex(row.shares_before, row.debt_per_share, "shares before"),
            indexed("debt at the last event", last),
          ]),
        ),
        tip: TIPS.fees,
      });
      debtBefore = {
        key: "before",
        label: SHEET_WORDS.before,
        amount: w(
          last + fee,
          fmt(last + fee),
          derived("reserve-loans", "debtBefore", "debt at the last event + fees since", [
            indexed("debt at the last event", last),
            indexed("fees since", fee),
          ]),
        ),
        tip: TIPS.debtBefore,
      };
    }
  }
  const debtRows: SheetRow[] =
    debtChange !== ZERO
      ? [
          {
            key: "debt",
            label: debtChange > ZERO ? WORDS.borrowed : WORDS.repaid,
            amount: w(debtChange, signedText(debtChange), log("debt")),
            tip: TIPS.debt,
          },
        ]
      : [];

  const floorRaw = row.floor_price;
  const limits: SheetStat[] = [];
  if (floorRaw) {
    const floor = big(floorRaw);
    const prevFloor = previous?.floor_price ? big(previous.floor_price) : null;
    const index = loanIndexProv(d, row.debt_per_share_tx_hash, row.debt_per_share_block);
    const floorInfo: Provenance = {
      ...index,
      words: NOTES.floor,
      summary: summaryOf("floor"),
      via: "FeesAccrued floor price",
    };
    limits.push({
      key: "floor",
      label: WORDS.floor,
      value: { text: `${floorText(floor)} WETH per fpETH`, info: floorInfo, value: exactUnits(floor) },
      change:
        prevFloor != null && floorText(floor) !== floorText(prevFloor)
          ? {
              text: `${floor > prevFloor ? "+" : "−"}${floorText(floor > prevFloor ? floor - prevFloor : prevFloor - floor)} WETH`,
            }
          : null,
      tip: TIPS.floor,
    });
    const worth = atFloor(row.coll_after ?? "0", floorRaw);
    limits.push({
      key: "at-floor",
      label: WORDS.atFloor,
      value: {
        text: `${fmt(worth)} WETH`,
        info: derived("reserve-loans", "atFloor", "collateral after × floor price", [
          indexed("collateral after", collAfter),
          emitted("floor price", floor),
        ]),
        value: exactUnits(worth),
      },
      tip: TIPS.atFloor,
    });
  }
  const breakdown: SheetStat[] = row.debt_per_share
    ? [
        {
          key: "index",
          label: WORDS.index,
          value: {
            text: (Number(big(row.debt_per_share)) / 1e27).toFixed(9),
            info: loanIndexProv(d, row.debt_per_share_tx_hash, row.debt_per_share_block),
            value: row.debt_per_share,
          },
          tip: TIPS.index,
        },
      ]
    : [];

  return {
    sides: [
      {
        side: "collateral",
        icons: [FPETH.symbol],
        carry: collCarry,
        rows: collRows,
        total: SHEET_NO_USD,
        totalAmount: c(
          collAfter,
          fmt(collAfter),
          derived("reserve-loans", "collTotal", "collateral before + change", [
            indexed("collateral before", collBefore),
            emitted("change", collChange),
          ]),
        ),
        totalTip: TIPS.collTotal,
      },
      {
        side: "debt",
        icons: [POLARIS_WETH.symbol],
        carry: debtCarry,
        before: debtBefore,
        rows: debtRows,
        total: SHEET_NO_USD,
        totalAmount: w(
          debtAfter,
          fmt(debtAfter),
          derived("reserve-loans", "debtTotal", SHARES_AT_INDEX, sharesAtIndex(row.shares_after, row.debt_per_share)),
        ),
        totalTip: TIPS.debtTotal,
      },
    ],
    panels: limits.length > 0 ? [{ panel: "limits", rows: limits, breakdown }] : [],
  };
}
