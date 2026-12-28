"use client";

// The heading's panel after the wallet's protocols: what the wallet holds that
// no wallet table lists (lib/wallet/elsewhere.ts), a row each, and what could not be
// read. It asks as it draws, once per address, and says so while it reads; the
// wallet page asks once it has drawn (`askElsewhere`) where the wallet has no
// protocol above them, or its link names one of their explorers.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { usePageFixture } from "@/components/shared/page-fixture";
import { StatusDot } from "@/components/shared/status-dot";
import { TryAgain } from "@/components/shared/try-again";
import { HEADING_PROTOCOL, INLINE_LINK } from "@/lib/shared/ui-grammar";
import { PANEL_ROW_LINK, rowSize } from "@/components/shared/wallet-positions-menu";
import type { WalletElsewhere } from "@/lib/wallet/elsewhere";

const reads = new Map<string, Promise<WalletElsewhere | null>>();

const WAIT_MS = 15_000;

/** The wallet's read, asked once, whatever it answers; `again` asks anew. */
export function askElsewhere(address: string, again = false): Promise<WalletElsewhere | null> {
  const key = address.toLowerCase();
  let read = again ? undefined : reads.get(key);
  if (!read) {
    read = fetch(`/api/chain/wallet/${key}/elsewhere`, { signal: AbortSignal.timeout(WAIT_MS) })
      .then((r) => (r.ok ? (r.json() as Promise<WalletElsewhere>) : null))
      .catch(() => null);
    reads.set(key, read);
  }
  return read;
}

const NONE: WalletElsewhere = { rows: [], unread: [], notRead: [] };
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
}: {
  address: string;
  close: () => void;
  large?: boolean;
  missing: string[];
  /** Reads those again. */
  askMissing: () => void;
  alone?: boolean;
}) {
  const fixture = usePageFixture();
  const sample = fixture ? (fixture.elsewhere ?? NONE) : undefined;
  const [answer, setAnswer] = useState<WalletElsewhere | null | undefined>(sample);
  const ask = useCallback(
    (again: boolean) => {
      if (sample) return;
      setAnswer(undefined);
      void askElsewhere(address, again).then(setAnswer);
    },
    [address, sample],
  );
  useEffect(() => ask(false), [ask]);
  const unread = [
    ...missing,
    ...(answer === null ? ["Liquidity positions", "CoW Protocol trades on Ethereum"] : (answer?.unread ?? [])),
  ];
  return (
    <div
      className={large ? "[&>*]:my-0!" : undefined}
      data-wallet-elsewhere-rows={answer === undefined ? "reading" : (answer?.rows.length ?? "unread")}
    >
      {answer?.rows.map((r) => (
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
      {answer === undefined ? (
        <div className={HEADING_PROTOCOL.menuLine} role="status">
          Reading liquidity positions and CoW Protocol trades…
        </div>
      ) : unread.length > 0 ? (
        <div className={HEADING_PROTOCOL.menuLine} data-wallet-elsewhere-unread="">
          <TryAgain
            ask={() => {
              ask(true);
              if (missing.length > 0) askMissing();
            }}
          >
            {and(unread)} could not be read.
          </TryAgain>
        </div>
      ) : alone && answer?.rows.length === 0 ? (
        <div className={HEADING_PROTOCOL.menuLine} role="status">
          No other positions.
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
