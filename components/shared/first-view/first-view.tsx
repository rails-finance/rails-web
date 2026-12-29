"use client";

// The position first view's shell: a position's page
// opened for a reader new to its protocol, on the page background with no
// raised card. Top to bottom: the headline (the headlines and the glance at
// their right, the summary beside the figures, the info bar) and the map row. The
// heading's words (protocol, market, ID, the share menu) go to the position
// heading (position-heading.tsx), which draws them. The shell owns the layout and its values (`FIRST_VIEW` in
// lib/shared/ui-grammar.ts); the family's `FirstViewSlots` (./slots.ts)
// carry the figures and words.

import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Box } from "lucide-react";
import { FIRST_VIEW, FIRST_VIEW_HISTORY_ORDER, INK, PRESSABLE_WORDS, TONE } from "@/lib/shared/ui-grammar";
import { LatestPrices } from "@/components/shared/latest-prices";
import { useReadBlockTime } from "@/components/shared/position-read";
import { ageWords } from "@/components/shared/read-stamp";
import { ReadStamp } from "@/components/wallet/read-stamp";
import { useMountedNow } from "@/hooks/useMountedNow";
import { PositionCardMeta } from "@/components/shared/position-card-meta";
import { RevealTip } from "@/components/shared/reveal-tip";
import { PlainSectionsContext, usePositionCardIdentity } from "@/components/shared/position-card-edge";
import { usePublishProtocolRowWords } from "@/components/shared/position-card-strip";
import { FirstViewDiscContext, FirstViewHueContext } from "@/components/shared/first-view/hue";
import { hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { AssetBreakdownPanel } from "@/components/shared/asset-donut";
import { PeakLine } from "@/components/shared/closed-peak";
import { PaneToday } from "@/components/shared/first-view/pane-today";
import { CopyProse } from "@/components/shared/copy-prose";
import { StandingSlot } from "@/components/shared/event-pane";
import { InSentence, TickerUnits } from "@/components/shared/in-sentence";
import { StandingLearn, StandingMore } from "@/components/shared/standing-more";
import { Prov, ProvDetached, ProvInert } from "@/components/shared/provenance";
import { QuietTipsContext } from "@/components/shared/reveal-tip";
import { BreakdownOverlay, assetsWords } from "@/components/shared/stat-breakdown";
import { listWords } from "@/lib/shared/flows-sum";
import { formatUsdValue } from "@/lib/utils/format";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import type {
  FirstViewAssetsPart,
  FirstViewFigure,
  FirstViewGlance,
  FirstViewOutcome,
  FirstViewRange,
  FirstViewTerm,
  FirstViewHeadline,
  FirstViewHistory,
  FirstViewSlots,
  FirstViewTipFigure,
} from "@/components/shared/first-view/slots";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { historySentences } from "@/components/shared/first-view/history";
import { FIRST_VIEW_NAMED_UNITS, NOT_READ } from "@/components/shared/first-view/slots";

// check:prov reads this.
const PROV_EXEMPT =
  "the shared first view's shell (ui-jobs 1033): it draws each family's values as given, and a value's receipt rides in its node";

/** The tip's figures under its words, each with its receipt: the bubble
 *  holds them, so a press on one opens its receipt (reveal-tip.tsx). */
function TipFigures({ figures }: { figures: FirstViewTipFigure[] }) {
  return (
    <span className="mt-2 grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-1" data-first-view-tip-figures="">
      {figures.map((f) => (
        <Fragment key={f.label}>
          <span className={`${INK.body}`}>{f.label}</span>
          <span className="font-semibold tabular-nums">
            {f.info ? (
              <Prov info={f.info} {...(f.echo ? { echo: true } : {})}>
                {f.value}
              </Prov>
            ) : (
              f.value
            )}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** A value or heading that explains itself: a press opens the tip. With no
 *  tip, the words alone. `figures` lists the figures the tip names under its
 *  words, read out with them. A tip drawn from nodes (the card's, a figure
 *  with its receipt in it) is named "<label>, explain", as the card names
 *  it (HeadingTip), and its bubble takes presses. */
export function Tipped({
  tip,
  figures,
  label,
  children,
  className,
}: {
  tip?: ReactNode;
  figures?: FirstViewTipFigure[];
  label: string;
  children: ReactNode;
  className?: string;
}) {
  if (tip == null || tip === false || tip === "") return <>{children}</>;
  const listed = figures?.length ? figures : null;
  const words = typeof tip === "string" ? tip : null;
  return (
    <RevealTip
      tip={
        listed ? (
          <span className="block">
            {tip}
            <TipFigures figures={listed} />
          </span>
        ) : (
          tip
        )
      }
      label={
        words == null
          ? `${label}, explain`
          : `${label}. ${words}${listed ? listed.map((f) => ` ${f.label} ${f.value}.`).join("") : ""}`
      }
      wrap
      focusable
      interactive={listed != null || words == null}
      className={`rounded-sm focus-ring ${className ?? ""}`}
    >
      <span className={PRESSABLE_WORDS}>{children}</span>
    </RevealTip>
  );
}

/** The glance (Miles, 14 Dec 2026): the position's two sides as bars on one
 *  scale, the first the whole track, and a mark on the second's row. */
export function Glance({ glance, topline }: { glance: FirstViewGlance; topline?: boolean }) {
  const { share, mark, pending, unavailable } = glance;
  const track = "h-3 rounded-sm bg-rb-100 dark:bg-rb-800/60";
  return (
    <div {...(topline ? { "data-topline-glance": "" } : { "data-first-view-eyeball": "", "data-anatomy": "Z1.2" })}>
      <div className={`text-sm ${INK.body}`}>
        <Tipped tip={glance.tip} figures={glance.tipFigures} label={glance.label}>
          {glance.label}
        </Tipped>
        {glance.figure && !pending && (
          <span className="ml-2 font-semibold tabular-nums text-foreground" data-first-view-glance-share="">
            <Prov info={glance.figure.info}>{glance.figure.value}</Prov>
          </span>
        )}
      </div>
      <div
        className={`mt-3 space-y-1.5 ${FIRST_VIEW.glanceBars}`}
        aria-hidden
        {...(pending ? { "data-first-view-pending": "" } : {})}
      >
        <div className={share != null ? "h-3 rounded-sm bg-blue-500" : track} data-glance-track="">
          {pending && <SkeletonBar width="100%" className="block h-full" />}
        </div>
        <div className={`relative ${track}`} data-glance-track="">
          {pending && <SkeletonBar width="100%" className="block h-full" />}
          {share != null && (
            // A share too small for the track still shows.
            <div
              className="h-full rounded-sm bg-green-500 dark:bg-green-400"
              style={{ width: `${share * 100}%`, minWidth: share > 0 ? 3 : undefined }}
            />
          )}
          {mark != null && (
            <div
              className="absolute -inset-y-1 w-0.5 rounded-full bg-orange-500 dark:bg-orange-400"
              style={{ left: `calc(${mark * 100}% - 1px)` }}
              data-first-view-eyeball-max=""
            />
          )}
        </div>
      </div>
      {unavailable && !pending && (
        <div className="mt-1.5 text-sm text-rb-500" data-first-view-eyeball-unavailable="">
          {unavailableWords(unavailable)}
        </div>
      )}
    </div>
  );
}

const OUTCOME_INK: Record<FirstViewOutcome["tone"], string> = {
  muted: TONE.muted.text,
  danger: TONE.danger.text,
  caution: TONE.caution.text,
};

/** A closed position's outcome in the glance's place (Miles, 17 Dec 2026):
 *  how it ended, the day under it. */
function Outcome({ outcome: o }: { outcome: FirstViewOutcome }) {
  return (
    <div data-first-view-outcome={o.tone}>
      <DatedWord of={o} ink={OUTCOME_INK[o.tone]} />
    </div>
  );
}

/** The day an open position runs to, in the glance's place. */
export function Term({ term, topline }: { term: FirstViewTerm; topline?: boolean }) {
  return (
    <div {...(topline ? { "data-topline-term": "" } : { "data-first-view-term": "" })}>
      <DatedWord of={term} ink="text-foreground" small={topline} />
    </div>
  );
}

/** A price against the position's range, in the glance's place. */
export function Range({ range: r, topline }: { range: FirstViewRange; topline?: boolean }) {
  const at = (x: number) => `${Math.min(1, Math.max(0, x)) * 100}%`;
  return (
    <div {...{ [topline ? "data-topline-range" : "data-first-view-range"]: r.inside ? "in" : "out" }}>
      <div className={`text-sm ${INK.body}`}>
        <Tipped tip={r.tip} label={r.label}>
          {r.label}
        </Tipped>
      </div>
      <div className={`mt-1 font-bold text-foreground ${topline ? "text-2xl" : "text-3xl"}`}>{r.word}</div>
      {r.track && (
        <div className="relative mt-3 h-3 rounded-sm bg-rb-100 dark:bg-rb-800/60" aria-hidden data-range-track="">
          <div
            className={`absolute inset-y-0 rounded-sm ${r.inside ? "bg-blue-500" : "bg-blue-500/40"}`}
            // A range too narrow for the track still shows.
            style={{ left: at(r.track.from), width: at(r.track.to - r.track.from), minWidth: 3 }}
          />
          <div
            className="absolute -inset-y-1 w-0.5 rounded-full bg-orange-500 dark:bg-orange-400"
            style={{ left: `calc(${at(r.track.price)} - 1px)` }}
          />
        </div>
      )}
      <div className="mt-2 text-sm tabular-nums text-rb-500">{r.under}</div>
    </div>
  );
}

function DatedWord({ of: o, ink, small = false }: { of: FirstViewTerm; ink: string; small?: boolean }) {
  return (
    <>
      <div className={`text-sm ${INK.body}`}>
        <Tipped tip={o.tip} figures={o.tipFigures} label={o.label}>
          {o.label}
        </Tipped>
      </div>
      <div className={`mt-1 font-bold ${small ? "text-2xl" : "text-3xl sm:text-4xl"} ${ink}`}>{o.word}</div>
      {o.date && <div className="mt-1 text-sm tabular-nums text-rb-500">{o.date}</div>}
    </>
  );
}

/** The sizes a headline's figure steps down to, from its own, until the figure
 *  and its icon are on one line. */
const HEADLINE_STEPS = [28, 26, 24, 22, 20];

/** Keeps a headline's figure and icon on one line. The headlines side by side in
 *  a `data-headline-pair` take one size, the largest at which each row fits its
 *  column. A name too long for the last step wraps. Until the first fit the
 *  column cuts off what runs past it. `drawn` changes when the row is another
 *  element. */
function useOneLine(drawn: string) {
  const room = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = room.current;
    if (!own) return;
    const pair = own.closest<HTMLElement>("[data-headline-pair]") ?? own;
    const fit = () => {
      const rows = [...pair.querySelectorAll<HTMLElement>("[data-headline-row]")].map((line) => {
        line.removeAttribute("style");
        const box = line.closest<HTMLElement>("[data-headline-room]")!;
        const { paddingLeft, paddingRight } = getComputedStyle(box);
        return { line, width: box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) };
      });
      if (rows.length === 0 || rows.some((r) => r.width <= 0)) return;
      const over = () => rows.filter((r) => r.line.offsetWidth > r.width);
      const full = parseFloat(getComputedStyle(rows[0].line).fontSize);
      for (const size of HEADLINE_STEPS) {
        if (over().length === 0) break;
        if (size < full) for (const r of rows) r.line.style.fontSize = `${size}px`;
      }
      for (const { line, width } of over())
        Object.assign(line.style, { whiteSpace: "normal", maxWidth: `${width}px`, flexWrap: "wrap" });
      own.dataset.headlineRoom = "fitted";
    };
    fit();
    // In the next frame: the fit resizes the row the observer watches.
    let frame = 0;
    const seen = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    seen.observe(own);
    // The row is as wide as its words, which move as the font loads or an amount arrives.
    const row = own.querySelector("[data-headline-row]");
    if (row) seen.observe(row);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
    };
  }, [drawn]);
  return room;
}

/** A headline (Miles, 14 Dec 2026): the amount large with its asset, its
 *  dollar value under it. A side of several assets is a button (C19) that
 *  opens them (`toggle`). */
export function Headline({
  headline: h,
  toggle,
  small = false,
}: {
  headline: FirstViewHeadline;
  /** At the pane's size (event-sheet-topline.tsx). */
  small?: boolean;
  toggle?: { open: boolean; panelId: string; onToggle: () => void; buttonRef: (el: HTMLButtonElement | null) => void };
}) {
  const room = useOneLine(`${toggle ? "button" : "text"} ${h.pending ? "pending" : "read"}`);
  const figure = (
    <span className="flex flex-col items-start [&_img]:max-w-none [&_img]:shrink-0">
      <span
        data-headline-row=""
        className={`flex w-max items-center gap-x-2.5 gap-y-1 whitespace-nowrap ${small ? "text-2xl leading-8" : "text-3xl leading-9 sm:text-4xl sm:leading-10"}`}
      >
        <span className={`font-bold tabular-nums ${h.unread ? INK.secondary : "text-foreground/90"}`}>
          {h.pending ? h.valueRoom : h.value}
        </span>
        {h.assets}
      </span>
      {/* A closed side's other assets, small, under its leading one. */}
      {h.below != null && <span className="mt-0.5 text-xs font-normal text-rb-500">{h.below}</span>}
    </span>
  );
  const bar = (
    <span className="flex h-9 items-center sm:h-10" data-first-view-pending="">
      <SkeletonBar width={96} figure />
    </span>
  );
  // The amount the bar stands for, unseen, keeps its place's height.
  const amount = !h.pending ? (
    figure
  ) : h.valueRoom == null ? (
    bar
  ) : (
    <span className="grid *:[grid-area:1/1]">
      <span className="invisible" aria-hidden>
        <ProvDetached>{figure}</ProvDetached>
      </span>
      {bar}
    </span>
  );
  const part = h.assetsPart;
  return (
    <div
      ref={room}
      className="min-w-0 data-[headline-room=unfitted]:overflow-x-clip"
      data-headline-room="unfitted"
      {...{ [small ? "data-topline-headline" : "data-first-view-headline"]: h.hook }}
    >
      <div
        className={`text-sm ${INK.body} ${h.labelRoom ? "grid items-end before:invisible before:[grid-area:1/1] before:content-[attr(data-label-room)]" : ""}`}
        {...(h.labelRoom ? { "data-label-room": h.labelRoom } : {})}
      >
        <div className="[grid-area:1/1]">
          <Tipped tip={h.tip} figures={h.tipFigures} label={h.label}>
            {h.label}
          </Tipped>
        </div>
      </div>
      {part && toggle ? (
        <button
          ref={toggle.buttonRef}
          type="button"
          onClick={toggle.onToggle}
          aria-haspopup="dialog"
          aria-expanded={toggle.open}
          aria-controls={toggle.open ? toggle.panelId : undefined}
          aria-label={[
            // A closed side's name leads with its peak label and, where it
            // has no total, why its figure leads, as the card's does.
            part.total ? `${part.label} ${formatUsdValue(part.total.usd)}` : part.label,
            part.total ? null : (part.state ?? null),
            part.count > 1 ? assetsWords(part.count) : null,
            "show breakdown",
          ]
            .filter(Boolean)
            .join(", ")}
          className={`-mx-1.5 -mb-0.5 mt-0.5 flex cursor-pointer items-center gap-2.5 rounded-xl px-1.5 py-0.5 text-left transition-colors hover:bg-rb-200/70 focus-ring dark:hover:bg-rb-700/60 ${toggle.open ? "bg-rb-200/70 dark:bg-rb-700/60" : ""}`}
          data-first-view-assets-toggle={h.hook}
          data-anatomy="C19"
        >
          {/* The figures inside keep their receipts but take no press: the
          dropdown's heading carries the total's. */}
          <QuietTipsContext.Provider value={true}>
            <ProvInert>{amount}</ProvInert>
          </QuietTipsContext.Provider>
        </button>
      ) : (
        <div className="mt-1">{amount}</div>
      )}
      {h.usd != null && (!h.pending || h.valueRoom != null) && (
        <div
          className={`mt-1 text-sm font-semibold tabular-nums text-green-600 dark:text-green-400 ${h.pending ? "invisible" : ""}`}
        >
          {h.pending ? <ProvDetached>{h.usd}</ProvDetached> : h.usd}
        </div>
      )}
    </div>
  );
}

/** The dropdown's body: the side's assets, then its rows under their
 *  labels with their figures. */
export function AssetsPartBody({ id, part }: { id: string; part: FirstViewAssetsPart }) {
  return (
    <div className="flex flex-col gap-4" data-first-view-assets-part="">
      {part.list ? (
        <div>
          {part.peak && <PeakLine peak={part.peak} />}
          {part.list}
        </div>
      ) : part.breakdown ? (
        <AssetBreakdownPanel id={`${id}-body`} name={part.label} side={part.side} breakdown={part.breakdown} />
      ) : part.lead ? (
        <div data-first-view-assets-lead="">
          {/* The headline's figure at the dropdown's size, its icon with it. */}
          <div className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground [&_img]:!size-4">
            {part.lead.value}
            {part.lead.assets}
          </div>
          {part.lead.usd != null && <div className="mt-0.5 text-xs tabular-nums">{part.lead.usd}</div>}
        </div>
      ) : null}
      {part.besides.map((b) => (
        <div key={b.id} data-first-view-assets-besides={b.id}>
          <div className={`mb-1 flex items-baseline gap-2 text-xs ${INK.body}`}>
            <Tipped tip={b.tip} label={b.label}>
              {b.label}
            </Tipped>
            {b.total && (
              <Prov info={b.total.info}>
                <span className="font-semibold tabular-nums text-foreground">{formatUsdValue(b.total.usd)}</span>
              </Prov>
            )}
          </div>
          {b.pending ? (
            <span className="flex h-5 items-center" data-first-view-pending="">
              <SkeletonBar width={72} />
            </span>
          ) : (
            b.body
          )}
        </div>
      ))}
    </div>
  );
}

/** The headlines, one side's dropdown open at a time, anchored to its
 *  button; closing it gives the button back its focus. */
function Headlines({ headlines }: { headlines: FirstViewHeadline[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelId = useId();
  const openHead = headlines.find((h) => h.hook === open && h.assetsPart);
  const close = () => {
    const hook = open;
    setOpen(null);
    if (hook) buttons.current[hook]?.focus();
  };
  return (
    <>
      {headlines.map((h) => (
        <Headline
          key={h.hook}
          headline={h}
          toggle={
            h.assetsPart
              ? {
                  open: open === h.hook,
                  panelId: `${panelId}-${h.hook}`,
                  onToggle: () => setOpen((o) => (o === h.hook ? null : h.hook)),
                  buttonRef: (el) => {
                    buttons.current[h.hook] = el;
                  },
                }
              : undefined
          }
        />
      ))}
      {openHead?.assetsPart && (
        <BreakdownOverlay
          id={`${panelId}-${openHead.hook}`}
          label={openHead.assetsPart.label}
          total={openHead.assetsPart.total}
          anchor={() => buttons.current[openHead.hook] ?? null}
          onClose={close}
        >
          <AssetsPartBody id={`${panelId}-${openHead.hook}`} part={openHead.assetsPart} />
        </BreakdownOverlay>
      )}
    </>
  );
}

/** One of the lower figures, its unit a ticker in text; a headline's is an icon.
 *  `topline`: the panel's copy, under a hook of its own. */
export function Figure({ figure: f, topline }: { figure: FirstViewFigure; topline?: boolean }) {
  return (
    <div className="min-w-0" {...{ [topline ? "data-topline-figure" : "data-first-view-figure"]: f.label }}>
      <div className={`text-xs ${INK.body}`}>
        <Tipped tip={f.tip} figures={f.tipFigures} label={f.label}>
          {f.label}
        </Tipped>
      </div>
      {f.pending ? (
        <div className="mt-1.5 flex h-7 items-center" data-first-view-pending="">
          <SkeletonBar width={64} figure />
        </div>
      ) : (
        <div className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
          <TickerUnits>{f.value}</TickerUnits>
        </div>
      )}
      {f.under && !f.pending && (
        <div className={`mt-0.5 text-xs ${INK.secondary}`} data-first-view-under="">
          {f.under}
        </div>
      )}
    </div>
  );
}

/** A label inside a sentence: lower-cased, an initialism kept ("LTV"). */
const inSentence = (label: string) =>
  /^[A-Z]{2,}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);

/** One "a, b and c" from the parts. */
function listed(parts: ReactNode[]): ReactNode {
  return parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && (i === parts.length - 1 ? " and " : ", ")}
      {p}
    </Fragment>
  ));
}

