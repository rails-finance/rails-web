"use client";

// Shared renderer for the "chain-state tier" timeline (Morpho + MakerDAO): the
// pared-down explorers that show only the chain's own values. The row grammar —
// plain-text label, neutral signed deltas with token glyphs, the shared
// EventTime, and the stat type the cells are built from — lives here, once, so the two
// protocols can't drift apart. Each protocol supplies a small spec via its own
// adapter (where the provenance + field mapping live); this file owns the look.
//
// The head row (`ChainTruthRow`) is the shared T1 every family's card draws,
// Liquity V2's included (ui-jobs 309): its chips (redistribution, surplus,
// zombie, "n of m", the batch manager) are spec fields, and its look is the
// template. Four opt-in layers extend the tier, each stating its claim in the
// type so the tier stays minimal BY DESIGN rather than by accident:
//   1. a stat may carry `usd` — the after-balance valued at the EVENT's block by
//      the protocol's own captured oracle price (never today's price), where the
//      index provides it (Aave V3 + Spark, server mig 092);
//   2. a `party` may carry a `name` (+ party-pink `tone`) — a resolved
//      counterparty name over its truncated address, degrading to the address
//      before a name registry exists (the fork batch-manager delegate);
//   3. a row may carry a `ratePill` — a rate the position holder (or a delegate
//      acting for them) CHOSE, never a utilization rate; it echoes the detail
//      grid's rate receipt (the two Liquity forks' owner-set interest);
//   4. a row may carry `status: "open"` — the green status pill Liquity V2 uses
//      for an opening event. A status affordance
//      on the LABEL WORD, never on a number (pure-truth-status-pill-color.md);
//      it pairs with per-axis delta labels (each axis' own verb) so the CDP
//      openers read the same as V2 — `Open  Deposit 6 ◊  Borrow 10K ♭`.

import { ProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { BarSubjectTile } from "@/components/shared/bar-subject-mark";
import { barSubjectOf } from "@/lib/shared/known-infrastructure";
import { useChainId } from "@/lib/shared/chain-context";
import { RevealTip } from "@/components/shared/reveal-tip";
import { createContext, Fragment, useContext, type ReactNode } from "react";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { PreviousEventOf } from "@/lib/shared/event-order";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { Prov } from "@/components/shared/provenance";
import { RatePillShell, DelegateRatePillShell } from "@/components/shared/rate-pill";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { EventTime } from "@/components/shared/event-time";
import { EventNumberPill, useEventHeadChevron } from "@/components/shared/event-number-pill";
import { ExternalActorChip } from "@/components/shared/external-actor-chip";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { AlertTriangle } from "lucide-react";
import { formatDate } from "@/lib/date";
import { formatTimestamp, shortDate, shortDateYear } from "@/lib/shared/format-event";
import { usdShown } from "@/lib/shared/usd-display";
import { fmtHeaderMagnitude, useHeaderValueHideClass } from "@/lib/shared/header-values";
import {
  decimalSub,
  exactNumber,
  formatExact,
  formatExactDecimal,
  formatExactFromString,
  formatNumber,
  formatUsdValue,
  numberText,
} from "@/lib/utils/format";
import { ExactTip } from "@/components/shared/amount-text";
import { HeadingTip, TipLabel } from "@/components/shared/tip-label";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import { useUnreadTokenOf } from "@/components/shared/unread-tokens-context";
import {
  usePublishSpineLegs,
  WARNING_TONE_TEXT,
  type SpinePill,
  type SpineWarningLeg,
} from "@/components/shared/spine-column";
import { usdAt } from "@/components/shared/event-ledger";
import { EventLedgerContext, ledgerFigure } from "@/components/shared/event-ledger-context";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { formatCompact } from "@/lib/shared/format-compact";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { TONE } from "@/lib/shared/ui-grammar";
import { printCount } from "@/lib/shared/plural";

/** Compact a full grouped number string ("10,967,283.723" → "10.97M") for the
 *  snapshot grid; the full string rides the tooltip + provenance trace. Passes
 *  non-numeric placeholders ("—") and sub-1000 values through unchanged. */
export function compactAmount(full: string): string {
  const n = Number(full.replace(/,/g, ""));
  return Number.isFinite(n) && full.trim() !== "" ? formatCompact(n) : full;
}

/** A stat's before, change or interest figure as shown. Below 0.01 it is
 *  rewritten from the exact string with formatNumber (three significant
 *  digits, "<0.000001" below that), so no family's own compact form can reach
 *  the face in exponent notation. A change keeps its sign, with a space before
 *  a "<" ("+ <0.000001"); a before carries none. The exact figure stays in the
 *  tooltip and the receipt. */
export function transitionFigure(shown: string, exact: string, signed = true): string {
  const m = /^([+\u2212-]?)(.*)$/.exec(exact.trim());
  if (!m) return shown;
  const n = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) >= 0.01) return shown;
  // A balance carries no sign: a before below zero is a rounding residue of
  // the after − change inverse, and reads as the dust it is.
  const sign = !signed ? "" : m[1] === "-" ? "\u2212" : m[1];
  const body = formatNumber(Math.abs(n));
  return sign && body.startsWith("<") ? `${sign} ${body}` : `${sign}${body}`;
}

/** USD chip formatter — the Liquity V2 / Aave V4 detail-chip style: `$0.00` for
 *  zero, `< $0.01` sub-cent, `$0.XX` sub-dollar, integer dollars otherwise. */
function fmtUsdChip(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "$0.00";
  if (value < 0) return `−${fmtUsdChip(-value)}`;
  if (value < 0.01) return "< $0.01";
  if (value < 1) return `$${value.toFixed(2)}`;
  return "$" + numberText(value, { maximumFractionDigits: 0 });
}

/** One signed amount the event moved — neutral value + token glyph, wrapped in
 *  its provenance. `suffix` is a tiny trailing tag (e.g. Maker's "art"). The raw
 *  signed `value` is formatted compact ("1.2M") at render (fmtHeaderMagnitude);
 *  the exact figure rides the provenance trace. */
export interface ChainTruthDelta {
  value: number;
  symbol: string;
  /** The moved token's own address, where the builder could name it (see
   *  soleFlowAddress). Optional, and absent on most protocols by design: a
   *  curated roster's symbols are all in the house table, so the chip resolves
   *  them without help. It matters where the roster cannot — Morpho Blue lists
   *  616 distinct tokens on L1 and the table knows 88 symbols in total. */
  address?: string;
  prov: Provenance;
  suffix?: string;
  /** Optional leading label (e.g. "Cleared" / "Reduced" on a redemption). When
   *  set, the value renders as a bare magnitude — the label carries the
   *  direction, so no +/− sign is shown. Mirrors the Liquity V2 redemption /
   *  liquidation header grammar. */
  label?: string;
  /** Tint for the label. "caution" = the orange of a change the owner did
   *  not make, a redemption among them (color-grammar.md §5); default is the
   *  neutral rb-500. */
  tone?: "caution";
  /** This label is a per-axis ACTION VERB (an open/adjust's Deposit/Borrow/…),
   *  so it follows Liquity V2's combined-header grammar: the verb word + token
   *  glyph stay visible at ≥sm and only the NUMERIC value hands off to the spine
   *  (the value's `<Prov>` carries the hide-class, like V2's wrapColl). Without
   *  this flag a labeled delta keeps the redemption/liquidation grammar — the
   *  whole lozenge (label + value) rides the hide-class together, so a passive
   *  event's label stays put and a non-passive one hides entirely. */
  axisVerb?: boolean;
  /** This delta has NO spine counterpart, by design — the card deliberately
   *  does not draw a token row for it (makerdao's fork carries its debt with
   *  the collateral, so the fork row shows only the collateral chip).
   *
   *  The ≥sm hand-off assumes every registered delta is redrawn on the spine;
   *  a delta that isn't would hide itself into nothing and the figure would
   *  simply vanish at desktop width. Set this and the value stays put, which is
   *  what the omitting card intended by "the header carries this one". Do NOT
   *  set it to paper over a missing row that ought to exist — draw the row. */
  noSpineCounterpart?: boolean;
  /** The debt side of a redemption's or a liquidation's legs, where its
   *  label does not say so: the spine draws the debt above the collateral,
   *  whatever order the head states (ui-jobs 250 point 8). */
  debtSide?: boolean;
  /** A figure that is not the position's own (a whole tick's or pool's
   *  total): label and value drawn in the muted tone, so the position's own
   *  change beside it reads first. */
  muted?: boolean;
  /** The accessible name states the figure in the site's number format
   *  (formatNumber) rather than the exact decimal: for dust, where the exact
   *  decimal is eighteen digits no one reads aloud. */
  readableLabel?: boolean;
  /** The magnitude as shown, where the family states amounts at its own
   *  precision (Polaris: every figure in full, to three decimals). Unsigned:
   *  the sign rule above still applies. Default: the compact header form. */
  display?: string;
  /** The exact figure the tip states and the receipt registers, where the
   *  family's builder names it (Liquity V2's change receipts, which the spine
   *  echoes). Default: `chainTruthDeltaValue`. */
  exact?: string;
  /** The amount as the decimal string it was read as, signed or not, where
   *  the builder has it: the exact figure carries all its digits, as a
   *  transition's change does, where `value` holds 15 digits. */
  raw?: string;
  /** A labelled figure that keeps its sign ("Debt +1.4K" on a batch
   *  manager's rate change). */
  signed?: boolean;
}

