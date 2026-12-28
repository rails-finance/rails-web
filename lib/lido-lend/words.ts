// Lido Lend's words: each kind's row label and timeline head, the event
// explanation and the "?" lessons, in the terms of Lido's docs
// (docs.lido.fi/lend/glossary). Blue's seven kinds keep Morpho's words; the
// kinds Lido adds are described as Lido describes them. Every figure an
// explanation states is the event's or the index's running balance.
// Relative imports only, so the unit tests read it.

import { numberText } from "../utils/format.ts";
import type { LidoLendEventType } from "../shared/types/event-shape";
import type { LidoLendEventView as LidoLendContext } from "./view";

/** How collateral matures, in one line: the closing line wherever the split
 *  is stated now (the card, the wallet, the map's activation mark). */
export const LIDO_MATURING_RULE =
  "Collateral turns active once its unlock time passes. A guardian ban, a guardian strike or a market freeze keeps it activating, and then the unlock time is the earliest it can turn.";

/** A matured lot's line: Rails counts it as active before the controller does. */
export const LIDO_MATURED_LINE =
  "Rails counts it as active now; the controller records it at the borrower's next action.";

/** What guardian cover waits for, as the activated event's line says it. */
const GUARDIANS_REVIEWED = "once guardians have reviewed past its end";

/** When an activating lot turns active, by what holds it (the server's
 *  held_by): "can activate from <t>" with nothing holding it, "may unlock
 *  from <t> once guardians have reviewed past its end; certain by <t2>"
 *  under guardian cover, "never while banned", "held while the market is
 *  frozen", "held while guardian strikes stand", "held until Lido Lend
 *  records activation settings"; a matured lot reads `LIDO_MATURED_LINE`.
 *  Times are unix seconds; `fmt` writes one. The held_by values are read
 *  here alone. */
export function lidoLendUnlockWords(
  s: {
    heldBy: string | null | undefined;
    notBefore: number | null;
    certainBy?: number | null;
    /** The server's state: a matured lot reads `LIDO_MATURED_LINE`. */
    state?: string | null;
    /** Unix seconds now, where the caller has a clock: a not-before time
     *  already past then reads as passed. */
    now?: number;
  },
  fmt: (unix: number) => string = timeWords,
): string | null {
  if (s.state === "matured") return LIDO_MATURED_LINE;
  const t = s.notBefore;
  switch (s.heldBy) {
    case "ban":
      return "never while banned";
    case "freeze":
      return "held while the market is frozen";
    case "guardian_cover":
      return `may unlock ${t != null ? `from ${fmt(t)} ` : ""}${GUARDIANS_REVIEWED}${s.certainBy != null ? `; certain by ${fmt(s.certainBy)}` : ""}`;
    case "guardian":
      return "held while guardian strikes stand";
    case "config":
      return "held until Lido Lend records activation settings";
    default:
      if (t == null) return null;
      return s.now != null && t <= s.now ? `its unlock time passed at ${fmt(t)}` : `can activate from ${fmt(t)}`;
  }
}

/** The row's label: the filter menu's word (lib/shared/event-filter-helpers.ts
 *  LIDO_LEND_OP_LABELS holds the same table). */
export const LIDO_LEND_EVENT_LABEL: Record<LidoLendEventType, string> = {
  supply: "Supply",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  supply_collateral: "Supply Collateral",
  withdraw_collateral: "Withdraw Collateral",
  liquidation: "Liquidated",
  settle: "Settlement",
  fallback_exit: "Fallback exit",
  collateral_activating: "Activation started",
  collateral_activated: "Collateral activated",
  collateral_dusted: "Held as dust",
  collateral_drained: "Inactive collateral withdrawn",
  frozen: "Market frozen",
  unfrozen: "Market unfrozen",
  paused: "Market paused",
  resumed: "Market resumed",
  banned: "Account banned",
  unbanned: "Ban cleared",
  supply_cap_set: "Supply cap set",
  vault_deposit: "Vault deposit",
  vault_withdraw: "Vault withdrawal",
  vault_transfer_in: "Vault shares received",
  vault_transfer_out: "Vault shares sent",
  vault_transfer_self: "Vault shares sent to itself",
  vault_settle: "Vault settlement",
};

