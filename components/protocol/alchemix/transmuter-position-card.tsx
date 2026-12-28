// One Transmuter position on the shared position card (rails-ops
// TO-DO-position-card 322, 323): the listing row, and the parts its page's
// overview draws (transmuter-first-view.tsx).
//
// A TRANSMUTER POSITION HAS NO GRADE. Nothing about it is read from the
// contract at a block: the stake, the maturity block and the claim are the
// Transmuter's logs, replayed. So the card states no grade sentence and no
// reading block, only the blocks the logs name.
//
// MATURITY IS A BLOCK, STATED AGAINST A BLOCK. `timeToTransmute` is measured
// in blocks, and the maturity the server serves was settled from the value in
// force when the position was created (never the parameter read at head, which
// has moved six times per mainnet line). Whether it has matured is said against
// the block the market is indexed to. The days are an estimate at the chain's
// block time and say so. A maturing position headlines the date that estimate
// lands on, marked "≈", with the block under it and the arithmetic on hover and
// in the receipt. A matured or claimed one keeps the block: the data carries no
// timestamp for the block it matured at.
//
// THE CLAIM IS TWO AMOUNTS IN TWO UNITS: the vested part, paid out in vault
// shares, and the rest of the deposit returned as the synthetic. Neither is
// drawn in the other's unit. A claimed position is a closed card: its stake and
// maturity as heads, Claimed as the outcome, what was paid out beside it.

import type { ReactNode } from "react";
import { Clock } from "lucide-react";
import { useMountedNow } from "@/hooks/useMountedNow";
import {
  PositionCard,
  type PositionCardDetailSlots,
  type PositionCardHead,
  type PositionCardListingSlots,
  type PositionCardOutcome,
  type PositionCardStatus,
} from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { formatUnitsExact } from "@/lib/utils/format";
import { formatDate } from "@/lib/date";
import { blockSpanSeconds, secondsPerBlock } from "@/lib/shared/block-rate";
import type { TransmuterMaturityEstimate } from "@/lib/alchemix/transmuter-provenance";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import type { AlchemixAmount, AlchemixTransmuterPositionSummary } from "@/types/api/alchemix";
import { transmuterEarlyClaim } from "@/lib/alchemix/transmuter-early-claim";
import { TRANSMUTER_FIRST_VIEW as W } from "@/lib/alchemix/transmuter-first-view-words";
import type { ChainTruthTowerData, TowerLine } from "@/lib/shared/chain-truth-economics";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { NOT_READ } from "@/components/shared/first-view/slots";
import { AssetAmount } from "@/components/shared/asset-amount";
import { TRANSMUTER_WORDS as TW } from "@/lib/alchemix/transmuter-words";
import { getKnownInfrastructure } from "@/lib/shared/known-infrastructure";
import type { ChainId } from "@/lib/shared/chains";
import { AmountText } from "@/components/shared/amount-text";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { BlockRef } from "@/components/shared/block-ref";
import { AlchemixIdentity, AlchemixTag, alchemixChip } from "@/components/protocol/alchemix/alchemix-position-card";

const block = (n: number) => n.toLocaleString("en-US");

/** The synthetic and every vault share are 18 decimals on every line. */
const WAD_DECIMALS = 18;

export type TransmuterState = "maturing" | "matured" | "claimed";

export function transmuterState(p: AlchemixTransmuterPositionSummary): TransmuterState {
  if (p.status === "claimed") return "claimed";
  return p.maturity.matured ? "matured" : "maturing";
}

/** The tag: Claimed, the one end state. A maturing or matured position is
 *  live, and the Matures at headline says which. */
function transmuterStatus(p: AlchemixTransmuterPositionSummary): PositionCardStatus | null {
  return p.status === "claimed" ? { word: TW.claimed, tone: "muted" } : null;
}

/** An amount from a log: the headline form, the exact figure on hover. */
function amountFigure(a: AlchemixAmount, symbol: string): ReactNode {
  return (
    <span title={`${formatUnitsExact(a.raw, WAD_DECIMALS)} ${symbol}`}>
      <AmountText value={Number(a.raw.split(".")[0]) / 10 ** WAD_DECIMALS} format="headline" symbol={symbol} />
    </span>
  );
}

