"use client";

// The heading's panel after the wallet's protocols: what the wallet holds that
// no wallet table lists (lib/wallet/elsewhere.ts), a row each, and what could not be
// read. Two reads, Pendle's apart from the rest: each draws under what stands as it
// lands, so neither holds back or moves the other's rows. It asks as it draws, once
// per address, and says so while it reads. A wallet page with no protocol to draw has
// both answers from its own reads and hands them over (`keepElsewhere`, `keepPendle`).
// The page of a protocol the wallet holds nothing in asks once it has drawn:
// both (`askElsewhere`, `askPendle`) where the wallet has no protocol above them, and
// the first alone where its link names one of their explorers.

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { usePageFixture } from "@/components/shared/page-fixture";
import { StatusDot } from "@/components/shared/status-dot";
import { TryAgain } from "@/components/shared/try-again";
import { HEADING_PROTOCOL, INLINE_LINK } from "@/lib/shared/ui-grammar";
import { PANEL_ROW_LINK, rowSize } from "@/components/shared/wallet-positions-menu";
import {
  COW_TRADES_READ,
  PENDLE_READ,
  onlyTrades,
  pendleRow,
  type PendleHeld,
  type WalletElsewhere,
} from "@/lib/wallet/elsewhere";

const WAIT_MS = 15_000;

/** One read per wallet at `/api/chain/wallet/<address>/<part>`. */
function asker<T>(part: string) {
  const reads = new Map<string, Promise<T | null>>();
  return {
    /** The wallet's read, asked once, whatever it answers; `again` asks anew. */
    ask(address: string, again = false): Promise<T | null> {
      const key = address.toLowerCase();
      let read = again ? undefined : reads.get(key);
      if (!read) {
        read = fetch(`/api/chain/wallet/${key}/${part}`, { signal: AbortSignal.timeout(WAIT_MS) })
          .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
          .catch(() => null);
        reads.set(key, read);
      }
      return read;
    },
    /** An answer the page has asked for, in place of a read here. */
    keep(address: string, answer: Promise<T>) {
      reads.set(
        address.toLowerCase(),
        answer.catch(() => null),
      );
    },
  };
}

const others = asker<WalletElsewhere>("elsewhere");
const pendleReads = asker<PendleHeld>("pendle");
export const askElsewhere = others.ask;
export const askPendle = pendleReads.ask;
export const keepPendle = pendleReads.keep;
export const keepElsewhere = others.keep;

const NONE: WalletElsewhere = { rows: [], unread: [], notRead: [] };
const NO_PENDLE: PendleHeld = { open: 0, failed: false };
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** `missing`: the stored reads the protocols above are without. `alone`: no
 *  protocol stands above, so a wallet with nothing here either is said to hold none. */