/** The timeline's head: the past-participle kind (rails-ops decision 0045). */
const T1: Record<LidoLendEventType, string> = {
  supply: "Supplied",
  withdraw: "Withdrew",
  borrow: "Borrowed",
  repay: "Repaid",
  supply_collateral: "Added collateral",
  withdraw_collateral: "Withdrew collateral",
  liquidation: "Liquidated",
  settle: "Settled",
  fallback_exit: "Fallback exit",
  collateral_activating: "Activation started",
  collateral_activated: "Collateral activated",
  collateral_dusted: "Held as dust",
  collateral_drained: "Inactive collateral withdrawn",
  frozen: "Market frozen",
  unfrozen: "Market unfrozen",
  paused: "Market paused",
  resumed: "Market resumed",
  banned: "Account banned",
  unbanned: "Ban cleared",
  supply_cap_set: "Supply cap set",
  vault_deposit: "Deposited in the vault",
  vault_withdraw: "Withdrew from the vault",
  vault_transfer_in: "Received vault shares",
  vault_transfer_out: "Sent vault shares",
  vault_transfer_self: "Sent vault shares to itself",
  vault_settle: "Settled through the vault",
};

export function lidoLendT1Kind(kind: LidoLendEventType): string {
  return T1[kind];
}

/** The market's controls and a guardian ban: rows the account did not make. */
export const CONTROL_KINDS: ReadonlySet<LidoLendEventType> = new Set([
  "frozen",
  "unfrozen",
  "paused",
  "resumed",
  "supply_cap_set",
  "banned",
  "unbanned",
]);

/** The controller's activation steps: rows that move collateral between its
 *  buckets and no token. */
export const ACTIVATION_KINDS: ReadonlySet<LidoLendEventType> = new Set([
  "collateral_activating",
  "collateral_activated",
  "collateral_dusted",
  "collateral_drained",
]);

// ── Figures in words ─────────────────────────────────────────────────────────

/** A human amount as the explanation states it: four significant decimals
 *  under one, up to four places above. */
