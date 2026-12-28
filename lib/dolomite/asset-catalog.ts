/**
 * Dolomite (Ethereum L1) — addresses, scales and the account-grain vocabulary.
 *
 * ⚠️ There is deliberately NO market roster in this file. Dolomite's admin can
 * list new markets (LogAddMarket), so the roster is read from the core's own
 * `getNumMarkets()` / `getMarketTokenAddress(id)` at head — never hardcoded.
 * Markets key on their NUMERIC id, Dolomite's own key, which also sidesteps the
 * symbol minefield this roster carries (rUSD / srUSD / wsrUSD / cUSD / stcUSD).
 *
 * The position grain is `Account.Info = (owner, uint256 accountNumber)` — the
 * contract's own key, which every view takes. Cross-margin WITHIN an account
 * number, isolated ACROSS them: two accounts of one owner are independently
 * liquidated, which is why no page aggregates an owner. Account 0 is the
 * "Dolomite Balance" (the app's default account); every other number is an
 * isolated "Borrow Position". accountNumber is a uint256 — many are
 * hash-derived — so it travels as a STRING end to end; `Number()` would
 * silently destroy it past 2^53.
 */

import { numberText } from "../utils/format.ts";

/** DolomiteMargin — the core. Etherscan label "Dolomite: Margin 1", verified
 *  Solidity 0.5.16, a hard fork of dYdX Solo Margin (deployed 2025-06-21). */
export const DOLOMITE_ADDRESSES = {
  MARGIN: "0x003ca23fd5f0ca87d01f6ec6cd14a8ae60c2b97d",
  /** The DefaultAccountRiskOverrideSetter the core names via
   *  getDefaultAccountRiskOverrideSetter() — the carve-out's source. Read from
   *  the core at head in the chain lane; kept here only for receipts/links. */
  DEFAULT_RISK_OVERRIDE_SETTER: "0x7bcaf5253c417c84bbd1b7dfe4ca4f0a4c4ca435",
} as const;

/** Interest.BASE — pars, indexes and Decimal.D256 risk params all scale 1e18. */
export const DOLOMITE_BASE = 1e18;

/** getAccountValues / getAdjustedAccountValues return USD at 1e36. */
export const DOLOMITE_VALUE_SCALE = 1e36;

/** getMarketInterestRate is PER SECOND (interest accrues per-timestamp, not
 *  per-block — Index.lastUpdate is a unix timestamp). Simple multiplication. */
export const SECONDS_PER_YEAR = 31_536_000;

/** The WLFI frontend opens positions under this shared account-number constant
 *  (0x47 repeated) — many owners share it, so it names the frontend, not the
 *  position. Stored/compared in canonical decimal form. */
export const WLFI_FRONTEND_ACCOUNT_NUMBER = BigInt(
  "0x4747474747474747474747474747474747474747474747474747474747474747",
).toString();

/** Canonical decimal form of an account number (accepts decimal or 0x-hex).
 *  Returns null when the string is not a uint256. */
export function normalizeAccountNumber(raw: string): string | null {
  try {
    const v = BigInt(raw);
    if (v < BigInt(0) || v >= BigInt(2) ** BigInt(256)) return null;
    return v.toString();
  } catch {
    return null;
  }
}

export function isDolomiteBalanceNumber(accountNumber: string): boolean {
  return normalizeAccountNumber(accountNumber) === "0";
}

/** The account number as a position's id: small numbers in decimal, a
 *  hash-derived one as its full 64-digit hex, which the shared shortener
 *  (lib/shared/position-name.ts) cuts to 0xabcd…ef12. */
export function accountNumberId(accountNumber: string): string {
  const norm = normalizeAccountNumber(accountNumber);
  if (norm == null) return accountNumber;
  const v = BigInt(norm);
  return v < BigInt(1_000_000) ? norm : `0x${v.toString(16).padStart(64, "0")}`;
}

