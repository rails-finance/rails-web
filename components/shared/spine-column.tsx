"use client";

import { UnreadDash } from "@/components/shared/not-loaded";
import { useUnreadTokenOf } from "@/components/shared/unread-tokens-context";
import { createContext, useContext, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRightToLine,
  ChartLine,
  ChartPie,
  Clock,
  Copy,
  Equal,
  Hourglass,
  Flame,
  Gauge,
  KeyRound,
  Layers,
  ListPlus,
  LogOut,
  Pause,
  Play,
  Plug,
  Plus,
  RadioTower,
  ScrollText,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Snowflake,
  Timer,
  TrendingDown,
  TrendingUp,
  Unplug,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { KindRing, RING_UNIT_CLASS, kindRingInner, type TokenKindRing } from "@/components/shared/token-kind-ring";
import { AssetPopover } from "@/components/shared/asset-popover";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { DelegateRatePillShell, GavelGlyph, RatePillShell, UserGlyph } from "@/components/shared/rate-pill";
import { ArrowFromDot } from "@/components/shared/timeline-spine";
import { useEventPane } from "@/components/shared/event-pane";
import { RevealTip } from "@/components/shared/reveal-tip";
import { useTimelineScale, SpineVal, fmtSpine, type SpineAmountLink } from "@/components/shared/activity-timeline";
import { spokenAmount, useSpineRow } from "@/components/shared/mobile-spine";
import { WARNING_TRIANGLE_PATH } from "@/lib/shared/warning-triangle";
import { SWAP_MARK_PATHS } from "@/lib/shared/swap-mark";
import { fmtHeaderMagnitude } from "@/lib/shared/spine-format";
import type { Tone } from "@/lib/shared/tone";
import type { RailStrandSide } from "@/lib/shared/rail-map/types";
import { RAIL_CASED, RAIL_STRAND, RAIL_STRAND_INK } from "@/lib/shared/rail-map/layout";
import type { ChangeGlyph } from "@/lib/shared/change-mark";
import { SPINE_DISC } from "@/lib/shared/spine-metrics";
import { TONE } from "@/lib/shared/ui-grammar";

// ── Icon overrides ──────────────────────────────────────────────────────────

/** Semantic icon that replaces token icons when the event isn't about token flow */
export type SpineIcon =
  | "warning" // A change the owner did not make: redemption, liquidation (caution/critical tone via warningTone). Draws `warningLegs` as nodes; a triangle only where no leg is known
  | "rate-change" // Interest rate / parameter change (% with up/down arrow)
  | "emode" // An Aave-family e-mode switch: lucide `layers`, the e-mode membership glyph, with the entering (up) or leaving (down) arrow
  | "delegate" // Delegation change: lucide `user-plus` for a batch-manager join, `user-minus` for a leave (iconDirection), neutral ink
  | "handover" // The position's ownership handed to another account (a MakerDAO give, a Fluid or f(x) NFT transfer, a Frankencoin ownership transfer): lucide `key-round`, neutral ink
  | "external" // Third-party action with nothing to draw (pink user icon) — the FALLBACK for `externalParty`; cards pass the flag, not this
  | "mint" // Token minted into existence (e.g. a loan NFT) — lucide `plus`
  | "burn" // Token burned / destroyed (e.g. a settled loan NFT) — flame
  | "extend" // Term renegotiated / duration extended / a cooldown started — lucide `hourglass` (the clock is the state card's)
  | "close" // The holder closed the position in one step with nothing left to draw (e.g. an Alchemix self-liquidation, collateral paying the debt) — lucide `log-out`, neutral ink: a holder action, never a hazard
  | "dead-end" // Debt repaid from the position's collateral, with nothing else moved — an Alchemix V2 `Liquidate`: the account holder selling their own collateral shares to clear their own debt, never a third party (rails-ops reference/alchemix-v2-frozen-record.md) — lucide `arrow-right-to-line`, neutral ink: a holder action, never a hazard
  | "touch" // A touch that moved nothing the holder chose and rewrote the position's figures (a Polaris CDP's interest and PSM share written in, ui-jobs 404) — lucide `fingerprint-pattern`, neutral ink
  | "price" // The owner's declared liquidation price raised or lowered with nothing moved (Frankencoin) — lucide `trending-up` / `trending-down` (iconDirection)
  | "clone" // A position copied from another, nothing deposited yet (Frankencoin) — lucide `copy`
  | "averted" // A challenge ended with the collateral bought or withdrawn, the position kept (Frankencoin) — lucide `shield-check`
  | "active" // Waiting collateral began to count (Lido Lend) — lucide `shield`, the collateral switch's mark
  | "no-change" // Operation that moved nothing (zero-delta adjust) — lucide `equal`
  | "unknown" // What the operation moved is not known on this page (a Liquity V2 run with nothing before it to compare) — a question mark, neutral ink
  | "custody" // Position moved between accounts (a receipt-token transfer run, or a position NFT's transfer: a Liquity V2 Trove, a Polaris position) — the paper plane a single row wears as `badge: "send"`
  | "swap" // A position swap: one asset became another under an order the owner signed, both legs staying in the position (rails-ops TO-DO-ui-jobs §15, §19) — a bare arrow-down-up at 45° in its axis hues, the legs stacked on the right flank (`swapLegs`)
  | "market" // A market note — a receipted fact about the MARKET between two of the account's events (components/shared/market-note-row.tsx): the glyph `noteGlyph` names (a rate's `chart-line`, a vault's terms `scroll-text`, a PSM share `chart-pie`), neutral ink in a disc, never a party colour
  | "protocol-change" // A protocol change in the event history (components/shared/protocol-change-row.tsx, ui-jobs 448): a setting the protocol moved for every position, the pink diamond of the Lifetime flows events row. Lucide `sliders-horizontal` in neutral ink. A reserve's change log (components/shared/config-change-timeline.tsx, M3.6) names the setting's family with `changeGlyph`: caps `gauge`, rates and fees the rate-change % mark, collateral terms `shield`, liquidation settings `shield-alert`, a freeze `snowflake`, a pause `pause` (`play` on unpause), a switch `plug` / `unplug`, the price source `radio-tower`, a listing `list-plus`, eMode membership `layers`; the default `sliders-horizontal` for anything else. Caps, rates and fees, and collateral terms moved one way take `iconDirection`'s arrow on the right; a freeze, a pause, a line off or halted and borrowing off draw the glyph in `changeTone`, the node alone
  | "cooldown" // A Liquity V2 Trove's rate-change cooldown while it runs, in the timeline's head slot (components/protocol/liquity-family/rate-cooldown-row.tsx, ui-jobs 831): lucide `hourglass` in the notes' neutral ink and disc, no actor, so no badge
  | "live-window" // The live window between ONE position's last touch and now, pinned in the timeline's head slot (components/protocol/polaris/polaris-sp-loan-since-touch.tsx). Its own class, not a market note: lucide `timer` (the time since the last touch) in the notes' neutral ink and disc — the holder did nothing inside the window, which is what lets its causes be stated as facts
  | "none" // No node of its own: a group whose members moved no asset (a run of rate changes), or the boundary, draws no node
  | "moment" // The state card (components/shared/flow-moment-card.tsx) — the position at a moment between its events, where "Sync to chart" cut the timeline: lucide `clock`, neutral ink, not an event
  | "boundary"; // The boundary card (components/shared/timeline-boundary-card.tsx) — a stack of transactions, the events before the oldest drawn row; neutral ink, the last node on the spine

/** What a market note's node names: a rate the market or governance moved,
 *  a vault's terms, the PSM's pro-rata share of a Polaris CDP. */
export type SpineNoteGlyph = "rate" | "terms" | "share";

/** The spine's inks: neutral; a warning tone on a warning node and its
 *  dotted stretch; the external-party pink (color-grammar.md §4b) on the
 *  dotted stretch below a third party's act on the position. */
export type SpineInk = "default" | "party" | Tone;
export const SPINE_COLORS: Record<SpineInk, string> = {
  default: "var(--color-rb-500)",
  party: "var(--color-pink-500)",
  caution: "var(--tone-caution)",
  critical: "var(--tone-critical)",
};

/** The neutral line's ink: rb-500 in light, a darker slate in dark mode
 *  (`--spine-ink`, app/globals.css). The line, the flanks' lines, the end
 *  bar and the break mark take it; the glyphs keep rb-500. */
export const SPINE_INK = "var(--spine-ink)";

// ── The pill node ────────────────────────────────────────────

/** The event's word on the spine as its node: the head's label (or its
 *  per-axis verbs) in the pill's tone. */
export type SpinePillTone = "owner" | "open" | "close" | "caution" | "critical" | "delegate";
export interface SpinePill {
  words: string;
  tone: SpinePillTone;
  /** A redemption or a liquidation: the word carries `data-adverse-word`. */
  adverse?: boolean;
  /** A row that changes a setting and moves nothing draws its mark in the
   *  word's place (rails-ops decision 0075, settings as marks):
   *  the words stand as its tooltip and its name. */
  mark?: SpineMark;
  /** The mark's name where the row's word says more than the setting (a
   *  supply that also enabled the collateral): the word drops it, the mark
   *  takes it as its tooltip. */
  markTip?: string;
}

/** The setting marks: a rate or fee, a delegate's join or leave, an e-mode
 *  switch, a reserve's collateral switch. */
export type SpineMark = "rate" | "delegate-join" | "delegate-leave" | "emode" | "collateral-on" | "collateral-off";

/** The setting mark's size: a disc on the timeline's ground, centred on the
 *  pill column's anchor. */
const MARK_DISC = SPINE_DISC;

/** The event word's tones, text alone beside the spine: the
 *  owner's acts muted, Open positive, Close red, the warnings in their
 *  tones, a delegate's in party pink. */
export const PILL_TONE: Record<SpinePillTone, string> = {
  owner: `${TONE.muted.text} font-medium`,
  open: `${TONE.positive.text} font-bold`,
  close: `${TONE.danger.text} font-bold`,
  caution: `${TONE.caution.text} font-bold`,
  critical: `${TONE.danger.text} font-bold`,
  delegate: `${TONE.party.text} font-medium`,
};

/** The spine's x inside the pill column, from the pills' left edge: every
 *  row's node sits on one x whatever its pill's width. For the SVG maths
 *  only; it mirrors `--spine-inset` (app/globals.css), the one to change. */
export const PILL_SPINE_X = 14;

/** The setting mark a row draws in its word's place (decision 0075): the
 *  one the spine names, else, where it moves no token, a rate or a
 *  delegate's join or leave from its icon. */
export function spineMarkOf(spine: SpineColumnProps): SpineMark | undefined {
  if (spine.mark) return spine.mark;
  if (spine.tokens?.length) return undefined;
  if (spine.icon === "rate-change") return "rate";
  if (spine.icon === "delegate") return spine.iconDirection === "down" ? "delegate-leave" : "delegate-join";
  return undefined;
}
/** A flank's token icon beside a pill. */
const PILL_ICON = 20;
/** The line between a flank's icon and the pill column, and the gap from
 *  the icon slot to the figure: `--flank-stub` and `--flank-gap`
 *  (app/globals.css), wider on wide screens. */
const PILL_STUB = "var(--flank-stub)";
const FLANK_GAP = "var(--flank-gap)";
/** The flanks' grid (Miles, 22 Dec 2026): every flank row's icon, a token or
 *  a setting's arrow, centred in one slot, and its figure after, a rate's pill
 *  and a plain figure starting their text at one x (the pill's padding,
 *  `px-2`, matched by the figure's). A setting's mark stays on the node. */
const FLANK_ICON_SLOT = 24;
const PILL_PAD_X = 8;

/** A flank's fixed-width icon slot. */
function FlankSlot({ w, children }: { w: number; children?: ReactNode }) {
  return (
    <span className="flex shrink-0 items-center justify-center" style={{ width: w }}>
      {children}
    </span>
  );
}

/** The protocol-change node's glyph per family; `rate` draws the rate-change % mark. */
const CHANGE_GLYPHS: Record<ChangeGlyph, LucideIcon | null> = {
  sliders: SlidersHorizontal,
  gauge: Gauge,
  rate: null,
  shield: Shield,
  "shield-alert": ShieldAlert,
  snowflake: Snowflake,
  pause: Pause,
  play: Play,
  plug: Plug,
  unplug: Unplug,
  "radio-tower": RadioTower,
  "list-plus": ListPlus,
  layers: Layers,
};

/** The rows that state something the account did not do: a market note, a
 *  protocol change, a running cooldown, a live window. Their glyph stands in
 *  the setting marks' disc on the unbroken line. */
const QUIET_ICONS: ReadonlySet<SpineIcon | undefined> = new Set<SpineIcon>([
  "market",
  "protocol-change",
  "cooldown",
  "live-window",
]);

/** A quiet row's glyph, 14px as the setting marks' (`SettingGlyph`); a
 *  protocol change that stopped something takes its tone. */
function quietGlyph(icon: SpineIcon, note: SpineNoteGlyph, change: ChangeGlyph, tone?: Tone): ReactNode {
  const g = { size: 14, strokeWidth: 2, color: SPINE_COLORS[tone ?? "default"], "aria-hidden": true } as const;
  if (icon === "market") {
    const Glyph = note === "terms" ? ScrollText : note === "share" ? ChartPie : ChartLine;
    return <Glyph {...g} data-spine-note-glyph={note} />;
  }
  if (icon === "protocol-change") {
    const Glyph = CHANGE_GLYPHS[change];
    return Glyph ? <Glyph {...g} data-spine-change-glyph={change} /> : <RateIcon size={13} color={g.color} />;
  }
  if (icon === "cooldown") return <Hourglass {...g} data-spine-cooldown-glyph="" />;
  return <Timer {...g} />;
}

/** The nodes drawn bare: the warning triangle, the swap's arrows beside its
 *  amounts, the state card's clock, the boundary's stack, and no node. Every
 *  other icon is an event or a note with no amount, and stands in the disc on
 *  the unbroken line (`circledGlyph`). */
const BARE_ICONS = ["warning", "swap", "moment", "boundary", "none"] as const;
type BareIcon = (typeof BARE_ICONS)[number];
type QuietIcon = "market" | "protocol-change" | "cooldown" | "live-window";
const isBareIcon = (icon: SpineIcon): icon is BareIcon => (BARE_ICONS as readonly SpineIcon[]).includes(icon);

/** An icon's glyph for the disc, 14px and with no circle in it; the person
 *  of a third party in the party pink. A new `SpineIcon` that is not in
 *  `BARE_ICONS` fails the typecheck until it is given one here. */
function circledGlyph(icon: Exclude<SpineIcon, BareIcon | QuietIcon>, direction?: "up" | "down"): ReactNode {
  const g = { size: 14, strokeWidth: 2, color: SPINE_COLORS.default, "aria-hidden": true } as const;
  switch (icon) {
    case "rate-change":
      return <SettingGlyph mark="rate" />;
    case "emode":
      return <SettingGlyph mark="emode" />;
    case "delegate":
      return <SettingGlyph mark={direction === "down" ? "delegate-leave" : "delegate-join"} />;
    case "handover":
      return <KeyRound {...g} />;
    case "external":
      return <UserIcon size={14} color={SPINE_COLORS.party} />;
    case "mint":
      return <Plus {...g} />;
    case "burn":
      return <Flame {...g} />;
    case "extend":
      return <Hourglass {...g} />;
    case "unknown":
      return <QuestionIcon size={14} />;
    case "price":
      return direction === "down" ? <TrendingDown {...g} /> : <TrendingUp {...g} />;
    case "clone":
      return <Copy {...g} />;
    case "averted":
      return <ShieldCheck {...g} />;
    case "active":
      return <SettingGlyph mark="collateral-on" />;
    case "no-change":
      return <Equal {...g} />;
    case "touch":
      return <TouchIcon size={14} />;
    case "custody":
      return (
        <span className="flex" style={{ color: SPINE_COLORS.default }}>
          <SendGlyph size={13} />
        </span>
      );
    case "close":
      return <LogOut {...g} />;
    case "dead-end":
      return <ArrowRightToLine {...g} />;
    default:
      return icon satisfies never;
  }
}

/** A question mark: lucide `circle-help` less its circle. */
function QuestionIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="4 4 16 16"
      fill="none"
      stroke={SPINE_COLORS.default}
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

/** Pulsing dot color matching the node's tone */
const DOT_COLORS: Record<"default" | Tone, string> = {
  default: "bg-green-400",
  caution: "bg-caution-400",
  critical: "bg-red-400",
};

/** The tone a warning leg's magnitude takes, and the T1 word with it
 *  (color-grammar.md §5). The flank triangle takes the tone too (ui-jobs 331);
 *  the token icons keep their colours. */
export const WARNING_TONE_TEXT: Record<Tone, string> = {
  caution: "text-tone-caution",
  critical: "text-tone-critical",
};

// ── Who acted ───────────────────────────────────────────────────────────────

/** Who acted, the badge in the node's top-left corner (ui-jobs 408; rails-ops
 *  `standards/detail-page-anatomy.md`, "The spine", "Three marks"): the owner
 *  draws none; a third party (a delegate, a batch manager, a keeper, a
 *  liquidator) the person glyph; governance the gavel, both on party pink; the
 *  protocol (a formula or the market set it, with no vote) the cog on neutral
 *  ink. */
export type SpineActor = "owner" | "third-party" | "protocol" | "governance";

// ── Vertical order ──────────────────────────────────────────────────────────

/** THE SPINE'S VERTICAL ORDER: rows read bottom to top in the order the acts
 *  happen, what goes into the position below what comes out, and legs going
 *  the same way in the card's order from the bottom up, so collateral sits
 *  below debt (rails-ops reference/shared-event-card-spec.md §1, "Spine
 *  order"). Returns the rows top to bottom. A warning's legs take the same
 *  turn from the card's order, `warningOrder`, wherever they are drawn. */
const upward = <T,>(first: readonly T[]): T[] => [...first].reverse();
const IN_FIRST = (r: SpineTokenRow) => (r.direction === "right" ? 0 : r.direction === "left" ? 2 : 1);
function bottomUp(rows: readonly SpineTokenRow[]): SpineTokenRow[] {
  return upward(
    rows
      .map((row, i) => ({ row, i }))
      .sort((a, b) => IN_FIRST(a.row) - IN_FIRST(b.row) || a.i - b.i)
      .map((x) => x.row),
  );
}

/** A warning's legs, top to bottom: the spine's order, but for a liquidation's
 *  surplus, which stands below the amount seized, so the seizure is on the
 *  first line beside the debt it cleared (Miles, 31 Dec 2026; the same "Spine
 *  order"). */
const warningOrder = (legs: readonly SpineWarningLeg[]): SpineWarningLeg[] =>
  upward([...legs.filter((l) => l.surplus), ...legs.filter((l) => !l.surplus)]);

// ── Token row descriptor ────────────────────────────────────────────────────

export interface SpineTokenRow {
  /** Token symbol for the icon */
  symbol: string;
  /** Resolve the icon under a different symbol — a receipt token wearing its
   *  underlying's mark (see TokenChipIcon's iconOverride). */
  iconSymbol?: string;
  /** Token contract address — fallback for icon lookup via Trust Wallet CDN */
  address?: string;
  /** Arrow direction: left = toward wallet, right = toward protocol. Leave
   *  it unset for a CUSTODY move (a receipt-token transfer to or from another
   *  account): the two flanks are the two directions the spine has — out to
   *  the wallet, in to the protocol — and a transfer is neither. The row then
   *  draws no arrow and no flank value; pair it with `badge: "send"` and let
   *  the header say the amount and the counterparty. */
  direction?: "left" | "right";
  /** Optional flanking value shown beside the arrow */
  value?: number | string;
  /** The symbol printed after the flanking value (opt-in; the icon alone
   *  identifies the token elsewhere). */
  unit?: string;
  /** Whole units below a million on the flanking value (SpineVal `full`). */
  fullValue?: boolean;
  /** The flanking value as shown, where the family states amounts at its own
   *  precision. Wins over `fullValue`. Default: the compact spine form. */
  display?: string;
  /** Optional badge overlay on the token icon. "check"/"cross" are an
   *  event's own meaning (a collateral toggle); "send" is the custody mark —
   *  the paper plane in a small neutral disc, the asset changed hands. "swap" is the
   *  swap mark on a flow: a withdraw and swap, whose value left the position
   *  (rails-ops TO-DO-ui-jobs §15, D3). */
  badge?: "check" | "cross" | "send" | "swap";
  /** A Pendle PT or YT: the icon wears KindRing in Pendle's PT green or YT
   *  blue inside its box, under the corner badges, and the flank unit takes
   *  the same hue. */
  ring?: TokenKindRing;
  /** The icon opens the asset's panel (AssetPopover): its contract and, where
   *  the asset has a Rails page, the price row and the link to it. Opt-in per
   *  row; unset draws the bare icon. */
  popover?: boolean;
  /** When set, the flanking value renders as a click-to-edit input. Used by
   *  simulator cards so the spine values are interactive in sim mode. */
  onValueChange?: (v: number) => void;
  /** Decimals for the inline edit input (defaults to 4). */
  valueDecimals?: number;
  /** Inclusive upper bound for the inline edit input. */
  valueMax?: number;
  /** The leg's verb in the phone spine view's spoken label ("0.5 ETH
   *  withdrawn"). Unset reads by direction: the column's `flankCaptions`,
   *  else "to the wallet", "into the position". */
  verb?: string;
  /** The flanking amount opens a page (the place a pETH account row's
   *  tokens went; the pETH account behind a Polaris position's collateral
   *  move): href, tooltip, and `marked` for the hairline border. Unset draws
   *  the plain amount. */
  amountLink?: SpineAmountLink;
  /** The position side the flow moves (rails-ops decision 0075, points 6–7):
   *  the flank's line draws the rail map's strand in that side's colour,
   *  collateral or deposit blue, debt green, collateral paid in to a deposit
   *  violet. Unset where the family's data does not state the side: the thin
   *  neutral line. */
  side?: RailStrandSide;
}

/** One leg of a position swap, stacked on the swap node's right flank: the
 *  token and the amount it moved, given first. */
export interface SpineSwapLeg {
  symbol: string;
  address?: string;
  value: number;
}

/** The position axis a swap's legs sit on: both supplied (a collateral swap),
 *  both debt (a debt swap), or one of each (a repay with collateral). */
export type SpineSwapAxis = "supply" | "debt" | "mixed";

// ── Props ───────────────────────────────────────────────────────────────────

/** One leg of a warning event (a redemption, a liquidation): the token that
 *  left the position, drawn as a node with "→" and the magnitude on the
 *  right ("2 →" on the collateral, "6K →" on the debt it cleared). */
export interface SpineWarningLeg {
  /** The header's word for the leg ("Cleared"), for the spoken label. */
  label?: string;
  value: number;
  symbol: string;
  address?: string;
  /** The leg's side: "left" for the collateral taken out of the position,
   *  "right" (the default) for the debt cleared (rails-ops TO-DO-ui-jobs.md
   *  item 408). */
  direction?: "left" | "right";
  /** A service line's amount (interest applied, a redistribution's share):
   *  the protocol moved it, no other address acted, so its flank keeps the
   *  thin neutral line where another address's act draws the cased one
   *  (rails-ops decision 0075, points 6 and 8). */
  service?: boolean;
  /** What a liquidation left over for the owner: drawn below the amount seized
   *  (`warningOrder`). */
  surplus?: true;
}

/** The words each flank's legs take in the phone spine view's spoken label,
 *  where a family's flanks are not the wallet and the position (a pETH
 *  account's trade: "to the wallet", "from the wallet"). */
export interface SpineFlankCaptions {
  left?: string;
  right?: string;
}

export interface SpineColumnProps {
  /** The flanks' words in the spoken label. Unset reads "to the wallet" and
   *  "into the position". */
  flankCaptions?: SpineFlankCaptions;
  /** icon="swap" only — the legs, drawn beside the node. */
  swapLegs?: SpineSwapLeg[];
  /** icon="swap" only — tints the glyph in the Lifetime flows tower's hues.
   *  Unset draws the mixed, two-tone glyph. */
  swapAxis?: SpineSwapAxis;
  /** Token rows: 1 for single-asset events, 2 for dual-asset (collateral+debt,
   *  swap), collateral first. Drawn by `bottomUp`. */
  tokens?: SpineTokenRow[];
  /** Semantic icon override — replaces token icons entirely */
  icon?: SpineIcon;
  /** icon="market" only: what the note's node names. Default "rate". */
  noteGlyph?: SpineNoteGlyph;
  /** icon="protocol-change" only: the changed setting's family (see SpineIcon).
   *  Default "sliders". */
  changeGlyph?: ChangeGlyph;
  /** icon="protocol-change" only: the glyph in the warning tone, the line
   *  unchanged. */
  changeTone?: Tone;
  /** The event was executed by a third party (someone other than the position
   *  owner): the node takes the third party's badge (`actor`) on the token
   *  icons rather than replacing them. When there are no token rows to draw,
   *  falls back to the standalone `external` glyph so a card never renders a
   *  blank spine slot. */
  externalParty?: boolean;
  /** Tone of a warning event — "caution" (orange) for a change to the
   *  owner's position the owner did not make (a redemption, every routine
   *  adverse event); "critical" (red) for terminal events (liquidation). The
   *  legs' magnitudes, a closed group's dotted stretch and the lead-in dot
   *  take it. Defaults
   *  to "caution". See color-grammar.md §5. */
  warningTone?: Tone;
  /** Optional hover/tap tip on a warning node: what the kind means. */
  warningTip?: ReactNode;
  /** icon="warning" only: the legs, collateral first, then the debt, drawn
   *  bottom to top (the collateral below, the debt above), each a node
   *  pointing out of the position. Unset, the legs the card's header
   *  publishes (`usePublishSpineLegs`) are drawn; with neither, the triangle
   *  stands in. */
  warningLegs?: SpineWarningLeg[];
  /** icon="rate-change", "delegate", or a rate note's "market": the rate before and after (%). The
   *  right flank, where a row's leg numbers stand, states the rate after
   *  ("0.50%") in a rate pill with no sign, an up or down arrow beside the
   *  node where the rate moved from a prior rate. Unset, the glyph carries
   *  the arrow alone. With `tokens` (an opening), the % node stands below the
   *  token rows with the rate on its flank. */
  rateSpan?: [number, number];
  /** The flank's arrow where a group's members set it: "up" or "down" when
   *  every change went that way, "both" (a neutral double-headed arrow)
   *  otherwise. Overrides the direction `rateSpan` gives. */
  rateMoves?: "up" | "down" | "both";
  /** Who set the flank's rate: a delegate, governance (a market note's rate
   *  governance set) or the protocol's formula. Any of the three draws the
   *  pill in pink and gives the rate node its badge (third party, governance,
   *  protocol): the rate-change icon, a rate note, or the % leg under token
   *  rows, whose discs stay the row's actor's. Unset, the neutral pill of an
   *  owner's rate. */
  rateTone?: "delegate" | "governance" | "formula";
  /** Who acted: the badge in the node's top-left corner, for every node of the
   *  row. Unset reads it from the row: `rateTone` on a rate node, then a third party's act (`dotted`, `externalParty`, a row
   *  whose card names another actor, a warning node), and a market note's
   *  node is the protocol's; otherwise the owner, who draws no badge. */
  actor?: SpineActor;
  /** The receipt the flank's rate traces: `echo` where another figure on the
   *  card registers it (the detail grid's rate). */
  rateProv?: { info: Provenance; value: string; echo?: boolean };
  /** The receipt of `rateSpan`'s first rate, where a run's row beside a pane
   *  states both (event-card.tsx). */
  rateBeforeProv?: { info: Provenance; value: string };
  /** Direction for rate-change arrow (none drawn when unset) or delegate
   *  badge */
  iconDirection?: "up" | "down";
  /** The event, or the group's events, were not actioned by the owner (a
   *  third party's, or the protocol's): the line runs dotted from this node
   *  to the next, in the warning tone or the neutral ink (mobile decision 18).
   *  A warning node, `externalParty` and a row whose card names another actor
   *  (`SpineRowSlot.byOwner` false) are dotted without it. */
  dotted?: boolean;
  /** The boundary card: the events before the oldest drawn row, a dotted
   *  stretch inside the row below the node. */
  undrawn?: boolean;
  /** The last node on the spine: the list's line ends at it
   *  (`data-spine-end`). */
  isLast: boolean;
  /** THE TIP OF THE TIMELINE — the newest event — and the one thing that
   *  draws the pulsing dot: a lead-in line and the dot above the node, which
   *  is the top row (newest first, the only order a timeline has).
   *
   *  The dot marks the newest event, never a list position: the boundary
   *  glyph, the oldest row and a pinned card never carry it. Undefined reads
   *  <SpineTipContext>, which the shared timeline provides around the newest
   *  row alone; null refuses it. */
  tip?: SpineTip | null;
  /** The node alone, no padding above it and no stretch of line below: a
   *  phone note row's node, drawn above its card (note-gap.tsx). */
  bare?: boolean;
  /** The setting this row changes, where it moves nothing else: its mark
   *  stands in the word's place (`SpinePill.mark`). Unset, a pure rate or
   *  delegate row (`icon`) takes its mark from the icon. A row that also
   *  moves a token names the setting's part of its word in `markWord`. */
  mark?: SpineMark;
  /** The part of the row's word the mark stands for ("Enabled as
   *  collateral" on "Supplied · Enabled as collateral"): the word drops it
   *  and the mark takes it as its tooltip. */
  markWord?: string;
  /** The event's word beside the node: text right of an
   *  unbroken spine, the flows run out to the flanks on plain lines. Set by the event card
   *  for a row whose head states a word; a row with none keeps its glyph. */
  pill?: SpinePill | null;
  /** icon="cooldown" only: the time left, beside the spur where a rate stands. */
  flankText?: ReactNode;
  /** Draw only the pill's word, with the actor's badge and the warning's
   *  tip: the event card places it first on T1's line. */
  wordOnly?: boolean;
  /** With `wordOnly`, whose word stands outside the row: the row's spine runs
   *  dotted for a third party. */
  rowDotted?: boolean;
}

export type SpineTip = "above";

/** Which end of the newest row the pulsing dot sits at, provided by the
 *  shared timeline around that ONE row — or around whatever stands in the head
 *  slot above it instead: the live window row, else a live market-note row.
 *  The protocol cards pass `isLast` through to <SpineColumn> without knowing
 *  about the tip, so it reaches the column this way; a column with an explicit `tip`
 *  ignores the context. */
export const SpineTipContext = createContext<SpineTip | null>(null);

/** A warning event's legs, published by the card's header for the card's
 *  spine: the header (ChainTruthRow, a family's own) holds the amounts, the
 *  card's SpineColumn draws them. EventCard provides it. */
export const SpineLegsContext = createContext<{
  legs: SpineWarningLeg[] | null;
  setLegs: (legs: SpineWarningLeg[] | null) => void;
} | null>(null);

const legsKey = (legs: SpineWarningLeg[] | null) =>
  legs ? legs.map((l) => `${l.symbol}|${l.address ?? ""}|${l.value}`).join(";") : "";

/** The state EventCard holds for SpineLegsContext. */
export function useSpineLegsState() {
  const [legs, setLegsState] = useState<SpineWarningLeg[] | null>(null);
  const setLegs = (next: SpineWarningLeg[] | null) =>
    setLegsState((prev) => (legsKey(prev) === legsKey(next) ? prev : next));
  return { legs, setLegs };
}

/** Hand a warning event's legs to the card's spine (no-op outside a card). */
export function usePublishSpineLegs(legs: SpineWarningLeg[] | null) {
  const ctx = useContext(SpineLegsContext);
  const setLegs = ctx?.setLegs;
  const key = legsKey(legs);
  // Before paint, so the node never draws its fallback first.
  useLayoutEffect(() => {
    setLegs?.(legs);
    // `key` stands for `legs`: a new array with the same legs is no change.
  }, [setLegs, key]);
}

// ── Icon SVGs ───────────────────────────────────────────────────────────────

function WarningIcon({ size, color = "var(--tone-caution)" }: { size: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={WARNING_TRIANGLE_PATH} />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

/** A setting mark's glyph, 14px in the muted ink: the % of a rate change,
 *  the person with a plus or a minus, the e-mode stack, the shield (slashed
 *  where the reserve stopped counting as collateral). */
function SettingGlyph({ mark }: { mark: SpineMark }) {
  const g = { size: 14, strokeWidth: 2, color: "var(--color-rb-500)", "aria-hidden": true } as const;
  switch (mark) {
    case "rate":
      return <RateIcon size={13} />;
    case "delegate-join":
      return <UserPlus {...g} />;
    case "delegate-leave":
      return <UserMinus {...g} />;
    case "emode":
      return <Layers {...g} />;
    case "collateral-on":
      return <Shield {...g} />;
    case "collateral-off":
      return <ShieldOff {...g} />;
  }
}

function RateIcon({ size, color = "var(--color-rb-500)" }: { size: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="19" y1="5" x2="5" y2="19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </svg>
  );
}

/** The paper plane (Lucide `send`) — the custody mark. Drawn at its native 45°:
 *  on the spine a HORIZONTAL glyph is a flow arrow (left to the wallet, right
 *  into the protocol), and a transfer is neither, so the plane keeps its tilt
 *  and sits in a disc rather than on a flank. Stroke inherits `currentColor`. */
function SendGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
      <path d="m21.854 2.147-10.94 10.939" />
    </svg>
  );
}

/** The swap mark — two offset harpoons, one each way. Not the full ⇄, which is
 *  the mixed-folder badge (lib/shared/run-folders.tsx). */
function SwapGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5h22l-6-6" />
      <path d="M27 19.5H5l6 6" />
    </svg>
  );
}