export function amountWords(value: string | number, symbol: string): string {
  const n = Math.abs(typeof value === "number" ? value : Number(value));
  if (!Number.isFinite(n)) return `— ${symbol}`;
  const text =
    n === 0
      ? "0"
      : n < 1
        ? numberText(n, { maximumSignificantDigits: 4 })
        : numberText(n, { maximumFractionDigits: 4 });
  return `${text} ${symbol}`;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A duration in words: "21 days", "8 hours". */
export function durationWords(seconds: number): string {
  if (seconds % 86_400 === 0) {
    const d = seconds / 86_400;
    return `${d} day${d === 1 ? "" : "s"}`;
  }
  const h = Math.round(seconds / 3600);
  return `${h} hour${h === 1 ? "" : "s"}`;
}

/** A unix time in words, UTC: "5 Dec 2026, 08:49 UTC". */
export function timeWords(unix: number): string {
  const d = new Date(unix * 1000);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${day}, ${time} UTC`;
}

const has = (v: string | undefined): v is string => v != null && Number.isFinite(Number(v));

/** The controller's buckets the activation log states, in one clause. */
function splitClause(c: LidoLendContext): string | null {
  const a = c.activation;
  if (!a) return null;
  const parts = [
    a.activating != null ? `${amountWords(a.activating, c.collateralSymbol)} is activating` : null,
    a.dust != null && Number(a.dust) > 0 ? `${amountWords(a.dust, c.collateralSymbol)} is held as dust` : null,
  ].filter((p): p is string => p != null);
  return parts.length ? `After it, ${parts.join(" and ")}.` : null;
}

function debtClause(c: LidoLendContext): string | null {
  if (!has(c.debtAfter)) return null;
  return Number(c.debtAfter) > 0
    ? `The position owes ${amountWords(c.debtAfter, c.loanSymbol)} after it.`
    : "The position owes nothing after it.";
}

function collateralClause(c: LidoLendContext): string | null {
  if (!has(c.collateralAfter)) return null;
  return `The position holds ${amountWords(c.collateralAfter, c.collateralSymbol)} of collateral after it.`;
}

function vaultClause(c: LidoLendContext): string | null {
  if (c.vaultSharesAfter == null) return null;
  return Number(c.vaultSharesAfter) > 0
    ? `The account holds ${amountWords(c.vaultSharesAfter, "vault shares")} after it.`
    : "The account holds no vault shares after it.";
}

function suppliedClause(c: LidoLendContext): string | null {
  if (!has(c.suppliedAfter)) return null;
  return Number(c.suppliedAfter) > 0
    ? `The supply stands at ${amountWords(c.suppliedAfter, c.loanSymbol)} after it.`
    : "Nothing is supplied after it.";
}

/** The event's explanation, sentence by sentence. The first is the event
 *  page's title (rails-ops decision 0045). */
export function lidoLendExplanation(c: LidoLendContext): string[] {
  const moved = amountWords(
    c.assetsDelta,
    c.moves === "collateral" || c.activation ? c.collateralSymbol : c.loanSymbol,
  );
  const out: (string | null)[] = [];
  switch (c.eventType) {
    case "supply":
      out.push(`The account supplied ${moved} to the market for borrowers to borrow.`, suppliedClause(c));
      break;
    case "withdraw":
      out.push(`The account withdrew ${moved} of its supply from the market.`, suppliedClause(c));
      break;
    case "borrow":
      out.push(
        `The account borrowed ${moved} against its active collateral.`,
        debtClause(c),
        "Only active collateral counts toward borrow capacity.",
      );
      break;
    case "repay":
      out.push(`The account repaid ${moved} of its debt.`, debtClause(c));
      break;
    case "supply_collateral":
      out.push(
        `The account added ${moved} of collateral.`,
        "It protects the position from liquidation at once, and backs new borrowing only once it is active.",
        collateralClause(c),
        splitClause(c),
      );
      break;
    case "withdraw_collateral":
      out.push(`The account withdrew ${moved} of collateral.`, collateralClause(c), splitClause(c));
      break;
    case "liquidation":
      out.push(
        `A liquidator repaid ${amountWords(c.loanRepaid ?? "0", c.loanSymbol)} of the position's debt and took ${moved} of its collateral, the incentive included.`,
        debtClause(c),
        collateralClause(c),
      );
      break;
    case "settle": {
      const s = c.settle;
      if (!s) {
        out.push("A settlement burned a lender's supply against this position's debt.");
        break;
      }
      const debt = amountWords(s.borrowAssetsCanceled, c.loanSymbol);
      const coll = amountWords(s.seizedAssets, c.collateralSymbol);
      if (s.role === "lender")
        out.push(
          `The account exited ${debt} of its supply by settlement: the market cancelled that much of borrower ${short(s.counterparty)}'s debt and paid ${coll} of the borrower's collateral to ${short(s.receiver)}.`,
          "Settlement pays at the oracle price with no liquidation incentive, and moves no loan tokens.",
          s.viaVault ? "It ran inside the lender vault's fallback exit." : null,
          suppliedClause(c),
        );
      else
        out.push(
          `A lender settled against this position: ${debt} of its debt was cancelled and ${coll} of its collateral went to the lender's receiver.`,
          "The collateral was taken at the oracle price with no liquidation incentive, so the position's equity at that price stays the same.",
          s.viaVault ? "The lender was the lender vault, in a fallback exit." : null,
          debtClause(c),
          collateralClause(c),
        );
      break;
    }
    case "fallback_exit": {
      const f = c.fallbackExit;
      if (!f) {
        out.push("A depositor left the lender vault by fallback exit.");
        break;
      }
      const paid = Number(f.assetsWithdrawn ?? "0") > 0;
      const seized = Number(f.collateralSeized) > 0;
      const settled = seized || Number(f.sharesSettled ?? "0") > 0 || Number(f.debtCanceled) > 0;
      const liquid = amountWords(f.assetsWithdrawn ?? "0", c.loanSymbol);
      out.push(
        paid && settled
          ? `The account left the lender vault by fallback exit: the vault paid ${liquid} from free liquidity and settled the rest against borrowers the controller selects.`
          : paid
            ? `The account left the lender vault by fallback exit: the vault paid ${liquid} from free liquidity, which covered the whole exit.`
            : `The account left the lender vault by fallback exit: the vault had no free liquidity and settled the whole exit against borrowers the controller selects.`,
        settled
          ? seized
            ? `The settlement cancelled ${amountWords(f.debtCanceled, c.loanSymbol)} of debt and paid ${amountWords(f.collateralSeized, c.collateralSymbol)} of collateral to ${short(f.receiver)}.`
            : `The settlement cancelled ${amountWords(f.debtCanceled, c.loanSymbol)} of debt.`
          : null,
        vaultClause(c),
      );
      break;
    }
    case "vault_settle": {
      const f = c.fallbackExit;
      out.push(
        f
          ? `The vault settled ${amountWords(f.debtCanceled, c.loanSymbol)} of a borrower's debt for the account and paid it ${amountWords(f.collateralSeized, c.collateralSymbol)} of collateral.`
          : "The vault settled part of the account's exit against a borrower.",
        vaultClause(c),
      );
      break;
    }
    case "vault_deposit":
      out.push(`The account deposited ${moved} in the lender vault, which lends it in the market.`, vaultClause(c));
      break;
    case "vault_withdraw":
      out.push(`The account withdrew ${moved} from the lender vault.`, vaultClause(c));
      break;
    case "vault_transfer_in":
      out.push("The account received vault shares.", vaultClause(c));
      break;
    case "vault_transfer_out":
      out.push("The account's vault shares left it, sent on or burned.", vaultClause(c));
      break;
    case "vault_transfer_self":
      out.push(
        `The account sent ${c.vaultSharesSent != null ? amountWords(c.vaultSharesSent, "vault shares") : "vault shares"} to itself, so what it holds did not change.`,
        vaultClause(c),
      );
      break;
    case "collateral_activating":
      out.push(
        `${moved} of collateral started activating.`,
        c.activation?.unlockTime != null
          ? `It can become active from ${timeWords(c.activation.unlockTime)}, and until then it protects the position but backs no borrowing.`
          : "Until it becomes active it protects the position but backs no borrowing.",
        splitClause(c),
      );
      break;
    case "collateral_activated":
      out.push(
        `${moved} of collateral became active and now counts toward borrow capacity.`,
        "Activation completes on a later action once the delay has passed, the guardians have reviewed past its end or 48 hours have passed without that coverage, the market is not frozen and the account is not banned.",
        splitClause(c),
      );
      break;
    case "collateral_dusted":
      out.push(
        `${moved} of collateral is held as dust: the supply was below the amount that starts activation, so it has no activation timer.`,
        "Dust protects the position and backs no borrowing.",
        splitClause(c),
      );
      break;
    case "collateral_drained":
      out.push(
        `${moved} of inactive collateral left the position, out of the activating or dust balance.`,
        splitClause(c),
      );
      break;
    case "frozen":
      out.push(
        "The market was frozen: new borrowing, collateral withdrawal while debt remains and the maturation of activating collateral stopped.",
        "Supply, collateral supply, repayment, lender withdrawal, liquidation and settlement stay available. Unfreezing takes an Easy Track motion of the Lend Operational Committee.",
        c.control?.by ? `The freeze was sent by ${short(c.control.by)}.` : null,
      );
      break;
    case "unfrozen":
      out.push(
        "The market was unfrozen: borrowing, collateral withdrawal and collateral activation run again.",
        c.control?.by ? `The unfreeze was sent by ${short(c.control.by)}.` : null,
      );
      break;
    case "paused":
      out.push(
        c.control?.pauseSeconds != null
          ? `The market was paused for ${durationWords(c.control.pauseSeconds)}: every action that passes through the controller stopped, repayment, lender withdrawal, liquidation and settlement included.`
          : "The market was paused: every action that passes through the controller stopped, repayment, lender withdrawal, liquidation and settlement included.",
        "The Lend Emergency Brakes Committee pauses a market through Lido Lend's CircuitBreaker. Interest keeps accruing during a pause, and the pause expires at the end of its time.",
      );
      break;
    case "resumed":
      out.push("The market's pause ended, and the actions the controller checks run again.");
      break;
    case "banned":
      out.push(
        "Guardian flags banned this account in the market: a borrow reverts when it is the caller, the debt's owner or the loan's receiver, and its activating collateral cannot mature.",
        "A ban does not block repayment, liquidation, settlement or collateral withdrawal.",
      );
      break;
    case "unbanned":
      out.push(
        "The account's ban in this market was cleared, and it can borrow again.",
        "An Easy Track motion of the Lend Operational Committee clears a ban.",
      );
      break;
    case "supply_cap_set": {
      const cap = c.control?.supplyCap;
      out.push(
        cap == null
          ? "The market's supply cap changed."
          : Number(cap) === 0
            ? "The market's supply cap was removed: lenders can supply without a limit."
            : `The market's supply cap was set to ${amountWords(cap, c.loanSymbol)}.`,
        "The cap limits new supply; interest can carry the total above it.",
      );
      break;
    }
  }
  return out.filter((s): s is string => s != null);
}