/** What the summary can say of a side: its amount, that it is nothing, that
 *  the page did not read it, or that it has no price. Undefined while it is
 *  being read. */
type SideState = "known" | "none" | "unread" | "unpriced";

function sideState(h: FirstViewHeadline): SideState | undefined {
  if (h.pending || h.noticed) return undefined;
  if (h.none) return "none";
  if (h.unreadAssets?.length) return "unread";
  if (h.said != null || (!h.unavailable && h.value != null && h.value !== "—")) return "known";
  return h.unavailable && h.value !== "—" && h.value !== NOT_READ ? "unpriced" : "unread";
}

const SUPPLIED = "Supplied";

/** A side with its assets before it: "USDC debt". */
const named = (assets: readonly string[], kind: string | null | undefined) =>
  assets.length > 0 ? `${listWords(assets)} ${kind}` : kind;

/** The two sides in words: "holds 25 WETH of collateral and 12K DAI of debt".
 *  A side with nothing in it says so ("owes 12K DAI, with nothing supplied"),
 *  and `missing` says a side whose amount is not known. Null where neither
 *  side has an amount. */
function sidesInWords(slots: FirstViewSlots): { said: ReactNode; missing: string[] } {
  const debt = slots.headlines.find((h) => h.hook === "debt");
  const held = slots.headlines.find((h) => h !== debt);
  const holds = held && sideState(held);
  const owes = debt ? sideState(debt) : slots.debt;
  const past = slots.past === true;
  const verb = { hold: past ? "held" : "holds", owe: past ? "owed" : "owes", supply: past ? "supplied" : "supplies" };
  const amount = (h: FirstViewHeadline) => h.said ?? h.value;
  const name = held && inSentence(held.label);
  const supplied = held != null && /^supplied/i.test(held.label);
  const nothingHeld = supplied ? "nothing supplied" : `no ${name}`;
  const heldAssets = held?.unreadAssets ?? [];
  const owedAssets = debt?.unreadAssets ?? [];
  const heldKind = held?.label === SUPPLIED ? "supplied assets" : name;
  const owedKind = debt ? inSentence(debt.label) : "debt";
  const suppliedAssets = supplied && heldAssets.length > 0;
  const missing = [
    {
      state: holds,
      side: suppliedAssets ? `supplied ${listWords(heldAssets)}` : named(heldAssets, heldKind),
      many: suppliedAssets ? heldAssets.length > 1 : heldKind?.endsWith("s"),
    },
    { state: owes, side: named(owedAssets, owedKind), many: owedKind.endsWith("s") },
  ].flatMap(({ state, side, many }) => {
    if (state !== "unread" && state !== "unpriced") return [];
    return [
      `Its ${side} ${state === "unread" ? `${many ? "were" : "was"} not read` : `${many ? "have" : "has"} no price`}.`,
    ];
  });
  // With neither read, whether the position is open is not known either.
  if (holds === "unread" && owes === "unread")
    return { said: `${past ? "had" : "has"} balances that were not read`, missing: [] };
  const said = ((): ReactNode => {
    if (held && holds === "known") {
      const lead =
        held.label === SUPPLIED ? (
          <>
            {verb.supply} {amount(held)}
          </>
        ) : (
          <>
            {verb.hold} {amount(held)} of {name}
          </>
        );
      if (owes === "none")
        return (
          <>
            {lead} and {verb.owe} nothing
          </>
        );
      if (!debt || owes !== "known") return lead;
      if (held.label === SUPPLIED)
        return (
          <>
            {lead} and {verb.owe} {amount(debt)}
          </>
        );
      return (
        <>
          {lead} and {amount(debt)} of {inSentence(debt.label)}
        </>
      );
    }
    if (debt && owes === "known")
      return (
        <>
          {verb.owe} {amount(debt)}
          {holds === "none" && `, with ${nothingHeld}`}
        </>
      );
    if (holds === "none")
      return owes === "none" ? `${verb.hold} nothing and ${verb.owe} nothing` : `has ${nothingHeld}`;
    return owes === "none" ? `${verb.owe} nothing` : null;
  })();
  return { said, missing };
}

