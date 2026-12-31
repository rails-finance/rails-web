// One Alchemix V2 position on the shared position card (rails-ops
// TO-DO-position-card 322, 323): the listing row, and the heads and outcome
// its page's card reuses.
//
// EVERY V2 POSITION WAS MIGRATED, AT 2026-04-02. Every figure is the
// Alchemist's read at the frozen block, the migration's snapshot (the docs'
// word, ui-jobs 646). The card is a closed card: the snapshot's figures as its
// heads, Migrated and the date as its outcome, the block under them.
//
// THE DEBT IS SIGNED. A negative debt is credit the account never drew, and is
// stated as credit, never as a negative owed.
//
// THE V3 SUCCESSOR IS A LINK. Where the wallet holds a V3 position on the same
// synthetic, the card links to it by name. No V3 figure is drawn beside a V2
// one, because the two are one obligation at two points in time.

import type { ReactNode } from "react";
import Link from "next/link";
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
import { alchemixMarketWord, alchemixPositionName, alchemixV2AccountLabel } from "@/lib/alchemix/naming";
import type { AlchemixV2PositionSummary } from "@/types/api/alchemix";
import { NotLoaded } from "@/components/shared/not-loaded";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { AlchemixIdentity, AlchemixTag, alchemixChip } from "@/components/protocol/alchemix/alchemix-position-card";
import { V2_WORDS } from "@/lib/alchemix/transmuter-words";
import type { ChainId } from "@/lib/shared/chains";
import { v2FrozenDebtProv, v2SummedProv, v2UnderlyingProv, type AlchemixV2Coords } from "@/lib/alchemix/v2-provenance";
import { v2CreditUnrecorded, v2Held, v2VaultsUnread } from "@/lib/alchemix/v2-economics";
import { ALCHEMIX_V2_FIRST_VIEW as W } from "@/lib/alchemix/v2-first-view-words";
import type { AlchemixV2Event } from "@/lib/alchemix/v2-lines";
import type { ChainTruthTowerData, TowerLine } from "@/lib/shared/chain-truth-economics";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { NOT_READ } from "@/components/shared/first-view/slots";
import { listWords } from "@/lib/shared/flows-sum";
import { AssetAmount } from "@/components/shared/asset-amount";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { printCount } from "@/lib/shared/plural";

/** alUSD and alETH are 18 decimals each, read from the tokens. */
const SYNTHETIC_DECIMALS = 18;