/** The line a controller activation step draws on the card of the core action
 *  logged in its transaction (lib/lido-lend/same-tx.ts): the step's words
 *  above, cut to one line. */
export function lidoLendRiderLine(rider: LidoLendContext, core: LidoLendEventType): string {
  const amount = amountWords(rider.activation?.amount ?? rider.assetsDelta, rider.collateralSymbol);
  switch (rider.eventType) {
    case "collateral_activating": {
      const t = rider.activation?.unlockTime;
      const when = t != null ? lidoLendUnlockWords({ heldBy: null, notBefore: t }) : null;
      return when ? `Activation started: ${when}.` : "Activation started.";
    }
    case "collateral_activated":
      return core === "borrow"
        ? `${amount} activated, so it could back this loan.`
        : `${amount} activated and now counts toward borrow capacity.`;
    case "collateral_dusted":
      return `Held as dust: ${amount} was below the amount that starts activation.`;
    case "collateral_drained":
      return `Inactive collateral withdrawn: ${amount} came out of the activating or dust balance.`;
    default:
      return `${LIDO_LEND_EVENT_LABEL[rider.eventType]}.`;
  }
}

/** The explanation's first sentence: the event page's title. */
export function lidoLendFirstSentence(c: LidoLendContext): string {
  return lidoLendExplanation(c)[0] ?? LIDO_LEND_EVENT_LABEL[c.eventType];
}

