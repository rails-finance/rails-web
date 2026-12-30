"use client";

// The event page's side column (rails-ops TO-DO-ui-jobs 236), in the spine's
// place beside the card, the same on every family: the page's h1 (the card's
// teaser where it has one, else the family's header in its title form,
// ui-jobs 286), the facts table (the family's rows less the one repeating the
// wallet heading's address, then the event's place, time, block and
// transaction), and at its foot the Learn more link reading the modal's title
// (ui-jobs 380). The column stands inside the protocol's bar (C20). The card's
// top right holds the event's ⋮ (View in timeline, Copy
// transaction hash, Copy link, the explorer, View as Markdown, Copy for LLM,
// ui-jobs 535); the previous
// and next arrows sit under the card (`EventPageControls`, `EventPageSteps`;
// design rounds of 6 Nov 2026).
// The family supplies the data and its words (`EventPageContract`); the
// shared words are `lib/shared/event-page-words.ts`. The table is identity
// and position, no figure that carries a receipt, so the provenance tripwire
// passes over it.

import { InSentence } from "@/components/shared/in-sentence";
import { INK } from "@/lib/shared/ui-grammar";
import { createContext, Fragment, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, FileText, Link2 } from "lucide-react";
import { Icon } from "@/components/icons/icon";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { titleFigure, type EventTitle } from "@/lib/shared/event-title";
import { EventCardMenu, eventMarkdownHref, useMenuCopied } from "@/components/shared/event-card-menu";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { useEventShareHref } from "@/components/shared/event-share-context";
import { useChainId } from "@/lib/shared/chain-context";
import { chainMeta, explorerUrl } from "@/lib/shared/chains";
import { COPY_WAIT_SECONDS } from "@/lib/shared/whole-copy";
import { formatDate } from "@/lib/date";
import { formatTimestamp } from "@/lib/shared/format-event";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";
import type { EventPageContract, EventPageFact, EventPageShell } from "@/lib/shared/explorer-adapter";
import { LearnMoreAsLinkContext } from "@/components/shared/learn-more-modal";
import { CHROME_HOVER } from "@/components/nav/chrome-hover";

/** The event page's shell, from the route's view: an `EventCard` inside it
 *  draws in page mode with this column. */
export const EventPageContext = createContext<EventPageShell | null>(null);

/** The event's Copy for LLM build, from a family's card to the column, which
 *  renders inside the card. A function where the event's `.md` route serves the
 *  text too; `copyOnly` where the card alone makes it, a promise while the
 *  event's reads are on their way. Null where the family has
 *  none (`ExplorerAdapter.eventMarkdown`). */
export const EventMarkdownContext = createContext<(() => string) | { copyOnly: () => string | Promise<string> } | null>(
  null,
);

/** The page's h1 (ui-jobs 307): the kind word and the event's main amounts, each
 *  with its token icon, as the family's contract states them. The figures
 *  repeat the card's, whose receipts trace them, so the h1 carries no receipt of
 *  its own. The symbol is spoken, not drawn: the icon is its mark. */
export function EventPageTitle({ title }: { title: EventTitle }) {
  const labelled = title.amounts.some((a) => a.label);
  return (
    <h1
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xl font-normal leading-tight text-foreground"
      data-event-page-title=""
      data-prov-exempt=""
    >
      {title.kind && <span className={title.amounts.length > 0 ? "text-rb-500" : undefined}>{title.kind}</span>}
      {title.amounts.map((a, i) => (
        <Fragment key={i}>
          {i > 0 && !labelled && <span className="text-rb-500">{W.title_and}</span>}
          {/* Where the column is narrow the label takes a line of its own. */}
          <span className="inline-flex flex-wrap items-center gap-x-2.5" data-event-title-amount="">
            {a.label && <span className="text-rb-500">{a.label}</span>}
            <span className="inline-flex items-center gap-2.5">
              <span>{titleFigure(a)}</span>
              <TokenChipIcon symbol={a.symbol} address={a.address} size={40} filterable={false} />
              <span className="sr-only">{a.symbol}</span>
            </span>
          </span>
        </Fragment>
      ))}
    </h1>
  );
}