/** "−0.00534 wstETH": a figure's accessible name in the site's number format. */
function readableName(value: number, symbol: string, signed: boolean): string {
  const sign = signed ? (value < 0 ? "−" : "+") : "";
  return `${sign}${formatNumber(Math.abs(value))}${symbol ? ` ${symbol}` : ""}`;
}

/** readableName over an exact string ("−0.000000000000002477" → "−<0.000001"). */
function readableExact(exact: string, symbol: string): string | undefined {
  const m = /^([+\u2212-]?)(.*)$/.exec(exact.trim());
  const n = m ? Number(m[2].replace(/,/g, "")) : NaN;
  if (!m || !Number.isFinite(n)) return undefined;
  return `${m[1] === "-" ? "−" : m[1]}${formatNumber(n)}${symbol ? ` ${symbol}` : ""}`;
}

/** An event's place among the position's events in one block. */
export interface ChainTruthSameBlock {
  index: number;
  count: number;
  title?: string;
  lead?: boolean;
  sameTransaction?: boolean;
}

export interface ChainTruthRowSpec {
  /** Action label, e.g. "Add Collateral" / "Open Vault". */
  label: string;
  /** The plain label's read-more: a dotted underline that opens it on a
   *  press (HeadingTip). A label in a pill or a warning tone takes none. */
  labelTip?: string;
  /** Critical events (liquidation / grab): the label reads in red-500, and
   *  the deltas are the spine's legs (see `labelOnSpine`). */
  critical?: boolean;
  /** Adverse-but-not-terminal events (redemption): the label reads in the
   *  caution orange. Like `critical`, the deltas hand off to the card's
   *  warning spine as its legs (`usePublishSpineLegs`), so with Timeline
   *  values on at ≥sm the head reads the word alone. */
  labelOnSpine?: boolean;
  /** Third-party action: someone other than the position owner executed this
   *  event (the spine shows the pink external-party glyph). The chip renders
   *  "by 0x12…34" in the party pink beside the deltas, with the receipt
   *  tracing both facts (tx sender + Pool caller vs owner). Like `critical`,
   *  it keeps the moved amounts in the header — the glyph spine carries no
   *  flanking numbers. */
  externalActor?: { address: string; prov: Provenance; tip?: ReactNode; prefix?: string };
  /** Neutral party chip — "<prefix> 0x12…34" beside the deltas (e.g. Maker's
   *  give: "to <new owner>"). Unlike `externalActor` it carries no
   *  external-party signal: neutral tint, no spine hand-off — a named
   *  counterparty of the event itself, not a verdict about who acted.
   *  `name` renders over the truncated address when a registry resolves one
   *  (degrading to the address before it does); `tone: "party"` tints the chip
   *  party-pink for a delegate the owner handed control to (the fork batch
   *  manager). */
  /** A second neutral chip before `party`, same shape: the earlier side of a
   *  handover ("from 0x… to 0x…", MakerDAO's give). */
  fromParty?: NonNullable<ChainTruthRowSpec["party"]>;
  party?: {
    prefix: string;
    address: string;
    prov: Provenance;
    name?: string;
    /** The named contract's protocol mark (an image src), drawn before the
     *  name. Only alongside a registry `name`. */
    icon?: string;
    /** The protocol's mono glyph (a key in protocol-glyphs.tsx), drawn in
     *  place of `icon`. Only alongside a registry `name`. */
    glyph?: string;
    tone?: "party";
    /** Resolve the address's ENS reverse record and render the name over the
     *  truncated hex where one exists (the same batched lookup the pink "by"
     *  chip makes). Opt-in: a row whose charter refuses names leaves it off. A
     *  registry `name` still wins over ENS. */
    ens?: boolean;
  };
  /** A CUSTODY move — the receipt token was transferred to or from another
   *  account, so nothing entered or left the protocol. The header then reads
   *  `400 ◎ to 0x546b…7240`: no action label (the spine's paper plane and the
   *  party chip's to/from are the verb), each delta as a bare magnitude (the
   *  chip carries the direction), and the amounts kept at every width — the
   *  spine draws no flank on a custody row, so there is nothing to hand off
   *  to (see SpineTokenRow.direction). */
  custody?: boolean;
  /** A custody row that keeps its action label before the amounts (Maple's
   *  and Sky Savings' transfers); the amounts stay bare. Unset: no label, as
   *  above. */
  custodyLabel?: boolean;
  /** A rate the position holder (or a delegate acting for them) CHOSE — never a
   *  utilization rate. Renders as the same lozenge Liquity V2 uses (individual
   *  rb-500, or party-pink `tone: "delegate"` with the person glyph), and echoes
   *  the detail grid's rate receipt so pill and grid pulse as one identity.
   *  Subject to the `hideClass` value hand-off only with `onSpine`. */
  ratePill?: {
    pct: number;
    tone?: "delegate";
    prov?: Provenance;
    /** The receipt key the pill echoes, where the detail grid registers the
     *  rate under its exact figure (Liquity V2). Default: the 2-dp figure. */
    echoValue?: string;
    /** Drawn after the label, before the amounts, with `manager` after it:
     *  a delegate's row, whose point is the rate. */
    lead?: boolean;
    /** The rate before, where the row's point is the move (a batch manager's
     *  change): drawn `3.20% → 3.60%` inside the one lozenge, as the Liquity V2
     *  delegate run's header draws it. Only the after-rate echoes the receipt. */
    fromPct?: number;
    /** The spine's flank carries the rate (Liquity V2's delegate rows): the
     *  pill takes the value hand-off the moved amounts take. */
    onSpine?: boolean;
  };
  /** Opening event: render the `label` as Liquity V2's green "Open" status pill
   *  instead of the plain text label. A status affordance on the label word, the
   *  same carve-out as the position-listing OPEN pill (pure-truth-status-pill-color.md)
   *  — never opinionated color on a number. The adapter pairs it with per-axis
   *  delta labels (each axis' own deposit/borrow-family verb), so the opener reads
   *  `Open  Deposit 6 ◊  Borrow 10K ♭`. `"close"` draws Liquity V2's neutral
   *  "Close" pill the same way. Ignored when `labelOnSpine`/`critical` own the
   *  label. */
  status?: "open" | "close" | "party" | "marker";
  /** The plain label in the delegate's party pink (a batch manager's rate
   *  change on Liquity V2). */
  labelTone?: "delegate";
  /** Present-tense clauses after the label, each after a middle dot, for a
   *  state the spine cannot show ("Opened trove · Rate to Summerstone";
   *  rails-ops TO-DO-ui-jobs 367). With no label, the first clause leads. */
  clauses?: ReactNode[];
  /** A trailing ratio chip ("134% CR") — the position's collateral ratio at
   *  this event, for an explorer whose rows carry the figures and an at-block
   *  price to state one (Polaris). Rendered once, just before the `evt-meta`
   *  span, as the same small chip Liquity V2's header draws; `belowMin` tints
   *  it red, the one colour a ratio may carry (below the market's minimum).
   *  Optional and drawn only when set, so no other explorer's row changes.
   *  The adapter gates it on the display flag and echoes the detail metric's
   *  receipt, so chip and metric pulse as one identity. */
  ratioChip?: { text: string; value: string; belowMin?: boolean; prov: Provenance; title?: string };
  /** Signed amounts moved (0–2 in practice). A combined adjust omits the row
   *  `label` (empty string) and lets each delta's own `label` carry its per-axis
   *  verb — V2's grammar — so the header never shows a merged "Deposit & Borrow"
   *  verb ahead of the split. */
  deltas: ChainTruthDelta[];
  /** A short muted note after the deltas ("both rebalances in this block"). */
  note?: ReactNode;
  /** The batch manager's name, in party pink after the rate pill. */
  manager?: string;
  /** A liquidated neighbour's debt and collateral this event took on, in the
   *  caution tone after the amounts: "from liquidation 1.2K ♭ and 0.4 ◊". No
   *  token moved for it, so the figures stay at every width. */
  redistribution?: {
    label: string;
    and: string;
    deltas: ChainTruthDelta[];
    /** The label alone, its figures on the spine's flank or in the sheet
     *  (the Liquity V2 forks; decision 0045). */
    wordsOnly?: boolean;
  };
  /** A liquidation's collateral surplus, claimable by the owner; muted, with
   *  the date, once claimed. */
  surplus?: { amount: number; symbol: string; word: string; claimed?: { timestamp?: number | null }; unread?: boolean };
  /** The zombie flag before the time: a redemption that left the debt under
   *  the minimum. */
  zombie?: { word: string; title: string };
  /** "2 of 3": the event's place among the position's events in one block.
   *  `title` replaces the chip's tip; `lead` draws it first, before the label
   *  (Aave V4's operations in one transaction). `sameTransaction`: every one
   *  of them is in one transaction, and the tip says so (S104). `undefined`
   *  on an event alone in its block; `{ off }` where the family does not
   *  place its events within a block yet, `{ none }` where the surface has
   *  none by design (row 3.80), each with why. */
  sameBlock: Feature<ChainTruthSameBlock | undefined>;
  /** A token the event names without moving any (a collateral toggle's
   *  reserve): its icon, then `text`, after the amounts. */
  asset?: { symbol: string; address?: string; text: string };
  /** A setting's move after the label, in the amounts' weight at every width
   *  ("40.0M → 50.0M USDC"): a configuration change's figure, which names no
   *  token the spine draws, so nothing hands off (`data-head-figure`). */
  figure?: { text: string; title?: string };
  /** A neutral tag in the time slot, before the time: where a configuration
   *  change was set ("Main spoke"; `data-head-tag`). */
  tag?: { text: string; title?: string; hook?: string };
}

