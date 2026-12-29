"use client";

// The position's export shapes, carried as rows of the shared Tools menu
// (components/shared/tools-menu.tsx) under the provenance inspector's toggle.
// Until 2026-09-25 this was its own "Copy for LLM" trigger beside the back
// button; the shapes are the same, modelled on the affordance Aave use on
// their docs:
//
//   • Copy position    → Markdown to clipboard, ready to paste into an LLM
//   • View as Markdown → opens the snapshot as plain text in a new tab
//   • Download CSV     → the activity timeline as a spreadsheet
//
// The caller supplies a `buildMarkdown` thunk (so the snapshot is stamped at
// click time) and the spoke/trove-scoped event list. The Markdown is built from
// what the page already holds; the CSV, on a windowed page, goes and fetches
// the whole history first (`fetchAllEvents`) — the rows ARE that export, so it
// must not hand over the window under a whole-history filename.
// Per-protocol serialization lives next to the caller (e.g.
// lib/liquity/trove-to-markdown.ts, lib/aave-v4/spoke-to-markdown.ts).
//
// A LARGE export is requested instead of built here (rails-ops decision 0029):
// where the caller passes `queued` and the position has more events than
// INSTANT_EXPORT_MAX_EVENTS (or the page does not know how many), "Download
// CSV" opens <QueuedExportWindow>, which asks rails-server to build the file
// and hands the reader a link to collect it within 24 hours.

import { useContext, useState, type ReactNode } from "react";
import { csvFileName, type CsvFile } from "@/lib/shared/csv";
import { Copy, FileText, Download } from "lucide-react";
import { eventsToCsv } from "@/lib/shared/events-to-csv";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { ToolsMenu, ToolsMenuItem, MenuGroupNote } from "@/components/shared/tools-menu";
import { MenuWalletTools, useWalletMenuRows, withWalletRows } from "@/components/shared/wallet-menu";
import { shouldQueueExport, type QueuedExportRequest } from "@/lib/shared/queued-export";
import dynamic from "next/dynamic";
import { withEventLinks } from "@/lib/shared/position-markdown";
import { eventPageHref, positionPathOf, subjectQueryOf } from "@/lib/shared/event-page-href";

const QueuedExportWindow = dynamic(
  () => import("@/components/shared/queued-export-window").then((m) => m.QueuedExportWindow),
  { ssr: false },
);

/** What a whole-history fetch came back with. `missing` is the index's own
 *  statement that it could not serve every event — a row ceiling, not an error.
 *  Above zero, the CSV is not written: the position's history exceeds what the
 *  source will serve in one answer, and a short file under a whole-history
 *  filename would be the same wrong claim in a different format. Null where
 *  the index left events out and could not count them. */
export type WholeHistoryFetch = {
  events: BaseActivityEvent[];
  missing: number | null;
};

export type ExportMenuProps = {
  /** Builds the Markdown snapshot. Called at click time so `new Date()` inside
   *  the serializer stamps the moment of export, not of render. */
  buildMarkdown: () => string;
  /** A figure the Markdown states is still being read: its rows wait. */
  reading?: boolean;
  /** Chronologically sorted events serialized to the CSV download, and the
   *  source the Markdown's bounded tail is taken from. */
  events: BaseActivityEvent[];
  /** Fetches the position's WHOLE history for the CSV, on a page that loaded a
   *  window. The rows are what this export is for, so it goes and gets them
   *  rather than handing over the window under a whole-history filename. The
   *  wait is shown, and neither a failure nor a short answer downloads anything
   *  — a spreadsheet quietly missing a hundred thousand rows is the wrong claim
   *  this page spent a strand removing. Absent means `events` IS the whole
   *  history. */
  fetchAllEvents?: () => Promise<WholeHistoryFetch>;
  /** What the CSV's rows leave out, for its first line; null where they are the history. */
  csvNote?: (rows: BaseActivityEvent[]) => string | null;
  /** The CSV whole, where the page builds its own (lib/shared/position-exports.ts). */
  buildCsv?: () => CsvFile;
  /** Output file name for the CSV download, including the `.csv` extension. */
  csvFilename: string;
  /** Accessible label for the trigger. */
  ariaLabel?: string;
  /** What each export carries, when the page drew a window — the sentence sits
   *  under the menu items. The position figures and the CSV are whole-history;
   *  the Markdown's event table is a bounded tail, and says which. */
  scopeNote?: string;
  /** The position's queued export, on a protocol rails-server builds one for.
   *  Used in place of `fetchAllEvents` when the history is over the in-browser
   *  threshold (lib/shared/queued-export.ts). */
  queued?: QueuedExportRequest;
  /** Where the shapes ride: the page's Tools menu, or the position card's ⋮
   *  menu (`ToolsMenu` variant). */
  variant?: "tools" | "card" | "crumb";
  /** The `crumb` menu's trigger content and accessible name (`ToolsMenu`
   *  trigger and label). */
  trigger?: (open: boolean) => ReactNode;
  label?: string;
  /** The card menu's glyph and its sheet's heading (`ToolsMenu` glyph). */
  glyph?: ReactNode;
  heading?: string;
  /** The card menu's rows above the shapes (`ToolsMenu` leading). */
  leading?: (close: () => void) => ReactNode;
  /** The family's unit in the rows and the menu's name ("Copy position",
   *  Compound V3's "Copy account"); lower case. */
  noun?: string;
};

