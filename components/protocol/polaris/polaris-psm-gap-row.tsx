"use client";

// Polaris — the PSM's mints and redemptions in one closed gap between two of a
// CDP's touches, as one row (rails-ops TO-DO-ui-jobs 402; the model is
// lib/polaris/psm-gap.ts). The shape is the note run row's on the shared shell
// (components/shared/market-note-row.tsx, `NoteRunRow`): the kind in words
// with the count, the gap's dates, and on the spine the share the closing
// touch wrote, each side on its own line as an event's legs are; the pie glyph
// where it wrote none. Opened: the two shares and
// their net, each on the touch's own receipt, the count of trades, and the
// pro-rata sentence with the market's read-more.

import { POLARIS_STRETCH_NOTES } from "@/lib/polaris/receipt-notes";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import { CountChip } from "@/components/shared/count-chip";
import { HeadingTip } from "@/components/shared/tip-label";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import { ledgerFieldProv } from "@/lib/polaris/event-provenance";
import { psmGapNetProv } from "@/lib/polaris/market-note-provenance";
import { pegDefenceSays, polarisModal, POLARIS_WORDS } from "@/lib/polaris/event-templates";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { formatPeth, spineTiny } from "@/lib/polaris/figure-format";
import { formatExact, formatNumber } from "@/lib/utils/format";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { RATE_NOTE_T1, type PsmGapNote } from "@/lib/shared/market-note";
import { printCount } from "@/lib/shared/plural";

const W = POLARIS_WORDS;

const day = (ts: number) => (ts > 0 ? `${shortDate(ts)} ${shortDateYear(ts)}` : "");

/** The gap's dates, the shared parts said once: "5 – 6 Sep '26",
 *  "25 Aug – 5 Sep '26", "29 Dec '25 – 2 Jan '26", or the one day. */
function gapRange(from: number, to: number): string {
  const a = day(from);
  const b = day(to);
  if (!a || a === b) return b;
  const [ad, am, ay] = a.split(" ");
  const [, bm, by] = b.split(" ");
  if (ay !== by) return `${a} – ${b}`;
  return am === bm ? `${ad} – ${b}` : `${ad} ${am} – ${b}`;
}
const signed = (n: number, text: string) => `${n < 0 ? "−" : "+"}${text}`;