/** The swap's axis hues, the flanks' strands: blue the supplied side,
 *  green the debt. */
const AXIS_BLUE = "var(--strand-collateral)";
const AXIS_GREEN = "var(--strand-debt)";

/** The swap node — lucide `arrow-down-up` turned 45°, bare: a disc at token
 *  size read as one more asset on the spine (rails-ops TO-DO-ui-jobs §19). The
 *  arrows take the axis the legs sit on — both blue for a collateral swap,
 *  both green for a debt swap, and for a repay with collateral the down arrow
 *  blue (the aTokens given) and the up arrow green (the debt repaid). */
function SwapIcon({ size, axis = "mixed" }: { size: number; axis?: SpineSwapAxis }) {
  const down = axis === "debt" ? AXIS_GREEN : AXIS_BLUE;
  const up = axis === "supply" ? AXIS_BLUE : AXIS_GREEN;
  const glyph = Math.round(size * 0.8);
  return (
    <div
      className="flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label="Swap"
      data-swap-mark="node"
      data-swap-axis={axis}
    >
      <svg
        width={glyph}
        height={glyph}
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ transform: "rotate(45deg)" }}
        aria-hidden="true"
      >
        <g stroke={down}>
          {SWAP_MARK_PATHS.down.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g stroke={up}>
          {SWAP_MARK_PATHS.up.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
    </div>
  );
}

