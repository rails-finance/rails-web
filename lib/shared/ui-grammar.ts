// Consolidated interaction grammar — one visual affordance per meaning, so a
// control's appearance always tells the user what it does. Import these strings
// rather than hand-rolling hover/border treatments, so the language stays
// consistent as new surfaces are added.
//
// The three meanings:
//
//  1. NAVIGATION — a control (button or text) that takes you to another page.
//     Signalled by BLUE on hover (a blue border for buttons, blue text for
//     links). Blue is reserved exclusively for "this goes somewhere" — never
//     used for in-place toggles — so a blue hover edge always means navigation.
//
//  2. IN-PLACE CONTROL — sort / filter / date / display / chart toggles that
//     change the current view without leaving the page. "Reactive ghost": no
//     resting fill (just a muted icon/label), a soft surface fill appears on
//     hover, and a persistent fill marks the engaged/open state. Never a border
//     (borders mean navigation).
//
//  3. PASSIVE PILL — labels like "NO DEBT", durations, percentages. They keep a
//     soft resting fill but never react to hover. Because only passive pills
//     carry an always-on fill and only controls react to hover, the two never
//     read as the same thing. (Pills are styled at their call sites; there's no
//     token here — this comment documents the third leg of the grammar.)

// Dark-mode note: the app's dark page canvas is rb-800, so control fills go
// *lighter* in dark (rb-700/600) to read as a lift; light mode darkens slightly
// (rb-200/300) against the rb-50 canvas. This keeps the hover/engaged states
// visible on both the bare page and the rb-900 panels controls also sit on.

/** Button that navigates to another page. Blue border appears on hover. */
export const NAV_BUTTON =
  "inline-flex items-center gap-1.5 rounded-lg border border-rb-100 dark:border-rb-800 bg-rb-100 dark:bg-rb-800 px-3 py-1.5 text-sm text-rb-500 hover:text-foreground hover:bg-rb-200/60 dark:hover:bg-rb-700/50 hover:border-blue-500 transition-colors cursor-pointer";

/** NAV_BUTTON with fully rounded ends: the quiet pill links under a
 *  position-first explorer's search field (components/shared/protocol-front-door.tsx). */
export const NAV_PILL = NAV_BUTTON.replace("rounded-lg", "rounded-full");

/** Text/inline link that navigates to another page. Turns blue on hover. */
export const NAV_LINK = "text-rb-500 hover:text-blue-600 dark:hover:text-[var(--text-link)] transition-colors";

/**
 * Marketing-page CTA pill — the bordered rounded-full navigation button the
 * home page uses for "View a live position" (ui-jobs 507). Blue text per the one-meaning-per-colour rule (blue =
 * navigation); hover turns the border blue. In dark a blue tint and a blue
 * border at rest carry the strength, the text staying the link pair's
 * --text-link (color-grammar.md §4a).
 */
export const PILL_CTA =
  "inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-blue-600 dark:text-[var(--text-link)] bg-background/90 dark:bg-blue-500/10 border border-rb-200 dark:border-blue-400/30 px-4 py-2 rounded-full backdrop-blur-sm transition-colors hover:border-blue-500 dark:hover:border-blue-500";

/**
 * In-place control — structural base only (layout + transition). Pair with
 * exactly one state token (CTRL_OFF / CTRL_ON / CTRL_ON_ACCENT) so a single
 * hover-fill rule applies, then add size/shape utilities (e.g. `w-7 h-7
 * rounded-md`, `h-7 px-2.5 rounded-md text-xs`).
 */
/**
 * "New to Rails? Start here" as a button, in green: the one exception to blue
 * for a link, because green says "new" (Miles, 6 Nov 2026; the marketing green,
 * color-grammar.md §2). Green text on a green-tinted ground with a green
 * border that strengthens on hover; green-700 in light for AA. The signpost
 * comes after the words, where a link's arrow sits. Add the display
 * and width where it is drawn (the profile menu's is full width, the saved
 * wallets page's fits its text).
 */
export const START_CTA =
  "items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm font-medium text-green-700 transition-colors hover:border-green-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 dark:border-green-500/60 dark:bg-green-900/40 dark:text-green-400 dark:hover:border-green-400";

export const CTRL_GHOST = "inline-flex items-center justify-center transition-colors cursor-pointer";

/** The hover of a button that acts on the page, in the site header, the
 *  heading, the timeline's bar and the pane: no ground at rest, then one soft
 *  fill and full ink under the pointer and while its menu is open (Miles, 27
 *  Dec 2026). A circle round a lone icon, a pill round an icon with words or a
 *  chevron. The step buttons rest on this fill. */