/** "about 3 days", from a span in seconds. */
export function aboutDuration(seconds: number): string {
  const hours = seconds / 3600;
  if (hours < 1) return "under an hour";
  if (hours < 48) return `about ${Math.round(hours)} hours`;
  return `about ${Math.round(hours / 24)} days`;
}

/** The date a maturing position is estimated to mature, from the blocks still
 *  to go at the chain's block time in each era (lib/shared/block-rate.ts; Base's
 *  0.2 s from Denim, ui-jobs 615), counted from `nowMs`. Null once matured or
 *  claimed, on a chain with no block time here, or before the browser's clock
 *  has arrived (`nowMs` null): a server render and a browser an hour apart
 *  would otherwise draw two dates. */
export function transmuterMaturityEstimate(
  p: AlchemixTransmuterPositionSummary,
  nowMs: number | null,
): TransmuterMaturityEstimate | null {
  const m = p.maturity;
  const spb = m.referenceBlock == null ? null : secondsPerBlock(p.chainId, m.referenceBlock);
  if (
    nowMs == null ||
    p.status === "claimed" ||
    m.matured !== false ||
    m.referenceBlock == null ||
    m.blocksRemaining == null ||
    !spb
  ) {
    return null;
  }
  const fromMs = nowMs;
  const seconds = Math.round(blockSpanSeconds(p.chainId, m.referenceBlock, m.referenceBlock + m.blocksRemaining) ?? 0);
  return {
    referenceBlock: m.referenceBlock,
    blocksRemaining: m.blocksRemaining,
    secondsPerBlock: spb,
    seconds,
    fromMs,
    atMs: fromMs + seconds * 1000,
  };
}

/** Deposited, stamped with its block, and Matures at. */
function transmuterHeads(
  p: AlchemixTransmuterPositionSummary,
  estimate: TransmuterMaturityEstimate | null,
): PositionCardHead[] {
  const m = p.maturity;
  let figure: ReactNode = <BlockRef block={m.maturationBlock} size={20} />;
  let title: string | undefined;
  let note: ReactNode = null;
  if (estimate) {
    const about = aboutDuration(estimate.seconds);
    figure = (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums max-sm:text-lg">
        <Clock className="size-4 shrink-0 text-rb-500" aria-hidden />≈ {formatDate(new Date(estimate.atMs))}
      </span>
    );
    title =
      `Estimated: block ${block(m.maturationBlock)} is ${block(estimate.blocksRemaining)} blocks past block ` +
      `${block(estimate.referenceBlock)}, the block the market is indexed to. At ${estimate.secondsPerBlock} seconds a block ` +
      `that is ${about} from now.`;
    note = (
      <>
        <BlockRef block={m.maturationBlock} size={12} />
        {` · ${about}`}
      </>
    );
  } else if (p.status !== "claimed" && m.referenceBlock != null && m.matured) {
    note = (
      <>
        matured; the market is indexed to <BlockRef block={m.referenceBlock} size={12} />
      </>
    );
  }
  return [
    {
      id: "deposited",
      label: TW.deposited,
      value: amountFigure(p.staked, p.staked.symbol),
      assets: alchemixChip(p.staked.symbol),
      sub: <BlockRef block={m.startBlock} size={12} />,
    },
    {
      id: "matures-at",
      label: TW.maturesAt,
      value: <span title={title}>{figure}</span>,
      sub: note ? <span className="tabular-nums">{note}</span> : undefined,
    },
  ];
}

/** An amount as the overview draws it: its receipt, and its token as the icon. */
const Figure = ({ line, iconSize }: { line: TowerLine; iconSize?: number }) => (
  <Prov info={line.prov} value={line.exact} symbol={line.symbol}>
    <AssetAmount
      value={line.amount}
      symbol={line.symbol}
      address={line.address}
      exact={line.exact}
      iconSize={iconSize}
    />
  </Prov>
);

/** A figure's small line. */
const Small = ({ children }: { children: ReactNode }) => (
  <span className="block text-xs font-normal text-rb-500 tabular-nums" data-prov-exempt="">
    {children}
  </span>
);

const NO_FIGURE = "None";

/** The position's parts for its page's overview (transmuter-first-view.tsx).
 *  An unclaimed one leads with what went in and what has vested; a claimed one
 *  with what went in and what it paid out. */