// ── The wallet heading's address ───────────────────────────────────────────
// The heading (H13, `DetailTopRow`) is a sibling of the card, so it hands its
// address over a small store; the facts table leaves out a row repeating it.
let headingWallet: string | null = null;
const headingListeners = new Set<() => void>();
const notifyHeading = () => headingListeners.forEach((l) => l());

/** The event page's wallet heading publishes its address. */
export function usePublishHeadingWallet(wallet: string | null | undefined) {
  const value = wallet ? wallet.toLowerCase() : null;
  useEffect(() => {
    if (!value) return;
    headingWallet = value;
    notifyHeading();
    return () => {
      if (headingWallet !== value) return;
      headingWallet = null;
      notifyHeading();
    };
  }, [value]);
}

function useHeadingWallet(): string | null {
  return useSyncExternalStore(
    (l) => {
      headingListeners.add(l);
      return () => headingListeners.delete(l);
    },
    () => headingWallet,
    () => null,
  );
}

const LINK = "text-blue-600 hover:underline dark:text-[var(--text-link)]";
const TH = `w-24 py-1.5 pr-3 text-left align-top font-normal ${INK.body}`;
const TD = "min-w-0 py-1.5 align-top text-foreground";

/** A previous or next arrow: a 38px tile; at the end, a disabled one. */
function Step({ href, dir, data }: { href: string | null; dir: "previous" | "next"; data: Record<string, string> }) {
  const label = dir === "previous" ? W.previous : W.next;
  const arrow =
    dir === "previous" ? <ArrowLeft size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />;
  const box = "flex h-[38px] w-[38px] items-center justify-center rounded-lg";
  return href ? (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={`${box} text-foreground transition-colors focus-ring ${CHROME_HOVER}`}
      {...data}
    >
      {arrow}
    </Link>
  ) : (
    <span
      role="link"
      aria-label={label}
      aria-disabled="true"
      className={`${box} text-rb-400 dark:text-rb-600`}
      {...data}
    >
      {arrow}
    </span>
  );
}

/** A facts row's copy button: a tick for a moment after the copy. */
export function CopyFact({ value, label, name }: { value: string; label: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const words = copied ? W.copied : label;
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-label={words}
      title={words}
      className="shrink-0 cursor-pointer text-rb-500 hover:text-foreground"
      data-copy-fact={name}
    >
      <Icon name={copied ? "check" : "copy"} size={12} />
    </button>
  );
}

function FactRow({ fact }: { fact: EventPageFact }) {
  const full = fact.full ?? fact.value;
  const text = fact.href ? (
    <Link href={fact.href} className={LINK} title={full}>
      {fact.value}
    </Link>
  ) : (
    fact.value
  );
  return (
    <tr data-fact={fact.key}>
      <th scope="row" className={TH}>
        {fact.label}
      </th>
      {fact.mono || fact.copy ? (
        <td className={TD}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={`min-w-0 truncate${fact.mono ? " font-mono text-xs" : ""}`} title={full}>
              {text}
            </span>
            {fact.copy && <CopyFact value={full} label={fact.copy} name={fact.key} />}
          </span>
        </td>
      ) : (
        <td className={`${TD} truncate`}>{text}</td>
      )}
    </tr>
  );
}

/** The event's rows of its ⋮ on the event page. Each carries
 *  `data-menu-item`, the names the actions row had, for the verifiers. A copy
 *  row keeps the menu open and confirms in place, its icon a tick and its
 *  subtitle "Copied", as the card menu's copy rows do. */
