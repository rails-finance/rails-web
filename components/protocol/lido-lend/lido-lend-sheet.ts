// Lido Lend's T2 as a balance sheet: the card's `sheet` slot on the shared
// sheet (components/shared/event-sheet.tsx), from the row's balances and one
// oracle read at the event's block. One collateral and one loan token, and no
// dollar on the page, as on Morpho (morpho-sheet.ts).
//
// A borrower's row draws Collateral and Debt, the LTV against the market's
// LLTV, and how much of the collateral is active, since only that backs
// borrowing. A lender's or a depositor's draws one side, Supplied. A market
// control or a ban draws what the account held then (lib/lido-lend/held.ts).

import {
  SHEET_NO_USD as NO_USD,
  SHEET_PENDING,
  SHEET_WORDS,
  type EventSheet,
  type SheetPanel,
  type SheetRow,
  type SheetSide,
  type SheetStat,
} from "@/components/shared/event-sheet";
import { changeText, type SwapFigure } from "@/components/shared/change-swap-value";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { Provenance } from "@/components/shared/provenance";
import type { LidoLendHeld, LidoLendTimelineRow } from "@/lib/shared/types/event-shape";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import { formatUnitsExact } from "@/lib/utils/format";
import { fmtMorphoAmount as fmt } from "@/lib/morpho/figure-format";
import { fallTextTenths } from "@/lib/shared/price-fall";
import { VAULT_SHARE_DECIMALS, type LidoLendMarket, type LidoLendToken } from "@/lib/lido-lend/deployment";
import { ltvAt, oraclePlaces } from "@/lib/lido-lend/head";
import type { LidoLendAtBlock } from "@/lib/lido-lend/use-at-block";
import { vaultAssetsOf } from "@/lib/lido-lend/vault";
import { big, units } from "@/lib/lido-lend/view";
import { LIDO_SHEET as W } from "@/lib/lido-lend/words";
import {
  acrossEventProv,
  atBlockPriceProv,
  collateralAfterProv,
  debtProv,
  emittedProv,
  fallAtEventProv,
  ltvAtEventProv,
  marketLltvProv,
  splitAfterProv,
  suppliedProv,
  vaultAtEventProv,
  type LidoLendCoords,
} from "@/lib/lido-lend/provenance";

const ZERO = BigInt(0);
/** Rounding on shares can leave a wei of interest between two events. */
const DUST = BigInt(1);
const pct = (f: number) => `${(f * 100).toFixed(1)}%`;
const pts = (a: number) => `${a.toFixed(2)} pts`;

interface Args {
  row: LidoLendTimelineRow;
  /** The activation steps attached to the row's action. */
  steps: readonly LidoLendTimelineRow[];
  held?: LidoLendHeld;
  m: LidoLendMarket;
  coords: LidoLendCoords;
  /** The event's word, naming its rows. */
  label: string;
  /** The log and the field the event's amount is read from. */
  log?: { log: string; field: string };
}

const amountOf =
  (t: LidoLendToken) =>
  (raw: bigint, info: Provenance): NonNullable<SheetRow["amount"]> => ({
    text: `${raw < ZERO ? "−" : ""}${fmt(units(raw < ZERO ? -raw : raw, t.decimals))}`,
    symbol: t.symbol,
    address: t.address,
    info,
    value: units(raw, t.decimals),
  });

/** A move's figure, whose receipt keys on the signed amount as the head's does. */
const moveOf = (t: LidoLendToken) => (raw: bigint, info: Provenance) => {
  const exact = units(raw, t.decimals);
  return { ...amountOf(t)(raw, info), value: chainTruthDeltaValue(Number(exact), false, exact) };
};

const taken = (r: LidoLendTimelineRow) => r.src === "liquidation" || r.src === "settle";

function collateralSide({ row, m, coords, label, log }: Args, read: LidoLendAtBlock | null): SheetSide {
  const amount = amountOf(m.collateral);
  const sym = m.collateral.symbol;
  const after = big(row.coll_after) ?? ZERO;
  const moved = big(row.coll) ?? ZERO;
  const before = after - moved;
  return {
    side: "collateral",
    icons: after > ZERO || before > ZERO ? [sym] : [],
    carry: [],
    before:
      before > ZERO
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: amount(
              before,
              acrossEventProv(
                `Collateral (${sym}) just before this event`,
                "The collateral after it less what it moved; collateral earns no interest.",
                "collateral after − the event's amount",
                coords,
              ),
            ),
            tip: W.tipCollBefore,
          }
        : undefined,
    rows:
      moved !== ZERO
        ? [
            {
              key: "event",
              label: taken(row) ? W.seized : label,
              amount: moveOf(m.collateral)(
                moved,
                emittedProv(`${sym} moved`, log?.log ?? row.src, log?.field ?? "assets", coords),
              ),
              tip: taken(row) ? W.tipSeized : W.tipCollEvent,
            },
          ]
        : [],
    total: after > ZERO && read?.status === "miss" ? { none: W.noPrice } : NO_USD,
    totalAmount: amount(after, collateralAfterProv(sym, coords)),
    totalTip: W.tipCollTotal,
  };
}

