// Third-party-action predicate for the chain-state timelines (Aave family,
// Morpho, Compound V3 — each maps its own party param onto `poolCaller`).
// ----------------------------------------------------------------------------
// An event is third-party-acted exactly when the position owner is NEITHER the
// transaction sender NOR the contract's msg.sender (the event's own party
// param — Aave's Pool caller, Morpho's `caller`, Comet's `from` funder). Each
// fact alone over-marks: routed flows (ETH gateways, adapters, bundlers) have
// a router as contract caller but the owner as signer; contract-owned
// positions (Safes) have a signer EOA but the owner contract as caller. Only
// genuine external actions — someone else supplying to, repaying for, or
// drawing delegated credit from the position — fail both (~0.5–1.5% of
// events, measured on the index).

import type { ChainId } from "@/lib/shared/chains";

/** One bundler contract of a family: its name and the row actions on which it
 *  binds the position to the account that started the bundle ("all" where it
 *  binds every action). On the other actions it can name any position. */
export interface BundlerAdapter {
  name: string;
  actions: ReadonlySet<string> | "all";
}

/** A family's adapter rule, lowercase address → contract. A call through one
 *  on an action it binds is the owner's (rails-server's rail maps clear the
 *  same callers). */
export type AdapterRule = Readonly<Record<string, BundlerAdapter>>;

/** Does the rule read this caller, on a row of this action, as the owner? */
export function viaAdapter(
  caller: string | null | undefined,
  rule: AdapterRule | undefined,
  action?: string | null,
): boolean {
  const adapter = caller && rule ? rule[caller.toLowerCase()] : undefined;
  if (!adapter) return false;
  return adapter.actions === "all" || (!!action && adapter.actions.has(action));
}

/** The caller as the actor test reads it: a call the rule covers counts as
 *  the owner's. */
export function ownerRoutedCaller(
  caller: string | null | undefined,
  owner: string,
  rule: AdapterRule | undefined,
  action?: string | null,
): string | undefined {
  if (!caller) return undefined;
  return viaAdapter(caller, rule, action) ? owner.toLowerCase() : caller;
}

/** The facts `externalActor` judges: the sender, the event's party param and,
 *  for an adapter rule scoped to some actions, the row's action. */
export interface ActorFacts {
  txFrom?: string;
  poolCaller?: string;
  action?: string;
}

/** The display address for a third-party-acted event — the transaction sender
 *  (the party who signed) — or null when the owner acted (or the facts are
 *  absent, e.g. recipient-only rows, liquidations, or a pre-fact payload).
 *  `rule` is the family's adapter rule, whose callers read as the owner. */
export function externalActor(ctx: ActorFacts, wallet: string, rule?: AdapterRule): string | null {
  const poolCaller = ownerRoutedCaller(ctx.poolCaller, wallet, rule, ctx.action);
  if (!ctx.txFrom || !poolCaller) return null;
  const w = wallet.toLowerCase();
  if (ctx.txFrom === w || poolCaller === w) return null;
  return ctx.txFrom;
}

/** `externalActor`'s verdict as a flag, for the Lifetime flows model
 *  (`FlowEvent.byOther`): false where the row names no owner. */
export function actedByOther(ctx: ActorFacts, wallet: string | undefined | null, rule?: AdapterRule): boolean {
  return !!wallet && externalActor(ctx, wallet, rule) != null;
}

/** The facts the transaction-sender test reads. */
export interface SentFacts {
  txFrom?: string | null;
  /** The event's party param, where its log names one. */
  caller?: string | null;
  owner?: string | null;
  /** The owner is an account a key controls (no code, or an EIP-7702
   *  delegation). A Safe or other contract owner never sends a transaction,
   *  so without a caller the sender cannot judge it. */
  ownerIsAccount?: boolean;
  /** The chain the owner's code is read on; Ethereum where unset. */
  chainId?: ChainId;
}

/** The transaction-sender test the event card's spine runs (rails-ops
 *  ui-jobs 304): another account sent the transaction, and the event's
 *  caller, where its log names one, is not the owner either. With a caller
 *  it is `externalActor`'s verdict; without one the sender decides, and only
 *  where the owner is a key-controlled account. Absent facts judge nothing. */
export function sentByOther(f: SentFacts | undefined): boolean {
  if (!f?.txFrom || !f.owner) return false;
  const owner = f.owner.toLowerCase();
  if (f.txFrom.toLowerCase() === owner) return false;
  if (f.caller) return f.caller.toLowerCase() !== owner;
  return f.ownerIsAccount === true;
}