/** The swap's legs on the node's right flank, one row each, given first: the
 *  token, then the compact amount. */
function SwapLegs({ legs, tight }: { legs: SpineSwapLeg[]; tight?: boolean }) {
  const unreadOf = useUnreadTokenOf();
  return (
    <span
      className={`justify-self-start pl-1 flex flex-col gap-1${tight ? " pt-1" : ""}`}
      style={tight ? undefined : { gridColumn: "4 / 6" }}
      data-swap-legs=""
    >
      {legs.map((leg, i) => {
        const unread = unreadOf(leg.address, leg.symbol);
        const txt = fmtSpine(leg.value);
        return (
          <span key={i} className="inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap">
            <TokenChipIcon symbol={leg.symbol} address={leg.address} size={20} />
            {txt && unread ? <UnreadDash token={unread} /> : txt}
          </span>
        );
      })}
    </span>
  );
}

/** Custody badge — the plane in a small neutral disc, overlaid bottom-right of
 *  the token icon: the asset was transferred to or from another account. A
 *  row carries one of check / cross / swap / send in that corner; the actor's
 *  badge takes the top-left. Neutral rb fill: a transfer is not a loss, not a
 *  gain, and not a verdict about who acted.
 *
 *  Every corner badge draws its 2px ring of page ground as a box-shadow,
 *  outside the disc, so the glyph has the whole disc. */