export function ElsewhereRows({
  address,
  close,
  large = false,
  missing,
  askMissing,
  alone = false,
  nothing = "No other positions.",
  onOnlyTrades,
}: {
  address: string;
  close: () => void;
  large?: boolean;
  missing: string[];
  /** Reads those again. */
  askMissing: () => void;
  alone?: boolean;
  /** Those words, where the page has others for it. */
  nothing?: string;
  /** Told whether trades are all the wallet has, for the heading over these rows. */
  onOnlyTrades?: (only: boolean) => void;
}) {
  const fixture = usePageFixture();
  const sample = fixture ? (fixture.elsewhere ?? NONE) : undefined;
  const samplePendle = fixture ? (fixture.pendle ?? NO_PENDLE) : undefined;
  const [answer, setAnswer] = useState<WalletElsewhere | null | undefined>(sample);
  const [pendle, setPendle] = useState<PendleHeld | null | undefined>(samplePendle);
  // Pendle's row stands first where its answer landed first.
  const [pendleFirst, setPendleFirst] = useState(false);
  const ask = useCallback(
    (again: boolean) => {
      if (sample) return;
      setAnswer(undefined);
      void askElsewhere(address, again).then(setAnswer);
    },
    [address, sample],
  );
  const pendleAsk = useCallback(
    (again: boolean) => {
      if (samplePendle) return;
      setPendle(undefined);
      setPendleFirst(false);
      void askPendle(address, again).then(setPendle);
    },
    [address, samplePendle],
  );
  useEffect(() => {
    ask(false);
    pendleAsk(false);
  }, [ask, pendleAsk]);
  if (pendle !== undefined && answer === undefined && !pendleFirst) setPendleFirst(true);
  const trades = alone && missing.length === 0 && onlyTrades(answer, pendle);
  useLayoutEffect(() => onOnlyTrades?.(trades), [onOnlyTrades, trades]);
  const pendleFailed = pendle === null || pendle?.failed === true;
  const othersFailed = answer === null || (answer?.unread.length ?? 0) > 0;
  const unread = [
    ...(answer === undefined ? [] : missing),
    ...(answer === null ? ["Liquidity positions", COW_TRADES_READ] : (answer?.unread ?? [])),
    ...(pendleFailed ? [PENDLE_READ] : []),
  ];
  const fromPendle = pendle ? pendleRow(address, pendle) : null;
  const rows = pendleFirst
    ? [...(fromPendle ? [fromPendle] : []), ...(answer?.rows ?? [])]
    : [...(answer?.rows ?? []), ...(fromPendle ? [fromPendle] : [])];
  const reading = [
    ...(answer === undefined ? ["liquidity positions", "CoW Protocol trades"] : []),
    ...(pendle === undefined ? ["Pendle positions"] : []),
  ];
  return (
    <div
      className={large ? "[&>*]:my-0!" : undefined}
      data-wallet-elsewhere-rows={reading.length > 0 ? "reading" : answer || fromPendle ? rows.length : "unread"}
    >
      {rows.map((r) => (
        <Link
          key={r.id}
          href={r.href}
          prefetch={false}
          role="menuitem"
          aria-label={`${r.name}: ${r.words}`}
          className={`${PANEL_ROW_LINK} ${rowSize(large)}`}
          onClick={close}
          data-wallet-elsewhere-row={r.id}
        >
          <ProtocolIcon id={r.id} className={`${large ? "size-6" : "size-4"} shrink-0`} />
          <span className="min-w-0" aria-hidden="true">
            {r.name}
          </span>
          {r.open && (
            <span className={`flex shrink-0 items-center ${large ? "" : "ml-auto pl-3"}`} aria-hidden="true">
              <StatusDot tone="open" />
            </span>
          )}
          {!large && <span className="w-3.5 shrink-0" aria-hidden="true" />}
        </Link>
      ))}
      {unread.length > 0 && (
        <div className={HEADING_PROTOCOL.menuLine} data-wallet-elsewhere-unread="">
          <TryAgain
            ask={() => {
              if (othersFailed) ask(true);
              if (pendleFailed) pendleAsk(true);
              if (missing.length > 0) askMissing();
            }}
          >
            {and(unread)} could not be read.
          </TryAgain>
        </div>
      )}
      {reading.length > 0 ? (
        <div className={HEADING_PROTOCOL.menuLine} role="status">
          Reading {and(reading)}…
        </div>
      ) : alone && unread.length === 0 && rows.length === 0 ? (
        <div className={HEADING_PROTOCOL.menuLine} role="status">
          {answer?.cut?.length ? `${and(answer.cut)} answered in part, so a position may be missing.` : nothing}
        </div>
      ) : null}
      {(answer?.notRead.length ?? 0) > 0 && (
        <div className={HEADING_PROTOCOL.menuLine} data-wallet-elsewhere-not-read="">
          <span>
            Not read here:{" "}
            {answer!.notRead.map((e, i) => (
              <span key={e.id}>
                {i > 0 && ", "}
                <Link href={e.href} prefetch={false} onClick={close} className={INLINE_LINK}>
                  {e.name}
                </Link>
              </span>
            ))}
            .
          </span>
        </div>
      )}
    </div>
  );
}