export const PAGE_BUTTON_HOVER = "hover:bg-[var(--page-button)] hover:text-foreground";

/** Idle in-place control: muted, with the page buttons' fill and ink on hover. */
export const CTRL_OFF = `text-rb-500 ${PAGE_BUTTON_HOVER}`;

/** An idle in-place control that rests on a fill (a section's Show and Hide):
 *  the step buttons' fill at rest, their tone up on hover, and body ink, since
 *  muted ink on that fill is under 4.5:1. */
export const CTRL_FILLED =
  "bg-[var(--page-button)] text-ink-body hover:bg-rb-300 hover:text-foreground dark:hover:bg-rb-500/50";

/** Engaged/open in-place control: holds the same soft fill CTRL_OFF shows on
 * hover, so an open control simply looks "hovered" for as long as it's engaged. */
export const CTRL_ON = "bg-[var(--page-button)] text-foreground";

/** A text button that changes this view in place ("View all <n> explorers",
 *  "Show all ticks"), teal, the utility hue (color-grammar.md §4c), where link
 *  blue says "opens another page" (Miles, 5 Nov 2026). teal-700 in light (about
 *  5.5:1 on white; teal-600 fails AA for text), teal-400 in dark; an underline
 *  on hover, as a link has. A disclosure chevron opening more of the same card
 *  keeps the foreground (§3). */
export const INPLACE_TEXT = "text-teal-700 dark:text-teal-400 hover:underline underline-offset-2";

/** A text button that opens an explanation over the page ("Learn more"): the
 *  copy icon's muted ink at rest, the foreground on hover, as a disclosure has
 *  (rails-ops standards/control-affordances.md §3; ui-jobs 1282). Blue words
 *  go to another page. */
export const EXPLAIN_TEXT = "text-rb-500 hover:text-foreground";

/** The same button inside a coloured notice, where the muted ink reads as an
 *  aside: the notice's colour, underlined. */
export const EXPLAIN_TEXT_IN_NOTICE = "underline underline-offset-2 hover:text-foreground";

/** Engaged in-place control carrying a semantic accent (e.g. an active date
 *  filter). Teal — it's an in-place control state, which is the utility hue's
 *  job (color-grammar.md §4c); NOT a status, so not a caution/orange. */
export const CTRL_ON_ACCENT = "bg-teal-500/15 text-teal-600 dark:text-teal-400 hover:bg-teal-500/25";

/**
 * Pre-hydration control state — the attribute a control strip carries until its
 * handlers are attached, so a page that LOOKS ready stops claiming to be.
 *
 * An SSR'd page paints its controls in the first response; React attaches the
 * behaviour behind them only once the bundle has arrived and run. A click in
 * between is not answered late, it is lost. Measured on a production build:
 * ~50ms on a fast machine over localhost, but 286–561ms at 4× CPU on fast 4G
 * and 1,165–1,829ms on slow 4G — up to 1.8 seconds of a finished-looking page
 * that swallows every click (scripts/verify/measure-hydration-window.mjs).
 *
 * The styling lives in globals.css and is DELAYED by 250ms, which is the whole
 * design: the fast path finishes at ~50ms and the muted state is never drawn,
 * so no page picks up a flash of grey on a good connection. Only a load that is
 * genuinely slow crosses the threshold and says so. The threshold sits in
 * measured empty space — nothing landed between 99ms and 286ms.
 *
 * No hue: opacity and the absence of a hover reaction carry it. A colour here
 * would have to mean "not ready", and the palette already spends its meanings
 * (color-grammar.md §4c).
 */
const CTRL_WAKING = "data-ctrl-waking";

/* Deliberately module-local: the attribute is written out as a literal in
   globals.css and in scripts/verify/verify-ctrl-waking.mjs, neither of which can
   import it, and ctrlWaking() below is the only way a component should ever set
   it. Exporting it would offer a second, unchecked way to mark a strip. */

/** Spread onto a control strip's own wrapper: `{...ctrlWaking(useHydrated())}`.
 *  Marks the strip while it is inert, and clears to nothing once it is live.
 *  `aria-busy` carries the same fact to assistive tech, which otherwise has no
 *  way to tell a dead control from a live one. */
export function ctrlWaking(hydrated: boolean): Record<string, string> {
  return hydrated ? {} : { [CTRL_WAKING]: "", "aria-busy": "true" };
}