/** The row's sizes: the timeline's head, or the event page's title. */
const ROW_SIZES = {
  txt: "text-sm",
  gap: "gap-1.5",
  amt: "font-bold text-foreground",
  icon: 16,
  pill: "px-2 py-0.5 text-xs",
};
const TITLE_SIZES = {
  txt: "text-2xl",
  gap: "gap-2.5",
  amt: "font-normal text-foreground",
  icon: 40,
  pill: "px-3 py-1 text-sm",
};

/** The event page's pill for a word, by its status or its tone. */
const PAGE_PILL: Record<string, string> = {
  open: `${TONE.positive.text} ${TONE.positive.soft}`,
  close: `${TONE.muted.text} ${TONE.muted.soft}`,
  party: `${TONE.party.text} ${TONE.party.soft}`,
  marker: `${TONE.marker.text} ${TONE.marker.soft}`,
  caution: `${TONE.caution.text} ${TONE.caution.soft}`,
};

/** The event page's time slot: the date, the time and the number. */
function PageMeta({ timestamp, counter }: { timestamp: number; counter: ReactNode }) {
  const time = formatTimestamp(timestamp);
  return (
    <span className="inline-flex items-center gap-2" data-event-page-meta="">
      <span className="text-xs">
        {shortDate(timestamp)} {shortDateYear(timestamp)}
      </span>
      <RevealTip tip={`${formatDate(timestamp)} ${time} UTC`} className="text-xs text-rb-500">
        {time}
      </RevealTip>
      {counter}
    </span>
  );
}

/** A before→after transition attached to a snapshot stat: the reconstructed
 *  before-balance and the signed change, so the card can render a DeltaToggle.
 *  Here the CHANGE is the chain-direct logged delta (kind:"chain") and the
 *  BEFORE is derived (after − change, kind:"derived") — the inverse of the
 *  richer tiers, where the before is a snapshot and the delta is derived. */
export interface ChainTruthTransition {
  /** Reconstructed before-value, COMPACT ("11M"). */
  before: string;
  /** Full-precision before-value for the tooltip + provenance trace. */
  beforeExact: string;
  beforeProv: Provenance;
  /** Signed change string, COMPACT ("+1.2K" / "−500"). */
  change: string;
  /** Full-precision signed change for the tooltip + provenance trace. */
  changeExact: string;
  changeProv: Provenance;
  /** `before` and `change` are already at the family's own precision and are
   *  shown as they are (no small-figure rewrite). */
  shownAsIs?: boolean;
}

/** One snapshot stat — the resulting on-chain state after the event. */
export interface ChainTruthStat {
  label: string;
  value: string;
  symbol: string;
  /** The token's own address, where the builder can name it — the same field,
   *  for the same reason, as ChainTruthDelta above. The icon chip resolves a
   *  mark from (chain, address); given a bare symbol it falls back to the
   *  house table, which cannot name a permissionless market's assets, and the
   *  stat draws an initial letter. Optional: a curated-roster explorer whose
   *  symbols the table already names needs nothing here. */
  address?: string;
  prov: Provenance;
  /** What the stat shows in place of the compacted `value`, where `value` is not
   *  a plain amount — a signed change shown while the balance it moved is still
   *  being read. `value` stays the receipt's exact figure. */
  display?: string;
  /** The accessible name states the value in the site's number format
   *  rather than the exact decimal (see ChainTruthDelta.readableLabel). */
  readableLabel?: boolean;
  /** The stat restates a head figure (a transfer's amount beside the amount in the header): its after echoes
   *  that figure's receipt, keyed with the stat's symbol, so the two read as one receipt. */
  echo?: boolean;
  /** Data attributes on the stat's line where a card draws it as a line under the grid (a verifier's hook:
   *  `data-cow-surplus`, `data-cow-fee`). */
  rowData?: Record<string, string>;
  /** Whether this event changed the value (the T2 change-colour rule: changed
   *  renders foreground, unchanged muted text — no opacity, no before→after).
   *  Defaults to true (foreground); set `false` for a side this event didn't
   *  touch. */
  changed?: boolean;
  /** When the event moved this axis, its before→after transition, rendered as a
   *  DeltaToggle. Omit for untouched axes — they stay a plain after-value. */
  transition?: ChainTruthTransition;
  /** The after-balance valued at the event-block oracle price, when the index
   *  carries one for this reserve (per-event historic prices — Aave V3 + Spark,
   *  server mig 092). Renders as the small bordered USD chip beside the
   *  after-value (the Liquity V2 / Aave V4 detail treatment), gated by the
   *  USD-values display flag. Omit where no captured price exists — the stat
   *  stays token-only (partial fill is a safe state). */
  usd?: { value: number; prov: Provenance };
  /** On a ledger cell, the before-balance's USD at the same price: the
   *  closed cell states its dollars before → after. */
  usdBefore?: { value: number; prov: Provenance };
  /** Interest the balance accrued between the previous row on this asset and
   *  this one: the balance just before this event less the balance just after
   *  the previous row, both chain figures. Drawn under the value as "Interest
   *  since previous event: 12.40 DAI". `value` is the exact figure the receipt
   *  keys on. Omit where it is zero or unknown. */
  interestSincePrevious?: {
    value: string;
    prov: Provenance;
    /** The line's words where the gap is not interest (f(x): others' bad
     *  debt). Default "Interest since previous event". */
    label?: string;
    /** A hover/tap tip on the label (opt-in). */
    labelTip?: string;
    /** The figure as shown, where the family states its amounts at its own
     *  precision. Default: formatNumber of `value`. */
    display?: string;
    /** Words after the unit (Sky: ", across 5 Savings Rate changes, 4.00% →
     *  3.60%"). Default: none. */
    after?: string;
  };
  /** The account side this cell states, where the card offers its ledger
   *  (components/shared/event-ledger.tsx): the cell carries the toggle that
   *  opens it. */
  ledger?: FlowSide;
  /** One line under the value, in the value's tone — the Liquity V2 grid's
   *  sub-line ("incl. +0.36 interest", "12.40 USDaf / year"). Its figures carry
   *  a <Prov> each. */
  sub?: ReactNode;
}