function EventPageRows({ c, close }: { c: EventPageContract; close: () => void }) {
  const chainId = useChainId();
  const shareHref = useEventShareHref();
  const [copied, copy] = useMenuCopied();
  const explorer = chainMeta(chainId).explorerName;
  const tick = <Check size={16} />;
  return (
    <>
      {shareHref && (
        <ToolsMenuItem
          item="copy-link"
          icon={copied === "link" ? tick : <Link2 size={16} className="-rotate-45" />}
          title={W.copy_link}
          subtitle={copied === "link" ? W.copied : W.copy_link_hint}
          copied={copied === "link"}
          onClick={() => copy("link", `${window.location.origin}${shareHref}`)}
        />
      )}
      <ToolsMenuItem
        item="view-explorer"
        icon={<ExternalLink size={16} />}
        title={W.view_explorer(explorer)}
        subtitle={W.view_explorer_hint}
        href={explorerUrl(chainId, "tx-logs", c.txHash)}
        external
        onClick={close}
      />
      <EventMarkdownRows close={close} />
    </>
  );
}

/** The event's Copy for LLM, where the family's card builds the text; null
 *  where none does. It copies the event's Markdown route (the page's URL with
 *  `.md`), so a copy taken before the page's replay lands is the whole text;
 *  where the read fails it copies the page's build. A `copyOnly` build is copied
 *  as it is. `markdown` is the route, null where the build has none. */