/**
 * In-panel reset link — the single "Reset" affordance that lives in an open
 * control's / filter panel's header (events filter, date filter, listing
 * Filters, …). One token so the verb ("Reset", never "Clear"/"×"), colour, and
 * styling stay identical everywhere, and the reset always sits in the panel
 * header rather than floating next to the trigger.
 *
 * Colour: teal — the brand's dedicated "utility action / in-place interaction"
 * hue. Its remaining uses are the New pill, active nav, CTRL_ON_ACCENT, and the
 * activity heatmap. Deliberately NOT blue (navigation), pink (external/party),
 * green (marketing brand + positive sign), orange (caution) or red
 * (negative/liquidation), so per the one-meaning-per-colour rule teal always
 * reads as "utility/in-place interaction", never a status or a nav target.
 * (amber is mid-review — see color-grammar.md §7.)
 *
 * Teal explicitly does NOT cover *disclosure* — a control that only reveals
 * more of the card it sits on (the info-disclosure (i)/chevron triggers, the
 * expand/collapse chevron). Those rest muted and go to foreground on hover.
 */
export const RESET_LINK = "text-xs font-semibold text-teal-600 hover:text-teal-500 transition-colors cursor-pointer";

/**
 * In-panel navigation link — a small link that lives beside a control/section
 * header but, unlike RESET_LINK, *opens a page* rather than mutating state
 * (e.g. the "Compare" link beside the Hub filter → /aave-v4/hubs). Same size +
 * weight as RESET_LINK so the two sit together cleanly; blue per the
 * one-meaning-per-colour rule (blue = navigation), so it reads as "goes
 * somewhere", not "resets". The app-wide rule: any link that opens a page is
 * blue (and a clickable card gets a blue hover border instead).
 */
/**
 * A small mark in a row: a protocol's, a chain's or a token's, on a 24px
 * rounded square (/assets's Listed by, A5.9; /protocols' Chain, E8.1). Fixed and unshrinking, so every mark in a list
 * draws at one size whatever its source image (ui-jobs 781). The mark inside
 * is 14px. A tile that links adds MARK_TILE_LINK.
 */
export const MARK_TILE =
  "inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--surface-hover)]";
/** A mark (or a group of marks) that links: a blue outline on hover, the
 *  focus ring for the keyboard. One class for /protocols' Assets group and
 *  /assets's Listed by marks, so they match. In a linked row the row is the
 *  link, and a chain's mark there does not link (ui-jobs 781). */
export const MARK_LINK = "transition-shadow hover:ring-1 hover:ring-blue-500 focus-ring";
export const MARK_TILE_LINK = `hover:bg-[var(--surface-active)] ${MARK_LINK}`;

/** The first column of a cross-index table (/assets's asset, /protocols'
 *  protocol) at one width, so the two tables line up (ui-jobs 781). */
export const INDEX_FIRST_COL = "sm:w-64 sm:min-w-64 sm:max-w-64";

export const PAGE_LINK =
  "text-xs font-semibold text-blue-600 dark:text-[var(--text-link)] hover:underline cursor-pointer";

/**
 * A link inside running prose (an info page's blurb, an explanation's
 * sentence): blue, underlined on hover, and the sentence's own size and
 * weight. PAGE_LINK fixes both, for a link that stands beside a control.
 */
export const INLINE_LINK = "text-blue-600 dark:text-[var(--text-link)] hover:underline";

/** Words in running text that open a tip or a panel (the first view's `Tipped`,
 *  a ticker in a sentence): plain at rest, a dotted underline on hover. Focus
 *  is `focus-ring` on the control. */
export const PRESSABLE_WORDS = "cursor-help decoration-rb-600 decoration-dotted underline-offset-4 hover:underline";

/**
 * Dropdown / overlay-panel title — the heading row at the top of every
 * `overlay-panel` (sort menu, filter dropdown, filter-section dropdown, …). One
 * token so every dropdown opens with the same title treatment. Canonical
 * structure: this heading sits in a `flex items-center justify-between px-4 py-3`
 * row (with an optional trailing RESET_LINK), immediately followed by a
 * `my-1 mx-3 border-t border-rb-300 dark:border-rb-700` divider, then the
 * `overlay-item` rows. See components/shared/filter-dropdown.tsx for the
 * reference panel.
 */
/** The page behind an overlay lightened (light) or darkened (dark): the wallet
 *  panel's scrim (H16.1), shared by the Focus dialog and panel. */
export const PAGE_SCRIM = "bg-white/60 dark:bg-rb-950/70";

export const OVERLAY_HEADING = "text-xs uppercase tracking-wider font-bold";