/** The shared summary (Miles, 15 Dec 2026: "shared with overrides"): the
 *  position in words from its slots, its headlines and its first two
 *  figures. A family passes `summary` to say more. `following`: the close
 *  of a history, which has named the position, said as one sentence. */
export function FirstViewSummary({ slots, following }: { slots: FirstViewSlots; following?: boolean }) {
  const { heading, figures, noun } = slots;
  const unit = FIRST_VIEW_NAMED_UNITS.has(noun) ? noun : noun.toLowerCase();
  // An amount or figure still being read waits for its read; the summary
  // says what has come.
  const sides = sidesInWords(slots);
  const missing = sides.missing.length > 0 && ` ${sides.missing.join(" ")}`;
  // A figure not read or unavailable is left out, and none is promoted into its place.
  const read = figures.slice(0, 2).filter((f) => {
    if (f.pending || (f.unavailable && f.said == null)) return false;
    const v = f.said ?? f.value;
    return v != null && v !== "" && v !== "—";
  });
  const said = read.map((f, i) => (
    <Fragment key={f.label}>
      {i === 0 && !following ? "Its" : "its"} {inSentence(f.label)} is {f.said ?? f.value}
    </Fragment>
  ));
  if (following)
    return (
      <>
        Today it {sides.said ?? "is open"}
        {said.length > 0 && <>; {listed(said)}</>}.{missing}
      </>
    );
  return (
    <>
      {slots.past ? "At the last event we hold, this" : "This"} {unit} on {heading.protocol.label}
      {heading.market ? ` (${heading.market.label})` : ""}
      {sides.said != null ? <> {sides.said}.</> : missing ? " is open." : "."}
      {missing}
      {said.length > 0 && <> {listed(said)}.</>}
    </>
  );
}

