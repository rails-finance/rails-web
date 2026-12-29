"use client";

// The words behind a table's columns, with the inspector on (rails-ops ui-jobs
// 1242): a column's heading opens its note, since it is the same for every
// row, and the real figures are on the row's own page. Where the rows are
// cards and no heading is drawn, one line over them opens every note. With the
// inspector off the headings are plain and the line is not drawn.

import { Info } from "lucide-react";
import { ReceiptNoteWords, useProvArmed, useProvTraced, type ReceiptNote } from "@/components/shared/provenance";
import { HeadingTip } from "@/components/shared/tip-label";

export function NotedHeading({ text, note }: { text: string; note?: ReceiptNote }) {
  const armed = useProvArmed();
  if (!armed || !note) return <HeadingTip text={text} />;
  return (
    <span data-anatomy="D11">
      <HeadingTip text={text} tip={<ReceiptNoteWords note={note} />} />
    </span>
  );
}

/** What a heading that sorts says of its column: a mark after the words, which
 *  opens the note or tip. A press on the words sorts. */
export function HeadingMark({ text, note, tip }: { text: string; note?: ReceiptNote; tip?: string }) {
  const armed = useProvArmed();
  const says = armed && note ? <ReceiptNoteWords note={note} /> : tip;
  if (!says) return null;
  return (
    <span className="inline-flex" data-anatomy={note ? "D11" : undefined}>
      <HeadingTip text={<Info size={13} aria-hidden className="block" />} name={text} tip={says} />
    </span>
  );
}

export function HeadingNotes({
  notes,
  className,
}: {
  notes: { label: string; note: ReceiptNote }[];
  className?: string;
}) {
  const armed = useProvArmed() && notes.length > 0;
  useProvTraced(armed);
  if (!armed) return null;
  return (
    <p className={`mb-3 text-xs text-rb-500 ${className ?? ""}`} data-anatomy="D11" data-heading-notes="">
      <HeadingTip
        text="How these are worked out"
        tip={notes.map((n) => (
          <span key={n.label} className="mt-2 block first:mt-0">
            <span className="block font-semibold">{n.label}</span>
            <ReceiptNoteWords note={n.note} />
          </span>
        ))}
      />
    </p>
  );
}