/** Debt, or a lender's supply: a balance in the loan token that earns or
 *  accrues between events. */
function loanSide(
  { row, m, coords, label }: Args,
  s: {
    side: "collateral" | "debt";
    before: bigint;
    after: bigint;
    since: bigint | null;
    total: Provenance;
    tips: { last: string; interest: string; before: string; event: string; total: string };
    name?: string;
    id?: string;
  },
): SheetSide {
  const amount = amountOf(m.loan);
  const sym = m.loan.symbol;
  const what = s.side === "debt" ? "owed" : "supplied";
  const change = s.after - s.before;
  const since = s.since != null && (s.since > DUST || s.since < -DUST) ? s.since : null;
  return {
    side: s.side,
    name: s.name,
    id: s.id,
    icons: s.before > ZERO || s.after > ZERO ? [sym] : [],
    carry:
      since != null
        ? [
            {
              key: "last",
              label: SHEET_WORDS.last,
              amount: amount(
                s.before - since,
                acrossEventProv(
                  `${sym} ${what} at the last event`,
                  "The balance just before this event less the interest between the two.",
                  "before this event − interest since the last",
                  coords,
                ),
              ),
              tip: s.tips.last,
            },
            {
              key: "interest",
              label: SHEET_WORDS.interest,
              amount: amount(
                since,
                acrossEventProv(
                  `Interest since the last event (${sym})`,
                  "The position's shares at the market's totals now, less the same shares at the last event's.",
                  "before this event − after the last",
                  coords,
                ),
              ),
              tip: s.tips.interest,
            },
          ]
        : [],
    before:
      s.before > ZERO
        ? {
            key: "before",
            label: SHEET_WORDS.before,
            amount: amount(
              s.before,
              acrossEventProv(
                `${sym} ${what} just before this event`,
                "The shares the position held then at the market's totals, interest included.",
                "shares × market assets ÷ market shares",
                coords,
              ),
            ),
            tip: s.tips.before,
          }
        : undefined,
    rows:
      change !== ZERO
        ? [
            {
              key: "event",
              label: taken(row) ? (s.side === "debt" ? W.cleared : W.canceled) : label,
              amount: moveOf(m.loan)(
                change,
                acrossEventProv(
                  `The change in ${sym} ${what}`,
                  "The balance after this event less the balance before it, both at the market's totals.",
                  "after − before",
                  coords,
                ),
              ),
              tip: s.tips.event,
            },
          ]
        : [],
    total: NO_USD,
    totalAmount: amount(s.after, s.total),
    totalTip: s.tips.total,
  };
}

function debtSide(a: Args): SheetSide {
  const after = big(a.row.debt_after);
  const before = big(a.row.debt_before);
  if (after == null || before == null)
    return { side: "debt", icons: [], carry: [], rows: [], total: { none: a.held ? W.noRead : W.notLoaded } };
  return loanSide(a, {
    side: "debt",
    before,
    after,
    since: big(a.row.interest_prev),
    total: debtProv(a.m.loan.symbol, a.coords, {}),
    tips: W.debt,
  });
}

function suppliedSide(a: Args, id?: string): SheetSide {
  const after = big(a.row.supply_value_after);
  const base = { side: "collateral" as const, name: W.supplied, id };
  if (after == null)
    return { ...base, icons: [], carry: [], rows: [], total: { none: a.held ? W.noRead : W.notLoaded } };
  return loanSide(a, {
    ...base,
    before: big(a.row.supply_value_before) ?? after,
    after,
    since: null,
    total: suppliedProv(a.m.loan.symbol, a.coords, {}),
    tips: W.supply,
  });
}

/** A vault depositor's shares in the loan token, at the end of the row's
 *  transaction. */
