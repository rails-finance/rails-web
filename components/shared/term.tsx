"use client";

// A marked term in a position's text: a press opens its short note
// (lib/shared/term-notes.ts), a popover from 640px and a bottom sheet under it.
// At most two in a section. `data-term` holds the note's key, and the
// accessible name says a note opens. The underline is solid and shows at rest:
// a phone has no hover, and a dotted one is the inspector's. The note is
// outside the text, so the copy button leaves it out.

import { useEffect, useId, useRef, useState } from "react";
import { AnchoredPanel } from "@/components/shared/asset-popover";
import { OutArrowed } from "@/components/shared/out-arrow";
import { OVERLAY_HEADING } from "@/lib/shared/ui-grammar";
import { TERM_NOTES, type TermKey, type TermNote } from "@/lib/shared/term-notes";

export function Term({ note: key, children }: { note: TermKey; children: string }) {
  const note: TermNote = TERM_NOTES[key];
  const id = useId();
  const term = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // The note takes focus, so it is read out; closing gives the term its focus
  // back unless the reader has moved on.
  useEffect(() => {
    if (!open) return;
    // The popover is hidden until it is placed, and takes no focus before that.
    const frame = requestAnimationFrame(() => document.getElementById(id)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, id]);
  const close = () => {
    const at = document.activeElement;
    if (!at || at === document.body || at.closest("[role=dialog]")?.contains(document.getElementById(id)))
      term.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  return (
    <>
      <button
        ref={term}
        type="button"
        data-term={key}
        aria-label={`${children}, open note`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else setOpen(true);
        }}
        className="focus-ring relative cursor-pointer rounded-sm underline decoration-current/35 decoration-1 underline-offset-[3px] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] hover:decoration-current"
      >
        {children}
      </button>
      {open && (
        // The panel is in a portal, but its events still pass through the
        // text's React handlers: this stops them here.
        <span
          className="contents"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            // Tab goes on from the term; the sheet's close button takes it first.
            if (e.key === "Tab" && (e.target as Element).closest("[data-term-note=popover]")) close();
          }}
        >
          <AnchoredPanel
            id={id}
            label={note.title}
            anchor={() => term.current}
            onClose={close}
            fit={320}
            drop
            name="term-note"
          >
            <p className={OVERLAY_HEADING}>{note.title}</p>
            {note.text.map((p) => (
              <p key={p} className="mt-1.5 text-sm leading-relaxed">
                {p}
              </p>
            ))}
            {note.link && (
              <a
                href={note.link.url}
                target="_blank"
                rel="noopener"
                className="link-external mt-2 inline-block text-sm"
              >
                <OutArrowed words={note.link.label} />
              </a>
            )}
          </AnchoredPanel>
        </span>
      )}
    </>
  );
}
