// The Aave V4 event prose generator: one event in, its explanation (L4) and
// "?" modal (L5) out as data, on the shared engine
// (lib/shared/event-prose/engine.ts; rails-ops decision 0036, ui-jobs 314).
// The strings come from content/aave-v4/event-prose.yaml and nowhere else;
// this file picks the template and variant and sets the values.
//
// Every value a template reads is kept unrounded in `values`; a sentence is
// its id, the placeholders it read and its text as segments, so the card can
// echo a figure into its receipt without the text changing
// (components/protocol/aave-v4/aave-v4-event-explainer.tsx).
//
// Figures the card's cells and price row show (the balances either side, the
// interest since the previous event, the health factor either side, the
// borrow rate) stay on the card. The health factor is said only where it
// means something: at or close to the liquidation line, or no longer there.

import type { AaveV4SnapshotItem, BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";
import type { EventProseCore } from "@/lib/shared/event-prose/types";
import type { EventProvDetail } from "@/lib/aave-v4/position-provenance";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { borrowRatesByDebt } from "@/lib/aave-v4/borrow-rate";
import { v4Apy } from "@/lib/aave-v4/rates";
import { AT_LINE_HF } from "@/lib/aave-v4/format";
import { getSpokeMeta } from "@/lib/aave-v4/spoke-meta";
import { debtHubsOf, HUB_TIER_LABEL } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import { aaveV4Modal, PROSE, V4_WORDS, type AaveV4L5Key } from "@/lib/aave-v4/event-templates";
import { aaveV4ManagerKind, type AaveV4ManagerKind } from "@/lib/aave-v4/position-managers";
import { aaveV4StatedRefund } from "@/lib/aave-v4/swaps";
import { shiftRaw } from "@/lib/cow/surplus";
import { flashLenderName } from "@/lib/cow/surplus-provenance";

export type AaveV4Event = BaseActivityEvent & { context: { protocol: "aave-v4"; data: AaveV4Context } };

/** The receipt a figure echoes on the card. */
export type AaveV4EchoKey = "amount" | "seized" | "cleared" | "returned" | "flash_fee";

export type AaveV4EventProse = EventProseCore<AaveV4L5Key, AaveV4EchoKey>;

/** The health factor either side of the event, as the open card's grid reads
 *  it (useHealthFactorAround), and whether the event's reserve counted as
 *  collateral either side. Absent while the read is in flight. */
export interface AaveV4HfPair {
  before: number | null;
  after: number | null;
  collateral?: { before: boolean; after: boolean };
}

export interface AaveV4ProseInput {
  ctx: AaveV4Context;
  /** This transaction's events (self included), in order. */
  siblings?: readonly AaveV4Event[];
  /** The event, to tell it from its siblings. */
  self?: AaveV4Event;
  hf?: AaveV4HfPair;
  /** The borrow rate (decimal) the previous event recorded for this asset. */
  previousRate?: number;
  /** For a repay that clears its debt: the interest that debt accrued over its life. */
  debtLifeInterest?: number;
}

/** A balance at or below this reads as zero: the detail grid's floor, so the
 *  prose and the grid agree on when a leg is emptied. */
const EPS = 1e-4;
/** Under this health factor the position is close to the liquidation line. */
const CLOSE_HF = 1.05;

const num = (s?: string | null): number | null => {
  if (s == null) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
const live = (rows?: { amount: string }[]) => (rows ?? []).some((r) => (num(r.amount) ?? 0) > EPS);

/** What an economic event did, for the line naming a transaction's other
 *  events; null for any other kind. */
function act(e: AaveV4Event): string | null {
  const symbol = aaveV4DisplaySymbol(e.context.data.reserveSymbol);
  switch (e.context.data.eventType) {
    case "supply":
      return PROSE.fillText(V4_WORDS.act_supply, { symbol });
    case "withdraw":
      return PROSE.fillText(V4_WORDS.act_withdraw, { symbol });
    case "borrow":
      return PROSE.fillText(V4_WORDS.act_borrow, { symbol });
    case "repay":
      return PROSE.fillText(V4_WORDS.act_repay, { symbol });
    default:
      return null;
  }
}

/** Each listed manager's name. */
const MANAGER_NAME: Record<AaveV4ManagerKind, string> = {
  giver: V4_WORDS.manager_giver,
  taker: V4_WORDS.manager_taker,
  config: V4_WORDS.manager_config,
  native_gateway: V4_WORDS.manager_native_gateway,
  signature_gateway: V4_WORDS.manager_signature_gateway,
};

/** The transaction's other events for the same owner, each with whether it
 *  comes after this one. A swap is two such legs (a repay then a borrow, or a
 *  supply and a withdraw), each through a position manager; a swap card would
 *  take both legs from here. */
function txLegs(
  siblings: readonly AaveV4Event[] | undefined,
  self: AaveV4Event | undefined,
  owner: string | undefined,
): { event: AaveV4Event; later: boolean }[] {
  const all = siblings ?? [];
  const at = all.findIndex((s) => s === self || (self != null && s.id === self.id));
  return all
    .map((event, i) => ({ event, later: at >= 0 && i > at }))
    .filter(({ event }, i) => i !== at && (!owner || event.context.data.owner?.toLowerCase() === owner));
}

export function coordsFor(e: AaveV4Event): EventProvDetail {
  const c = e.context.data;
  return { spokeName: c.spokeName, spokeAddress: c.spokeAddress, txHash: e.txHash, blockNumber: e.blockNumber };
}

/** Symbols joined: "USDC", "USDC and USDT", "USDC, USDT and GHO". */
function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} ${V4_WORDS.and} ${parts[parts.length - 1]}`;
}

/** A position swap's modal, by kind: Aave's swap page for each swap, and the
 *  borrow and supply pages for a leverage, which Aave does not call a swap. */
const SWAP_L5: Record<NonNullable<AaveV4Context["swap"]>["kind"], AaveV4L5Key> = {
  collateral_swap: "swap_supply",
  debt_swap: "swap_borrow",
  repay_with_collateral: "swap_repay",
  leverage: "leverage",
};

/** What a side holds after the event of a token besides the moved reserve: each
 *  hub's balance is a reserve of its own, and the row's before and after are the
 *  moved reserve's alone. A list holds the position's balances after the event,
 *  so of a balance still standing one entry is the moved reserve's. Null where
 *  the row has no list, which leaves the other hubs unknown. */
function onOtherHubs(
  rows: AaveV4SnapshotItem[] | undefined,
  symbol: string | undefined,
  hub: string | undefined,
  standing: boolean,
): { count: number; amount: number; where: string } | null {
  if (!rows) return null;
  const held = rows.filter((r) => r.symbol === symbol && (num(r.amount) ?? 0) > EPS);
  const own = standing ? held.findIndex((r) => r.hub === hub) : -1;
  const others = held.filter((_, i) => i !== own);
  const names = others.map((r) => hubName(r.hub));
  const known = names.filter((n): n is string => n != null);
  return {
    count: standing && own < 0 ? others.length - 1 : others.length,
    amount: others.reduce((t, r) => t + (num(r.amount) ?? 0), 0),
    where:
      known.length === 0 || known.length < names.length
        ? V4_WORDS.hub_unnamed
        : known.length > 1
          ? PROSE.fillText(V4_WORDS.hub_many, { hubs: joinWords(known) })
          : PROSE.fillText(V4_WORDS.hub_one, { hubs: known[0] }),
  };
}

/** A hub's name, where it is one Rails names. */
function hubName(hub: string | undefined): string | null {
  const tier = hub ? debtHubsOf([{ hub, hasDebt: true }])[0] : undefined;
  return tier ? HUB_TIER_LABEL[tier] : null;
}

/** The tokens a list holds, each named once however many hubs hold it. */
const tokensOf = (rows: { symbol: string; amount: string }[] | undefined): string[] => [
  ...new Set((rows ?? []).filter((r) => (num(r.amount) ?? 0) > EPS).map((r) => aaveV4DisplaySymbol(r.symbol))),
];

function pick(ctx: AaveV4Context): { id: string; variant: string } {
  if (ctx.swap) return { id: "aave4.swap", variant: ctx.swap.kind };
  const debtBefore = num(ctx.debtBefore) ?? 0;
  const debtAfter = num(ctx.debtAfter);
  // No other hub is owed the token.
  const soleDebt = onOtherHubs(ctx.allDebts, ctx.reserveSymbol, ctx.hub, (debtAfter ?? 0) > EPS)?.count === 0;
  switch (ctx.eventType) {
    case "supply":
      return { id: "aave4.supply", variant: ctx.alsoToggledCollateral ? "enabled" : "default" };
    case "withdraw":
      return { id: "aave4.withdraw", variant: "default" };
    case "borrow":
      return {
        id: "aave4.borrow",
        variant: debtAfter != null && debtAfter > EPS && debtBefore <= EPS && soleDebt ? "first" : "default",
      };
    case "repay": {
      const amount = num(ctx.amount) ?? 0;
      if (debtAfter != null && debtAfter <= EPS && debtBefore > EPS && soleDebt)
        return { id: "aave4.repay", variant: "cleared" };
      return { id: "aave4.repay", variant: amount > 0 && amount < 0.000001 ? "dust" : "default" };
    }
    case "liquidation":
      return { id: "aave4.liquidation", variant: "default" };
    case "collateral_toggle":
      return { id: "aave4.toggle", variant: ctx.enabled ? "enabled" : "disabled" };
    default:
      return { id: "aave4.fallback", variant: "default" };
  }
}

/** The position's owner, where the row's page is another account's: a row the
 *  wallet sent for that owner. */
export function aaveV4OtherOwner(e: AaveV4Event): string | null {
  const owner = e.context.data.owner?.toLowerCase();
  return owner && e.wallet && owner !== e.wallet.toLowerCase() ? owner : null;
}

/** One event's explanation and modal. */
export function aaveV4EventProse(input: AaveV4ProseInput): AaveV4EventProse {
  const { ctx, siblings, self, hf, previousRate, debtLifeInterest } = input;
  const sel = pick(ctx);
  const variant = sel.variant;
  const run = PROSE.start(PROSE.template(sel.id));
  const { t, values, sp } = run;
  const v = values;
  const amount = { amount: "amount" } as const;

  v.symbol = aaveV4DisplaySymbol(ctx.reserveSymbol);
  v.amount = num(ctx.amount) ?? 0;
  v.where = ctx.spokeName ? PROSE.fillText(V4_WORDS.spoke_named, { spoke: ctx.spokeName }) : V4_WORDS.spoke_unnamed;

  // Nothing supplied and nothing owed on the spoke after this event.
  const supplyAfter = num(ctx.supplyAfter);
  const debtAfter = num(ctx.debtAfter);
  const supplyEmptied = supplyAfter != null && supplyAfter <= EPS && (num(ctx.supplyBefore) ?? 0) > EPS;
  const debtCleared = debtAfter != null && debtAfter <= EPS && (num(ctx.debtBefore) ?? 0) > EPS;
  const closes =
    (supplyEmptied || debtCleared) &&
    ctx.allSupplies != null &&
    ctx.allDebts != null &&
    !live(ctx.allSupplies) &&
    !live(ctx.allDebts);
  const otherDebts = tokensOf(ctx.allDebts?.filter((d) => d.symbol !== ctx.reserveSymbol));
  // The moved token on the position's other hubs.
  const owedThere = onOtherHubs(ctx.allDebts, ctx.reserveSymbol, ctx.hub, (debtAfter ?? 0) > EPS);
  const heldThere = onOtherHubs(ctx.allSupplies, ctx.reserveSymbol, ctx.hub, (supplyAfter ?? 0) > EPS);
  const stillOwed = debtCleared && owedThere != null && owedThere.count > 0 ? owedThere : null;

  // On a spoke that borrows from more than one hub, or where another hub is owed
  // the asset, the hub this asset came from or went back to.
  const meta = ctx.spokeName ? getSpokeMeta(ctx.spokeName) : null;
  const hub = (meta && meta.borrowHubs.length > 1) || (owedThere?.count ?? 0) > 0 ? hubName(ctx.hub) : null;
  if (hub) v.hub = hub;

  // Who called the spoke: a caller other than the owner is a position manager
  // or gateway (every spoke entry point is gated on one), named where Aave's
  // address book lists it.
  const owner = ctx.owner?.toLowerCase();
  const caller = ctx.caller?.toLowerCase();
  const managed = owner != null && caller != null && caller !== owner;
  const ownerSigned = owner != null && ctx.txFrom?.toLowerCase() === owner;
  if (managed) {
    v.manager = caller;
    const kind = aaveV4ManagerKind(caller);
    v.manager_name = kind ? MANAGER_NAME[kind] : V4_WORDS.manager_unnamed;
  }
  const legs = txLegs(siblings, self, owner);
  // A borrow later in the transaction: the debt half of a debt swap.
  const borrowsLater = legs.some((l) => l.later && l.event.context.data.eventType === "borrow");

  // What the transaction's other events for the owner did, set for the line
  // that names them; false where there are none.
  const othersSet = () => {
    const others = legs.map((l) => act(l.event)).filter((a): a is string => a != null);
    if (others.length === 0) return false;
    v.sibling_acts = joinWords(others);
    return true;
  };
  // Whose position it was, on a row the page's wallet sent for another account:
  // said in place of the lines on who sent it.
  const forAccount = () => {
    const other = self ? aaveV4OtherOwner(self) : null;
    if (!other) return false;
    v.position_owner = other;
    sp.say("for_account");
    return true;
  };
  // Who sent it, with the transaction's other events for the owner.
  const whoLine = (withSiblings = true) => {
    if (forAccount()) return;
    const also = withSiblings && othersSet();
    if (managed)
      sp.say(ownerSigned ? (also ? "by_manager_tx" : "by_manager") : also ? "by_manager_alone_tx" : "by_manager_alone");
    else if (also) sp.say("sibling");
  };
  // Who signed, where the first sentence named the manager.
  const signedLine = () => {
    if (forAccount()) return;
    const also = othersSet();
    if (managed)
      sp.say(ownerSigned ? (also ? "signed.owner_tx" : "signed.owner") : also ? "signed.other_tx" : "signed.other");
    else if (also) sp.say("sibling");
  };

  // The health factor after the event, where it means something.
  const hfLine = () => {
    const a = hf?.after;
    if (a == null || a < 1) return;
    v.hf_after = a;
    if (a < AT_LINE_HF) sp.say("hf.at_line");
    else if (a < CLOSE_HF) sp.say("hf.close");
  };

  // The asset's borrow APY, where its rate moved by half or more since the previous event.
  const rateLine = () => {
    const now = num(borrowRatesByDebt(ctx).find((r) => r.symbol === ctx.reserveSymbol)?.apr);
    if (now == null || previousRate == null || previousRate <= 0) return;
    const ratio = now / previousRate;
    if (Math.abs(now - previousRate) < 0.005 || (ratio < 1.5 && ratio > 1 / 1.5)) return;
    // Chosen on the stored rate's move, stated as the APY (lib/aave-v4/rates.ts).
    v.rate_then = v4Apy(previousRate);
    v.rate_now = v4Apy(now);
    sp.say("rate.moved");
  };

  const sayStillOwed = (o: { amount: number; where: string }) => {
    v.still_owed = o.amount;
    v.other_hub = o.where;
    if (otherDebts.length > 0) v.other_debt = joinWords(otherDebts);
    sp.say(otherDebts.length > 0 ? "hub.owed_also" : "hub.owed");
  };

  switch (t.id) {
    case "aave4.supply": {
      sp.say(variant === "enabled" ? "supply.enabled" : "supply.what", amount);
      whoLine();
      const coll = hf?.collateral;
      if (ctx.alsoToggledCollateral || (coll?.after === true && coll.before === false)) sp.say("coll.on");
      else if (coll?.after === true) sp.say("coll.was_on");
      else if (coll?.after === false) sp.say("coll.off");
      hfLine();
      break;
    }
    case "aave4.withdraw": {
      sp.say(managed ? "withdraw.via" : "withdraw.what", amount);
      signedLine();
      if (closes) sp.say("closed");
      else {
        if (supplyEmptied && heldThere?.count === 0) sp.say("withdraw.all");
        else if (supplyEmptied && heldThere) {
          v.still_held = heldThere.amount;
          v.other_hub = heldThere.where;
          sp.say("withdraw.hub_held");
        }
        hfLine();
      }
      break;
    }
    case "aave4.borrow": {
      const first = variant === "first";
      sp.say(first ? (hub ? "borrow.first_hub" : "borrow.first") : hub ? "borrow.what_hub" : "borrow.what", amount);
      whoLine();
      hfLine();
      rateLine();
      break;
    }
    case "aave4.repay": {
      const cleared = variant === "cleared";
      sp.say(cleared ? (hub ? "repay.all_hub" : "repay.all") : hub ? "repay.what_hub" : "repay.what", amount);
      whoLine();
      if (variant === "dust") sp.say("repay.dust");
      if (debtCleared) {
        if (debtLifeInterest != null && debtLifeInterest > 0) {
          v.life_interest = debtLifeInterest;
          sp.say("repay.life");
        }
        // A borrow later in the same transaction: the leaves lines read the
        // debts the transaction's last event lists, and the health factor at
        // the end of the block.
        const debtsAfterTx = borrowsLater
          ? [...legs].reverse().find((l) => l.later && l.event.context.data.allDebts != null)?.event.context.data
              .allDebts
          : undefined;
        const tokensAfterTx = tokensOf(debtsAfterTx);
        if (tokensAfterTx.length > 0) {
          v.other_debt = joinWords(tokensAfterTx);
          sp.say("repay.after_tx");
          hfLine();
        } else if (borrowsLater) hfLine();
        else if (closes) sp.say("closed");
        else {
          if (stillOwed) sayStillOwed(stillOwed);
          else if (otherDebts.length > 0) {
            v.other_debt = joinWords(otherDebts);
            sp.say("repay.other");
          }
          if (stillOwed || otherDebts.length > 0) hfLine();
          else if (ctx.allDebts) sp.say("hf.cleared");
        }
      } else {
        hfLine();
        if (variant !== "dust") rateLine();
      }
      break;
    }
    case "aave4.liquidation": {
      const cleared = num(ctx.debtToCover);
      const seized = num(ctx.liquidatedCollateralAmount);
      v.debt_symbol = aaveV4DisplaySymbol(ctx.reserveSymbol);
      v.coll_symbol = aaveV4DisplaySymbol(ctx.collateralSymbol);
      if (cleared != null) v.cleared = cleared;
      if (seized != null) v.seized = seized;
      const legs = { cleared: "cleared", seized: "seized" } as const;
      if (cleared != null && seized != null && ctx.collateralSymbol) sp.say("liq.what", legs);
      else if (cleared != null) sp.say("liq.what_cleared", legs);
      else if (seized != null && ctx.collateralSymbol) sp.say("liq.what_seized", legs);
      if (ctx.liquidator) {
        v.liquidator = ctx.liquidator;
        sp.say("liq.by");
      }
      // The legs valued at the two prices the row carries.
      // Only an on-chain stored price values a leg (ui-jobs 743).
      const onChainUsd = (p: { usd: number; source: string } | undefined) =>
        p && p.source !== "defillama" && p.source !== "stablecoin" ? p.usd : undefined;
      const cp = onChainUsd(ctx.collateralPrice);
      const dp = onChainUsd(ctx.debtPrice);
      if (cp && dp && cleared != null && seized != null && cleared > 0 && seized > 0) {
        v.seized_usd = seized * cp;
        v.cleared_usd = cleared * dp;
        sp.say("liq.value");
        const bonus = (seized * cp) / (cleared * dp) - 1;
        if (Number.isFinite(bonus) && bonus > 0) {
          v.bonus = bonus;
          sp.say("liq.bonus");
        }
      }
      if (stillOwed) {
        v.symbol = v.debt_symbol;
        sayStillOwed(stillOwed);
      } else if (debtCleared) {
        if (otherDebts.length > 0) {
          v.other_debt = joinWords(otherDebts);
          sp.say("liq.cleared_one");
        } else if (ctx.allDebts) sp.say("liq.cleared_only");
      } else if (debtAfter != null && debtAfter > EPS) sp.say("liq.again");
      break;
    }
    case "aave4.swap": {
      // One event for both legs (lib/aave-v4/swaps.ts): the given leg is this
      // row, the received leg rides in `swap.received`, and the balances lists
      // are the position's after the transaction.
      const s = ctx.swap!;
      const rec = s.received.context?.data as AaveV4Context;
      v.given = num(ctx.amount) ?? 0;
      v.g_symbol = aaveV4DisplaySymbol(ctx.reserveSymbol);
      v.received = num(rec?.amount) ?? 0;
      v.r_symbol = aaveV4DisplaySymbol(rec?.reserveSymbol);
      const legs = { given: "amount" } as const;
      const sold = num(s.sell.amount);
      const bought = num(s.buy.amount);
      // A supply larger than what the order bought: the owner's wallet sent the
      // rest into the order's contract, which supplied it with the purchase.
      const received = v.received;
      const topup =
        (variant === "collateral_swap" || variant === "leverage") &&
        bought != null &&
        received - bought > received * 1e-6
          ? received - bought
          : null;
      if (variant === "debt_swap") sp.say("swap.debt", legs);
      else if (variant === "repay_with_collateral") sp.say("swap.repay", legs);
      else if (variant === "leverage") sp.say(topup != null ? "swap.leverage_topped" : "swap.leverage", legs);
      else sp.say(topup != null ? "swap.collateral_topped" : "swap.collateral", legs);
      // The Trade: what it sold and bought, at the price that implies.
      if (sold != null && bought != null && sold > 0 && bought > 0 && s.sell.symbol && s.buy.symbol) {
        v.sold_symbol = aaveV4DisplaySymbol(s.sell.symbol);
        v.bought_symbol = aaveV4DisplaySymbol(s.buy.symbol);
        if (topup != null) {
          v.bought = bought;
          v.topup = topup;
          sp.say("swap.route_topped");
        } else {
          const up = bought / sold >= 1;
          v.price = up ? bought / sold : sold / bought;
          v.price_quote = up ? v.bought_symbol : v.sold_symbol;
          v.price_base = up ? v.sold_symbol : v.bought_symbol;
          sp.say("swap.route");
        }
        // The withdrawn or borrowed leg (the received one on a debt swap) is
        // more than the order sold; neither the refund nor a flash-loan fee is
        // a spoke event. Only figures that are read are stated: on a buy order
        // whose settlement Rails has read, the refund is the order's surplus,
        // the unused part of the limit it signed (lib/cow/surplus.ts), said
        // once, with its receipt; a flash-loan fee only where the receipt's
        // FlashLoan log carried a premium. Otherwise the gap alone, above 0.1%.
        const taken = variant === "debt_swap" ? num(rec?.amount) : num(ctx.amount);
        const stated = aaveV4StatedRefund(ctx, self && { blockNumber: self.blockNumber, txHash: self.txHash });
        if (stated) {
          const { gapRaw, decimals: dec, cow } = stated;
          const loan = cow.view.flashLoan;
          const premium = loan && BigInt(loan.premium) > BigInt(0) ? loan : null;
          v.left = num(shiftRaw(gapRaw.toString(), dec)) ?? 0;
          v.left_symbol = v.sold_symbol;
          v.returned = num(shiftRaw(cow.view.surplus, dec)) ?? 0;
          if (premium) {
            v.flash_fee = num(shiftRaw(premium.premium, dec)) ?? 0;
            v.lender = flashLenderName(premium.lender);
            sp.say("swap.gap_split", { returned: "returned", flash_fee: "flash_fee" });
          } else sp.say("swap.gap_refund", { returned: "returned" });
        } else if (taken != null && taken - sold > taken * 0.001) {
          v.left = taken - sold;
          v.left_symbol = v.sold_symbol;
          sp.say("swap.gap");
        }
      }
      if (variant === "collateral_swap") {
        const supplies = tokensOf(ctx.allSupplies);
        if (supplies.length > 0) {
          v.supplies = joinWords(supplies);
          sp.say("swap.supplies");
        }
      } else if (ctx.allDebts != null) {
        const debts = tokensOf(ctx.allDebts);
        if (debts.length > 0) {
          v.other_debt = joinWords(debts);
          sp.say("swap.owes");
        } else sp.say("hf.cleared");
      }
      hfLine();
      break;
    }
    case "aave4.toggle": {
      sp.say(variant === "enabled" ? "toggle.on" : "toggle.off");
      whoLine(false);
      sp.say(variant === "enabled" ? "toggle.backs" : "toggle.freed");
      break;
    }
    default: {
      v.event_type = ctx.eventType;
      sp.say("fallback.what");
    }
  }

  // ── The run's sentences ──
  const said = PROSE.finish(run, variant);
  const key = ctx.swap ? SWAP_L5[ctx.swap.kind] : t.L5;
  return { ...said, L5: { key, content: aaveV4Modal(key) } };
}

/** L4 as the explanation prints it: one flat run, or one run per group. */
export const aaveV4ExplanationRuns = PROSE.explanationRuns;