/**
 * A collapsible group's heading in a dropdown (Miles 13 Nov 2026; first in
 * the profile menu, H20): the heading is a disclosure button carrying
 * DISCLOSURE_HEAD, its chevron after the words takes `disclosureChevron`.
 * One lucide ChevronDown, turned 180° to point up while the group is open.
 * A closed group's chevron always shows, so a closed group signals it holds
 * something; an open group's shows only on hover or keyboard focus of its
 * heading, and always on a touch screen (`hover: none`). Hidden by opacity,
 * so the heading keeps its width; no turn or fade under reduced motion.
 */
export const DISCLOSURE_HEAD = "group/disclosure";
export function disclosureChevron(open: boolean): string {
  return `size-3.5 shrink-0 transition-[rotate,opacity] motion-reduce:transition-none ${
    open
      ? "rotate-180 opacity-0 group-hover/disclosure:opacity-100 group-focus-visible/disclosure:opacity-100 [@media(hover:none)]:opacity-100"
      : "opacity-100"
  }`;
}

/**
 * A section's header in a menu that is cut into sections (Miles 13 Nov 2026,
 * mockup; first in the profile menu, H20: "Saved views", "Advanced"): the
 * menu's row size in sentence case, semibold, muted. Below it, a kind's item
 * takes the tabs' small uppercase type (11px), one level down.
 */
export const MENU_SECTION_HEAD = "text-[15px] font-semibold text-rb-500";

/**
 * The tabs' type (components/shared/rail-header.tsx `TAB_ACTIVE`, `TAB_IDLE`;
 * the saved tabs, B4), worn also by the profile menu's kinds (H20): 11px, semibold,
 * uppercase, 0.14em tracking, with a bottom border so a lit tab's underline
 * never shifts the baseline.
 */
export const TAB_BASE = "border-b pb-0.5 text-[11px] font-semibold uppercase tracking-[0.14em]";

/**
 * A link standing alone at a card's or section's foot ("Open 2 listings",
 * "Assets", "See a sample wallet"; Miles 13 Nov 2026): link blue at rest
 * whether it opens another page or changes this one's URL, underlined on
 * hover, with no arrow. At least 44px tall below sm.
 */
export const FOOT_LINK =
  "inline-flex min-h-11 items-center rounded-sm text-blue-600 underline-offset-2 hover:underline focus-ring sm:min-h-0 dark:text-[var(--text-link)]";

/** A position page's section heading in sentence case: "Lifetime flows". */
export const SECTION_HEADING = "text-xs font-semibold";

/**
 * Subordinate section label inside a multi-section overlay panel (e.g. the
 * per-dimension headers in a grouped filter-section dropdown). Smaller + muted
 * so it reads one clear level below OVERLAY_HEADING.
 */
export const OVERLAY_SUBHEADING = "text-[10px] uppercase tracking-wider font-bold text-rb-500";

/**
 * Count badge — a solid chip showing a count of active selections (e.g. the
 * number of engaged filter groups). Its job is to pull the eye to "you have N
 * active", so it lifts off the control surface it nests in (CTRL_ON). The fill
 * is theme-split because a single fixed value can't serve both: rb-500 reads as a gentle lift off the dark button but
 * inverts into a heavy saturated stamp on the white one, so light steps a touch
 * darker (rb-400) instead — matched restraint, opposite direction. text is
 * theme-aware via text-foreground.
 * One token so the badge reads identically everywhere a count appears — the
 * listing filter bar, the per-category multi-select pills, and the timeline
 * controls.
 */
export const COUNT_BADGE =
  "inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-rb-400 dark:bg-rb-500 text-foreground text-[10px] font-semibold";

/**
 * The detail page's box padding and the inset of the bare text around the
 * boxes (rails-ops standards/detail-page-anatomy.md). The position card, the
 * Lifetime flows panel and the timeline's fill well pad their content by
 * CARD_PAD_X; the timeline's heading (L1.1) starts CARD_INSET_START in, a
 * short step off the page edge (Miles, 16 Oct 2026), while the boxes keep
 * their edge on the page edge. The wallet heading (H13) starts on the edge,
 * as the wallet view's does.
 */
export const CARD_PAD_X = "px-5";
export const CARD_INSET_START = "pl-2";

/** The wallet heading's h1 (W1, H13). A name stands alone; its address is in
 *  the address menu (Miles, 4 Nov 2026). */
export const WALLET_HEADING_NAME = "text-xl font-semibold text-foreground";

/** The position card's frame: the raised rounded box, its border drawn only
 *  in the listing row's blue on hover (the row <Link> declares the group). */
export const POSITION_CARD_FRAME_BOX =
  "rounded-2xl border border-transparent bg-raised transition-colors group-hover/listing-row:border-blue-500";
