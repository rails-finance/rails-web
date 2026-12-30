"use client";

import { createContext, useState, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CopyProse } from "@/components/shared/copy-prose";
import { sentenceCase } from "@/lib/shared/sentence-case";
import { EXPLAIN_TEXT, EXPLAIN_TEXT_IN_NOTICE, INLINE_LINK } from "@/lib/shared/ui-grammar";
import { provInspector, useProvArmed } from "@/components/shared/provenance";
import { OutArrow } from "@/components/shared/out-arrow";
import { useModalFocus } from "@/components/shared/use-modal-focus";

/** The rails.finance host, with or without www: a Quick link there is a Rails page. */
const RAILS_HOST = /^https?:\/\/(www\.)?rails\.finance(?=[/?#]|$)/i;

/** A Quick link to a Rails page: a path on this site, or a rails.finance URL. */
function isRailsPath(url: string): boolean {
  return (url.startsWith("/") && !url.startsWith("//")) || RAILS_HOST.test(url);
}

/** A rails.finance URL as its path, so it opens on the host the reader is on. */
function railsPath(url: string): string {
  return url.replace(RAILS_HOST, "") || "/";
}

// ── Content types ────────────────────────────────────────────────────────────

export interface LearnMoreLink {
  label: string;
  url: string;
}

export interface LearnMoreVideo {
  label: string;
  url: string;
  description: string;
}

/** A bullet: its term in bold, then the text. `sources`: where the claim comes
 *  from, linked inline after the text. */
export interface LearnMoreDetail {
  bold: string;
  text: string;
  sources?: LearnMoreLink[];
}

export interface LearnMoreContent {
  title: string;
  /** Introductory paragraph */
  intro: string;
  /** Optional numbered steps (e.g. "How it works:") */
  stepsHeading?: string;
  steps?: string[];
  /** Optional bullet-point benefits/details */
  detailsHeading?: string;
  details?: LearnMoreDetail[];
  /** Details in headed groups, after `details` (a reserve's parameters, by
   *  the side that sets them). */
  detailGroups?: { heading: string; details: LearnMoreDetail[] }[];
  /** Optional extra paragraphs (context-sensitive) */
  extraParagraphs?: string[];
  /** Optional video resource */
  video?: LearnMoreVideo;
  /** Quick links to docs / FAQs */
  links?: LearnMoreLink[];
}

// ── ? Button (placed bottom-right of explainer panel) ────────────────────────

export function LearnMoreButton({ onClick, ariaLabel = "Learn more" }: { onClick: () => void; ariaLabel?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="cursor-pointer btn-icon w-7 h-7 rounded-full focus-ring"
      aria-label={ariaLabel}
      title={ariaLabel === "Learn more" ? undefined : ariaLabel}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <path d="M12 17h.01" />
      </svg>
    </button>
  );
}

// ── Modal ────────────────────────────────────────────────────────────────────

/** The bullets: the term in bold, a dash, the text and its sources. */
function DetailList({ details }: { details: LearnMoreDetail[] }) {
  return (
    <ul className="space-y-1.5 list-none">
      {details.map((d, i) => (
        <li key={i} className="flex gap-2">
          <span className=" shrink-0">&bull;</span>
          <span>
            <strong className="">{d.bold}</strong> &mdash;{" "}
            {d.sources && d.sources.length > 0 ? (
              <>
                {d.text.replace(/\.$/, "")} (
                {d.sources.map((src, j) => (
                  <span key={j}>
                    {j > 0 ? "; " : null}
                    <a href={src.url} target="_blank" rel="noopener" className="link-external underline">
                      {src.label}
                    </a>
                  </span>
                ))}
                ).
              </>
            ) : (
              d.text
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function LearnMoreModal({
  content,
  onClose,
  anatomy,
  extra,
  intro,
}: {
  content: LearnMoreContent;
  onClose: () => void;
  /** The introduction with its figures' receipts, drawn in place of the text's. */
  intro?: ReactNode;
  /** A section after the details drawn from the page, not the shared text
   *  (the Lifetime flows key for this position). */
  extra?: ReactNode;
  /** The app-anatomy code of the "?" that opened it (rails-ops reference/app-anatomy.md). */
  anatomy?: string;
}) {
  const prose = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useModalFocus(dialog);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // A receipt open over the dialog closes first (prov-inspector.tsx).
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin()) return;
      // Claimed, so nothing under the dialog closes with it.
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);
  // A receipt pinned on one of the dialog's figures goes with the dialog.
  useEffect(() => () => provInspector.unpin(), []);

  // Lock body scroll while the modal is open so the backdrop stays glued to
  // the card — no decoupled "page scrolls behind a fixed overlay" feel. The
  // overlay itself owns the scroll so tall copy still works on short screens.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Portal to document.body so the modal escapes any transformed / clipped
  // ancestor (e.g. the economics panel) and overlays the whole viewport.
  // SSR guard: render nothing on the server since document is undefined.
  if (typeof document === "undefined") return null;

  return createPortal(
    // the modal tier sits above the header bar. The overlay owns the
    // scroll for tall content; the inner card grows naturally with its copy.
    <div className="fixed inset-0 z-[var(--z-modal)] overflow-y-auto" onClick={onClose}>
      <div className="fixed inset-0 pointer-events-none" style={{ background: "var(--backdrop-bg)" }} />
      <div className="relative min-h-full flex items-start sm:items-center justify-center p-4">
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-label={content.title}
          tabIndex={-1}
          data-anatomy={anatomy}
          className="relative rounded-2xl max-w-lg w-full my-8 p-6 shadow-xl focus:outline-none"
          style={{ background: "var(--surface-overlay)" }}
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={onClose} className="absolute top-4 right-4 btn-ghost cursor-pointer" aria-label="Close">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <h2 className="text-lg font-bold  mb-4">{content.title}</h2>

          <div className="space-y-3 text-sm  leading-relaxed">
            <div ref={prose} className="space-y-3">
              <p>{intro ?? content.intro}</p>

              {content.stepsHeading && content.steps && (
                <>
                  <p className="font-semibold " data-prose-heading="">
                    {content.stepsHeading}
                  </p>
                  <ul className="space-y-2 list-none">
                    {content.steps.map((step, i) => (
                      <li key={i} className="flex gap-2">
                        <span className=" shrink-0">{i + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {content.extraParagraphs?.map((p, i) => (
                <p key={i}>{p}</p>
              ))}

              {content.detailsHeading && content.details && (
                <>
                  <p className="font-semibold  mt-4" data-prose-heading="">
                    {content.detailsHeading}
                  </p>
                  <DetailList details={content.details} />
                </>
              )}

              {content.detailGroups?.map((g) => (
                <div key={g.heading} data-learn-more-group={g.heading}>
                  <p className="font-semibold  mt-4" data-prose-heading="">
                    {g.heading}
                  </p>
                  <DetailList details={g.details} />
                </div>
              ))}

              {extra && <div className="mt-4">{extra}</div>}
            </div>
            <CopyProse prose={prose} head={() => [content.title]} />

            {content.video && (
              <div className="mt-4">
                <p className="font-semibold  mb-2">Learn more</p>
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-8 h-8 bg-red-500/10 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                    </svg>
                  </div>
                  <div className="text-xs ">
                    {content.video.description}{" "}
                    <a href={content.video.url} target="_blank" rel="noopener" className="link-external underline">
                      {content.video.label} <OutArrow />
                    </a>
                  </div>
                </div>
              </div>
            )}

            {content.links && content.links.length > 0 && (
              <div className="mt-4">
                <p className="font-semibold  mb-2">Quick links</p>
                <div className="space-y-1">
                  {content.links.map((link, i) =>
                    // A path on this site (an explorer's info page) opens in
                    // place, in the link blue; everything else is an outside
                    // source, in pink (color-grammar §4a, §4b).
                    isRailsPath(link.url) ? (
                      <a key={i} href={railsPath(link.url)} className={`block w-fit text-xs ${INLINE_LINK}`}>
                        {link.label}
                      </a>
                    ) : (
                      <a
                        key={i}
                        href={link.url}
                        target="_blank"
                        rel="noopener"
                        className="block text-xs link-external hover:underline"
                      >
                        <OutArrow /> {link.label}
                      </a>
                    ),
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── Convenience wrapper: ? button + modal together ───────────────────────────

/** True where a `LearnMore` draws as a text link reading the modal's title in
 *  place of the "?" (the event page's side column, ui-jobs 380); `label` is
 *  not drawn there. */
export const LearnMoreAsLinkContext = createContext(false);

// `inline` drops the bottom-right panel placement (justify-end + mt-3) so the
// "?" trigger can sit centered next to a heading instead of anchored to the
// corner of an explainer panel.
/** "Learn more" in words, at the end of prose: the "?" where there is room for
 *  the words. */
export function LearnMoreWords({
  content,
  anatomy,
  intro,
  inNotice = false,
}: {
  content: LearnMoreContent;
  anatomy?: string;
  /** The words end a coloured notice. */
  inNotice?: boolean;
  /** Passed to the modal (`LearnMoreModal`'s `intro`). */
  intro?: ReactNode;
}) {
  // A finger's room round the words. With the inspector on, the figures beside
  // them take presses too, so the words keep to their own box.
  const reach = useProvArmed() ? "" : "after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']";
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Learn more: ${content.title}`}
        aria-haspopup="dialog"
        className={`focus-ring relative cursor-pointer whitespace-nowrap rounded-sm text-sm ${reach} ${inNotice ? EXPLAIN_TEXT_IN_NOTICE : EXPLAIN_TEXT}`}
        data-anatomy={anatomy}
        data-learn-more-words=""
        // The copy leaves the control out (lib/shared/overview-markdown.ts).
        data-overview-control=""
      >
        Learn more
      </button>
      {open && <LearnMoreModal content={content} onClose={close} anatomy={anatomy} intro={intro} />}
    </>
  );
}

export function LearnMore({
  content,
  inline = false,
  label,
  anatomy,
  ariaLabel,
  extra,
}: {
  content: LearnMoreContent;
  inline?: boolean;
  /** Passed to the modal (`LearnMoreModal`'s `extra`). */
  extra?: ReactNode;
  /** The "?" button's accessible name, where "Learn more" would not tell two
   *  triggers on one panel apart. */
  ariaLabel?: string;
  /** A text label before the "?" that opens the same modal. */
  label?: string;
  /** The app-anatomy code (rails-ops reference/app-anatomy.md): "T4" on an event
   *  card, "C4" on a position card. Set on the trigger and the modal. */
  anatomy?: string;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const asLink = useContext(LearnMoreAsLinkContext);

  if (asLink) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`cursor-pointer text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400 rounded-sm ${EXPLAIN_TEXT}`}
          data-anatomy={anatomy ?? "T4"}
          data-event-page-learn-more=""
        >
          {sentenceCase(content.title)}
        </button>
        {open && <LearnMoreModal content={content} onClose={close} anatomy={anatomy ?? "T4"} extra={extra} />}
      </>
    );
  }

  return (
    <>
      <div className={inline || label ? "flex items-center gap-2" : "flex justify-end mt-3"} data-anatomy={anatomy}>
        {label && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="cursor-pointer font-medium text-foreground hover:underline focus-ring"
          >
            {label}
          </button>
        )}
        <LearnMoreButton onClick={() => setOpen(true)} ariaLabel={ariaLabel} />
      </div>
      {open && <LearnMoreModal content={content} onClose={close} anatomy={anatomy} extra={extra} />}
    </>
  );
}