/** The pieces of a Dolomite position's name, shared by the card's `name` slot
 *  and the tab title: account 0 stays "Account #0"; every other account is a
 *  "Borrow position" (the WLFI frontend's shared account under market "WLFI"). */
export function dolomiteNameParts(accountNumber: string): { market?: string; noun?: string } {
  const norm = normalizeAccountNumber(accountNumber) ?? accountNumber;
  if (norm === "0") return {};
  if (norm === WLFI_FRONTEND_ACCOUNT_NUMBER.toString()) return { market: "WLFI", noun: "Borrow position" };
  return { noun: "Borrow position" };
}

/** Short display form: small numbers verbatim, hash-derived ones as 0xabcd…ef12. */
export function shortAccountNumber(accountNumber: string): string {
  const id = accountNumberId(accountNumber);
  return id.startsWith("0x") ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

/**
 * Dolomite's own vocabulary for the account grain: account 0 is the owner's
 * "Dolomite Balance"; every nonzero number is an isolated "Borrow Position".
 * Small sequential numbers read as "#N"; hash-derived numbers shorten, and the
 * WLFI frontend's shared constant is named for what it is.
 */
export function accountLabel(accountNumber: string): string {
  const norm = normalizeAccountNumber(accountNumber) ?? accountNumber;
  if (norm === "0") return "Dolomite Balance";
  if (norm === WLFI_FRONTEND_ACCOUNT_NUMBER) return "Borrow Position (WLFI frontend account)";
  return `Borrow Position #${shortAccountNumber(norm)}`;
}

/** The account's name on a table row's tag: short enough that the number shows
 *  whole on a phone. */
export function accountTag(accountNumber: string): string {
  const norm = normalizeAccountNumber(accountNumber) ?? accountNumber;
  if (norm === WLFI_FRONTEND_ACCOUNT_NUMBER) return "WLFI account";
  return norm === "0" ? accountLabel(norm) : `#${shortAccountNumber(norm)}`;
}

/** The other side of a transfer, named as the listing and the card header name
 *  that account ("account 0 (Dolomite Balance)", "Borrow Position #0xd010…e722"). */
export function otherAccountName(accountNumber: string): string {
  const norm = normalizeAccountNumber(accountNumber) ?? accountNumber;
  if (norm === "0") return "account 0 (Dolomite Balance)";
  if (norm === WLFI_FRONTEND_ACCOUNT_NUMBER) return "the WLFI frontend account";
  return accountLabel(norm);
}

/** A price in dollars without the sign: two decimals from $1, four
 *  significant digits below it, so a token worth a few cents keeps the digits
 *  that tell two prices apart ($0.05303, not $0.05). */
export function formatDolomitePrice(n: number): string {
  if (Number.isFinite(n) && n > 0 && n < 1)
    return numberText(n, { minimumSignificantDigits: 4, maximumSignificantDigits: 4 });
  return numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** What an account label means, for the tip on its first appearance. */
export function accountLabelTip(accountNumber: string): string {
  const norm = normalizeAccountNumber(accountNumber) ?? accountNumber;
  const numbers =
    "A wallet keeps its Dolomite balances in numbered accounts. Each account number is a separate position: its balances back each other, and it is margined and liquidated on its own.";
  if (norm === "0")
    return `${numbers} Account 0 is the wallet's Dolomite Balance, its default account, which usually funds the others.`;
  if (norm === WLFI_FRONTEND_ACCOUNT_NUMBER)
    return `${numbers} The World Liberty Financial (WLFI) app, which runs on Dolomite, opens every borrow position under one account number (0x4747…4747). Many wallets share the number, and each wallet's account under it is its own.`;
  const hex = shortAccountNumber(norm);
  return hex === norm
    ? `${numbers} This is account ${norm}; account 0 is the wallet's Dolomite Balance.`
    : `${numbers} This is account ${hex}, the number in hexadecimal and shortened (the page address carries it in decimal); account 0 is the wallet's Dolomite Balance.`;
}