/** The card's content inset inside the frame. */
export const POSITION_CARD_PAD = `${CARD_PAD_X} py-4`;
export const POSITION_CARD_FRAME = `${POSITION_CARD_FRAME_BOX} ${POSITION_CARD_PAD}`;

/** Right padding, from md, for an app page's top row whose right end holds
 *  something: the profile control (H20) stands at the column's top right
 *  there (app/(app)/layout.tsx) and takes the last 28px inside the edge. */
export const PROFILE_CLEARANCE = "md:pr-10";

/** The position first view's layout (components/shared/first-view/). Every family's first view draws from
 *  these, so a change across the families is one edit here. */
/** A position page's heading sizes, shared by the wallet heading, the first
 *  view's heading and the back row: the facehash (or the protocol's icon)
 *  in px below md and from md, the same as a box's classes, its 21px gap to
 *  the words from md and the row's least
 *  height. */
/** The site header's row from md (H2, components/nav/site-header.tsx): the
 *  Rails glyph (H15.1) and the profile control (H20) at the page's top
 *  corners, px from the page's top, and their height (ui-jobs 1140;
 *  `--site-bar-h` in app/globals.css is the row's band, 8px under it). */
const HEADER_ROW = { top: 15, height: 38 } as const;

/** An app page's top padding (`py-8`), px. */
const PAGE_TOP = 32;

/** Where an app page's first row starts from md, px from the page's top:
 *  8px under the header row (page-shell.tsx pushes the column
 *  `APP_FIRST_ROW - PAGE_TOP` down, and 8px more below 1440px). */
const APP_FIRST_ROW = HEADER_ROW.top + HEADER_ROW.height + 8;

/** The wallet group's height from md, px: the address line over the
 *  protocol line, centred on the facehash. */
const GROUP_HEIGHT = 52;

export const HEADING = {
  face: { phone: 32, wide: 40 },
  faceBox: "size-8 md:size-10",
  gapX: "md:gap-x-[21px]",
  row: "min-h-[38px]",
  /** The wallet group's height from md, px, set on the heading as a CSS
   *  variable (`groupVars`) and read by `groupBox`. */
  groupPx: GROUP_HEIGHT,
  groupVars: { "--heading-group-h": `${GROUP_HEIGHT}px` },
  groupBox: "md:min-h-[var(--heading-group-h)]",
} as const;

/** A wallet-keyed position page's heading (Miles's mock of
 *  18 Dec 2026; components/shared/position-heading.tsx): the wallet group
 *  (the facehash on the cards' sidebar column, the small address over the
 *  protocol's mark and name, both lines centred on the facehash) and, under
 *  it, the position's heading in large light type. Every route draws from
 *  these. */
export const HEADING_PROTOCOL = {
  /** The facehash and its two lines. */
  group: `flex min-w-0 items-center gap-x-2 ${HEADING.gapX}`,
  lines: "flex min-w-0 flex-col gap-y-0.5",
  /** The address line: the address, its kind and tags, small and muted. */
  addressLine:
    "relative top-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs md:text-[11px] text-rb-500 who:top-0 who:flex-1 who:text-[13px] who:text-ink-secondary",
  /** The address as its menu's trigger. */
  addressTrigger:
    "relative flex min-w-0 cursor-pointer items-center rounded-md text-xs md:text-[11px] text-rb-500 who:text-[13px] who:text-ink-body transition-colors hover:text-foreground focus-ring after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
  /** The wallet page's, at its h1's size and weight. */
  nameTrigger:
    "relative flex min-w-0 cursor-pointer items-center rounded-md text-foreground focus-ring after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
  /** The protocol line, its mark and its name (Miles, 18 Dec 2026): from md
   *  the larger size, in the position heading's colour (22 Dec 2026); below
   *  md a step smaller, nested with the smaller facehash, following its
   *  breakpoint. */
  protocol:
    "flex min-w-0 items-center gap-x-2 text-xl font-light text-rb-600 dark:text-rb-300 md:text-2xl md:leading-8",
  icon: "size-5 shrink-0 md:size-6",
  /** The position heading: 48px under the group (the mock's 45px, 18 Dec
   *  2026), its share button at the line's end. */
  titleGap: "mt-12",
  /** The same gap in `scroll`, which header-band.tsx closes with the
   *  page (`--header-title-gap`). */
  titleGapScroll: "mt-[var(--header-title-gap,3rem)]",
  titleLine: "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2",
  /** One size at every width and in every stage, from md a step under the
   *  protocol's name (Miles, 22 Dec 2026). */
  title: "flex min-w-0 items-center gap-x-3 text-xl font-light text-rb-600 dark:text-rb-300 md:leading-8",
  /** The heading's line height, held while the card's name has not
   *  arrived. */
  titleReserve: "min-h-7 md:min-h-8",
  titleLink: "rounded-md transition-colors hover:text-foreground focus-ring",
  /** Between the position name's pieces, as the card's name joins them. */
  join: " · ",
  /** The wallet's protocols in the address menu (H13.2): its heading, and
   *  the rule before it. */
  menuSection: `${OVERLAY_SUBHEADING} px-4 pb-1 pt-2`,
  /** The section's one line of words, a row's height. */
  menuLine: "flex min-h-9 items-center px-4 py-1.5 text-sm text-rb-500 pointer-coarse:min-h-11",
  menuRule: "mx-3 my-1 border-t border-rb-300 dark:border-rb-700",
  menuSectionWord: "Positions",
  /** That heading where the wallet has trades and nothing else. */
  menuTradesWord: "Trades",
} as const;