/** A decimal string signed by `sign` (negative gives `-`), its sign
 *  dropped: the `raw` a head and a transition's `change` take where the
 *  builder signs a magnitude it read. */
export function signedDecimal(sign: number, magnitude: string | null | undefined): string | undefined {
  if (magnitude == null) return undefined;
  const digits = magnitude.trim().replace(/^[-+]/, "");
  return digits === "" ? undefined : `${sign < 0 ? "-" : ""}${digits}`;
}

/** The exact value string a ChainTruthRow delta registers with its receipt:
 *  labeled deltas (per-axis open/adjust verbs) register a BARE magnitude — the
 *  label carries the direction; unlabeled ones keep the sign (U+2212 minus).
 *  The digits come from `raw`, the decimal string, where the caller has it
 *  (formatExactFromString, as reconstructTransition's change), else from the
 *  float. A second figure echoing that receipt builds its value through this
 *  helper, so the receipt key matches. */
export function chainTruthDeltaValue(value: number, labeled: boolean, raw?: string): string {
  const digits =
    raw != null
      ? formatExactFromString(raw.trim().replace(/^[-+]/, ""), Math.abs(value))
      : formatExact(Math.abs(value));
  return `${labeled ? "" : value < 0 ? "−" : "+"}${digits}`;
}

/** Stamp the reconstruction's ACTUAL operand values into a transition prov.
 *  This function's caller (reconstructTransition) is the compute site — it is
 *  the code that does `before = after − change` — so it owns the numbers: for
 *  each operand phrase the prov's formula names (a phrase ending in "after" /
 *  "before" / "change"), fill the matching input row's value. The vocabularies
 *  declare the rows (label, class, per-protocol note); the driver supplies the
 *  figures. A phrase with no declared row gains a generic one, so a receipt
 *  built here never carries a named-but-untraced operand. */
function fillFormulaOperands(p: Provenance, vals: { after: string; before: string; change: string }): Provenance {
  if (!p.formula) return p;
  const phrases = [
    ...new Set(
      p.formula
        .split(/[−+×÷=()]/)
        .map((s) => s.trim())
        .filter((s) => /[a-z]/i.test(s)),
    ),
  ];
  const inputs: ProvInput[] = (p.inputs ?? []).map((i) => ({ ...i }));
  let touched = false;
  for (const phrase of phrases) {
    const lp = phrase.toLowerCase();
    const value = /(^|\s)after$/.test(lp)
      ? vals.after
      : /(^|\s)before$/.test(lp)
        ? vals.before
        : /(^|\s)change$/.test(lp)
          ? vals.change
          : null;
    if (value == null) continue;
    const hit = inputs.find((i) => {
      const l = i.label.toLowerCase();
      return l.includes(lp) || lp.includes(l);
    });
    if (hit) {
      if (!hit.value) {
        hit.value = value;
        touched = true;
      }
    } else {
      inputs.push({ label: phrase, value, kind: "chain-derived", note: "operand of this reconstruction" });
      touched = true;
    }
  }
  return touched ? { ...p, inputs } : p;
}

/** The receipt for an opening row's "before": the position did not exist
 *  before this transaction, so it held nothing. */
function openingBeforeProv(derived: Provenance): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    summary: "Balance before the opening row. It is 0: the position is created in this transaction.",
    contract: derived.contract,
    via: "opening row",
    verify: { kind: "none", text: "a position holds nothing before it exists" },
  };
}

/** Build a before→after transition for a touched axis: before = after − change,
 *  the exact inverse of the logged delta. Returns undefined when there's no
 *  usable change (missing after, non-finite, or a zero move), so the card falls
 *  back to a plain after-value. The `changeProv` is the chain-direct logged
 *  delta; the `beforeProv` is the derived reconstruction (after − change). Both
 *  provs leave here with their formula operands VALUED (fillFormulaOperands) —
 *  this is where the arithmetic happens, so this is where the trace gets its
 *  numbers. */
export function reconstructTransition(args: {
  after: string | null | undefined;
  change: string | null | undefined;
  changeProv: Provenance;
  beforeProv: Provenance;
  /** This row opens the position, so "before" is 0. The after − change
   *  inverse would otherwise carry the protocol's rounding on the opening
   *  amount into "before" (Fluid #7003 read 0.000744 USDT there). */
  opening?: boolean;
  /** The balance before as the row states it, drawn unless `beforeProv` works
   *  it as after − change, which can stand a unit of the token's rounding off. */
  before?: string | null;
}): ChainTruthTransition | undefined {
  const { after, change, changeProv, beforeProv, opening = false, before } = args;
  if (after == null || change == null) return undefined;
  const changeN = Number(change);
  const afterN = Number(after);
  if (!Number.isFinite(changeN) || !Number.isFinite(afterN) || changeN === 0) return undefined;
  // The before figure from the two decimal strings exactly, where both are
  // plain decimals: a float subtraction leaves noise in the last places
  // ("-5,205.714980000001") that the exact reveal would print.
  const stated = beforeProv.formula === "after − change" ? null : before;
  const beforeStr = opening ? "0" : (stated ?? decimalSub(after, change));
  const beforeN = beforeStr != null ? Number(beforeStr) : afterN - changeN;
  const beforeExact = beforeStr != null ? formatExactDecimal(beforeStr) : formatExact(beforeN);
  const sign = changeN >= 0 ? "+" : "−";
  // Each exact figure comes from its decimal string, where it is a plain
  // decimal: a float prints digits an 18-decimal token never had.
  const afterExact = formatExactFromString(after, afterN);
  const changeAbsExact = formatExactFromString(change.replace(/^[-+]/, ""), Math.abs(changeN));
  const vals = {
    after: afterExact,
    before: beforeExact,
    change: `${sign}${changeAbsExact}`,
  };
  return {
    before: formatCompact(beforeN),
    beforeExact,
    beforeProv: opening ? openingBeforeProv(beforeProv) : fillFormulaOperands(beforeProv, vals),
    change: `${sign}${formatCompact(Math.abs(changeN))}`,
    changeExact: `${sign}${changeAbsExact}`,
    changeProv: fillFormulaOperands(changeProv, vals),
  };
}

/** The phone spine view's caption for a row: the word T1 states, or, where
 *  the row drops its verb for per-axis ones (a combined adjust), those verbs
 *  ("Deposit + Borrow"). Undefined where the row states no word (a custody
 *  move), so the card's kind stands. */
/** The timeline's events by block: how many the position has in each, and
 *  their one transaction hash, or null where they span several. Provided by
 *  ChainTruthTimeline over its unfiltered list; absent off a timeline. */
export type BlockTransactions = ReadonlyMap<number, { count: number; txHash: string | null }>;
export const BlockTransactionsContext = createContext<BlockTransactions | null>(null);