export function ExportMenu({
  buildMarkdown,
  buildCsv,
  csvNote,
  reading = false,
  events,
  fetchAllEvents,
  csvFilename,
  ariaLabel = "Export this position",
  scopeNote,
  queued,
  variant,
  leading,
  noun = "position",
  trigger,
  label,
  glyph,
  heading,
}: ExportMenuProps) {
  const [copied, setCopied] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [queuedOpen, setQueuedOpen] = useState(false);
  const queue = shouldQueueExport(queued, fetchAllEvents != null);
  // The heading's Tools menu: the address's copy and save first on a touch
  // screen (`MenuWalletTools`).
  const walletRows = useWalletMenuRows(useContext(MenuWalletTools));

  // Every family's menu sits on its position page or that page's event page,
  // so each event's page is found from this page's address, on this
  // deployment's origin.
  const linkedMarkdown = () => {
    const { origin, pathname, search } = window.location;
    const path = positionPathOf(pathname);
    const subject = subjectQueryOf(search);
    return withEventLinks((id) => origin + eventPageHref(path, id, subject), buildMarkdown);
  };

  const copyMarkdown = async (close: () => void) => {
    try {
      await navigator.clipboard.writeText(linkedMarkdown());
      // The menu closes on action, so surface the confirmation on the trigger.
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error("Failed to copy position markdown:", err);
    }
    close();
  };

  const viewMarkdown = (close: () => void) => {
    const blob = new Blob([linkedMarkdown()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    // Revoke once the new tab has had time to load the blob.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    close();
  };

  const downloadCsv = async (close: () => void) => {
    if (queue) {
      close();
      setQueuedOpen(true);
      return;
    }
    let rows = events;
    if (fetchAllEvents) {
      setPreparing(true);
      setCsvError(null);
      let fetched;
      try {
        fetched = await fetchAllEvents();
      } catch (err) {
        console.error("Failed to load the whole history for the CSV:", err);
        setPreparing(false);
        setCsvError("The whole history could not be loaded, so nothing was downloaded. Try again.");
        return;
      }
      setPreparing(false);
      if (fetched.missing == null || fetched.missing > 0) {
        setCsvError(
          `The index served ${fetched.events.length.toLocaleString("en-US")} events and could not reach ` +
            `${fetched.missing == null ? "the older ones or count them" : `the other ${fetched.missing.toLocaleString("en-US")}`}. Nothing was downloaded: a spreadsheet short of the position ` +
            `would not say so.`,
        );
        return;
      }
      rows = fetched.events;
    }
    // Lead with a UTF-8 BOM so Excel reads non-ASCII token symbols correctly.
    // A page with a queued export writes its family's fixed columns, the same
    // bytes the queued file carries for the same rows.
    const csv = "\uFEFF" + (buildCsv ? buildCsv() : eventsToCsv(rows, queued?.protocol, csvNote?.(rows)));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(csvFilename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    close();
  };

  const hasEvents = events.length > 0;

  return (
    <>
      <ToolsMenu
        ariaLabel={ariaLabel}
        copied={copied}
        variant={variant}
        leading={withWalletRows(walletRows, leading)}
        noun={noun}
        trigger={trigger}
        label={label}
        glyph={glyph}
        heading={heading}
      >
        {(close) => (
          <>
            <ToolsMenuItem
              icon={<Copy size={16} />}
              title={`Copy ${noun}`}
              subtitle={reading ? "Reading the live figures…" : "Copy as Markdown for LLMs"}
              disabled={reading}
              onClick={() => void copyMarkdown(close)}
            />
            <ToolsMenuItem
              icon={<FileText size={16} />}
              title="View as Markdown"
              group="export"
              subtitle={reading ? "Reading the live figures…" : `View this ${noun} as plain text`}
              disabled={reading}
              onClick={() => viewMarkdown(close)}
            />
            <ToolsMenuItem
              icon={<Download size={16} />}
              title="Download CSV"
              group="export"
              subtitle={
                preparing
                  ? "Loading the whole history…"
                  : queue
                    ? "Every event, prepared as a file to collect"
                    : fetchAllEvents
                      ? "Every event as a spreadsheet"
                      : "Activity timeline as a spreadsheet"
              }
              onClick={() => void downloadCsv(close)}
              disabled={!hasEvents || preparing}
            />
            {csvError && (
              <MenuGroupNote group="export">
                <p className="px-4 pb-1 pt-1 text-[11px] leading-relaxed text-rb-500" role="status">
                  {csvError}
                </p>
              </MenuGroupNote>
            )}
            {scopeNote && (
              <MenuGroupNote group="export">
                <p
                  data-export-scope-note
                  className="border-t border-rb-200 px-4 pb-1 pt-2 text-[11px] leading-relaxed text-rb-500 dark:border-rb-800"
                >
                  {scopeNote}
                </p>
              </MenuGroupNote>
            )}
          </>
        )}
      </ToolsMenu>
      {queuedOpen && queued && <QueuedExportWindow request={queued} onClose={() => setQueuedOpen(false)} />}
    </>
  );
}