/** The event card's balance sheet (components/protocol/lido-lend/lido-lend-sheet.ts):
 *  its row names, the words a figure stands in for, and each row's read-more. */
export const LIDO_SHEET = {
  supplied: "Supplied",
  vault: "Supplied through the vault",
  seized: "Collateral seized",
  cleared: "Debt cleared",
  canceled: "Supply canceled",
  after: "After this event",
  active: "Active collateral",
  ltv: (lltv: string) => `LTV (liquidation at ${lltv})`,
  fall: "Collateral can fall",
  lltv: "LLTV",
  oracle: "Oracle price",
  noDebt: "No debt",
  pastLine: "Past the LLTV",
  noRead: "Not read at this block",
  noPrice: "No price read at this block",
  notLoaded: "Not loaded",
  noVaultRate: "No vault rate at this block",
  tipVaultHeld:
    "The account held vault shares at this event. The market's log carries no vault rate, so their WETH is not stated.",
  unloaded: (sides: string) => `${sides}: not stated, because the events before the ones loaded may hold a balance.`,
  tipCollEvent: "The wstETH this event supplied to or withdrew from the collateral, as the core's log states it.",
  tipSeized: "The wstETH taken from the collateral, the log's seizedAssets.",
  tipCollBefore: "The wstETH collateral just before this event. Collateral earns no interest.",
  tipCollTotal: "The wstETH collateral after this event: active, activating and dust together.",
  debt: {
    last: "The WETH owed once the position's previous event had run.",
    interest: "The interest the debt accrued between the previous event and this one.",
    before: "The WETH owed just before this event: the borrow shares at the market's totals, interest included.",
    event: "The debt this event added or cleared: the debt after less the debt before.",
    total: "The WETH owed after this event: the borrow shares at the market's totals, interest included.",
  },
  supply: {
    last: "The WETH supplied once the position's previous event had run.",
    interest: "What the supply earned between the previous event and this one.",
    before: "The WETH supplied just before this event: the supply shares at the market's totals, interest included.",
    event: "The supply this event added or took out: the supply after less the supply before.",
    total: "The WETH supplied after this event: the supply shares at the market's totals, interest included.",
  },
  tipVaultEvent:
    "The WETH this event put into or took out of the vault. A share transfer is stated at the vault's rate.",
  tipVaultTotal:
    "The account's vault shares in WETH at the vault's rate, at the end of the account's newest vault transaction up to this event.",
  tipLtv:
    "Loan-to-value: the debt over all the collateral's value at the market's oracle, after this event. Liquidation starts at the LLTV.",
  tipFall: "How far the oracle's wstETH price can fall, the debt held, before the LTV reaches the LLTV.",
  tipActive: "Collateral that backs borrowing after this event.",
  tipActivating:
    "New collateral waiting out its delay. It protects the position from liquidation and backs no borrowing.",
  tipDust:
    "Collateral supplied below the amount that starts activation. It protects the position from liquidation and backs no borrowing.",
  tipLltv: "The LTV past which the position can be liquidated, fixed when the market was created.",
  tipOracle: "The market oracle's wstETH price in WETH when this event ran: the price the LTV is valued at.",
};