/** The summary as the position's history: its facts sentence by sentence
 *  (`historySentences`), then the family's close. */
function FirstViewHistorySummary({ history }: { history: FirstViewHistory }) {
  const sentences = historySentences(history.facts, FIRST_VIEW_HISTORY_ORDER);
  return (
    <>
      {sentences.map((facts) => (
        <Fragment key={facts[0].kind}>
          {listed(facts.map((f, i) => (i === 0 ? f.said : (f.joined ?? f.said))))}.{" "}
        </Fragment>
      ))}
      {history.close}
    </>
  );
}

/** The block the page is read at: H6's three readings (`ReadStamp`) where the
 *  page holds the block's time as it first draws the block, else its number. A
 *  time that comes later is left, so the bar never changes under the reader.
 *  `takenAt`, when Rails read the block, is said beside the number, never as
 *  the block's time. */
function FootBlock({ block, at, takenAt }: { block: number; at?: number | null; takenAt?: number | null }) {
  const now = useMountedNow();
  const held = useReadBlockTime(block);
  const known = at ?? held;
  const [drawn, setDrawn] = useState({ block, at: known });
  if (drawn.block !== block) setDrawn({ block, at: known });
  const made = drawn.block === block ? drawn.at : known;
  if (made != null) return <ReadStamp bar block={block} at={made} label="The block this page is read at" />;
  return (
    <Tipped tip="The block this page is read at." label="Block">
      <span className="flex items-center gap-1.5 tabular-nums">
        <Box className="size-3.5" aria-hidden />
        {block.toLocaleString("en-US")}
        {takenAt != null && (
          <span className={now == null ? "invisible" : undefined} data-read-taken={takenAt}>
            read {now == null ? "00 minutes ago" : ageWords(Math.max(0, now - takenAt))}
          </span>
        )}
      </span>
    </Tipped>
  );
}