function vaultSide({ row, held, m, coords, label, log }: Args, id?: string): SheetSide {
  const shares = big(row.vsh_after);
  const rate = {
    tsa: row.tsa_tx_end,
    tss: row.tss_tx_end,
    vaultSupply: row.vault_supply_tx_end,
    coreShares: row.vault_core_shares_tx_end,
    loanDecimals: m.loan.decimals,
  };
  const block = Number(row.block_number).toLocaleString("en-US");
  const base = { side: "collateral" as const, name: W.vault, id, carry: [] };
  const valueOf = (what: string, s: bigint) => {
    const abs = s < ZERO ? -s : s;
    const v = vaultAssetsOf(abs, rate);
    return v == null
      ? null
      : {
          raw: s < ZERO ? -v : v,
          info: vaultAtEventProv(what, m, coords, units(abs, VAULT_SHARE_DECIMALS), block),
        };
  };
  const after = shares == null ? null : valueOf("The account's vault shares", shares);
  // A deposit or a withdrawal states its WETH; a share transfer states shares.
  const assets = big(row.vassets) ?? ZERO;
  const moved = big(row.vsh) ?? ZERO;
  const move =
    assets !== ZERO
      ? {
          raw: assets,
          info: emittedProv(`${m.loan.symbol} moved`, log?.log ?? row.src, log?.field ?? "assets", coords, {
            name: m.vault.name,
            address: m.vault.address,
          }),
        }
      : moved !== ZERO
        ? valueOf("The vault shares this event moved", moved)
        : null;
  return {
    ...base,
    icons: (shares ?? ZERO) > ZERO || move ? [m.loan.symbol] : [],
    rows: move ? [{ key: "event", label, amount: moveOf(m.loan)(move.raw, move.info), tip: W.tipVaultEvent }] : [],
    // An exit's shares leave on the rows beside it, so its card names no change.
    untouched: row.src === "fallback_exit" || row.src === "vault_settle" ? W.after : undefined,
    total: after ? NO_USD : { none: held ? W.noVaultRate : W.notLoaded },
    totalAmount: after ? amountOf(m.loan)(after.raw, after.info) : undefined,
    totalTip: held ? W.tipVaultHeld : W.tipVaultTotal,
  };
}

/** What the collateral's parts were once the action and its steps had run. */
function splitStats({ row, steps, m, coords }: Args): SheetStat[] {
  const last = [row, ...steps].reduce((a, b) => (b.log_index > a.log_index ? b : a));
  const amount = amountOf(m.collateral);
  const stat = (key: string, label: "Active" | "Activating" | "Dust", raw: bigint, tip: string): SheetStat => {
    const { text, info, value } = amount(raw, splitAfterProv(label, m.collateral.symbol, m, coords));
    return {
      key,
      label: label === "Active" ? W.active : label,
      tip,
      value: { text: `${String(text)} ${m.collateral.symbol}`, info, value },
    };
  };
  const [active, activating, dust] = [big(last.active_after), big(last.activating_after), big(last.dust_after)];
  return [
    ...(active != null ? [stat("active", "Active", active, W.tipActive)] : []),
    ...(activating != null && activating > ZERO ? [stat("activating", "Activating", activating, W.tipActivating)] : []),
    ...(dust != null && dust > ZERO ? [stat("dust", "Dust", dust, W.tipDust)] : []),
  ];
}