function SendBadge({ size }: { size: number }) {
  const r = Math.round(size * 0.48);
  return (
    <div
      className="absolute bottom-0 right-0 rounded-full flex items-center justify-center text-white"
      style={{
        width: r,
        height: r,
        backgroundColor: "var(--color-rb-500)",
        boxShadow: "0 0 0 2px var(--spine-ground, var(--background))",
      }}
    >
      <SendGlyph size={Math.round(r * 0.58)} />
    </div>
  );
}

/** Swap badge — the harpoons in a small neutral disc on a token that left the
 *  position through an order, beside the flank value it keeps. Same corner and
 *  rule as the custody badge. */
function SwapBadge({ size }: { size: number }) {
  const r = Math.round(size * 0.48);
  return (
    <div
      className="absolute bottom-0 right-0 rounded-full flex items-center justify-center text-white"
      style={{
        width: r,
        height: r,
        backgroundColor: "var(--color-rb-500)",
        boxShadow: "0 0 0 2px var(--spine-ground, var(--background))",
      }}
      role="img"
      aria-label="Swap"
      data-swap-mark="flow"
    >
      <SwapGlyph size={Math.round(r * 0.62)} />
    </div>
  );
}

/** lucide `fingerprint-pattern` (not in the installed lucide-react): a touch. */
function TouchIcon({ size, color = "var(--color-rb-500)" }: { size: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <path d="M2 12a10 10 0 0 1 18-6" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </svg>
  );
}

function DirectionArrow({ direction, size }: { direction: "up" | "down"; size: number }) {
  const color = direction === "up" ? "var(--color-positive)" : "var(--tone-critical)";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={{ stroke: color }}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {direction === "up" ? (
        <>
          <path d="M12 19V5" />
          <path d="m5 12 7-7 7 7" />
        </>
      ) : (
        <>
          <path d="M12 5v14" />
          <path d="m19 12-7 7-7-7" />
        </>
      )}
    </svg>
  );
}

/** A group's rate arrow where its changes went both ways: one vertical shaft
 *  with a head at each end, in the spine's neutral ink. */
function BothWaysArrow({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-rb-500)"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v18" />
      <path d="m7 8 5-5 5 5" />
      <path d="m7 16 5 5 5-5" />
    </svg>
  );
}

/** A rate set where none stood before (an opening) or left where it was: a
 *  level arrow pointing to the figure, in the spine's neutral ink. */