/** Index `events` by block for `BlockTransactionsContext`. */
export function blockTransactionsOf(events: readonly { blockNumber: number; txHash: string }[]): BlockTransactions {
  const out = new Map<number, { count: number; txHash: string | null }>();
  for (const e of events) {
    const cur = out.get(e.blockNumber);
    if (!cur) out.set(e.blockNumber, { count: 1, txHash: e.txHash });
    else out.set(e.blockNumber, { count: cur.count + 1, txHash: cur.txHash === e.txHash ? cur.txHash : null });
  }
  return out;
}

/** The timeline's `PreviousEventOf`; absent off a timeline. */
export const PreviousEventContext = createContext<PreviousEventOf | null>(null);

/** The nearest event before `id` that `match` keeps, null where it is not held. */
export const usePreviousEvent = (id: string, match: (e: BaseActivityEvent) => boolean): BaseActivityEvent | null =>
  useContext(PreviousEventContext)?.(id, match) ?? null;

/** Whether a block's `count` events are all in the transaction `txHash`: true
 *  only where the timeline holds every one of them and they share it. */
export function useSameTransaction(
  blockNumber: number | undefined,
  txHash: string | undefined,
  count: number,
): boolean {
  const byBlock = useContext(BlockTransactionsContext);
  if (!byBlock || blockNumber == null || !txHash) return false;
  const b = byBlock.get(blockNumber);
  return !!b && b.count === count && b.txHash === txHash;
}

export function chainTruthCaption(spec: ChainTruthRowSpec): string | undefined {
  if (spec.label) return spec.label;
  const verbs = spec.deltas.flatMap((d) => (d.label ? [d.label] : []));
  return verbs.length ? verbs.join(" + ") : undefined;
}

/** A pill drops "collateral" from Added and Withdrew, and LlamaLend's
 *  "Removed collateral" reads "Withdrew": the flank's asset and its strand
 *  carry it. Filters, headings and the panel keep the full
 *  label. */
const PILL_VERB: Record<string, string> = {
  "Added collateral": "Added",
  "Withdrew collateral": "Withdrew",
  "Removed collateral": "Withdrew",
};
const pillVerb = (part: string) => PILL_VERB[part] ?? part;

/** The pill's words in full: the label, or a combined adjust's per-axis
 *  verbs. The row's screen-reader word reads them unshortened. */
const pillWords = (spec: ChainTruthRowSpec) =>
  spec.label || spec.deltas.flatMap((d) => (d.label && d.axisVerb ? [d.label] : [])).join(" · ");

/** The row's word as the spine's pill node: the label, or a
 *  combined adjust's per-axis verbs, in the tone the head gives the word.
 *  Null where the row states no word (a custody move), which keeps its
 *  glyph node. */
export function chainTruthPill(spec: ChainTruthRowSpec): SpinePill | null {
  if (spec.custody && !spec.custodyLabel) return null;
  const full = pillWords(spec);
  if (!full) return null;
  const words = full.split(" · ").map(pillVerb).join(" · ");
  const adverse = !!spec.critical || !!spec.labelOnSpine;
  const tone: SpinePill["tone"] = spec.critical
    ? "critical"
    : spec.labelOnSpine
      ? "caution"
      : spec.status === "open"
        ? "open"
        : spec.status === "close"
          ? "close"
          : spec.status === "marker"
            ? "critical"
            : spec.status === "party" || spec.labelTone === "delegate"
              ? "delegate"
              : "owner";
  return { words, tone, adverse };
}

/** A leg on the debt side: flagged, or labelled so ("Cleared", "Debt …",
 *  "Repaid"). */
const isDebtLeg = (d: ChainTruthDelta) => !!d.debtSide || /^(cleared|debt|repaid|covered)/i.test(d.label ?? "");
/** The legs' order, drawn bottom to top: the collateral that left, then the
 *  debt. */
const legRank = (d: ChainTruthDelta) => (isDebtLeg(d) ? 1 : 0);

