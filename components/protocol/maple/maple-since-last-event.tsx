"use client";

// Maple — "Since its last event": the interest from the wallet's newest row to
// now, pinned in the timeline's head slot.
// ----------------------------------------------------------------------------
// Every row states the interest since the pool's previous row. The one
// stretch no row covers is the newest row to now, and without it the rows'
// interest does not add up to the card's figure (Maple newcomer round 2, M1).
// This row states that stretch the way the rows state theirs: its period, the
// claim at each end, and the difference. Nothing moved the holding in between
// (every share movement is a row), so the difference is the pool's rate rising
// on it.
//
// The frame is <NoteRowShell>'s with the live-window glyph, as Polaris's
// "Since its last touch" row: the holder did nothing inside the window.

import { NoteRowShell } from "@/components/shared/note-row-shell";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { AmountText } from "@/components/shared/amount-text";
import { digitsOf, digitsSum, figureReceipt, negated } from "@/lib/shared/figure-receipt";
import { priceOperand, unitsHeld } from "@/lib/shared/price-operand";
import { formatDate, formatDayMonth, formatDuration } from "@/lib/date";
import { LOAD_GROUP_WAY, waitedGroups, type MapleSinceLastEvent, type MapleSinceLastWait } from "@/lib/maple/row-times";
import { positionCurrentValueProv, rowClaimInputs } from "@/lib/maple/event-provenance";
import { MAPLE_POSITION_NOTES } from "@/lib/maple/receipt-notes";

const thenProv = (s: MapleSinceLastEvent): Provenance => ({
  kind: "chain-derived",
  words: MAPLE_POSITION_NOTES.claimThen,
  pclass: "state",
  summary: `${s.assetSymbol} the position's ${s.poolSymbol} were worth just after its newest event (block ${s.lastBlock.toLocaleString("en-US")}). The shares held plus any in the withdrawal queue, times the pool's rate in that block. The same figure that event's row states as the claim after it.`,
  contract: { name: "Maple pool (ERC-4626)", address: "" },
  via: "(shares + escrowed) × rate at the newest event's block",
  formula: "(shares + escrowed) × rate",
  inputs: rowClaimInputs(s.row),
});

/** The claim now in every digit, where a number holds them. */
const claimNowDigits = (s: MapleSinceLastEvent) =>
  s.assetDecimals != null && unitsHeld(s.claimNow, s.assetDecimals) ? s.claimNow.toFixed(s.assetDecimals) : undefined;

const interestProv = (s: MapleSinceLastEvent): Provenance => ({
  kind: "chain-derived",
  words: MAPLE_POSITION_NOTES.interestNow,
  pclass: "state",
  summary: `${s.assetSymbol} the position's ${s.poolSymbol} earned since its newest event. The claim now less the claim that event left. Every share movement is an event, so the holding has not changed since; the difference is the pool's rate rising on it. The rows below state the interest between each pair of events; with this figure they add up to the interest on the card.`,
  contract: { name: "Maple pool (ERC-4626)", address: "" },
  via: "claim now − claim after the newest event",
  formula: "claim now − claim then",
  inputs: [
    { label: "claim now", kind: "chain-derived", pclass: "state", ...priceOperand(s.claimNow, claimNowDigits(s)) },
    { label: "claim then", value: s.claimThenExact, kind: "chain-derived", pclass: "state" },
  ],
});

/** The interest in every digit where the claim now is held whole. */
const interestReceipt = (s: MapleSinceLastEvent) =>
  figureReceipt(
    interestProv(s),
    s.interest,
    digitsOf(s.interest, digitsSum([claimNowDigits(s), negated(s.claimThenExact)])),
  );

// One rounding rule, the rows' and the card's: in full to three decimals.
const Amount = ({ value, symbol, signed = false }: { value: number; symbol: string; signed?: boolean }) => (
  <span className="font-semibold text-foreground tabular-nums">
    {signed ? (value >= 0 ? "+" : "−") : ""}
    <AmountText value={Math.abs(value)} format="number" /> {symbol}
  </span>
);