function useEventCopy() {
  const shareHref = useEventShareHref();
  const made = useContext(EventMarkdownContext);
  const [copied, copy, pending] = useMenuCopied();
  if (!made || !shareHref) return null;
  const href = eventMarkdownHref(shareHref);
  const read = (build: () => string) =>
    fetch(href, { cache: "no-store", signal: AbortSignal.timeout(COPY_WAIT_SECONDS * 1000) })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status}`))))
      .catch(build);
  return {
    markdown: typeof made === "object" ? null : href,
    copied: copied === "llm",
    says: copied === "llm" ? W.copied : pending ? (pending.state === "copying" ? W.copying : W.not_copied) : null,
    press: () => {
      if (pending?.state !== "copying") copy("llm", typeof made === "object" ? made.copyOnly() : read(made));
    },
  };
}

/** Copy for LLM at the left of the pane's foot (Z3.2), which answers in place. */
export function EventCopyButton() {
  const c = useEventCopy();
  if (!c) return null;
  return (
    <>
      <button
        type="button"
        onClick={c.press}
        title={W.copy_llm_hint}
        className="focus-ring relative cursor-pointer whitespace-nowrap rounded-sm text-rb-500 transition-colors after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-[''] hover:text-foreground"
        data-copy-llm=""
        data-copied={c.copied ? "" : undefined}
      >
        <span>{c.says ?? W.copy_event_llm}</span>
      </button>
      <span className="sr-only" role="status">
        {c.says}
      </span>
    </>
  );
}

/** View as Markdown and Copy for LLM, in the event page's ⋮. */
export function EventMarkdownRows({ close }: { close: () => void }) {
  const c = useEventCopy();
  if (!c) return null;
  return (
    <>
      {c.markdown && <ViewMarkdownRow href={c.markdown} close={close} />}
      <ToolsMenuItem
        item="copy-for-llm"
        icon={c.copied ? <Check size={16} /> : <Copy size={16} />}
        title={W.copy_llm}
        subtitle={c.says ?? W.copy_llm_hint}
        copied={c.copied}
        onClick={c.press}
      />
    </>
  );
}

export function ViewMarkdownRow({ href, close }: { href: string; close: () => void }) {
  return (
    <ToolsMenuItem
      item="view-markdown"
      icon={<FileText size={16} />}
      title={W.view_markdown}
      subtitle={W.view_markdown_hint}
      href={href}
      external
      onClick={close}
    />
  );
}

/** The page's h1 where the card has a teaser: the Explanation's first
 *  sentence (rails-ops decision 0045, "Ruled since"), under the Explanation's
 *  receipt rule (`data-prov-exempt`, as on T3), and under it a chip the
 *  sentence leaves out (a liquidation's claimable surplus). */
export function EventPageSentence({ sentence, beside }: { sentence: ReactNode; beside?: ReactNode }) {
  return (
    <h1
      className="text-xl font-normal leading-snug text-foreground max-sm:text-lg"
      data-event-page-title=""
      data-event-page-sentence=""
      data-prov-exempt=""
    >
      <InSentence>{sentence}</InSentence>
      {beside && <span className="mt-2 flex">{beside}</span>}
    </h1>
  );
}

/** The card's top right on the event page: the event's ⋮ (`EventCardMenu`),
 *  View in timeline its top row (the position's timeline with the event
 *  focused, the `?at=` landing), then Copy transaction hash and the page's
 *  rows (ui-jobs 535). */
export function EventPageControls({ page }: { page: EventPageShell }) {
  const shareHref = useEventShareHref();
  return (
    <span className="flex items-center" data-event-head-menu="">
      <EventCardMenu
        shareHref={shareHref}
        timelineHref={page.contract.timelineHref}
        txHash={page.contract.txHash}
        pageRows={(close) => <EventPageRows c={page.contract} close={close} />}
      />
    </span>
  );
}

/** The previous and next arrows, under the card at the page's right. */
export function EventPageSteps({ page }: { page: EventPageShell }) {
  const c = page.contract;
  // An event whose place is not read has no steps (`unplaced`).
  if (c.unplaced) return null;
  return (
    <nav aria-label={W.steps} className="flex justify-end gap-1" data-event-page-links="">
      <Step href={c.previousHref} dir="previous" data={{ "data-event-prev": "" }} />
      <Step href={c.nextHref} dir="next" data={{ "data-event-next": "" }} />
    </nav>
  );
}

/** The left column, inside the protocol's bar: the h1 (`sentence`, the card's
 *  teaser, stands in place of the route's title; `beside` follows it), the
 *  facts table, and at the column's foot
 *  the Learn more slot drawn as a text link (`learnMore`), on the arrows'
 *  line. */
export function EventPageAside({
  page,
  sentence,
  beside,
  party,
  learnMore,
}: {
  page: EventPageShell;
  sentence?: ReactNode;
  beside?: ReactNode;
  /** The protocol the event went through, by its brand ("to Relay"): the
   *  card's head chip, beside the h1 (rails-ops TO-DO-ui-jobs 438). */
  party?: ReactNode;
  learnMore?: ReactNode;
}) {
  const c = page.contract;
  const heading = useHeadingWallet();
  // The holder or owner row says what the wallet heading above already says.
  const facts = heading ? c.facts.filter((f) => (f.full ?? f.value).toLowerCase() !== heading) : c.facts;
  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pb-2 pt-4 text-sm" data-event-page-side="">
      {sentence ? (
        <EventPageSentence sentence={sentence} beside={beside} />
      ) : party ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-event-page-party="">
          {page.title}
          {party}
        </div>
      ) : (
        page.title
      )}
      <table className="w-full table-fixed border-collapse" data-event-page-facts="" data-prov-exempt="">
        <tbody className="divide-y divide-rb-200 dark:divide-rb-800">
          {facts.map((f) => (
            <FactRow key={f.key} fact={f} />
          ))}
          {!c.unplaced && !c.unnumbered && (
            <tr data-fact="event">
              <th scope="row" className={TH}>
                {c.eventWord ?? W.event}
              </th>
              <td className={TD}>{W.event_of(c.n, c.total)}</td>
            </tr>
          )}
          <tr data-fact="time">
            <th scope="row" className={TH}>
              {W.time}
            </th>
            <td className={TD}>
              {formatDate(page.timestamp)} {formatTimestamp(page.timestamp)} UTC
            </td>
          </tr>
          <tr data-fact="block">
            <th scope="row" className={TH}>
              {W.block}
            </th>
            <td className={`${TD} font-mono text-xs leading-5`}>{c.blockNumber}</td>
          </tr>
          <tr data-fact="transaction">
            <th scope="row" className={TH}>
              {W.transaction}
            </th>
            <td className={TD}>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="block min-w-0 truncate font-mono text-xs leading-5" title={c.txHash} data-tx-hash="">
                  {c.txHash}
                </span>
                <CopyFact value={c.txHash} label={W.copy_hash} name="transaction" />
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      {learnMore != null && (
        <div className="mt-auto flex min-h-[38px] items-center">
          <LearnMoreAsLinkContext.Provider value>{learnMore}</LearnMoreAsLinkContext.Provider>
        </div>
      )}
    </div>
  );
}