export function FirstView({ slots }: { slots: FirstViewSlots }) {
  const { heading, glance, outcome, term, range, headlines, notice, summary, history, note, figures, foot, map } =
    slots;
  // The position's hue for the events list's spine, read here: inside the
  // plain sections the identity is null.
  const identity = usePositionCardIdentity();
  const prose = useRef<HTMLDivElement>(null);
  const hue = identity?.hue ?? null;
  const disc = identity && hue != null && hasProtocolGlyph(identity.protocol.id) ? identity.protocol.id : null;
  // The heading's words to the position heading.
  usePublishProtocolRowWords({
    protocol: heading.protocol,
    market: heading.market,
    id: heading.id,
    name: heading.name,
    menu: heading.menu,
  });
  return (
    <PlainSectionsContext.Provider value={true}>
      <FirstViewHueContext.Provider value={hue}>
        <FirstViewDiscContext.Provider value={disc}>
          <div className={FIRST_VIEW.stack} data-first-view-stack="" {...{ [`data-${slots.hook}`]: "" }}>
            {/* The headline: the headlines large, the glance at their right over
            the figures; under them the summary with the figures at its right
            (Miles, 14 and 18 Dec 2026); then the info bar. */}
            <div className="space-y-10">
              <div className={FIRST_VIEW.headlines} data-first-view-headlines="">
                <div className="min-w-0">
                  <div className={FIRST_VIEW.headlinePair} data-headline-pair="">
                    <Headlines headlines={headlines} />
                  </div>
                  {notice && (
                    <div className={FIRST_VIEW.notice} data-first-view-notice="" data-anatomy="Z1.4">
                      <InSentence>{notice}</InSentence>
                    </div>
                  )}
                </div>
                {(outcome || term || range || glance) && (
                  <div className={FIRST_VIEW.glanceCell}>
                    {outcome ? (
                      <Outcome outcome={outcome} />
                    ) : term ? (
                      <Term term={term} />
                    ) : range ? (
                      <Range range={range} />
                    ) : (
                      glance && <Glance glance={glance} />
                    )}
                  </div>
                )}
              </div>
              <div className={`grid grid-cols-1 gap-x-12 gap-y-8 ${FIRST_VIEW.split}`}>
                <div className="max-w-3xl">
                  <div ref={prose}>
                    <p
                      className={`text-[15px] leading-7 ${INK.body} ${slots.summaryRoom ? "min-h-28 min-[360px]:min-h-21 sm:min-h-14" : ""}`}
                      data-anatomy="Z1.5"
                      data-first-view-summary=""
                    >
                      <InSentence>
                        {history ? (
                          <FirstViewHistorySummary history={history} />
                        ) : (
                          (summary ?? <FirstViewSummary slots={slots} />)
                        )}
                      </InSentence>
                      <StandingMore />
                    </p>
                    {note && (
                      <div className="mt-3 text-ink-body" data-first-view-note="">
                        {note}
                      </div>
                    )}
                    <StandingSlot />
                  </div>
                  <div className="mt-3.5 flex h-4 items-center gap-4">
                    <StandingLearn />
                    <CopyProse prose={prose} className="" />
                  </div>
                </div>
                {figures.length > 0 && (
                  <div className="grid grid-cols-2 content-start gap-x-8 gap-y-6">
                    {figures.map((f) => (
                      <Figure key={f.label} figure={f} />
                    ))}
                  </div>
                )}
              </div>
              {outcome && slots.more && <div data-first-view-more-table="">{slots.more}</div>}
              {/* The info bar, on a raised bar (Miles, 14 and 29 Dec 2026): the
              read's block and the price strip at the left, the activity
              counters at the right, each value one gap after the last. On a
              phone they are one row that wraps only where they do not fit
              (Miles, 29 Dec 2026). */}
              <div
                className="relative flex min-h-7 flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-raised px-2.5 py-1.5 text-xs text-rb-500 sm:static sm:justify-between sm:gap-x-6"
                data-first-view-foot=""
                data-first-view-block={foot.readBlock ?? undefined}
              >
                <span className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1.5">
                  {foot.readBlock != null && (
                    <FootBlock block={foot.readBlock} at={foot.readAt} takenAt={foot.takenAt} />
                  )}
                  {/* A closed position with no price at its closing block draws no control. */}
                  {!(outcome && foot.prices.assets.length === 0 && foot.prices.reason == null) && (
                    <span className="contents sm:flex sm:items-center" data-position-strip="">
                      <LatestPrices
                        assets={foot.prices.assets}
                        reason={foot.prices.reason}
                        bare
                        iconOnly
                        oneLine
                        pending={foot.prices.pending}
                        subject={foot.prices.subject}
                        {...(foot.prices.at ? { at: foot.prices.at } : {})}
                      />
                    </span>
                  )}
                </span>
                {foot.counters && <PositionCardMeta {...foot.counters} bar />}
              </div>
            </div>

            {/* The map, with what is pressed on it at the right. */}
            {map}
          </div>
          <PaneToday slots={slots} />
        </FirstViewDiscContext.Provider>
      </FirstViewHueContext.Provider>
    </PlainSectionsContext.Provider>
  );
}