/** Who has been acting on a position, across its whole history. */
export interface ExternalActorSummary {
  /** Rows considered — the position's loaded event history. */
  total: number;
  /** How many of them a third party executed. */
  external: number;
  /** The distinct third parties, most-active first. Plural by default: a
   *  professionally run position routinely splits work between a treasury
   *  account and one or more operating bots, so nothing downstream may assume
   *  a single operator. */
  actors: { address: string; count: number }[];
}

/** Reduce a position's events to who executed them. Each row carries its OWN
 *  owner (`wallet`), the same value the event card judges against — a timeline
 *  can include rows where the queried wallet acted on someone else's position. */
export function summariseExternalActors(
  rows: (ActorFacts & { wallet: string })[],
  rule?: AdapterRule,
): ExternalActorSummary {
  const counts = new Map<string, number>();
  let external = 0;
  for (const row of rows) {
    const actor = externalActor(row, row.wallet, rule);
    if (!actor) continue;
    external++;
    counts.set(actor, (counts.get(actor) ?? 0) + 1);
  }
  return {
    total: rows.length,
    external,
    actors: [...counts]
      .map(([address, count]) => ({ address, count }))
      .sort((a, b) => b.count - a.count || a.address.localeCompare(b.address)),
  };
}

/**
 * Add an opening balance's actor split to a summary reduced from the rows on
 * the page.
 *
 * The two halves count different events and never the same one — the opening
 * balance covers `block_number < cutoffBlock` and every row reduced above is at
 * or after it — so the externals add and the per-actor counts add. `total` is
 * the position's whole event count, which is what every sentence built on this
 * summary means by "of those".
 *
 * `prior` null means the opening balance omitted the actor split (the protocol's
 * rows carry no actor to judge). Then this returns the summary UNCHANGED rather
 * than treating the omission as a zero: an actor who acted only below the line
 * would otherwise vanish, and the page would state a verdict over the window
 * while naming the position's total.
 */
export function withOpeningActors(
  summary: ExternalActorSummary,
  prior: { external: number; actors: { address: string; count: number }[] } | null | undefined,
  openingTotal: number,
): ExternalActorSummary {
  if (!prior) return summary;
  const counts = new Map<string, number>();
  for (const a of prior.actors) counts.set(a.address, (counts.get(a.address) ?? 0) + a.count);
  for (const a of summary.actors) counts.set(a.address, (counts.get(a.address) ?? 0) + a.count);
  return {
    total: summary.total + openingTotal,
    external: summary.external + prior.external,
    actors: [...counts]
      .map(([address, count]) => ({ address, count }))
      .sort((a, b) => b.count - a.count || a.address.localeCompare(b.address)),
  };
}

/** Open the operator bullet, chaining onto the preceding count bullet with
 *  "Of those" ONLY when that count is the same quantity this sentence divides.
 *
 *  ⚠️ `ext.total` counts EVENTS — the rows actually reduced on the page. Most
 *  position cards lead with a TRANSACTION count, and one transaction routinely
 *  emits several events: on the aave-v3 fixture (0x5723…fea9) the card says
 *  2,762 while the reduced history holds 3,485. "Of those" across that seam
 *  states a proportion of one quantity over another — events divided by
 *  transactions. That shipped on maple and dolomite, and on aave-v3 until
 *  `f5fd243`.
 *
 *  ⚠️⚠️ `precedingEventCount` must be a count of EVENTS, or null. Passing a
 *  transaction count is a category error this function CANNOT detect, and the
 *  equality below will not save you: on the aave-v4 fixture the card reads 45
 *  transactions against 45 reduced events, and on moonwell 31 against 31. Both
 *  chained on a coincidence, and neither number means what the sentence then
 *  says it means — aave-v4's txCount counts DISTINCT NON-LIQUIDATION
 *  transactions, so the two are not even in bijection. Only four explorers
 *  (morpho, makerdao, fluid, fx) lead with an event count; the other eight pass
 *  null and always self-anchor.
 *
 *  What the equality DOES guard is the second trap: an event count is usually a
 *  LIFETIME figure off the wire, while `ext.total` counts what this page
 *  actually loaded. Those diverge the moment a timeline paginates or a sweep
 *  runs behind. So the chain survives per render only as long as it is true,
 *  rather than resting on a claim made once in a comment.
 *
 *  `where` is the protocol's own noun for what it counts events on — "recorded
 *  on this position", "on this account’s timeline", "recorded on this spoke" —
 *  so the shared decision does not flatten a vault into a position. */
export function operatorLead(
  ext: ExternalActorSummary,
  precedingEventCount: number | null | undefined,
  where: string,
): string {
  return precedingEventCount === ext.total
    ? "Of those, "
    : `Of the ${ext.total.toLocaleString("en-US")} events ${where}, `;
}