/** Text roles (ui-jobs 1193, app/globals.css `--ink-*`): headings and
 *  body near-black on the light page and near-white on the dark; secondary
 *  the muted grey, for captions, dates and hints. Bold is for a heading or
 *  the main figure only; headings and pills take 600. */
export const INK = {
  heading: "text-ink-heading",
  body: "text-ink-body",
  secondary: "text-ink-secondary",
  semibold: "font-semibold",
} as const;

/** The wallet row's text size, which the position line shares (Miles, 27 Dec 2026). */
const HEADING_SMALL = "text-[13px]";

/** The position heading's classes (`NewPositionHeading`, components/shared/wallet-heading.tsx). */
export const NEW_HEADING = {
  /** On a phone the header stands in the page's flow, 70px tall, and the
   *  column's top padding would leave the wallet row 40px under it: the row
   *  comes up to sit under the logo row, as it does from md. */
  lift: "max-md:-mt-9",
  /** The wallet row: the facehash, the address and its kind. */
  /** Its right end is the profile control's, which stands level with it once
   *  stuck. */
  who: "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pr-14 " + HEADING_SMALL,
  face: 24,
  address: "text-ink-body",
  /** The protocol line and the position line; each keeps its gap from the row
   *  above (`--stack-gap`) until it sticks under it. */
  what: "contents [&>*:first-child]:[--stack-gap:1.25rem] md:[&>*:first-child]:[--stack-gap:1.5rem]",
  /** The two lines with no wallet row over them: the first is level with the
   *  profile control. */
  alone: "contents [&>*:first-child]:pr-14",
  protocol:
    "flex min-w-0 items-center gap-x-2.5 text-[28px] font-semibold leading-9 tracking-[-0.02em] text-ink-heading md:text-[34px] md:leading-10",
  icon: "size-7 shrink-0 md:size-8",
  /** A long name breaks within the column at 320px. */
  words: "min-w-0 [overflow-wrap:anywhere]",
  position: "[--stack-gap:0.25rem] flex min-w-0 items-start gap-x-[3px] leading-6 text-ink-body " + HEADING_SMALL,
  positionLink: "group/position block rounded-md transition-colors hover:text-ink-heading focus-ring",
  /** The line held while the card's name has not arrived. */
  reserve: "[--stack-gap:0.25rem] min-h-6",
} as const;

/** The wallet page's heading rows (components/wallet/wallet-header.tsx): the
 *  facehash and the name, `HEADING.face` in size, and the lines under the name. */
export const WALLET_ROWS = {
  who: `flex min-h-8 min-w-0 items-center gap-x-2 pr-14 text-foreground md:min-h-10 ${HEADING.gapX}`,
  face: `flex ${HEADING.faceBox} shrink-0 items-center`,
  lines: "relative flex min-w-0 flex-col gap-0.5 max-md:[--stack-gap:0.625rem] md:pl-[61px]",
} as const;

/** The stacked heading, px: the wallet row's place under the window's top, its
 *  24px facehash centred on the profile control, and the ground under the last
 *  row. */
export const HEADING_STACK = { top: 15, bottom: 10 } as const;

/** The heading's share button (components/shared/tools-menu.tsx, a `card` menu
 *  with a glyph): a 24px circle round a 14px icon, the address's kind icon in
 *  size and in its gap from the words, with a 44px press area that starts at
 *  the words' end. */
export const SHARE_BUTTON =
  "relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-ring after:absolute after:-inset-y-2.5 after:-left-[3px] after:-right-[17px] after:content-['']";

/** The profile control's glyph (H20, lucide UserRound) in place of a facehash. */
export const PROFILE_GLYPH = "size-5";

/** Where the wallet group sticks, px from the viewport top: level with the
 *  header row's top. */