export function transmuterPositionSlots({
  p,
  deposit,
  lines,
  vested,
  maturity,
  worth,
  term,
  depositedOn,
}: {
  p: AlchemixTransmuterPositionSummary;
  deposit: TowerLine;
  lines: ChainTruthTowerData;
  /** Unclaimed: null where the market's indexed block is not known. */
  vested: TowerLine | null;
  maturity: { estimate: TransmuterMaturityEstimate | null; prov: Provenance };
  /** The payout at the vault's rate; null where nothing was paid out. */
  worth: { unread: true } | { unread: false; line: TowerLine } | null;
  /** "17 of about 274 days". */
  term: string | null;
  depositedOn: string | null;
}): PositionCardDetailSlots {
  const claimed = p.status === "claimed";
  const myt = p.claim?.claimed?.symbol ?? p.mytSymbol ?? "vault shares";
  const exited = (key: string) => lines.collateral.exited.find((l) => l.key === key);
  const payout = lines.debt.current[0];
  const heads: PositionCardHead[] = [
    {
      id: "deposited",
      label: TW.deposited,
      labelTip: W.depositedTip,
      tier: "amount",
      value: <Figure line={deposit} />,
    },
    claimed
      ? {
          id: "second",
          label: TW.paidOut,
          labelTip: W.paidOutTip(myt),
          tier: "amount",
          ...(!p.claim?.claimed
            ? { value: null, unavailable: NOT_READ }
            : { value: payout ? <Figure line={payout} /> : NO_FIGURE }),
        }
      : {
          id: "second",
          label: W.vestedSoFar,
          labelTip: W.vestedTip(myt),
          tier: "amount",
          ...(vested
            ? {
                value: (
                  <>
                    <Figure line={vested} />
                    {p.maturity.matured !== true && p.maturity.referenceBlock != null ? (
                      <Small>
                        {W.vestedAt} <BlockRef block={p.maturity.referenceBlock} size={12} />
                      </Small>
                    ) : null}
                  </>
                ),
              }
            : { value: null, unavailable: NOT_READ }),
        },
  ];
  const part = (id: string, label: string, tip: string, line: TowerLine | undefined): PositionPanelRow[] =>
    line ? [{ id, label, tip, value: <Figure line={line} iconSize={16} /> }] : [];
  const under = worth && !worth.unread ? worth.line.symbol : "the token under the vault";
  const { estimate, prov } = maturity;
  const past = p.maturity.matured === true;
  const early = p.claim ? Math.max(0, p.maturity.maturationBlock - p.claim.blockNumber) : 0;
  const vestsAt = <BlockRef block={p.maturity.maturationBlock} size={16} />;
  const rows: PositionPanelRow[] = claimed
    ? [
        ...(worth
          ? [
              {
                id: "worth",
                label: W.worth,
                tip: W.worthTip(myt, under),
                ...(worth.unread
                  ? { value: null, unavailable: NOT_READ }
                  : { value: <Figure line={worth.line} iconSize={16} /> }),
              },
            ]
          : []),
        ...part("vested", TW.vested, W.vestedClaimTip, exited("stake-converted")),
        ...part("returned", TW.returned, W.returnedTip, exited("stake-returned")),
        ...part("fee", TW.earlyExitFee, W.feeTip, exited("stake-exit-fee")),
        ...(term ? [{ id: "term", label: W.term, tip: W.termTip, value: term }] : []),
        {
          id: "matures",
          label: early ? W.wouldMature : W.matured,
          tip: early ? W.wouldMatureTip : W.maturedTip,
          value: (
            <>
              <Prov info={prov}>{vestsAt}</Prov>
              {early ? <Small>{W.blocksEarly(block(early))}</Small> : null}
            </>
          ),
        },
      ]
    : [
        {
          id: "matures",
          label: past ? W.matured : W.matures,
          tip: past ? W.maturedTip : W.maturesTip,
          value: (
            <>
              <Prov info={prov}>{estimate ? `≈ ${formatDate(new Date(estimate.atMs))}` : vestsAt}</Prov>
              {estimate ? (
                <Small>
                  <BlockRef block={p.maturity.maturationBlock} size={12} /> · {aboutDuration(estimate.seconds)}
                </Small>
              ) : past && p.maturity.referenceBlock != null ? (
                <Small>
                  {W.indexedTo} <BlockRef block={p.maturity.referenceBlock} size={12} />
                </Small>
              ) : null}
            </>
          ),
        },
        {
          id: "since",
          label: W.depositedOn,
          tip: W.depositedOnTip,
          value: depositedOn ? (
            <>
              {depositedOn}
              <Small>
                <BlockRef block={p.maturity.startBlock} size={12} />
              </Small>
            </>
          ) : (
            <BlockRef block={p.maturity.startBlock} size={16} />
          ),
        },
      ];
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status: transmuterStatus(p),
    tag: <AlchemixTag market={alchemixMarketWord(p.syntheticSymbol, "transmuter")} id={p.nftId} />,
    identity: undefined,
    name: positionName({
      market: alchemixMarketWord(p.syntheticSymbol, "transmuter"),
      noun: POSITION_NOUN.alchemix,
      id: p.nftId,
    }),
    heads,
    panel: [rows, []],
    counters: null,
    explainer: { body: null },
    learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
    menu: { exports: { off: "No exports on this card yet.", standard: "S57" } },
  };
}