function SetArrow({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-rb-500)"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

/** One-person glyph for delegation (batch manager join/leave) events */
function UserIcon({ size, color = "var(--color-rb-500)" }: { size: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

/** Who acted, as a disc `size` across: the person glyph for a third party and
 *  the gavel for governance on party pink, the cog for the protocol on the
 *  spine's neutral ink. A page's key draws the same disc in its words. */
export function ActorMark({ size, actor }: { size: number; actor: Exclude<SpineActor, "owner"> }) {
  const g = Math.round(size * 0.6);
  return (
    <span
      className="flex items-center justify-center rounded-full text-white"
      style={{
        width: size,
        height: size,
        backgroundColor: actor === "protocol" ? "var(--color-rb-500)" : "var(--color-pink-500)",
      }}
    >
      {actor === "third-party" ? (
        <UserGlyph size={g} />
      ) : actor === "governance" ? (
        <GavelGlyph size={g} />
      ) : (
        <Settings2 size={g + 1} strokeWidth={2.5} aria-hidden="true" />
      )}
    </span>
  );
}

/** Who acted, overlaid top-left of the node (ui-jobs 408), as `ActorMark`. The
 *  owner draws none.
 *  The top-left corner is the actor's alone; check / cross / send / swap keep
 *  the bottom-right. The badge sits off the node, 12px to the left and 2px
 *  up, so the node's own glyph stays whole under it. */
function ActorBadge({
  size,
  actor,
  at = { top: -2, left: -12 },
}: {
  size: number;
  actor: SpineActor;
  at?: { top: number; left: number | string };
}) {
  if (actor === "owner") return null;
  return (
    <div
      className="absolute rounded-full"
      style={{ ...at, boxShadow: "0 0 0 2px var(--spine-ground, var(--background))" }}
      data-spine-actor-badge={actor}
    >
      <ActorMark size={Math.round(size * 0.5)} actor={actor} />
    </div>
  );
}

/** Green circle with white checkmark — overlaid bottom-right of token icon */
function CheckBadge({ size }: { size: number }) {
  const r = Math.round(size * 0.48);
  return (
    <div
      className="absolute bottom-0 right-0 rounded-full flex items-center justify-center"
      style={{
        width: r,
        height: r,
        backgroundColor: "var(--color-positive)",
        boxShadow: "0 0 0 2px var(--spine-ground, var(--background))",
      }}
    >
      <svg width={r * 0.6} height={r * 0.6} viewBox="0 0 12 12" fill="none">
        <path d="M2.5 6.5L5 9L9.5 3.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Red circle with white X — overlaid bottom-right of token icon */
function CrossBadge({ size }: { size: number }) {
  const r = Math.round(size * 0.4);
  return (
    <div
      className="absolute bottom-0 right-0 rounded-full flex items-center justify-center"
      style={{
        width: r,
        height: r,
        backgroundColor: "var(--tone-critical)",
        boxShadow: "0 0 0 2px var(--spine-ground, var(--background))",
      }}
    >
      <svg width={r * 0.55} height={r * 0.55} viewBox="0 0 12 12" fill="none">
        <path d="M3 3L9 9M9 3L3 9" stroke="white" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/** Pulsing dot for the newest event in an active timeline — color matches
 *  spine tint. The ping draws the eye to the live tip: three pings, then the
 *  dot holds still (`.ping-thrice`, globals.css); no ring under reduced
 *  motion (globals.css). */
export function PulsingDot({ dotClass = "bg-green-400", side }: { dotClass?: string; side: SpineTip }) {
  return (
    <div className="relative flex items-center justify-center" style={{ width: 10, height: 10 }} data-spine-tip={side}>
      <span
        className={`absolute inline-flex h-full w-full rounded-full ${dotClass} opacity-50 animate-ping ping-thrice`}
      />
      <span className={`relative inline-flex rounded-full h-2 w-2 ${dotClass}`} />
    </div>
  );
}

/** The phone spine view's spoken legs, for the card button's name: "7,500
 *  BOLD repaid, 2 rETH withdrawn". */
function spokenLegs(
  rows: SpineTokenRow[],
  unreadOf: ReturnType<typeof useUnreadTokenOf>,
  captions?: SpineFlankCaptions,
): string | null {
  const legs = rows.flatMap((r) => {
    if (unreadOf(r.address, r.symbol)) return [];
    const v = typeof r.value === "string" ? parseFloat(r.value) : r.value;
    if (v == null || !isFinite(v) || v === 0) return [];
    const verb =
      r.verb ??
      (r.direction === "left"
        ? (captions?.left ?? "to the wallet")
        : r.direction === "right"
          ? (captions?.right ?? "into the position")
          : "");
    return [`${spokenAmount(v)} ${r.symbol} ${verb}`.trim()];
  });
  return legs.length ? legs.join(", ") : null;
}

/** The spine view's spoken legs for a warning node: "0.631 WETH cleared,
 *  1,177 BOLD reduced". The left flank then the right, each top to bottom as
 *  drawn. */
function spokenWarningLegs(legs: SpineWarningLeg[], unreadOf: ReturnType<typeof useUnreadTokenOf>): string | null {
  const drawn = warningOrder(legs);
  const left = (l: SpineWarningLeg) => l.direction === "left";
  const said = [...drawn.filter(left), ...drawn.filter((l) => !left(l))].flatMap((l) =>
    !unreadOf(l.address, l.symbol) && isFinite(l.value) && l.value !== 0
      ? [`${spokenAmount(Math.abs(l.value))} ${l.symbol}${l.label ? ` ${l.label.toLowerCase()}` : ""}`]
      : [],
  );
  return said.length ? said.join(", ") : null;
}

/** A warning leg's magnitude: "—" for a token whose decimals did not load, null
 *  where the event moved none. */
function warningFigure(leg: SpineWarningLeg, unreadOf: ReturnType<typeof useUnreadTokenOf>): ReactNode {
  if (!isFinite(leg.value) || leg.value === 0) return null;
  const unread = unreadOf(leg.address, leg.symbol);
  return unread ? <UnreadDash token={unread} /> : fmtHeaderMagnitude(Math.abs(leg.value), leg.symbol);
}

/** A taken leg's ring: its stroke and the ground left between it and the token. */
/** A warning leg's ring around its token icon, and the gap inside it. */
export const RING_WIDTH = 2;
export const RING_GAP = 2;

/** A warning event's legs, one node each: the token, its arrow, and the
 *  magnitude in the event's tone. Each leg takes the side the custody row's
 *  rule gives it (standards/detail-page-anatomy.md): the collateral taken
 *  leaves the position on the left, the debt cleared goes in on the right, so
 *  a redemption reads as a withdraw plus a repay (rails-ops TO-DO-ui-jobs.md
 *  item 408). Drawn in the spine's order (`warningOrder`): the collateral
 *  below, the debt above.
 *
 *  A leg wears a ring in the tone's ink at the node size, the token drawn
 *  smaller inside it with a gap of page ground, so the node's footprint and
 *  the line's halo hold (ui-jobs 331). A node is an order the actor gave
 *  (redeem ETH for LUSD, seize the collateral), never what the order left
 *  behind: Liquity V1's redemption surplus drew here as a locked node until
 *  Miles ruled it out (20 Oct 2026); it is the head's clause and the sheet's. */
function WarningLegNodes({
  legs,
  tone,
  filterable,
  actor,
}: {
  legs: SpineWarningLeg[];
  tone: Tone;
  filterable: boolean;
  actor: SpineActor;
}) {
  const scale = useTimelineScale();
  const unreadOf = useUnreadTokenOf();
  return (
    <div className="flex flex-col gap-y-1 items-center" data-spine-legs={legs.length}>
      {warningOrder(legs).map((leg, i) => {
        const txt = warningFigure(leg, unreadOf);
        const left = leg.direction === "left";
        const figure = txt ? (
          <span
            className={`text-sm font-semibold whitespace-nowrap ${left ? "justify-self-end pr-5" : "justify-self-start pl-5"} ${WARNING_TONE_TEXT[tone]}`}
            data-spine-leg-value=""
          >
            {txt}
          </span>
        ) : (
          <span />
        );
        const arrow = (
          <ArrowFromDot direction={left ? "left" : "right"} size={scale.arrowSize} color={SPINE_COLORS[tone]} />
        );
        return (
          <div key={i} className="spine-grid" data-spine-leg={left ? "left" : "right"}>
            {left ? (
              <>
                {figure}
                {arrow}
              </>
            ) : (
              <>
                <span />
                <span />
              </>
            )}
            <span
              className="relative flex items-center justify-center rounded-full shrink-0"
              style={{
                width: scale.tokenSize,
                height: scale.tokenSize,
                border: `${RING_WIDTH}px solid ${SPINE_COLORS[tone]}`,
              }}
              data-spine-ring={tone}
            >
              <TokenChipIcon
                symbol={leg.symbol}
                address={leg.address}
                size={scale.tokenSize - 2 * (RING_WIDTH + RING_GAP)}
                filterable={filterable}
              />
              {/* One actor badge per event, on its top leg (rails-ops
                  TO-DO-ui-jobs.md item 408). */}
              {i === 0 && <ActorBadge size={scale.tokenSize} actor={actor} />}
            </span>
            {left ? (
              <>
                <span />
                <span />
              </>
            ) : (
              <>
                {arrow}
                {figure}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── SpineColumn ─────────────────────────────────────────────────────────────

/** A rate the inspector can pick stands above the row's phone toggle
 *  (event-card.tsx, z-20), so a tap on it opens its receipt; a tap beside it
 *  falls through to the toggle. */
const RATE_LIFT =
  "max-sm:has-[[data-prov-pickable]]:z-30 max-sm:has-[[data-prov-pickable]]:pointer-events-none max-sm:[&_[data-prov-pickable]]:pointer-events-auto";

export function SpineColumn({
  tokens,
  swapLegs,
  swapAxis,
  icon,
  noteGlyph = "rate",
  changeGlyph = "sliders",
  changeTone,
  externalParty,
  warningTone = "caution",
  warningTip,
  warningLegs,
  iconDirection,
  rateSpan,
  rateMoves,
  rateTone,
  rateProv,
  actor: actorProp,
  dotted,
  undrawn,
  isLast,
  tip,
  bare,
  flankCaptions,
  pill: pillGiven,
  flankText,
  wordOnly,
  rowDotted,
}: SpineColumnProps) {
  const scale = useTimelineScale();
  const pane = useEventPane();
  const contextTip = useContext(SpineTipContext);
  const effectiveTip: SpineTip | null = tip !== undefined ? tip : contextTip;
  const unreadOf = useUnreadTokenOf();
  // The row: its controls take the legs for their name, and where the whole
  // row is the card's click target the token chips drop their filter click.
  const spineRow = useSpineRow();
  const rowTarget = !!spineRow?.target;
  // The room a phone's caption stands in; a row with its word beside it has
  // no caption.
  const captionFoot = spineRow?.titled ? "" : "max-sm:min-h-9";
  // A warning node's legs: the card's own, else the ones its header published.
  const publishedLegs = useContext(SpineLegsContext)?.legs ?? null;
  const adverseLegs = icon === "warning" ? (warningLegs ?? publishedLegs) : null;
  const legs = !spineRow?.legsId
    ? null
    : !icon && tokens?.length
      ? spokenLegs(tokens, unreadOf, flankCaptions)
      : adverseLegs?.length
        ? spokenWarningLegs(adverseLegs, unreadOf)
        : icon === "swap" && swapLegs?.length
          ? swapLegs
              .filter((l) => !unreadOf(l.address, l.symbol))
              .map((l) => `${spokenAmount(l.value)} ${l.symbol}`)
              .join(", ") || null
          : null;
  // The legs as spoken, for the row's controls to name themselves with.
  const legsEl = spineRow?.legsId && legs && (
    <span id={spineRow.legsId} hidden>
      : {legs}
    </span>
  );
  // ── The spine is never empty; the icon states WHY there is no flow ────────
  //
  // A card reaches this component with no token rows for many reasons unrelated
  // to each other — a zero-delta adjust, a seizure, an NFT lifecycle row, an
  // ownership handover — and every one of them used to render an empty slot: a
  // hole in the timeline where the spine's own glyph should be. So the fallback
  // is resolved here, once, rather than in each of the ~19 cards.
  //
  // Order matters. An explicit `icon` always wins (liquidation stays a red
  // triangle no matter who pulled the trigger). Then `externalParty` beats the
  // zero-delta default: on a third-party row that moved nothing, WHO acted is
  // the more informative fact, and it is the only fact the card still has to
  // show. Only a row that is neither falls through to `no-change`.
  const effectiveIcon: SpineIcon | undefined =
    icon ?? (tokens?.length ? undefined : externalParty ? "external" : "no-change");
  // The node's halo takes the timeline's ground (`--spine-ground`,
  // else the page's): the list's line
  // (spine-line.tsx) stops 4px short of a token or a bare glyph.
  const ground = "var(--spine-ground, var(--background))";

  // The lead-in dot takes a warning event's tone. The line is the list's
  // (spine-line.tsx): solid neutral ink beside what the owner actioned, dotted
  // beside what they did not, in the tone (mobile decision 18). The node marks
  // it (`data-spine-dotted`); the boundary's stretch the row draws itself.
  // A third party's act (`dotted`, `externalParty`, a row whose card names
  // another actor) runs dotted in the party pink; a warning keeps its tone.
  const effectiveColor = effectiveIcon === "warning" ? warningTone : "default";
  const byParty = !!dotted || !!externalParty || spineRow?.byOwner === false;
  // Who acted: the badge in the node's top-left corner. A warning is a change the
  // owner did not make (a redemption, a liquidation): a third party's.
  // `rateTone` names who set the rate, so it badges the rate node alone: an
  // icon node (a rate change, a rate note) and the % leg under token rows.
  // Token rows read the row's own third-party signals. An explicit `actor`
  // speaks for the whole row.
  const ownActor: SpineActor =
    actorProp ??
    (byParty || effectiveIcon === "warning" ? "third-party" : effectiveIcon === "market" ? "protocol" : "owner");
  const rateActor: SpineActor =
    actorProp ??
    (rateTone === "delegate"
      ? "third-party"
      : rateTone === "governance"
        ? "governance"
        : rateTone === "formula"
          ? "protocol"
          : ownActor);
  const actor: SpineActor = effectiveIcon ? rateActor : ownActor;
  // The nodes that state an event take the badge; the people node of a third
  // party with nothing to draw is the mark already, a delegation's node keeps
  // its join/leave badge, and the boundary, the state card and the live
  // window are no one's act.
  const NO_BADGE: (SpineIcon | undefined)[] = [
    "external",
    "delegate",
    "live-window",
    "cooldown",
    "moment",
    "boundary",
    "none",
  ];
  const badged = !NO_BADGE.includes(effectiveIcon);
  const shownActor: SpineActor = badged ? actor : "owner";
  // A disc stands inset in its token-sized box, so its badge comes in with it.
  const discInset = (scale.tokenSize - MARK_DISC) / 2;
  const discBadgeAt =
    effectiveIcon && !isBareIcon(effectiveIcon) ? { top: discInset - 2, left: discInset - 12 } : undefined;
  /** A glyph with the actor's badge in its corner. */
  const withBadge = (glyph: ReactNode) =>
    shownActor === "owner" ? (
      glyph
    ) : (
      <div className="relative">
        {glyph}
        <ActorBadge size={scale.tokenSize} actor={shownActor} at={discBadgeAt} />
      </div>
    );
  const isDotted = byParty || !!undrawn || effectiveIcon === "warning";
  const lineInk: SpineInk = effectiveIcon === "warning" ? warningTone : byParty ? "party" : "default";
  const spineRgb = SPINE_COLORS[isDotted ? lineInk : "default"];
  const dotClass = DOT_COLORS[effectiveColor];
  const nodeAttrs = {
    ...(isDotted ? { "data-spine-dotted": lineInk } : {}),
    ...(badged ? { "data-spine-badge": shownActor } : {}),
    ...(isLast ? { "data-spine-end": "" } : {}),
  };
  const spineEl = undrawn && isLast && (
    <div
      className="absolute left-1/2 w-px -translate-x-1/2"
      style={{
        top: 0,
        bottom: 8,
        backgroundImage: `linear-gradient(to bottom, ${spineRgb} 50%, transparent 50%)`,
        backgroundSize: "1px 6px",
      }}
    />
  );

  // The tip above: a lead-in line and the pulsing dot above the newest event's
  // node — absolutely positioned so it doesn't push the icon down. Drawn by
  // `tip` alone.
  const leadIn = effectiveTip === "above" && (
    <div
      className="absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center"
      style={{ bottom: "100%", paddingBottom: 4 }}
    >
      <PulsingDot dotClass={dotClass} side="above" />
      <div className="w-px" style={{ height: 12, backgroundColor: spineRgb }} />
    </div>
  );
  const T = scale.tokenSize;
  /** A node row: the glyph on the spine, and what stands on its right flank
   *  (two empty cells unless given). The grid is `.spine-grid`; a row with a
   *  word has its flanks in the pill grid, so its node is the glyph alone. */
  const nodeRow = (glyph: ReactNode, right?: ReactNode) =>
    pill ? withBadge(glyph) : <NodeRow glyph={withBadge(glyph)} right={right} />;
  const rateLift = rateProv != null;
  /** The right flank of a rate node: the rate after, to two decimals, at the
   *  leg values' x (`SpineVal`'s pl-5); the arrow column points up or down
   *  where the rate moved from a prior rate, and stays empty with none.
   *  data-spine-rate carries the direction. */
  const rateFlank = ([before, after]: [number, number], tight = false) => {
    const delta = after - before;
    const moved = before > 0 && Math.abs(delta).toFixed(2) !== "0.00";
    const direction = rateMoves ?? (!moved ? "flat" : delta > 0 ? "up" : "down");
    const text = `${after.toFixed(2)}%`;
    const pill = (body: ReactNode) =>
      rateTone ? <DelegateRatePillShell>{body}</DelegateRatePillShell> : <RatePillShell>{body}</RatePillShell>;
    const arrow =
      direction === "flat" ? (
        tight ? (
          <SetArrow size={Math.round(scale.arrowSize * 0.7)} />
        ) : (
          <span />
        )
      ) : direction === "both" ? (
        <BothWaysArrow size={Math.round(scale.arrowSize * 0.7)} />
      ) : (
        <DirectionArrow direction={direction} size={Math.round(scale.arrowSize * 0.7)} />
      );
    return (
      <>
        {tight ? <FlankSlot w={FLANK_ICON_SLOT}>{arrow}</FlankSlot> : arrow}
        <span
          className={`justify-self-start whitespace-nowrap leading-[0] tabular-nums ${rateLift ? `relative ${RATE_LIFT} ` : ""}${tight ? "" : "pl-5"}`}
          style={tight ? { marginLeft: FLANK_GAP } : undefined}
          data-spine-rate={direction}
        >
          {pill(
            rateProv ? (
              <Prov echo={rateProv.echo} info={rateProv.info} value={rateProv.value}>
                {text}
              </Prov>
            ) : (
              text
            ),
          )}
        </span>
      </>
    );
  };
  // A quiet row draws in the pill's grid whatever its row: its glyph in the
  // disc, or its flows where it moved tokens.
  const isQuiet = !!effectiveIcon && QUIET_ICONS.has(effectiveIcon);
  const quiet =
    isQuiet && !(effectiveIcon === "market" && tokens?.length)
      ? quietGlyph(effectiveIcon, noteGlyph, changeGlyph, changeTone)
      : null;
  const pill: SpinePill | null | undefined = pillGiven ?? (isQuiet ? { words: "", tone: "owner" } : undefined);
  const disc = (glyph: ReactNode, hook: string | undefined, name?: string) => {
    const mark = (
      <span
        {...(name ? { role: "img", "aria-label": name } : { "aria-hidden": true })}
        className="spine-mark"
        style={{ width: MARK_DISC, height: MARK_DISC }}
        data-spine-mark={hook}
      >
        {glyph}
      </span>
    );
    return name ? <RevealTip tip={name}>{mark}</RevealTip> : mark;
  };
  // Over its row on a phone the node stands alone, centred on the line.
  if (quiet && bare && !pillGiven) return <div className="flex justify-center">{disc(quiet, effectiveIcon)}</div>;
  // The node: a glyph that states why there is no flow, else the token rows.
  const node: ReactNode = (() => {
    switch (effectiveIcon) {
      case undefined:
        return null;
      case "warning": {
        // The legs as nodes; the triangle only where the event names none.
        const legs = adverseLegs?.length ? (
          <WarningLegNodes legs={adverseLegs} tone={warningTone} filterable={!rowTarget} actor={shownActor} />
        ) : (
          nodeRow(<WarningIcon size={T} color={SPINE_COLORS[warningTone]} />)
        );
        return warningTip ? <RevealTip tip={warningTip}>{legs}</RevealTip> : legs;
      }
      case "swap":
        return nodeRow(
          <SwapIcon size={T} axis={swapAxis} />,
          swapLegs?.length ? <SwapLegs legs={swapLegs} /> : undefined,
        );
      case "moment":
        // The state card's node: a clock in the boundary's neutral ink. The
        // card states a moment, which no transaction made.
        return nodeRow(
          <Clock size={T} strokeWidth={1.25} absoluteStrokeWidth color="var(--color-rb-500)" aria-hidden="true" />,
        );
      case "boundary":
        // The boundary row's node: a stack (lucide `layers`) standing for the
        // events before the oldest drawn row. Neutral ink, no pulse.
        return nodeRow(
          <Layers size={T} strokeWidth={1.25} absoluteStrokeWidth color="var(--color-rb-500)" aria-hidden="true" />,
        );
      case "none":
        // A group with no asset legs, or the boundary card: no node.
        return null;
      case "market":
      case "protocol-change":
      case "cooldown":
      case "live-window":
        // Drawn in the row's grid under the pill (`quietGlyph`).
        return null;
      default: {
        // An event with no amount: its glyph in the disc, in a box the size
        // of a token, so the row stands as tall as one with a token.
        const mark = (
          <div className="flex items-center justify-center" style={{ width: T, height: T }}>
            {disc(circledGlyph(effectiveIcon, iconDirection), effectiveIcon)}
          </div>
        );
        const rate = effectiveIcon === "rate-change" || effectiveIcon === "delegate";
        const arrow = (effectiveIcon === "rate-change" || effectiveIcon === "emode") && iconDirection;
        return nodeRow(
          mark,
          rate && rateSpan ? (
            rateFlank(rateSpan)
          ) : arrow ? (
            <>
              <DirectionArrow direction={arrow} size={Math.round(scale.arrowSize * 0.7)} />
              <span />
            </>
          ) : undefined,
        );
      }
    }
  })();
  // The disc carries the timeline's ground, and the line runs into it; a bare
  // glyph and a token stand clear of the line on a ground of their own.
  const halo: CSSProperties =
    effectiveIcon && !isBareIcon(effectiveIcon) ? {} : { backgroundColor: ground, boxShadow: `0 0 0 4px ${ground}` };

  // ── A row with a word ────────────────────────────────────
  // Each flow runs out to its flank on a plain line from a junction node on
  // the unbroken spine: what went to the wallet on the left, what went into
  // the position on the right. The node is a 1px anchor at a fixed inset in
  // the 28px node column; the word stands in the label column after the
  // right flank.
  if (pill) {
    // The % leg wears the rate's actor unless the pill already wears it.
    const rateLegBadgedOf = (a: SpineActor) => a !== "owner" && a !== shownActor;
    const left: ReactNode[] = [];
    const right: ReactNode[] = [];
    // Each flank row's line, parallel to `left` and `right`: the first one's
    // runs on through the pill cell to the spine.
    const leftLines: (FlankLine | undefined)[] = [];
    const rightLines: (FlankLine | undefined)[] = [];
    const flowRows = !effectiveIcon || effectiveIcon === "market" ? (tokens ?? []) : [];
    // Each flank top to bottom in the spine's order (`bottomUp`).
    bottomUp(flowRows).forEach((row, i) => {
      const side = row.direction === "left" ? "left" : "right";
      const mark = (
        <TokenChipIcon
          symbol={row.symbol}
          iconOverride={row.iconSymbol}
          address={row.address}
          size={row.ring ? kindRingInner(PILL_ICON) : PILL_ICON}
          filterable={!rowTarget && !row.popover}
          untitled={row.popover}
        />
      );
      const ringed = row.ring ? (
        <KindRing ring={row.ring} size={PILL_ICON}>
          {mark}
        </KindRing>
      ) : (
        mark
      );
      const chip = row.popover ? (
        <AssetPopover
          symbol={row.symbol || (row.address ? `${row.address.slice(0, 6)}…${row.address.slice(-4)}` : "Token")}
          address={row.address}
        >
          {ringed}
        </AssetPopover>
      ) : (
        ringed
      );
      const icon = row.badge ? (
        <div className="relative">
          {chip}
          {row.badge === "check" ? (
            <CheckBadge size={PILL_ICON} />
          ) : row.badge === "cross" ? (
            <CrossBadge size={PILL_ICON} />
          ) : row.badge === "swap" ? (
            <SwapBadge size={PILL_ICON} />
          ) : (
            <SendBadge size={PILL_ICON} />
          )}
        </div>
      ) : (
        chip
      );
      // A custody move names no direction: the token alone, no notch and no
      // figure (the head states them).
      const amount = row.direction ? (
        <SpineVal
          tight
          value={row.value}
          unread={unreadOf(row.address, row.symbol)}
          side={side}
          onChange={row.onValueChange}
          decimals={row.valueDecimals}
          max={row.valueMax}
          unit={row.unit}
          unitClass={row.ring && RING_UNIT_CLASS[row.ring]}
          full={row.fullValue}
          text={row.display}
          link={row.amountLink}
        />
      ) : null;
      (side === "left" ? left : right).push(
        <PillFlank
          key={`t${i}`}
          side={side}
          amount={amount}
          icon={icon}
          line={row.side && row.direction ? { strand: row.side } : undefined}
        />,
      );
      (side === "left" ? leftLines : rightLines).push(row.side && row.direction ? { strand: row.side } : undefined);
    });
    // A warning's legs: the collateral taken on the left, the debt cleared on
    // the right, each ringed and stated in the tone, each flank in the
    // spine's order (`warningOrder`).
    if (effectiveIcon === "warning")
      warningOrder(adverseLegs ?? []).forEach((leg, i) => {
        const side = leg.direction === "left" ? "left" : "right";
        const txt = warningFigure(leg, unreadOf);
        const ring = 2;
        const icon = (
          <span
            className="relative flex shrink-0 items-center justify-center rounded-full"
            style={{ width: PILL_ICON, height: PILL_ICON, border: `${ring}px solid ${SPINE_COLORS[warningTone]}` }}
            data-spine-ring={warningTone}
          >
            <TokenChipIcon
              symbol={leg.symbol}
              address={leg.address}
              size={PILL_ICON - 2 * (ring + 1)}
              filterable={!rowTarget}
            />
          </span>
        );
        const amount = txt ? (
          <span
            className={`text-row font-semibold whitespace-nowrap tabular-nums ${side === "left" ? "pr-1" : "pl-1"} ${WARNING_TONE_TEXT[warningTone]}`}
            data-spine-leg-value=""
          >
            {txt}
          </span>
        ) : null;
        (side === "left" ? left : right).push(
          <PillFlank
            key={`w${i}`}
            side={side}
            amount={amount}
            icon={icon}
            data={{ "data-spine-leg": side }}
            line={leg.service ? undefined : { cased: warningTone }}
          />,
        );
        (side === "left" ? leftLines : rightLines).push(leg.service ? undefined : { cased: warningTone });
      });
    if (effectiveIcon === "swap" && swapLegs?.length)
      right.push(
        <span key="swap" className="flex min-h-7 items-start">
          <span className="flex h-7 items-center">
            <PillStub />
            <SwapIcon size={PILL_ICON} axis={swapAxis} />
          </span>
          <SwapLegs legs={swapLegs} tight />
        </span>,
      );
    // A setting's mark takes the node, the word as its tooltip too; the word
    // stands first on T1's line. An opening's rate takes the % mark on the
    // opening's rate row's node.
    const mark = pill.mark ?? (rateSpan && !effectiveIcon ? "rate" : undefined);
    const markName = pill.markTip ?? pill.words;
    const markEl = quiet
      ? disc(quiet, effectiveIcon, markName)
      : mark && disc(<SettingGlyph mark={mark} />, mark, markName);
    // The rate after, where the row states one: a rate change, a delegate's
    // join, or the rate an opening set beside its token rows, its arrow in
    // the token icons' slot; else a rate or E-Mode change's arrow there.
    const rateIcon = effectiveIcon === "rate-change" || effectiveIcon === "delegate";
    // The row whose node the mark takes: the first, or an opening's rate row.
    const markRow = pill.mark || quiet ? 0 : mark ? right.length : -1;
    if (rateSpan && (rateIcon || quiet || !effectiveIcon))
      right.push(
        <span key="rate" className="relative flex h-7 items-center" data-spine-rate-leg={rateActor}>
          <PillStub />
          {rateFlank(rateSpan, true)}
          {!effectiveIcon && rateLegBadgedOf(rateActor) && (
            <ActorBadge size={PILL_ICON} actor={rateActor} at={{ top: -2, left: `calc(${PILL_STUB} - 6px)` }} />
          )}
        </span>,
      );
    else if (flankText)
      right.push(
        <span key="text" className="flex h-7 items-center">
          <PillStub />
          <FlankSlot w={FLANK_ICON_SLOT}>
            <FlankLineEl className="w-full" />
          </FlankSlot>
          <span
            className="whitespace-nowrap text-row font-semibold tabular-nums"
            style={{ paddingLeft: `calc(${FLANK_GAP} + ${PILL_PAD_X}px)` }}
          >
            {flankText}
          </span>
        </span>,
      );
    else if (
      (effectiveIcon === "rate-change" || effectiveIcon === "emode" || effectiveIcon === "protocol-change") &&
      iconDirection
    )
      right.push(
        <span key="rate" className="flex h-7 items-center">
          <PillStub />
          <FlankSlot w={FLANK_ICON_SLOT}>
            <DirectionArrow direction={iconDirection} size={Math.round(scale.arrowSize * 0.7)} />
          </FlankSlot>
        </span>,
      );
    const rowsN = Math.max(1, left.length, right.length);
    const leadInPill = effectiveTip === "above" && (
      <div
        className="absolute z-20 flex -translate-x-1/2 flex-col items-center"
        style={{ left: PILL_SPINE_X, bottom: "100%", paddingBottom: 4 }}
      >
        <PulsingDot dotClass={dotClass} side="above" />
        <div className="w-px" style={{ height: 12, backgroundColor: isDotted ? spineRgb : SPINE_INK }} />
      </div>
    );
    // The word, first on T1's line (event-card.tsx renders it there through
    // `wordOnly`), the actor's badge before it. Beside a pane the dotted
    // spine alone says a third party acted.
    const word = (
      <span
        aria-hidden="true"
        className={`spine-pill-word text-sm font-medium leading-5 ${PILL_TONE[pill.tone]}`}
        data-t1-word=""
        {...(pill.adverse ? { "data-adverse-word": "" } : {})}
        {...(/^\d+ × /.test(pill.words) ? { "data-prov-exempt": "" } : {})}
      >
        {pill.words}
      </span>
    );
    if (wordOnly)
      return (
        <>
          {shownActor !== "owner" && !(pane && (isDotted || rowDotted)) && (
            <span className="relative inline-block shrink-0" style={{ width: 10, height: 10 }} data-t1-badge="">
              <ActorBadge size={PILL_ICON} actor={shownActor} at={{ top: 0, left: 0 }} />
            </span>
          )}
          {warningTip ? <RevealTip tip={warningTip}>{word}</RevealTip> : word}
        </>
      );
    // A row that moves nothing and sets nothing keeps its glyph on the spine.
    const glyph = left.length || right.length || markEl ? null : node;
    const pillEl = (
      <div className="relative z-10 flex h-7 shrink-0 items-center justify-center" style={{ width: 2 * PILL_SPINE_X }}>
        {glyph ? (
          <div className="flex" data-spine-node="" {...nodeAttrs} style={halo}>
            {glyph}
          </div>
        ) : (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px"
            style={{ left: PILL_SPINE_X }}
            data-spine-node=""
            {...nodeAttrs}
          />
        )}
        {leadInPill}
        {markRow === 0 && markEl}
      </div>
    );
    // The mark on a later row's node: an opening's rate.
    const markNode = markRow > 0 && (
      <div className="relative z-10 flex h-7 shrink-0 items-center justify-center" style={{ width: 2 * PILL_SPINE_X }}>
        {markEl}
      </div>
    );
    const cells: ReactNode[] = [];
    // Every flow runs its own line to the spine at its row's height, in its
    // side's strand, its warning casing or the neutral service line
    // (rails-ops decision 0075, points 6-8).
    for (let k = 0; k < rowsN; k++) {
      cells.push(
        <div key={`l${k}`} className="flex min-w-0 justify-end">
          {left[k]}
        </div>,
        <div key={`p${k}`} className="relative flex h-7 items-center">
          {k === markRow ? (
            // A setting's mark is the node: its lines run straight to it.
            <>
              {left[k] && (
                <FlankLineEl
                  line={leftLines[k]}
                  className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2"
                  style={{ width: PILL_SPINE_X }}
                />
              )}
              {right[k] && (
                <FlankLineEl
                  line={rightLines[k]}
                  className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2"
                  style={{ left: PILL_SPINE_X }}
                />
              )}
            </>
          ) : (
            <>
              {left[k] && <FlankCurve side="left" line={leftLines[k]} />}
              {right[k] && <FlankCurve side="right" line={rightLines[k]} />}
              {/* A station where this row's flows meet the spine, a curve's
                  radius under the flank's level. */}
              {(left[k] || right[k]) && (
                <span
                  aria-hidden
                  className="spine-junction"
                  style={{ left: PILL_SPINE_X + 0.5, top: `calc(50% + ${SPUR_R}px)` }}
                  data-spine-junction=""
                />
              )}
            </>
          )}
          {k === 0 && pillEl}
          {k === markRow && k > 0 && markNode}
        </div>,
        <div key={`r${k}`} className="flex min-w-0 justify-start">
          {right[k]}
        </div>,
      );
    }
    return (
      <div
        className={`relative flex w-full flex-col sm:w-auto ${bare ? "" : "pt-4 pb-3 self-stretch"}`}
        data-prov-exempt=""
        data-spine-legs={effectiveIcon === "warning" && adverseLegs?.length ? adverseLegs.length : undefined}
      >
        <div className="spine-pill-grid">{cells}</div>
        {!bare && <div className={`relative flex-1 ${captionFoot}`}>{spineEl}</div>}
        {legsEl}
      </div>
    );
  }

  // Token flow mode — 1 or 2 rows of token icons with directional arrows.
  const rows = effectiveIcon ? [] : (tokens ?? []);
  // A bottom-right badge (check / cross / swap / send) takes a paddingBottom
  // compensation; without it the badge clips into the row below.
  const hasBadge = rows.some((r) => r.badge);
  // A multi-leg event carries one actor badge, on its top node (rails-ops
  // TO-DO-ui-jobs.md item 408): the first row drawn, the spine running
  // collateral, debt, held from the bottom up (standards/detail-page-anatomy.md).
  // The % leg under the rows wears the rate's actor unless the top row already
  // wears that badge.
  const rateLegBadged = !(rows.length && shownActor !== "owner" && shownActor === rateActor);
  const tokenRows = bottomUp(rows).map((row, i) => {
    const rowBadge: SpineActor = i === 0 ? shownActor : "owner";
    const mark = (
      <TokenChipIcon
        symbol={row.symbol}
        iconOverride={row.iconSymbol}
        address={row.address}
        size={row.ring ? kindRingInner(T) : T}
        filterable={!rowTarget && !row.popover}
        untitled={row.popover}
      />
    );
    const icon = row.ring ? (
      <KindRing ring={row.ring} size={T}>
        {mark}
      </KindRing>
    ) : (
      mark
    );
    const chip = row.popover ? (
      <AssetPopover
        symbol={row.symbol || (row.address ? `${row.address.slice(0, 6)}…${row.address.slice(-4)}` : "Token")}
        address={row.address}
      >
        {icon}
      </AssetPopover>
    ) : (
      icon
    );
    return (
      <NodeRow
        key={i}
        left={
          <>
            <SpineVal
              value={row.direction === "left" ? row.value : undefined}
              unread={unreadOf(row.address, row.symbol)}
              side="left"
              onChange={row.direction === "left" ? row.onValueChange : undefined}
              decimals={row.valueDecimals}
              max={row.valueMax}
              unit={row.unit}
              unitClass={row.ring && RING_UNIT_CLASS[row.ring]}
              full={row.fullValue}
              text={row.display}
              link={row.direction === "left" ? row.amountLink : undefined}
            />
            {row.direction === "left" ? <ArrowFromDot direction="left" size={scale.arrowSize} /> : <span />}
          </>
        }
        glyph={
          // The row's own badge (Aave V4's collateral toggle, an order, a
          // transfer) bottom-right, on every row it belongs to; who acted
          // top-left, on the top row alone.
          row.badge || rowBadge !== "owner" ? (
            <div className="relative">
              {chip}
              {row.badge === "check" ? (
                <CheckBadge size={T} />
              ) : row.badge === "cross" ? (
                <CrossBadge size={T} />
              ) : row.badge === "swap" ? (
                <SwapBadge size={T} />
              ) : row.badge ? (
                <SendBadge size={T} />
              ) : null}
              <ActorBadge size={T} actor={rowBadge} />
            </div>
          ) : (
            chip
          )
        }
        right={
          <>
            {row.direction === "right" ? <ArrowFromDot direction="right" size={scale.arrowSize} /> : <span />}
            <SpineVal
              value={row.direction === "right" ? row.value : undefined}
              unread={unreadOf(row.address, row.symbol)}
              side="right"
              onChange={row.direction === "right" ? row.onValueChange : undefined}
              decimals={row.valueDecimals}
              max={row.valueMax}
              unit={row.unit}
              unitClass={row.ring && RING_UNIT_CLASS[row.ring]}
              full={row.fullValue}
              text={row.display}
              link={row.direction === "right" ? row.amountLink : undefined}
            />
          </>
        }
      />
    );
  });

  return (
    <div
      className={`flex max-w-full flex-col items-center relative px-1 ${bare ? "" : "pt-4 pb-3 self-stretch"}`}
      // The spine carries no receipts of its own (TO-DO-mobile-timeline
      // decision 13): its figures re-state the card's, which carries them.
      // The rate pill on a rate flank echoes the card's rate receipt.
      data-prov-exempt=""
    >
      <div
        data-spine-node=""
        {...nodeAttrs}
        // A node with a linked amount stands above the row's phone toggle
        // (event-card.tsx, z-20) below 640px and lets every other tap through
        // to it; a tap on the link opens the link (SpineVal, pointer-events-auto).
        // While the amount's tooltip is open the node stands above the other
        // rows' nodes, the number column and a group's range (z-40). A rate the
        // inspector can pick is lifted the same way (RATE_LIFT).
        className={`relative z-10${rateLift ? ` ${RATE_LIFT}` : ""}${rows.some((r) => r.amountLink && !r.amountLink.external) ? " max-sm:z-30 max-sm:pointer-events-none has-[[data-tip-open]]:z-50!" : ""}${effectiveIcon ? "" : " flex flex-col gap-y-1 items-center"}`}
        style={{ ...halo, paddingBottom: hasBadge ? 6 : undefined }}
      >
        {leadIn}
        {effectiveIcon ? node : tokenRows}
        {!effectiveIcon && rateSpan && (
          <NodeRow
            glyph={
              <div className="relative" data-spine-rate-leg={rateActor}>
                <RateIcon size={T} />
                {rateLegBadged && <ActorBadge size={T} actor={rateActor} />}
              </div>
            }
            right={rateFlank(rateSpan)}
          />
        )}
      </div>
      {!bare && <div className={`flex-1 relative ${captionFoot}`}>{spineEl}</div>}
      {legsEl}
    </div>
  );
}

/** One row of the spine's node: the left flank (a value and an arrow), the
 *  glyph on the spine, the right flank. Each flank is two empty cells unless
 *  given. The five columns are `.spine-grid` (app/globals.css). */
function NodeRow({ left, glyph, right }: { left?: ReactNode; glyph: ReactNode; right?: ReactNode }) {
  return (
    <div className="spine-grid">
      {left ?? (
        <>
          <span />
          <span />
        </>
      )}
      {glyph}
      {right ?? (
        <>
          <span />
          <span />
        </>
      )}
    </div>
  );
}

/** A flank's line (rails-ops decision 0075, points 6–8): the owner's flow on
 *  one position side is the rail map's strand in that side's colour; another
 *  address's act on the position (a warning leg) the map's cased dashes in
 *  the event's tone; anything else, a service line or a flow whose side the
 *  family does not state, the thin neutral line. */
type FlankLine = { strand: RailStrandSide } | { cased: Tone };
const STRAND_VAR: Record<RailStrandSide, string> = RAIL_STRAND_INK;
/** The map's casing at the flanks' width (`RAIL_CASED`): its width, the
 *  border either side, and the ground's dashes inside. */
const FLANK_CASED = { ...RAIL_CASED.flank, dash: RAIL_CASED.dash, gap: RAIL_CASED.gap } as const;

function FlankLineEl({
  line,
  className = "",
  style,
  data,
}: {
  line?: FlankLine;
  className?: string;
  style?: CSSProperties;
  data?: Record<string, string>;
}) {
  if (line && "cased" in line) {
    const ink = SPINE_COLORS[line.cased];
    return (
      <span
        aria-hidden
        className={`block ${className.includes("absolute") ? "" : "relative"} ${className}`}
        style={{ ...style, height: FLANK_CASED.w, backgroundColor: ink }}
        data-flank-line="cased"
        {...data}
      >
        <span
          className="absolute inset-x-0"
          style={{
            top: FLANK_CASED.edge,
            bottom: FLANK_CASED.edge,
            backgroundImage: `repeating-linear-gradient(90deg, var(--spine-ground, var(--background)) 0 ${FLANK_CASED.dash}px, transparent ${FLANK_CASED.dash}px ${FLANK_CASED.dash + FLANK_CASED.gap}px)`,
            // Anchored to the viewport, so the dashes run on unbroken from the
            // stub through the pill cell.
            backgroundAttachment: "fixed",
          }}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`block ${className}`}
      style={{
        ...style,
        height: line ? `var(--spine-strand-w, ${RAIL_STRAND.w}px)` : 1,
        backgroundColor: line ? STRAND_VAR[line.strand] : SPINE_INK,
      }}
      data-flank-line={line ? line.strand : "neutral"}
      {...data}
    />
  );
}

/** A spur's curve: the flank's line runs level from the
 *  cell's edge, then bends through a quarter circle of `SPUR_R` down into
 *  the spine, meeting it at the junction. An SVG path, so the strand, the
 *  neutral line and the cased dashes all follow the bend. */
export const SPUR_R = 12;
function FlankCurve({ side, line }: { side: "left" | "right"; line?: FlankLine }) {
  // The spine's centre (the junction's x) and the flank's level.
  const cx = PILL_SPINE_X + 0.5;
  const y = 14;
  const d =
    side === "left"
      ? `M 0 ${y} H ${cx - SPUR_R} A ${SPUR_R} ${SPUR_R} 0 0 1 ${cx} ${y + SPUR_R}`
      : `M ${2 * PILL_SPINE_X} ${y} H ${cx + SPUR_R} A ${SPUR_R} ${SPUR_R} 0 0 0 ${cx} ${y + SPUR_R}`;
  const cased = line && "cased" in line;
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
      width={2 * PILL_SPINE_X}
      height={28}
      fill="none"
      data-flank-line={cased ? "cased" : line ? line.strand : "neutral"}
      data-flank-curve={side}
    >
      {cased ? (
        <>
          <path d={d} stroke={SPINE_COLORS[line.cased]} strokeWidth={FLANK_CASED.w} />
          <path
            d={d}
            stroke="var(--spine-ground, var(--background))"
            strokeWidth={FLANK_CASED.w - 2 * FLANK_CASED.edge}
            strokeDasharray={`${FLANK_CASED.dash} ${FLANK_CASED.gap}`}
          />
        </>
      ) : (
        <path
          d={d}
          stroke={line ? STRAND_VAR[line.strand] : SPINE_INK}
          style={{ strokeWidth: line ? `var(--spine-strand-w, ${RAIL_STRAND.w}px)` : 1 }}
        />
      )}
    </svg>
  );
}

/** The line from a flank's icon to the pill column (hidden below 640px, where
 *  the flanks sit against the column). */
function PillStub({ line }: { line?: FlankLine }) {
  return (
    <FlankLineEl
      line={line}
      className="shrink-0 max-sm:hidden"
      style={{ width: PILL_STUB }}
      data={{ "data-pill-stub": "" }}
    />
  );
}

/** A flow beside the pill: the figure, then the token icon in the flanks'
 *  icon slot, then the line to the pill; mirrored on the right. */
function PillFlank({
  side,
  amount,
  icon,
  data,
  line,
}: {
  side: "left" | "right";
  amount: ReactNode;
  icon: ReactNode;
  data?: Record<string, string>;
  line?: FlankLine;
}) {
  // The figure's text at the rate pill's: the amount's 4px, the rest of the
  // pill's padding and the gap.
  const pad = `calc(${FLANK_GAP} + ${PILL_PAD_X - 4}px)`;
  const figure = amount && <span style={side === "left" ? { paddingRight: pad } : { paddingLeft: pad }}>{amount}</span>;
  return (
    <span className="flex h-7 items-center" {...data}>
      {side === "left" ? (
        <>
          {figure}
          <FlankSlot w={FLANK_ICON_SLOT}>{icon}</FlankSlot>
          <PillStub line={line} />
        </>
      ) : (
        <>
          <PillStub line={line} />
          <FlankSlot w={FLANK_ICON_SLOT}>{icon}</FlankSlot>
          {figure}
        </>
      )}
    </span>
  );
}