export function PolarisPsmGapRow({ note, isLast = false }: { note: PsmGapNote; isLast?: boolean }) {
  const deployment = usePolarisDeployment();
  const stable = note.marketSymbol;
  const stableAddr = deployment.contracts.markets[note.market].stable;
  const coords = { market: note.market, cdpId: note.cdpId, txHash: note.to.txHash, blockNumber: note.to.block };
  // A run of touches' row sums its members' shares (ui-jobs 404).
  const sumProv = (side: "coll" | "debt"): Provenance => ({
    kind: "derived",
    summary: `${side === "coll" ? "Collateral" : "Debt"} share over the run. The sum of the ${side === "coll" ? "pETH" : stable} each event in it wrote as the position's peg stability module (PSM) share (${side === "coll" ? "_mintRedeemCollGain" : "_mintRedeemDebtGain"}).`,
    formula: `Σ ${side === "coll" ? "_mintRedeemCollGain" : "_mintRedeemDebtGain"}`,
    inputs: (note.members ?? []).map((g) => ({
      label: `event at block ${g.to.block.toLocaleString("en-US")}`,
      value: formatExact(side === "coll" ? g.collShare : g.debtShare),
      kind: "chain" as const,
      pclass: "emitted" as const,
    })),
  });
  const collProv = note.members
    ? sumProv("coll")
    : ledgerFieldProv(deployment, "mintRedeemCollGain", coords, note.collShareRaw);
  const debtProv = note.members
    ? sumProv("debt")
    : ledgerFieldProv(deployment, "mintRedeemDebtGain", coords, note.debtShareRaw);
  const collText = signed(note.collShare, formatPeth(Math.abs(note.collShare)));
  const debtText = signed(note.debtShare, formatNumber(Math.abs(note.debtShare)));
  const net = note.priceAtTouch != null ? note.collShare * note.priceAtTouch - note.debtShare : null;
  const range = gapRange(note.from.timestamp, note.to.timestamp);

  // On the spine: the pETH the share added to the collateral points into the
  // position, the debt it added out to the wallet's side, as a touch's legs do.
  const tokens: SpineTokenRow[] = [];
  if (note.collShare !== 0)
    tokens.push({
      symbol: PETH.symbol,
      address: deployment.contracts.tokens.peth,
      direction: note.collShare > 0 ? "right" : "left",
      value: Math.abs(note.collShare),
      ...spineTiny(note.collShare),
      side: "collateral",
    });
  if (note.debtShare !== 0)
    tokens.push({
      symbol: stable,
      address: stableAddr,
      direction: note.debtShare > 0 ? "left" : "right",
      value: Math.abs(note.debtShare),
      ...spineTiny(note.debtShare),
      side: "debt",
    });

  // A run's row counts from before its first event to its last.
  const tradesLabel = note.members ? W.psm_gap_trades_run : W.psm_gap_trades;
  const tradesProv: Provenance | null = note.ordinals
    ? {
        kind: "derived",
        words: POLARIS_STRETCH_NOTES.trades,
        summary: `${tradesLabel}. The market's PrimaryRateSet count at the closing event less the count at the earlier event; the primary rate is re-set at every swap at the peg stability module (PSM).`,
        formula: "count at the later event − count at the earlier event",
        inputs: [
          {
            label: "count at the earlier event",
            value: String(note.ordinals[0]),
            kind: "chain",
            pclass: "indexed",
            note: `PrimaryRateSet logs to block ${note.from.block.toLocaleString("en-US")}`,
          },
          {
            label: "count at the later event",
            value: String(note.ordinals[1]),
            kind: "chain",
            pclass: "indexed",
            note: `PrimaryRateSet logs to block ${note.to.block.toLocaleString("en-US")}`,
          },
        ],
      }
    : null;

  const line = (label: string, tip: string, value: React.ReactNode, key: string) => (
    <div className="flex items-baseline justify-between gap-x-3 py-1" data-psm-gap-line={key}>
      <span className="min-w-0 text-rb-500">
        <HeadingTip text={label} tip={tip} />
      </span>
      <span className="shrink-0 tabular-nums text-foreground">{value}</span>
    </div>
  );

  const tradesWords =
    note.trades != null
      ? `${note.trades.toLocaleString("en-US")} ${note.trades === 1 ? W.psm_gap_swap : W.psm_gap_swaps}`
      : W.psm_gap_swaps;

  return (
    <NoteRowShell
      icon="market"
      isLast={isLast}
      label={`${RATE_NOTE_T1.name}, ${W.psm_gap_head}, ${tradesWords}, ${collText} pETH and ${debtText} ${stable}, ${range}`}
      marker={{ attr: "data-market-note", value: note.id }}
      spine={{ tokens, noteGlyph: "share", pill: { tone: "owner", words: W.psm_gap_head } }}
      header={
        // Under 640px the short words, so the caption keeps its count and dates.
        <span
          className="inline-flex max-w-full shrink-0 items-center text-sm text-rb-500 max-sm:min-w-0 max-sm:shrink max-sm:text-xs"
          data-head-kind=""
        >
          <span className="min-w-0 truncate max-sm:hidden">{W.psm_gap_head}</span>
          <span className="min-w-0 truncate sm:hidden">{W.psm_gap_head_short}</span>
          {note.trades != null && note.trades > 0 && <CountChip count={note.trades} />}
        </span>
      }
      meta={
        <span className="evt-meta ml-auto inline-flex min-h-6 items-center gap-2 whitespace-nowrap">
          <span className="text-xs text-foreground">{range}</span>
        </span>
      }
      title={W.psm_gap_head}
      when={{ ts: note.to.timestamp, from: note.from.timestamp, since: note.from.timestamp }}
    >
      <div className="px-5 pb-3 pt-2 text-sm" data-psm-gap="">
        {note.collShare !== 0 &&
          line(
            W.psm_gap_coll,
            W.tip_psm_gap_coll,
            <Prov info={collProv} value={formatExact(note.collShare)} symbol={PETH.symbol}>
              {collText} pETH
            </Prov>,
            "coll",
          )}
        {note.debtShare !== 0 &&
          line(
            W.psm_gap_debt,
            W.tip_psm_gap_debt,
            <Prov info={debtProv} value={formatExact(note.debtShare)} symbol={stable}>
              {debtText} {stable}
            </Prov>,
            "debt",
          )}
        {net != null &&
          line(
            W.psm_gap_net,
            W.tip_psm_gap_net,
            <Prov info={psmGapNetProv(note)} value={formatExact(net)} symbol={stable}>
              {signed(net, formatNumber(Math.abs(net)))} {stable}
            </Prov>,
            "net",
          )}
        {tradesProv &&
          note.trades != null &&
          line(
            tradesLabel,
            W.tip_psm_gap_trades,
            <Prov info={tradesProv} value={printCount(note.trades)}>
              {note.trades.toLocaleString("en-US")}
            </Prov>,
            "trades",
          )}
        <div className="flex items-start gap-2 pt-2 text-xs leading-relaxed text-ink-body">
          <span className="min-w-0">{pegDefenceSays(note.market)}</span>
          <span className="ml-auto shrink-0">
            <LearnMore inline content={polarisModal("market")} />
          </span>
        </div>
      </div>
    </NoteRowShell>
  );
}