const STUCK_TOP = HEADER_ROW.top;

/** The fixed header's stages (Miles, 18 Dec 2026:
 *  components/shared/header-band.tsx), each a static layout of a moment in
 *  the scroll: the group scrolls up to the profile control's level and
 *  sticks on the page's ground, and the position heading, one element
 *  throughout, follows until it docks on a line under the group (Miles,
 *  22 Dec 2026). `scroll`, the default, moves between them with the page
 *  (`SCROLL`, `HEADER_SCROLL`), and every element keeps its size;
 *  `?header=full|1|compact` holds one without scrolling.
 *
 *  - full: in flow, as `HEADING` and `HEADING_PROTOCOL` draw it.
 *  - 1, the group sticks: the band fixed, the group's top level with the
 *    profile control's, the position heading at its full gap under it, the
 *    H7 row scrolled away.
 *  - compact: the heading docked on its line under the group. */
export type HeaderStage = "scroll" | "full" | "1" | "compact";

export const HEADER_STAGE_NAMES: readonly HeaderStage[] = ["scroll", "full", "1", "compact"];

/** The heading's root carries `data-header-compact` while the position
 *  heading is docked (components/shared/header-band.tsx); `scroll`'s classes
 *  read it through this group. */
export const HEADER_GROUP = "group/header";

/** The docked band's ground, translucent over the page sliding under it
 *  (`.header-glass`, app/globals.css): in `scroll` it comes in as the heading
 *  docks. */
const HEADER_GLASS = { docked: "header-glass header-glass-on", scroll: "header-glass" } as const;

export interface HeaderStageValues {
  /** The band is fixed from md, over the page. */
  fixed: boolean;
  /** The group's height held from md, so the facehash centres on it. */
  holdGroup: boolean;
  /** The H7 row and the lifecycle line under the heading. */
  pageRow: boolean;
  /** The gap between the group and the position heading. */
  titleGap: string;
  /** The band's top padding from md, px. */
  top: number;
  /** The fixed band's padding under its last line. */
  bottom: string;
  /** The fixed band's ground. */
  ground: string;
}

const FULL: HeaderStageValues = {
  fixed: false,
  holdGroup: true,
  pageRow: true,
  titleGap: HEADING_PROTOCOL.titleGap,
  top: STUCK_TOP,
  bottom: "pb-3",
  ground: "",
};

const STAGE_ONE: HeaderStageValues = {
  ...FULL,
  fixed: true,
  holdGroup: false,
  pageRow: false,
  ground: HEADER_GLASS.scroll,
};

/** `scroll`, the default: the full layout in flow, the band fixed over it
 *  from md and placed by the scroll, its glass drawn under
 *  `data-header-compact`. */
const SCROLL: HeaderStageValues = {
  ...FULL,
  fixed: true,
  titleGap: HEADING_PROTOCOL.titleGapScroll,
  // header-band.tsx opens it with the scroll, to `HEADER_SCROLL.bottom`.
  bottom: "",
  ground: HEADER_GLASS.scroll,
};

/** The band in `scroll`, px: the group stuck centred on the profile
 *  control, how far the page scrolls before it sticks, the position heading's
 *  gap under it, which closes over the scroll that follows, the ground under
 *  its last line once stuck, and the slack before a compact band turns full
 *  again. */
const STUCK_GROUP_TOP = STUCK_TOP + HEADER_ROW.height / 2 - GROUP_HEIGHT / 2;
export const HEADER_SCROLL = {
  stuckTop: STUCK_GROUP_TOP,
  travel: APP_FIRST_ROW - STUCK_GROUP_TOP,
  titleGap: 48,
  bottom: 18,
  slack: 8,
  /** Below md the group sticks this far from the window's top, and starts
   *  where the page puts it. */
  phoneTop: 12,
} as const;

export const HEADER_STAGES: Record<HeaderStage, HeaderStageValues> = {
  scroll: SCROLL,
  full: FULL,
  "1": STAGE_ONE,
  compact: { ...STAGE_ONE, titleGap: "", bottom: "pb-[18px]", ground: HEADER_GLASS.docked },
};

/** The fixed band (H13 from md), its ground each stage's, under the corners' controls (z-40) and
 *  every dropdown. */
export const HEADER_BAND = {
  band: "fixed inset-x-0 top-0 z-30",
  /** Where a docking strip pushes it off: sticky in a run of the page. */
  run: "absolute z-30 pointer-events-none",
  pushed: "sticky top-0 pointer-events-auto",
} as const;