export function MapleSinceLastEventRow({
  lines,
  waits,
  now,
}: {
  lines: MapleSinceLastEvent[];
  /** The pools whose figure waits for a large group to be opened. */
  waits: MapleSinceLastWait[];
  /** Unix seconds the page counts the stretch to; null until the browser's clock
   *  has arrived (hooks/useMountedNow), when the length is left out. */
  now: number | null;
}) {
  if (lines.length === 0) return waits.length > 0 ? <WaitingRow waits={waits} /> : null;
  const multi = lines.length + waits.length > 1;
  const newest = Math.max(...lines.map((l) => l.lastAt));
  // Two pools whose last events are days apart have no one period to name.
  const apart = new Set(lines.map((l) => formatDayMonth(l.lastAt))).size > 1;
  const period = apart
    ? "since each pool's last event"
    : `since ${formatDayMonth(newest)}${now == null ? "" : `, ${formatDuration(newest, now)}`}`;
  // The figure is live: the claim is read at the head block, and the pool's
  // rate rises on it every block.
  const blockNow = Math.max(...lines.map((l) => l.blockNow));
  const live = `as of block ${blockNow.toLocaleString("en-US")}, rises every block`;
  return (
    <NoteRowShell
      icon="live-window"
      label={`Since its last event: interest ${period}, ${live}`}
      marker={{ attr: "data-live-window", value: "maple-since-last-event" }}
      header={
        <>
          <span className="text-sm text-foreground">Since its last event</span>
          {lines.map((s) => (
            <Prov key={s.pool} echo {...interestReceipt(s)}>
              <span className="text-sm">
                <Amount value={s.interest} symbol={s.assetSymbol} signed />
              </span>
            </Prov>
          ))}
          {waits.map((w) => (
            <Waiting key={w.pool} symbol={w.assetSymbol} />
          ))}
          <span className="ml-auto text-xs text-rb-500">
            interest {period} · {live}
          </span>
        </>
      }
    >
      <div className="px-5 pb-3 pt-1 text-xs space-y-2">
        {lines.map((s) => (
          <div key={s.pool} className="space-y-1">
            {multi && <div className="font-medium text-foreground">{s.poolSymbol} pool</div>}
            <Line label={`Claim after the last event, ${formatDate(s.lastAt)}`}>
              <Prov info={thenProv(s)} value={s.claimThenExact}>
                <Amount value={s.claimThen} symbol={s.assetSymbol} />
              </Prov>
            </Line>
            <Line label={`Claim now, block ${s.blockNow.toLocaleString("en-US")}`}>
              <Prov
                {...figureReceipt(
                  positionCurrentValueProv(s.assetSymbol, s.poolSymbol, s.blockNow, undefined, s.parts),
                  s.claimNow,
                )}
              >
                <Amount value={s.claimNow} symbol={s.assetSymbol} />
              </Prov>
            </Line>
            <div className="border-t border-rb-300/40 pt-1 dark:border-rb-700/40">
              <Line label="Interest, the difference">
                <Prov {...interestReceipt(s)}>
                  <Amount value={s.interest} symbol={s.assetSymbol} signed />
                </Prov>
              </Line>
            </div>
          </div>
        ))}
        {waits.map((w) => (
          <p key={w.pool}>{waitText(w)}</p>
        ))}
        <p className="text-[11px] leading-snug text-rb-400">
          No event has moved the shares since, so this is the pool&rsquo;s rate rising on them; nothing is paid out.
          Each row below states the interest since the pool&rsquo;s previous row, and with this line they add up to the
          interest in Earned so far.
        </p>
      </div>
    </NoteRowShell>
  );
}

/** A figure not worked out yet. */
const Waiting = ({ symbol }: { symbol: string }) => (
  <span className="text-sm text-rb-500" data-maple-waits="since-last">
    &mdash; {symbol}
  </span>
);

const waitText = (w: MapleSinceLastWait) =>
  `The ${w.assetSymbol} interest is worked out once ${waitedGroups(w.folders)} in the timeline ${w.folders.length === 1 ? "is" : "are"} loaded: it needs the claim just after the last event, which is in there. ${LOAD_GROUP_WAY}`;

/** The row where no pool's figure is known yet. */
function WaitingRow({ waits }: { waits: MapleSinceLastWait[] }) {
  const folders = [...new Set(waits.flatMap((w) => w.folders))];
  const since = `interest since ${formatDayMonth(Math.max(...waits.map((w) => w.lastAt)))}`;
  return (
    <NoteRowShell
      icon="live-window"
      label={`Since its last event: ${since}, not worked out yet`}
      marker={{ attr: "data-live-window", value: "maple-since-last-event" }}
      header={
        <>
          <span className="text-sm text-foreground">Since its last event</span>
          {waits.map((w) => (
            <Waiting key={w.pool} symbol={w.assetSymbol} />
          ))}
          <span className="ml-auto text-xs text-rb-500">
            {since} &middot; worked out once {waitedGroups(folders)} {folders.length === 1 ? "is" : "are"} loaded
          </span>
        </>
      }
    >
      <div className="px-5 pb-3 pt-1 text-xs space-y-2">
        {waits.map((w) => (
          <p key={w.pool}>{waitText(w)}</p>
        ))}
      </div>
    </NoteRowShell>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span className="text-rb-500">{label}</span>
      <span className="shrink-0">{children}</span>
    </div>
  );
}