/** "2 Apr 2026", in the house date locale. */
export function closedOn(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const V2_STATUS: PositionCardStatus = { word: V2_WORDS.status, tone: "muted" };

function v2DebtHead(p: AlchemixV2PositionSummary, prov?: Provenance): PositionCardHead {
  const d = p.frozenDebt;
  if (!d) {
    return {
      id: "debt-at-close",
      label: V2_WORDS.debtSnapshot,
      value: (
        <NotLoaded
          className="text-rb-500"
          title="The chain didn't answer for this position's debt in the snapshot. It shows once it does."
        />
      ),
    };
  }
  const magnitude = d.raw.replace(/^-/, "");
  const exact = formatUnitsExact(magnitude, SYNTHETIC_DECIMALS);
  const figure = (
    <span title={`${exact} ${p.syntheticSymbol}`}>
      <AmountText value={Math.abs(d.formatted)} format="headline" symbol={p.syntheticSymbol} />
    </span>
  );
  return {
    id: "debt-at-close",
    label: d.sign === "credit" ? V2_WORDS.creditSnapshot : V2_WORDS.debtSnapshot,
    value: prov ? (
      <Prov info={prov} value={exact} symbol={p.syntheticSymbol}>
        {figure}
      </Prov>
    ) : (
      figure
    ),
    assets: alchemixChip(p.syntheticSymbol),
    sub: d.sign === "credit" ? "credit the account never drew" : undefined,
  };
}

export function v2CollateralHead(
  p: AlchemixV2PositionSummary,
  provFor?: (index: number) => Provenance | undefined,
): PositionCardHead {
  const held = p.collateral.filter((c) => c.underlying && !c.readStale);
  const unread = p.collateral.length - held.length;
  if (held.length === 0 && (unread > 0 || p.readStale)) {
    return {
      id: "collateral-at-close",
      label: V2_WORDS.collateralSnapshot,
      value: (
        <NotLoaded title="The chain didn't answer for this position's collateral in the snapshot. It shows once it does." />
      ),
    };
  }
  if (held.length === 0) {
    return {
      id: "collateral-at-close",
      label: V2_WORDS.collateralSnapshot,
      value: <span className="text-rb-500">None</span>,
    };
  }
  const lead = held[0];
  const u = lead.underlying!;
  const exact = formatUnitsExact(u.raw, u.decimals);
  const figure = (
    <span title={`${exact} ${u.symbol}`}>
      <AmountText value={u.formatted} format="headline" symbol={u.symbol} />
    </span>
  );
  const prov = provFor?.(p.collateral.indexOf(lead));
  const rest = held.length - 1;
  return {
    id: "collateral-at-close",
    label: V2_WORDS.collateralSnapshot,
    value: prov ? (
      <Prov info={prov} value={exact} symbol={u.symbol}>
        {figure}
      </Prov>
    ) : (
      figure
    ),
    assets: alchemixChip(u.symbol),
    sub: `in ${lead.yieldToken.symbol}${rest > 0 ? `, and ${rest} more ${rest === 1 ? "token" : "tokens"}` : ""}${unread > 0 ? `; ${unread} not loaded` : ""}`,
  };
}

/** The V3 position(s) this wallet holds now: links, by name. */
function v3SuccessorLinks(
  p: AlchemixV2PositionSummary,
  hrefFor: (lineKey: string, tokenId: string) => string,
): ReactNode {
  if (p.v3Successors.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {p.v3Successors.map((s, i) => (
        <span key={`${s.lineKey}:${s.tokenId}`}>
          <Link href={hrefFor(s.lineKey, s.tokenId)} className="link">
            {alchemixPositionName(p.syntheticSymbol, s.tokenId)}
          </Link>
          {i < p.v3Successors.length - 1 ? "," : ""}
        </span>
      ))}
    </span>
  );
}

/** The outcome: Migrated on the snapshot date, the frozen block under it, and
 *  how many V3 positions the wallet holds beside it. */
function v2Outcome(p: AlchemixV2PositionSummary): PositionCardOutcome {
  const n = p.v3Successors.length;
  return {
    word: V2_WORDS.status,
    dates: [{ at: Date.parse(`${p.closedAt}T00:00:00Z`) / 1000 }],
    footnote: (
      <div className="text-xs mt-0.5 text-rb-500 tabular-nums">
        {V2_WORDS.snapshotAt} <BlockRef block={p.frozenAtBlock} size={12} />
      </div>
    ),
    extra: {
      label: V2_WORDS.nowOnV3,
      value: (
        <div className="mt-2 text-sm">
          {n > 0 ? (
            <span className="text-lg font-bold text-foreground/80">
              {printCount(n)} {n === 1 ? "position" : "positions"}
            </span>
          ) : (
            <span className="text-lg font-bold text-ink-heading">None</span>
          )}
          <div className="text-xs mt-0.5 text-rb-500">
            {n > 0 ? "held by this wallet now" : `this wallet holds no V3 position on ${p.syntheticSymbol}`}
          </div>
        </div>
      ),
    },
  };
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

/** A total of the account's events: `line` where they say one, `why` where part
 *  of it is not known. None where there was nothing to add up. */
function totalRow(
  words: Pick<PositionPanelRow, "id" | "label" | "tip">,
  line: TowerLine | undefined,
  why?: { unavailable: string; tip: string },
): PositionPanelRow[] {
  if (why) return [{ ...words, value: null, ...why }];
  return line ? [{ ...words, value: <Figure line={line} iconSize={16} /> }] : [];
}

/** The account's parts for its page's overview (v2-first-view.tsx): what it
 *  held and owed in the snapshot, then its events' totals and its V3
 *  positions. `economics` is null where the page holds part of the events. */
export function v2PositionSlots({
  p,
  events,
  economics,
  hrefFor,
}: {
  p: AlchemixV2PositionSummary;
  events: AlchemixV2Event[];
  economics: ChainTruthTowerData | null;
  hrefFor: (lineKey: string, tokenId: string) => string;
}): PositionCardDetailSlots {
  const coords: AlchemixV2Coords = { chainId: p.chainId as ChainId, lineKey: p.lineKey, account: p.account };
  const held = v2Held(p, coords);
  const short = v2VaultsUnread(p);
  const d = p.frozenDebt;
  const stale = short.length > 0 || p.readStale || p.collateral.some((c) => c.readStale);
  const sign = d?.sign ?? "debt";
  const heads: PositionCardHead[] = [
    {
      id: "collateral",
      label: W.collateral,
      labelTip: W.collateralTip,
      tier: "amount",
      ...(held.length > 0
        ? {
            value: (
              <div className="flex flex-col gap-1">
                {held.map((l) => (
                  <Figure key={l.key} line={l} />
                ))}
                {short.length > 0 && (
                  <span className="text-xs font-normal text-rb-500" data-prov-exempt="" data-alchemix-v2-short="">
                    {W.short(listWords(short))}
                  </span>
                )}
              </div>
            ),
          }
        : stale
          ? { value: null, unavailable: NOT_READ }
          : { value: "None" }),
    },
    {
      id: "debt",
      label: W.debt[sign],
      labelTip: W.debtTip[sign],
      tier: "amount",
      ...(d
        ? {
            value: (
              <Figure
                line={{
                  key: "debt",
                  symbol: p.syntheticSymbol,
                  amount: Math.abs(Number(d.raw)) / 10 ** SYNTHETIC_DECIMALS,
                  exact: formatUnitsExact(d.raw.replace(/^-/, ""), SYNTHETIC_DECIMALS),
                  usd: null,
                  prov: v2FrozenDebtProv(p.syntheticSymbol, d.raw, d.asOfBlock, coords),
                }}
              />
            ),
          }
        : { value: null, unavailable: NOT_READ }),
    },
  ];
  const line = (key: string) => economics?.debt.exited.find((l) => l.key === key);
  const part = economics ? undefined : { unavailable: NOT_READ, tip: W.notReadTip };
  const unsaid = (type: "repay" | "liquidate") =>
    part ?? (v2CreditUnrecorded(events, type) ? { unavailable: W.notRecorded, tip: W.notRecordedTip } : undefined);
  const minted: TowerLine | undefined =
    economics && economics.debt.lifetimeInflow > 0
      ? {
          key: "minted",
          symbol: p.syntheticSymbol,
          amount: economics.debt.lifetimeInflow,
          exact: economics.debt.lifetimeInflowExact,
          usd: null,
          prov: v2SummedProv(
            "mint",
            W.minted,
            p.syntheticSymbol,
            events.filter((e) => e.context.data.eventType === "mint").length,
            coords,
          ),
        }
      : undefined;
  const rows = [
    ...totalRow({ id: "minted", label: W.minted, tip: W.mintedTip }, minted, part),
    ...totalRow({ id: "burned", label: W.burned, tip: W.burnedTip }, line("burned"), part),
    ...totalRow({ id: "repaid", label: W.repaid, tip: W.repaidTip }, line("repaid"), unsaid("repay")),
    ...totalRow({ id: "self", label: W.self, tip: W.selfTip }, line("liquidated"), unsaid("liquidate")),
    { id: "v3", label: W.v3, tip: W.v3Tip, value: v3SuccessorLinks(p, hrefFor) ?? W.v3None },
  ];
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    status: V2_STATUS,
    tag: <AlchemixTag market={p.syntheticSymbol} id={alchemixV2AccountLabel(p.account)} />,
    identity: undefined,
    name: positionName({
      market: alchemixMarketWord(p.syntheticSymbol, "v2"),
      noun: POSITION_NOUN.alchemix,
      id: p.account,
    }),
    heads,
    panel: [rows, []],
    counters: null,
    explainer: { body: null },
    learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
    menu: { exports: { off: "No exports on this card yet.", standard: "S57" } },
  };
}

/** `receipts`: the frozen debt and the lead collateral carry their receipts
 *  at the frozen block (the wallet page). */
export function v2ListingSlots(
  p: AlchemixV2PositionSummary,
  session: SessionProtocol,
  receipts = false,
): PositionCardListingSlots {
  const coords: AlchemixV2Coords = { chainId: p.chainId as ChainId, lineKey: p.lineKey, account: p.account };
  const debtProv =
    receipts && p.frozenDebt
      ? v2FrozenDebtProv(p.syntheticSymbol, p.frozenDebt.raw, p.frozenDebt.asOfBlock, coords)
      : undefined;
  const collProvAt = (i: number) => {
    const c = p.collateral[i];
    const u = c?.underlying;
    if (!receipts || !c || !u) return undefined;
    return v2UnderlyingProv(
      u.symbol,
      u.raw,
      u.decimals,
      c.yieldToken.symbol,
      c.yieldToken.decimals,
      u.perShareRaw,
      p.frozenAtBlock,
      coords,
    );
  };
  return {
    surface: "listing",
    status: V2_STATUS,
    tag: <AlchemixTag market={p.syntheticSymbol} id={alchemixV2AccountLabel(p.account)} />,
    identity: <AlchemixIdentity chain={p.chainName ?? `chain ${p.chainId}`} wallet={p.account} session={session} />,
    heads: [v2DebtHead(p, debtProv), v2CollateralHead(p, collProvAt)],
    outcome: v2Outcome(p),
    counters: null,
    menu: null,
  };
}

export function AlchemixV2PositionCard({
  p,
  session,
  receipts = false,
}: {
  p: AlchemixV2PositionSummary;
  session: SessionProtocol;
  /** The figures carry their receipts (the wallet page). */
  receipts?: boolean;
}) {
  return <PositionCard slots={v2ListingSlots(p, session, receipts)} />;
}