export const FIRST_VIEW = {
  /** The page's frame round the heading and the first view. */
  page: "py-8",
  /** The parts top to bottom: headline, map row. The room under it is
   *  globals.css's (`--view-step`). */
  stack: "space-y-12",
  /** The headline row: the headlines at the left and the glance at the
   *  right from lg, on `split`'s columns, so the glance takes the figures'
   *  edges (Miles, 18 Dec 2026); below lg the glance under the headlines. */
  headlines: "grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
  /** The headlines' columns: two equal halves of the summary's width,
   *  so the second starts at the summary's midpoint (Miles, 18 Dec 2026). */
  headlinePair: "grid max-w-3xl grid-cols-2 items-start [&>*]:pr-6",
  /** The line on the balances, directly under them: the notes' size, in the
   *  page's ink. */
  notice: "mt-4 max-w-3xl text-sm text-foreground/90 [&>div]:mb-0 [&>div]:text-sm",
  /** The glance's cell: under the headlines below lg, the right column from lg. */
  glanceCell: "min-w-0",
  /** The glance's bars: the summary's width below lg (Miles, 18 Dec
   *  2026), the cell's width from lg. */
  glanceBars: "w-full max-w-3xl",
  /** The summary beside the figures: three parts to two from lg. */
  split: "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
  /** The map beside its list, three parts to two from the `split:` width
   *  (`--breakpoint-split`, app/globals.css), stacked below it. */
  mapSplit: "split:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
  /** The map row's two headings, one size. */
  mapRowHeading: "text-base font-semibold text-ink-heading",
  /** The side panel's heading, inside the map row under "Activity map",
   *  level with the map's top (Miles, 17 Dec 2026); its height is
   *  `PANEL_HEAD_PX` in map-row.tsx. */
  panelHeading: "mb-3 text-sm leading-5 font-semibold text-rb-500 dark:text-rb-400",
  /** The map's full-map button: small, always shown in the map's bottom
   *  right corner, its dark disc on hover only (Miles, 17 Dec 2026). */
  mapExpand:
    "absolute bottom-2 right-2 flex size-8 items-center justify-center rounded-full text-rb-500 transition-colors hover:bg-black hover:text-white focus-ring",
} as const;

/** The first view summary's history, sentence by sentence: each inner list
 *  is one sentence and the facts it joins, in order. The history comes
 *  first and the paragraph ends on today's values (Miles, 21 Dec 2026). A
 *  liquidation is told by the paragraph's close, as the Trove's end. */
export const FIRST_VIEW_HISTORY_ORDER = [
  ["opened"],
  ["peak"],
  ["redeemed"],
  ["interest", "rate-changes", "delegate-joins"],
] as const;

export type FirstViewHistoryKind = (typeof FIRST_VIEW_HISTORY_ORDER)[number][number];

/** The token holding the first view's side-by-side width (app/globals.css,
 *  `@theme static`), which the `split:` variants are built from. */
export const FIRST_VIEW_SPLIT_VAR = "--breakpoint-split";

/** The media query for the map row side by side, read from
 *  `FIRST_VIEW_SPLIT_VAR` in the browser. */
export function firstViewSplitQuery(): string {
  const w = getComputedStyle(document.documentElement).getPropertyValue(FIRST_VIEW_SPLIT_VAR).trim();
  return `(min-width: ${w})`;
}

/** The tones a status word, tag or dot takes, one row per tone: its text
 *  ink, its soft fill behind a tag and its dot. The maps below and in the
 *  timeline, the event page and the first view pick from it; where one draws
 *  a tone its own way, its entry says so. */
export const TONE = {
  muted: { text: "text-rb-500", soft: "bg-rb-300 dark:bg-rb-700", dot: "bg-rb-500" },
  positive: { text: "text-positive", soft: "bg-positive/20", dot: "bg-green-500" },
  danger: { text: "text-red-500", soft: "bg-red-500/20", dot: "bg-red-500" },
  caution: { text: "text-tone-caution", soft: "bg-caution-500/20", dot: "bg-caution-500" },
  party: { text: "text-pink-700 dark:text-pink-400", soft: "bg-pink-500/20", dot: "bg-pink-500" },
  marker: { text: "text-foreground", soft: "bg-marker", dot: "bg-marker" },
} as const;

/** The position card's status tag tones (C6): muted for an ending the owner
 *  chose, danger for a forced exit, caution for a third party's ending. A
 *  saved position's row draws its tag with them (ui-jobs 530). */
export const POSITION_TAG_TONE = {
  muted: `${TONE.muted.soft} ${TONE.muted.text}`,
  danger: `${TONE.danger.soft} ${TONE.danger.text}`,
  caution: `${TONE.caution.soft} ${TONE.caution.text}`,
} as const;