function riskPanels(a: Args, read: LidoLendAtBlock | null): SheetPanel[] {
  const { row, m, coords } = a;
  const limits = (big(row.coll_after) ?? ZERO) > ZERO ? splitStats(a) : [];
  // An activation step or a control moves no figure of the risk, and its card
  // makes no read.
  if (!read) return limits.length ? [{ panel: "limits", rows: limits }] : [];
  const num = (raw: bigint, decimals: number) => Number(units(raw, decimals));
  const coll = big(row.coll_after) ?? ZERO;
  const debt = big(row.debt_after) ?? ZERO;
  const collAfter = num(coll, m.collateral.decimals);
  const debtAfter = num(debt, m.loan.decimals);
  const collBefore = num(coll - (big(row.coll) ?? ZERO), m.collateral.decimals);
  const debtBefore = num(big(row.debt_before) ?? ZERO, m.loan.decimals);
  const price = read.status === "ok" ? read.price : 0;
  const priceExact = read.status === "ok" ? formatUnitsExact(read.priceRaw, oraclePlaces(m)) : "";
  const v =
    read.status === "ok"
      ? {
          debt: units(debt, m.loan.decimals),
          collateral: units(coll, m.collateral.decimals),
          price: priceExact,
          priceBlock: read.priceBlock,
        }
      : null;
  const after = ltvAt(debtAfter, collAfter, price);
  const before = ltvAt(debtBefore, collBefore, price);
  const moves = after != null && before != null;
  const unread = read.status === "loading" ? SHEET_PENDING : { none: W.noRead };
  const figure = (make: () => SwapFigure | { none: string }): SheetStat["value"] =>
    debtAfter > 0 ? (v && after != null ? make() : unread) : { none: W.noDebt };
  const across = (what: string, formula: string) =>
    acrossEventProv(
      `${what}, its move across this event`,
      `The figure after less the figure before, both at the oracle's price at the end of block ${v ? v.priceBlock.toLocaleString("en-US") : ""}.`,
      formula,
      coords,
    );
  const fall = (l: number) => 1 - l / m.lltv;
  const risk: SheetStat[] = [
    {
      key: "ltv",
      label: W.ltv(pct(m.lltv)),
      tip: W.tipLtv,
      value: figure(() => ({
        text: after! > 0 && after! < 0.001 ? "<0.1%" : pct(after!),
        info: ltvAtEventProv(m, coords, v!),
        value: String(after),
      })),
      change: moves
        ? { text: changeText((after - before) * 100, pts), info: across("The LTV", "LTV after − LTV before") }
        : null,
    },
    {
      key: "collateral-can-fall",
      label: W.fall,
      tip: W.tipFall,
      value: figure(() =>
        fall(after!) <= 0
          ? { none: W.pastLine }
          : { text: fallTextTenths(fall(after!)), info: fallAtEventProv(m, coords, v!), value: String(fall(after!)) },
      ),
      change:
        moves && fall(after) > 0 && fall(before) > 0
          ? {
              text: changeText((fall(after) - fall(before)) * 100, pts),
              info: across("How far the collateral can fall", "fall after − fall before"),
            }
          : null,
    },
  ];
  return [
    { panel: "risk", rows: risk },
    {
      panel: "limits",
      rows: limits,
      breakdown: [
        {
          key: "lltv",
          label: W.lltv,
          tip: W.tipLltv,
          value: { text: pct(m.lltv), info: marketLltvProv(m), value: String(m.lltv) },
        },
        {
          key: "oracle",
          label: W.oracle,
          tip: W.tipOracle,
          value:
            read.status === "ok"
              ? {
                  text: `${price.toFixed(4)} ${m.loan.symbol}`,
                  info: atBlockPriceProv(m, coords, read.priceBlock, read.priceRaw),
                  value: priceExact,
                }
              : unread,
        },
      ],
    },
  ];
}

const SIDE_NAME = { borrow: "Collateral and debt", lend: W.supplied, vault: W.vault };
/** The sides a market or ban row leaves out, and why. */
export const lidoLendUnloaded = (sides: NonNullable<LidoLendHeld["unloaded"]>): string =>
  W.unloaded(sides.map((s, i) => (i > 0 ? SIDE_NAME[s].replace(/^S/, "s") : SIDE_NAME[s])).join(", "));

/** The sheet of one Lido Lend event. `read` is null on a row whose card reads
 *  no price; `undefined` comes back where the account held nothing. */
export function lidoLendSheet(a: Args, read: LidoLendAtBlock | null): EventSheet | undefined {
  const { row, held } = a;
  if (row.side === "market" || row.side === "account") {
    if (!held || !(held.borrow || held.lend || held.vault)) return undefined;
    return sheetOnRead(() => {
      const at = (r: LidoLendTimelineRow): Args => ({ ...a, row: r, steps: [] });
      const borrow = held.borrow && at(held.borrow);
      const id = borrow ? "supplied" : undefined;
      return {
        sides: [
          ...(borrow ? [collateralSide(borrow, null), debtSide(borrow)] : []),
          ...(held.lend ? [suppliedSide(at(held.lend), id)] : []),
          ...(held.vault ? [vaultSide(at(held.vault), held.lend || borrow ? "vault" : undefined)] : []),
        ],
        panels: borrow ? riskPanels(borrow, null) : [],
        ...(held.unloaded ? { note: lidoLendUnloaded(held.unloaded) } : {}),
      };
    });
  }
  return sheetOnRead(() =>
    row.side === "borrow"
      ? { sides: [collateralSide(a, read), debtSide(a)], panels: riskPanels(a, read) }
      : { sides: [row.side === "lend" ? suppliedSide(a) : vaultSide(a)], panels: [] },
  );
}