export function ChainTruthRow({
  spec,
  timestamp,
  eventNumber,
  eventNumberLast,
  variant = "row",
  labelOnNode,
}: {
  spec: ChainTruthRowSpec;
  /** The word stands on the spine as the pill node (`chainTruthPill`): the
   *  head keeps it for screen readers alone, and a combined adjust's verbs go
   *  with their figures to the flanks. */
  labelOnNode?: boolean;
  timestamp: number;
  eventNumber?: number;
  /** A row drawing several events (one transaction's logs as one card) ends
   *  its number range here: the badge reads "7–8". */
  eventNumberLast?: number;
  /** "row": the timeline's head. "page": the event page's card, the word and
   *  the time slot (its title states the amounts). "title": the event page's
   *  h1, the words and amounts large. */
  variant?: "row" | "page" | "title";
}) {
  // The moved amounts follow the shared header hide-class: on the spine,
  // hidden here; on a pinned page below sm, rendered here.
  // Timestamps gate inside <EventTime>. pl-5 pt-4 pb-3 insets the row from the
  // card edge and aligns it with the detail's px-5.
  const unreadOf = useUnreadTokenOf();
  // `externalActor` is deliberately NOT passive. It used to be: the spine
  // replaced the token flow with a lone glyph on a third-party action, so there
  // was no flank to hand the amount to and the header had to keep it. The spine
  // now BADGES the flow instead of replacing it (SpineColumn `externalParty`),
  // so an external row hands off as the owner-acted row it mirrors —
  // leaving it passive would paint the amount twice at ≥sm.
  const spineHide = useHeaderValueHideClass();
  // The event page has no spine to carry the values, so its title states them.
  const hideClass = variant === "row" ? spineHide : "";
  const sz = variant === "title" ? TITLE_SIZES : ROW_SIZES;
  // A redemption or a liquidation: its deltas are the warning spine's legs,
  // the collateral below and the debt above, whatever order the head states. A
  // muted figure (a pool's total) is not the position's and stays in the
  // head.
  const adverse = !!spec.critical || !!spec.labelOnSpine;
  const legDeltas = adverse && variant === "row" ? spec.deltas.filter((d) => !d.muted && !d.noSpineCounterpart) : [];
  const legs: SpineWarningLeg[] | null =
    adverse && variant === "row"
      ? [...legDeltas]
          .sort((a, b) => legRank(a) - legRank(b))
          .map((d) => ({
            label: d.label,
            value: Math.abs(d.value),
            symbol: d.symbol,
            address: d.address,
            // The collateral that left on the left, the debt cleared on the
            // right (rails-ops TO-DO-ui-jobs.md item 408).
            direction: isDebtLeg(d) ? ("right" as const) : ("left" as const),
          }))
      : null;
  usePublishSpineLegs(legs);
  const headChevron = useEventHeadChevron();
  const counter = eventNumber != null ? <EventNumberPill number={eventNumber} last={eventNumberLast} /> : null;

  const sameBlock = featureOn(spec.sameBlock);
  const sameBlockChip = sameBlock && (
    <span
      className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wide bg-sunken text-rb-500"
      title={
        sameBlock.title ??
        (sameBlock.sameTransaction
          ? `This trove had ${printCount(sameBlock.count)} events in the same transaction; this is event ${printCount(sameBlock.index)} of ${printCount(sameBlock.count)}, in the order the transaction recorded them`
          : `This trove had ${printCount(sameBlock.count)} events in the same block; this is event ${printCount(sameBlock.index)} of ${printCount(sameBlock.count)}, in the order the block recorded them`)
      }
    >
      {printCount(sameBlock.index)} of {printCount(sameBlock.count)}
    </span>
  );

  // `evt-meta`: below sm this span becomes the header's first row
  // (app/globals.css). Its 24px line puts the icon, date, time and number on
  // the card chevron's centre line, and its direct children sit on one
  // middle (ui-jobs 289).
  const meta = (
    <span className="evt-meta ml-auto inline-flex min-h-6 items-center gap-2">
      {spec.zombie && (
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-xs font-bold rounded bg-caution-500/15 text-tone-caution"
          title={spec.zombie.title}
        >
          <AlertTriangle className="w-3 h-3" />
          <span className="hidden md:inline">{spec.zombie.word}</span>
        </span>
      )}
      {sameBlock && !sameBlock.lead && sameBlockChip}
      {spec.tag && (
        <span
          className="inline-flex items-center rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium leading-4 text-rb-500"
          title={spec.tag.title}
          data-head-tag={spec.tag.hook ?? ""}
        >
          {spec.tag.text}
        </span>
      )}
      {variant === "page" ? (
        <PageMeta timestamp={timestamp} counter={counter} />
      ) : (
        <>
          {timestamp > 0 && (
            <span className="text-xs [&>*]:align-middle">
              <EventTime ts={timestamp} />
            </span>
          )}
          {counter}
        </>
      )}
    </span>
  );

  // The event page's card: the word, as a pill where it has a status or a
  // tone, and the time slot.
  if (variant === "page") {
    const word = spec.label || chainTruthCaption(spec) || "";
    const tone = spec.status ?? (spec.critical ? "marker" : spec.labelOnSpine ? "caution" : undefined);
    return (
      <div className="pl-5 pt-4 pb-3">
        <div className="flex items-center gap-1.5 flex-wrap" data-event-page-header="">
          {tone ? (
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wide ${PAGE_PILL[tone]}`}
            >
              {word}
            </span>
          ) : (
            <span className="text-sm text-rb-500">
              <HeadingTip text={word} tip={spec.labelTip} />
            </span>
          )}
          {meta}
        </div>
      </div>
    );
  }

  const onNode = !!labelOnNode && variant === "row";
  const labelNode = onNode ? (
    // The row's word for screen readers; `data-spine-pill` names its tone.
    <span className="sr-only" data-spine-pill={chainTruthPill(spec)?.tone}>
      {chainTruthPill(spec) && pillWords(spec)}
    </span>
  ) : adverse ? (
    // T1 reads the word in the event's tone (caution, or the critical red);
    // the legs follow it on a pinned page below sm.
    <span
      className={`max-w-full shrink-0 ${sz.txt} ${WARNING_TONE_TEXT[spec.critical ? "critical" : "caution"]}`}
      data-adverse-word=""
    >
      {spec.label}
    </span>
  ) : spec.status === "open" ? (
    // Opening event — the green "Open" status pill. The `positive` token is
    // the Open/Enable green (app/globals.css). The per-axis delta labels
    // beside it carry each axis' verb, so the CDP openers read as V2 does.
    <span className={`inline-block ${sz.pill} rounded-full font-bold bg-positive/20 text-positive`}>{spec.label}</span>
  ) : spec.status ? (
    // Closing, a pending debt applied, a zombie adjusted: the word in its
    // status pill.
    <span
      className={`inline-block ${sz.pill} rounded-full font-bold uppercase tracking-wide ${PAGE_PILL[spec.status]}`}
    >
      {spec.label}
    </span>
  ) : spec.label && (!spec.custody || spec.custodyLabel) ? (
    <span
      className={`max-w-full shrink-0 ${sz.txt} ${spec.labelTone === "delegate" ? "text-pink-600 dark:text-pink-400" : "text-rb-500"}`}
    >
      <HeadingTip text={spec.label} tip={spec.labelTip} />
    </span>
  ) : // A combined adjust omits the row label — the per-axis delta labels carry
  // the verbs (V2's grammar) — and a custody row drops it: the spine's plane
  // and the chip's to/from are the verb. Render nothing so no empty span
  // steals a gap.
  null;
  // The card's chevron follows everything the head states (ui-jobs 302): the
  // label, the amounts that show, then the rate pill, parties and notes.
  const chevron = variant === "row" ? headChevron : null;
  const figure = (d: ChainTruthDelta, text: string, exact: string, opts: { muted?: boolean; named?: boolean } = {}) => (
    <span className={opts.muted ? "tabular-nums text-rb-500" : sz.amt}>
      <ExactTip
        text={text}
        exact={exact}
        symbol={d.symbol}
        label={
          opts.named && d.readableLabel
            ? readableName(d.value, d.symbol, (!(d.label || spec.custody) && !!spec.critical) || !!d.signed)
            : undefined
        }
      />
    </span>
  );
  const deltaNodes = spec.deltas.map((d, i) => {
    // Header amounts are unsigned on every family: the verb carries the
    // direction (rails-ops detail-page-anatomy, "Shared row rules"). A
    // critical row (a liquidation) keeps its ± signs; `signed` keeps one
    // figure's sign. The receipts keep the signed value.
    // A dust magnitude reads "<0.01" (see fmtHeaderMagnitude); a space
    // keeps the sign from running into the "<" ("− <0.01").
    const bare = (Boolean(d.label) || Boolean(spec.custody)) && !d.signed;
    const magnitude = d.display ?? fmtHeaderMagnitude(Math.abs(d.value), d.symbol);
    const text =
      bare || (!spec.critical && !d.signed)
        ? magnitude
        : `${d.value < 0 ? "−" : "+"}${magnitude.startsWith("<") ? " " : ""}${magnitude}`;
    // On a redemption or a liquidation the word alone carries the tone; the
    // leg labels read muted.
    const toneClass = d.tone === "caution" && !adverse ? "text-tone-caution" : "text-rb-500";
    // A token whose decimals did not load states no amount, at any width.
    const unread = unreadOf(d.address, d.symbol);
    if (unread)
      return (
        <span key={i} className={`inline-flex items-center gap-1.5 ${sz.txt}`} data-not-loaded="">
          {d.label && <span className={toneClass}>{d.label}</span>}
          <TokenAmountNotLoaded address={unread.address} label={unread.label} />
        </span>
      );
    // The header shows the compact form; the exact figure — full pipeline
    // precision, no re-rounding — rides the trace. Number only: the token
    // rides as `symbol` (the receipt shows its icon).
    const exact = d.exact ?? chainTruthDeltaValue(d.value, Boolean(d.label) || Boolean(spec.custody), d.raw);
    // A delta the spine never draws has nothing to hand off TO, so it keeps
    // its value at every width — otherwise the figure disappears at ≥sm.
    // A custody row's spine is the badged token alone, no flank, so every
    // delta on it stays.
    const deltaHide = d.noSpineCounterpart || spec.custody || (adverse && d.muted) ? "" : hideClass;
    // The ≥sm spine hand-off (hideClass) rides the Prov wrapper — hiding a
    // child would leave the pill box painting an empty lozenge when the
    // receipt opens with timeline values on.
    //
    // A per-axis ACTION VERB (open/adjust) instead follows V2's combined
    // grammar: the verb word + glyph stay visible at ≥sm and ONLY the value's
    // lozenge hands off (so a combined adjust reads "Deposit ◊ Borrow ♭" at
    // desktop, its numbers on the spine — never an empty header). The value
    // still owns the whole Prov, so the lozenge never paints empty.
    if (d.axisVerb && !onNode) {
      return (
        <span key={i} className={`inline-flex items-center ${sz.gap} whitespace-nowrap ${sz.txt}`}>
          {d.label && <span className={toneClass}>{d.label}</span>}
          <Prov info={d.prov} value={exact} symbol={d.symbol} className={deltaHide || undefined}>
            {figure(d, text, exact)}
          </Prov>
          {/* The icon follows its amount: it hands off to the spine with it. */}
          {deltaHide ? (
            <span className={`inline-flex items-center ${deltaHide}`}>
              <TokenChipIcon symbol={d.symbol} address={d.address} size={sz.icon} />
            </span>
          ) : (
            <TokenChipIcon symbol={d.symbol} address={d.address} size={sz.icon} />
          )}
          {d.suffix && <span className="text-[10px] font-normal text-rb-500">{d.suffix}</span>}
        </span>
      );
    }
    return (
      <Prov key={i} info={d.prov} value={exact} symbol={d.symbol} className={deltaHide || undefined}>
        {/* Short of room, the amount takes the line under its label, its icon with it. */}
        <span className={`inline-flex flex-wrap items-center ${sz.gap} ${sz.txt}`}>
          {/* The receipt's head names the figure and its token. */}
          {d.label && (
            <span className={d.muted ? "text-rb-500" : toneClass} data-prov-hidden="">
              {d.label}
            </span>
          )}
          <span className={`inline-flex items-center ${sz.gap}`}>
            {figure(d, text, exact, { muted: d.muted, named: true })}
            <TokenChipIcon symbol={d.symbol} address={d.address} size={sz.icon} />
            {d.suffix && (
              <span
                className="text-[10px] font-normal text-rb-500"
                data-prov-hidden={d.suffix === d.symbol ? "" : undefined}
              >
                {d.suffix}
              </span>
            )}
          </span>
        </span>
      </Prov>
    );
  });

  // Rate pill — a chosen rate, in the lozenge, outside hideClass unless the
  // spine's flank carries it (`onSpine`). Echoes the detail grid's rate
  // receipt (same prov, same value key) so the two pulse as one.
  const rateNode =
    spec.ratePill &&
    (() => {
      const rp = spec.ratePill;
      const echoValue = rp.echoValue ?? `${rp.pct.toFixed(2)}%`;
      const echo = (node: ReactNode) =>
        rp.prov ? (
          <Prov echo info={rp.prov} value={echoValue}>
            {node}
          </Prov>
        ) : (
          node
        );
      const Shell = rp.tone === "delegate" ? DelegateRatePillShell : RatePillShell;
      const box = rp.onSpine && hideClass ? `leading-[0] ${hideClass}` : "leading-[0]";
      // The plain span holds the lozenge out of the row's flex layout, so it
      // keeps its inline-flex box; its zero line height leaves the lozenge's
      // box as the span's height.
      if (rp.fromPct != null)
        return (
          <span className={box}>
            <Shell>
              <span>{rp.fromPct.toFixed(2)}%</span>
              <span aria-hidden="true">→</span>
              {echo(<span>{rp.pct.toFixed(2)}%</span>)}
            </Shell>
          </span>
        );
      return (
        <span className={box}>
          <Shell>{echo(<>{rp.pct.toFixed(2)}%</>)}</Shell>
        </span>
      );
    })();
  const managerNode = spec.manager ? <span className={`${sz.txt} font-bold text-pink-500`}>{spec.manager}</span> : null;
  const redist = spec.redistribution;
  const surplus = spec.surplus;

  const cluster = (
    <>
      {sameBlock?.lead && sameBlockChip}
      {labelNode}
      {spec.ratePill?.lead && rateNode}
      {spec.ratePill?.lead && managerNode}
      {spec.figure && (
        <span className={`${sz.txt} ${sz.amt} tabular-nums`} title={spec.figure.title} data-head-figure="">
          {spec.figure.text}
        </span>
      )}
      {spec.clauses?.map((c, i) => (
        <Fragment key={`clause-${i}`}>
          {(i > 0 || (labelNode && !onNode)) && (
            <span className={`${sz.txt} text-rb-500`} aria-hidden="true">
              &middot;
            </span>
          )}
          <span className={`inline-flex items-center gap-1 ${sz.txt} text-rb-500`} data-head-clause="">
            {c}
          </span>
        </Fragment>
      ))}
      {deltaNodes}

      {spec.asset && (
        <span className={`inline-flex items-center ${sz.gap} ${sz.txt}`}>
          <TokenChipIcon symbol={spec.asset.symbol} address={spec.asset.address} size={sz.icon} />
          <span>{spec.asset.text}</span>
        </span>
      )}

      {redist && (redist.deltas.length > 0 || redist.wordsOnly) && (
        <span className={`inline-flex items-center ${sz.gap} ${sz.txt}`}>
          <span className="text-tone-caution">{redist.label}</span>
          {!redist.wordsOnly &&
            redist.deltas.map((d, i) => {
              const exact = d.exact ?? chainTruthDeltaValue(d.value, true, d.raw);
              return (
                <Fragment key={i}>
                  {i > 0 && <span className="text-tone-caution">{redist.and}</span>}
                  <Prov value={exact} symbol={d.symbol} info={d.prov}>
                    {figure(d, fmtHeaderMagnitude(d.value, d.symbol), exact)}
                  </Prov>
                  <TokenChipIcon symbol={d.symbol} address={d.address} size={sz.icon} />
                </Fragment>
              );
            })}
        </span>
      )}

      {surplus && <HeadSurplusChip surplus={surplus} />}

      {!spec.ratePill?.lead && rateNode}
      {!spec.ratePill?.lead && managerNode}

      {spec.fromParty && <PartyChip party={spec.fromParty} />}
      {spec.party && <PartyChip party={spec.party} />}

      {spec.externalActor && (
        // The acting party in the external-party pink, named where ENS resolves
        // one — the receipt traces the tx sender + Pool caller against the owner.
        <ExternalActorChip
          address={spec.externalActor.address}
          prov={spec.externalActor.prov}
          tip={spec.externalActor.tip}
          prefix={spec.externalActor.prefix}
        />
      )}

      {spec.note != null && <span className="text-xs text-rb-500">{spec.note}</span>}

      {/* Ratio chip — the position's collateral ratio at this event. Like the
          rate pill, not a moved amount, so not behind hideClass. An echo of
          the detail grid's ratio receipt (same info, same value key). */}
      {spec.ratioChip && (
        <Prov echo info={spec.ratioChip.prov} value={spec.ratioChip.value}>
          <span
            className={`text-xs tabular-nums ${spec.ratioChip.belowMin ? "text-red-500" : "text-rb-500"}`}
            data-ratio-chip={spec.ratioChip.belowMin ? "below-min" : "ok"}
            title={spec.ratioChip.title}
          >
            {spec.ratioChip.text}
          </span>
        </Prov>
      )}

      {chevron}
    </>
  );

  // The event page's title (ui-jobs 286): the words and amounts, large, as
  // the side column's h1.
  if (variant === "title")
    return (
      <h1
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xl font-normal leading-tight"
        data-event-page-title=""
      >
        {cluster}
      </h1>
    );

  return (
    <div className="flex flex-wrap items-center gap-1.5 pl-5 pt-4 pb-3">
      {cluster}
      {meta}
    </div>
  );
}

/** A liquidation's claimable surplus as the head's chip; muted, with the
 *  date, once claimed. The event page's title draws it beside the sentence. */
export function HeadSurplusChip({ surplus }: { surplus: NonNullable<ChainTruthRowSpec["surplus"]> }) {
  return surplus.claimed ? (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-rb-500/15 text-rb-500"
      title="Claimable at the liquidation; the owner has since claimed it"
    >
      <span>{surplus.amount.toFixed(4)}</span>
      <TokenChipIcon symbol={surplus.symbol} size={16} />
      {surplus.word}
      {surplus.claimed.timestamp != null && <> {formatDate(surplus.claimed.timestamp)}</>}
    </span>
  ) : (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${
        surplus.unread ? "bg-rb-500/15 text-rb-500" : "bg-green-500/20 text-green-700 dark:text-green-400"
      }`}
    >
      <span>{surplus.amount.toFixed(4)}</span>
      <TokenChipIcon symbol={surplus.symbol} size={16} />
      {surplus.word}
    </span>
  );
}

/** Neutral counterparty chip (a transfer's to/from, a give's new owner) — the
 *  same shape as the external-actor chip. `tone: "party"` tints it party-pink
 *  for a delegate the owner handed control to. A registry `name` renders over
 *  the truncated address; with `ens` set and no registry name, the address's
 *  ENS reverse record does (batched through the same hook the pink chip uses),
 *  degrading to the hex until one resolves. Its own component so the hook
 *  runs unconditionally. `tile`: the event page's head chip, where a product
 *  the timeline's bar names draws the bar's mark as a 40 px tile
 *  (`BarSubjectTile`, rails-ops TO-DO-ui-jobs 438); any other party keeps the
 *  chip's own mark. */
export function PartyChip({
  party,
  tile,
  markOnly,
}: {
  party: NonNullable<ChainTruthRowSpec["party"]>;
  tile?: boolean;
  /** The mark alone, no words, the mark hidden from screen readers: where the sentence beside it already names the
   *  party. The Prov stays reachable (a button while the inspector is armed, named for its receipt). */
  markOnly?: boolean;
}) {
  const ens = useEnsName(party.ens ? party.address : null);
  const chainId = useChainId();
  const subject = tile && party.name ? barSubjectOf(party.address, chainId) : undefined;
  const shown = party.name ?? ens ?? `${party.address.slice(0, 6)}…${party.address.slice(-4)}`;
  // Named by its words and its address, not its place in the tree, so the
  // server's and the browser's renders agree (rails-ops TO-DO-ui-jobs 508).
  const chipId = `${party.prefix}:${party.address}`;
  return (
    <Prov
      info={party.prov}
      value={party.name ?? ens ?? party.address}
      className={`inline-flex items-center text-sm ${subject ? "gap-2" : "gap-1"}`}
    >
      {markOnly ? (
        <span data-party-chip={chipId} data-party-mark-only="" data-prov-hidden="" aria-hidden />
      ) : (
        <span className="text-rb-500" data-party-chip={chipId} data-prov-hidden="">
          {party.prefix}
        </span>
      )}
      {subject ? (
        <span
          className="inline-flex"
          data-party-icon={`bar:${subject.icon}`}
          data-prov-hidden=""
          {...(markOnly ? { "aria-hidden": true } : {})}
        >
          <BarSubjectTile subject={subject} />
        </span>
      ) : party.name && party.glyph ? (
        <span
          className="inline-flex shrink-0"
          data-party-icon={`glyph:${party.glyph}`}
          data-prov-hidden=""
          {...(markOnly ? { "aria-hidden": true } : {})}
        >
          <ProtocolGlyph id={party.glyph} className="size-3.5 text-foreground" />
        </span>
      ) : (
        party.name &&
        party.icon && (
          <img
            src={party.icon}
            alt=""
            {...(markOnly ? { "aria-hidden": true } : {})}
            width={14}
            height={14}
            className="size-3.5 shrink-0 rounded-full"
            data-party-icon=""
            data-prov-hidden=""
          />
        )
      )}
      {!markOnly && (
        <span
          className={`font-medium ${party.tone === "party" ? "text-pink-600 dark:text-pink-400" : "text-foreground"}`}
        >
          {shown}
        </span>
      )}
    </Prov>
  );
}

/** A stat's figure in a cell: on a ledger cell at the
 *  decimals the opened ledger prints, the exact value in its tip, and the
 *  symbol's name after it where the family asks for it. */
function StatFigure({
  side,
  exact,
  shown,
  symbol,
  label,
  asIs,
  word,
}: {
  side?: FlowSide;
  exact: string;
  shown: string;
  symbol?: string;
  label?: string;
  asIs?: boolean;
  word?: string;
}) {
  const ledgerSrc = useContext(EventLedgerContext);
  let text = shown;
  if (!asIs && side) {
    const dec = ledgerSrc?.decimals?.(side) ?? null;
    const m = /^([+−-]?)(.*)$/.exec(exact.trim());
    const n = m ? Number(m[2].replace(/,/g, "")) : NaN;
    if (dec != null && Number.isFinite(n) && n < 1e6) {
      const t = ledgerFigure(n, dec, shown);
      if (t !== shown) text = `${m![1] === "-" ? "−" : m![1]}${t}`;
    }
  }
  return (
    <>
      <ExactTip always text={text} exact={exact} symbol={symbol} label={label} />
      {word ? <span className="font-normal text-rb-500"> {word}</span> : null}
    </>
  );
}

/** A stat's after, or the line saying its token's decimals did not load. */
function StatAfter(props: Parameters<typeof StatFigure>[0] & { address?: string }) {
  const unread = useUnreadTokenOf()(props.address, props.symbol ?? "");
  if (props.symbol && unread) return <TokenAmountNotLoaded address={unread.address} label={unread.label} />;
  return <StatFigure {...props} />;
}

/** A `ChainTruthStat` list as the shell's `cells` slot (ui-jobs 309): a
 *  stat with a `ledger` side becomes a ledger cell, the rest stat cells, with
 *  the figures, receipts, tips and sub-lines the grid draws. `changed` defaults
 *  to true, as the grid's does. `inputs` names, by label, the cells a derived
 *  cell follows ("Collateral ratio": ["collateral", "debt"]); a cell's key is
 *  its ledger side, else its label in lower case. Not carried: a USD chip on a stat with no
 *  ledger (no family on the slots draws one yet). */
export function chainTruthCells(
  stats: ChainTruthStat[],
  opts: { symbolText?: boolean; inputs?: Record<string, string[]> } = {},
): EventCellSpec[] {
  return stats.map((s): EventCellSpec => {
    const changed = s.changed ?? true;
    const symbol = s.symbol || undefined;
    const word = opts.symbolText ? symbol : undefined;
    const t = s.transition;
    const readable = (exact: string) => (s.readableLabel && symbol ? readableExact(exact, s.symbol) : undefined);
    const heldAmount = exactNumber(s.value);
    const usd =
      s.ledger && s.usd && usdShown(s.usd.value)
        ? {
            before:
              s.usdBefore && t ? (
                <Prov info={s.usdBefore.prov} value={formatUsdValue(s.usdBefore.value)}>
                  {fmtUsdChip(s.usdBefore.value)}
                </Prov>
              ) : null,
            after: (
              <Prov info={s.usd.prov} value={formatUsdValue(s.usd.value)}>
                {fmtUsdChip(s.usd.value)}
              </Prov>
            ),
            ...(s.symbol && heldAmount > 0
              ? usdAt({
                  price: s.usd.value / heldAmount,
                  symbol: s.symbol,
                  before: t ? exactNumber(t.beforeExact) : null,
                  after: heldAmount,
                })
              : {}),
          }
        : undefined;
    const isp = s.interestSincePrevious;
    const sub = [
      ...(isp
        ? [
            {
              content: (
                <>
                  <TipLabel text={isp.label ?? "Interest since previous event"} tip={isp.labelTip} />:{" "}
                  <Prov info={isp.prov} value={isp.value} symbol={s.symbol}>
                    <ExactTip
                      always
                      text={isp.display ?? transitionFigure(formatNumber(exactNumber(isp.value)), isp.value)}
                      exact={isp.value}
                      symbol={s.symbol}
                    />
                  </Prov>{" "}
                  {s.symbol}
                  {isp.after}
                </>
              ),
            },
          ]
        : []),
      ...(s.sub != null ? [{ content: s.sub, changed }] : []),
    ];
    const common = {
      key: s.ledger ?? s.label.toLowerCase(),
      label: s.label,
      changed,
      inputs: opts.inputs?.[s.label],
      value: {
        before: t
          ? {
              text: (
                <StatFigure
                  side={s.ledger}
                  exact={t.beforeExact}
                  shown={t.shownAsIs ? t.before : transitionFigure(t.before, t.beforeExact, false)}
                  asIs={t.shownAsIs}
                  symbol={s.symbol}
                  label={readable(t.beforeExact)}
                />
              ),
              info: t.beforeProv,
              value: t.beforeExact,
              symbol: s.symbol,
            }
          : undefined,
        delta: t
          ? {
              text: (
                <StatFigure
                  side={s.ledger}
                  exact={t.changeExact}
                  shown={t.shownAsIs ? t.change : transitionFigure(t.change, t.changeExact)}
                  asIs={t.shownAsIs}
                  symbol={s.symbol}
                  label={readable(t.changeExact)}
                />
              ),
              info: t.changeProv,
              value: t.changeExact,
              symbol: s.symbol,
            }
          : undefined,
        after: {
          text: (
            <StatAfter
              side={s.ledger}
              exact={s.value}
              shown={s.display ?? compactAmount(s.value)}
              symbol={s.symbol}
              address={s.address}
              word={word}
              label={
                s.readableLabel && Number.isFinite(exactNumber(s.value))
                  ? readableName(exactNumber(s.value), s.symbol, false)
                  : undefined
              }
            />
          ),
          info: s.prov,
          value: s.value,
          symbol: s.symbol,
        },
        icon: symbol,
        iconAddress: s.address,
      },
      sub: sub.length > 0 ? sub : undefined,
    };
    return s.ledger ? { ...common, kind: "ledger", side: s.ledger, usd } : { ...common, kind: "stat" };
  });
}
