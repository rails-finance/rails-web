"use client";

// A marked term in a position's text: a press opens its short note
// (lib/shared/term-notes.ts), a popover from 640px and a bottom sheet under it.
// At most two in a section. The dotted underline shows at rest, since a phone
// has no hover. The note is outside the text, so the copy button leaves it out.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnchoredPanel } from "@/components/shared/asset-popover";
import { OVERLAY_HEADING } from "@/lib/shared/ui-grammar";
import type { TermNote } from "@/lib/shared/term-notes";

export function Term({ note, children }: { note: TermNote; children: ReactNode }) {
  const id = useId();
  const term = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // The note takes focus, so it is read out; closing gives the term its focus
  // back unless the reader has moved on.
  useEffect(() => {
    if (open) document.getElementById(id)?.focus();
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
        data-term=""
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else setOpen(true);
        }}
        className="focus-ring relative cursor-pointer rounded-sm underline decoration-current/45 decoration-dotted decoration-1 underline-offset-[3px] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] hover:decoration-current"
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
            <p className={`${OVERLAY_HEADING} mb-1.5`}>{note.title}</p>
            <p className="text-sm leading-relaxed">{note.text}</p>
          </AnchoredPanel>
        </span>
      )}
    </>
  );
}