/** A claimed position's outcome: Claimed, the claim's block (and how early it
 *  came), and what it paid out beside it. */
function transmuterOutcome(p: AlchemixTransmuterPositionSummary): PositionCardOutcome | undefined {
  const c = p.claim;
  if (p.status !== "claimed" || !c) return undefined;
  const mytSymbol = c.claimed?.symbol ?? p.mytSymbol ?? "vault shares";
  const early = transmuterEarlyClaim(p);
  const returned =
    c.unclaimed && c.unclaimed.raw !== "0" ? (
      <div className="text-xs mt-0.5 leading-snug text-rb-500">
        and{" "}
        <span className="inline-flex items-center gap-1 tabular-nums">
          {amountFigure(c.unclaimed, c.unclaimed.symbol)}
          <TokenChipIcon symbol={c.unclaimed.symbol} size={14} filterable={false} />
        </span>{" "}
        {TW.returnedUnvested}
      </div>
    ) : null;
  return {
    word: TW.claimed,
    footnote: (
      <div className="text-xs mt-0.5 text-rb-500 tabular-nums">
        <BlockRef block={c.blockNumber} size={12} />
        {early ? `, ${block(early.blocksEarly)} blocks before maturity` : ""}
      </div>
    ),
    extra: {
      label: TW.paidOut,
      value: (
        <div className="mt-2">
          <span className="inline-flex items-center gap-1.5 text-lg font-bold text-foreground/80">
            {c.claimed ? (
              <>
                {amountFigure(c.claimed, mytSymbol)}
                <TokenChipIcon symbol={mytSymbol} size={20} filterable={false} />
              </>
            ) : (
              <span className="text-rb-500">Not stated</span>
            )}
          </span>
          {returned}
        </div>
      ),
    },
  };
}

/** "Claimed by", naming the claimer where the address registry knows it
 *  (Alchemix's Router, from the docs' contract pages). */
export function transmuterClaimedByPrefix(p: AlchemixTransmuterPositionSummary, lead: string = TW.claimedBy): string {
  const known = getKnownInfrastructure(p.claim?.claimer, p.chainId as ChainId);
  return known ? `${lead} ${known.name}` : lead;
}

export function transmuterListingSlots(
  p: AlchemixTransmuterPositionSummary,
  session: SessionProtocol,
  estimate: TransmuterMaturityEstimate | null,
): PositionCardListingSlots {
  const holder = p.owner ?? p.claim?.claimer ?? null;
  return {
    surface: "listing",
    status: transmuterStatus(p),
    tag: <AlchemixTag market={alchemixMarketWord(p.syntheticSymbol, "transmuter")} id={p.nftId} />,
    identity: (
      <AlchemixIdentity
        chain={p.chainName ?? `chain ${p.chainId}`}
        wallet={holder}
        session={session}
        prefix={p.owner ? undefined : transmuterClaimedByPrefix(p, "claimed by")}
      />
    ),
    heads: transmuterHeads(p, estimate),
    outcome: transmuterOutcome(p),
    counters: null,
    menu: null,
  };
}

export function TransmuterPositionCard({
  p,
  session,
}: {
  p: AlchemixTransmuterPositionSummary;
  session: SessionProtocol;
}) {
  const now = useMountedNow();
  const estimate = transmuterMaturityEstimate(p, now == null ? null : now * 1000);
  return <PositionCard slots={transmuterListingSlots(p, session, estimate)} />;
}
