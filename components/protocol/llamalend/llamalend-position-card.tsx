"use client";

// LlamaLend position card: one (controller, user) pair, as a slot builder for
// the shared position card (components/shared/position-card.tsx; rails-ops
// TO-DO-position-card 322).
//
// THE GRAIN IS THE PAIR: the card is one position in one isolated market,
// never a user — controllers liquidate independently, and one card per user
// would assert a single health across markets that share nothing. The card
// names the user AND the market (the collateral / borrowed pair in the tag,
// the version beside it), because both halves are the key.
//
// ⇒ SOFT-LIQUIDATION LEADS. When the live overlay says the AMM has already
// converted part of this position's collateral (user_state.stablecoin > 0 —
// a state-only figure no event carries), the status tag says so and the
// panel's Converted row states the amount, traced to the two-contract
// cross-check. No risk color on the figures — the numbers carry the meaning.
//
// ⇒ LIQUIDATABLE OUTRANKS IT. When health(user, true) reads below 0, anyone
// may liquidate the position now, whatever the AMM has converted: a listing
// row, which has no health, says it in its pill, and the position's page in
// its notice (llamalend-position-notice.tsx).
//
// ⚠️ USD only where the borrowed token IS crvUSD (~$1): debt is already in
// crvUSD, collateral through the AMM's own price_oracle. The handful of
// markets that borrow WETH / tBTC / ynETH / CRV render in their own tokens —
// the token amount IS the headline there, and no dollar is asserted.
//
// STATUS IS TWO-AXIS. The tag says Closed or Liquidated, where 'liquidated'
// names only a CLOSED position; an OPEN survivor stays an OPEN card with the
// counters' count.

import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { ListingTag } from "@/components/shared/listing-tag";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { Prov } from "@/components/shared/provenance";
import { serverReadOf, type ServerRead } from "@/lib/shared/server-head-read";
import {
  positionStateProv,
  positionIndexProv,
  positionClosedCollateralProv,
  llamalendUsdProv,
} from "@/lib/llamalend/event-provenance";
import { llamalendPositionContent } from "@/lib/llamalend/position-content";
import { type LlamalendFactoryKind, type LlamalendVersion } from "@/lib/llamalend/asset-catalog";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import { holderUsdReceipt } from "@/lib/shared/holder-usd-receipt";
import { llamalendConverted, llamalendHeldUsd } from "@/lib/llamalend/held-usd";
import { llamalendConvertedProv } from "@/lib/llamalend/live-provenance";
import {
  LlamalendHealth,
  llamalendHasRisk,
  llamalendRiskRows,
} from "@/components/protocol/llamalend/llamalend-risk-slot";

export interface LlamalendPositionView {
  /** The isolated market's key. */
  controller: string;
  user: string;
  amm: string | null;
  version: LlamalendVersion;
  /** Which factory made the market: a mint market or a lend market (V1), or V2. */
  factory?: LlamalendFactoryKind | null;
  /** "wstETH / crvUSD" — display; the controller address is the key. */
  marketLabel: string;
  collateralSymbol: string;
  collateralDecimals: number;
  borrowedSymbol: string;
  borrowedDecimals: number;
  borrowedIsCrvusd: boolean;
  status: "open" | "closed" | "liquidated";
  /** The orthogonal hard-liquidation flag — true on open survivors too. */
  everLiquidated: boolean;
  liquidationCount: number;
  /** Collateral still held as collateral (collateral-token units).
   *  ⚠️ NULL = the chain did not state it (the deployed controller's
   *  sentinel path, NULLed backend-side) — rendered "unstated", never 0. */
  collateral: number | null;
  collateralRaw: string | null;
  /** Debt (borrowed-token units). */
  debt: number;
  debtRaw: string;
  /** "chain" = live user_state at head; "index" = last emitted absolute. */
  stateBasis: "chain" | "index";
  /** rails-server's read of the live state, when the chain read answered through it. */
  readBy?: ServerRead;
  /** Converted amount (borrowed units) — soft-liq NOW. Null = unknown (the
   *  overlay didn't land), never zero. */
  converted: number | null;
  convertedRaw: string | null;
  inSoftLiq: boolean | null;
  /** Controller.health(user, true) at head (fraction) and its raw 1e18; null
   *  when the read did not land. */
  healthFull?: number | null;
  healthFullRaw?: string | null;
  /** health(user, true) below 0 on a live loan: anyone may liquidate it now.
   *  Null or absent = unknown. */
  liquidatable?: boolean | null;
  /** Whether the AMM's own statement of `converted` matched the Controller's at
   *  this read. Travels on the LIVE overlay only — the listing summary row
   *  carries no such field, so it is absent there and the converted receipt
   *  (inert without a receipts scope anyway) says the second answer didn't
   *  land. */
  convertedCrossCheckExact?: boolean | null;
  /** AMM.price_oracle at head — borrowed per collateral. */
  priceOracle: number | null;
  /** The block priceOracle was read at, where in hand. */
  priceBlock?: number | null;
  /** The collateral with what the AMM converted from it
   *  (lib/llamalend/held-usd.ts). */
  collateralUsd: number | null;
  debtUsd: number | null;
  eventCount: number;
  txCount: number;
  lastActivityAt: number;
}

const stateProv = (v: LlamalendPositionView, sym: string, which: "collateral" | "debt") =>
  v.stateBasis === "chain"
    ? positionStateProv(sym, which, v.controller, v.readBy)
    : positionIndexProv(sym, which, v.controller);

/** The kind of market beside the pair: mint (crvUSD minted against the loan)
 *  or lend (borrowed from lenders' deposits); a V2 market says V2. */
const MARKET_KIND: Partial<Record<LlamalendFactoryKind, string>> = { crvusd: "mint market", oneway: "lend market" };

/** The identity after the tag: the market kind, with the owner first on a
 *  listing. The market's pair stands in the card's `tag` (ui-jobs 807); the
 *  detail page draws the owner on the wallet row above the card
 *  (ui-jobs 228). */
function PositionIdentity({ v, wallet }: { v: LlamalendPositionView; wallet: boolean }) {
  const kind = v.factory ? MARKET_KIND[v.factory] : undefined;
  const kinds = [kind, v.version === "v2" ? "V2 market" : null].filter(Boolean);
  return (
    <span className="flex items-center gap-2">
      {wallet && <WalletPill wallet={v.user} ensName={null} filterProtocol="llamalend" bookmark />}
      {kinds.length > 0 && (
        <span className="text-xs text-rb-500" data-llamalend-market-kind="">
          {kinds.join(" · ")}
        </span>
      )}
    </span>
  );
}

export interface LlamalendPositionCardProps {
  v: LlamalendPositionView;
  /** `detail` on the position page (receipts, panel, (i)); `listing` in a row. */
  surface: "detail" | "listing";
  /** The page's live chain read. Its health is the third headline; its
   *  converted amount and band figures are panel rows. */
  chain?: LlamalendChainResponse | null;
  /** The chain read is still in flight: the health waits behind a pulsing bar. */
  chainPending?: boolean;
}

/** The USD line beneath a figure: the oracle-priced dollars where the borrowed
 *  token is crvUSD. `null` keeps the line's height while the oracle price is
 *  unread; absent where the market borrows another token and no dollar is
 *  asserted. */
function usdLine(
  v: LlamalendPositionView,
  usd: number | null,
  what: "Collateral" | "Borrowed",
): React.ReactNode | null | undefined {
  if (usd == null) return v.borrowedIsCrvusd ? null : undefined;
  // The figure is its rows' cents (ui-jobs 743): the collateral × the AMM's
  // price_oracle at head as shown, what the AMM converted from it and the debt
  // at crvUSD's $1 face.
  const coll = what === "Collateral";
  const converted = coll ? llamalendConverted(v.converted) : 0;
  const r =
    coll && (v.collateral == null || (v.priceOracle == null && !(v.collateral === 0 && converted > 0)))
      ? null
      : holderUsdReceipt({
          what: `${what} in USD`,
          legs: [
            ...(coll && v.collateral === 0
              ? []
              : [
                  coll
                    ? {
                        token: v.collateralSymbol,
                        amount: v.collateral as number,
                        amountNote: "the collateral the Controller states at head",
                        price: v.priceOracle as number,
                        priceNote:
                          v.priceBlock != null
                            ? `the AMM's oracle price (crvUSD per ${v.collateralSymbol}) at block ${v.priceBlock.toLocaleString("en-US")}`
                            : `the AMM's oracle price (crvUSD per ${v.collateralSymbol}) at head, which names no block`,
                      }
                    : {
                        token: v.borrowedSymbol,
                        amount: v.debt,
                        amountNote: "the debt the Controller states at head",
                        price: 1,
                        priceNote: `1 ${v.borrowedSymbol} is counted as $1`,
                        face: true,
                      },
                ]),
            ...(converted > 0
              ? [
                  {
                    token: v.borrowedSymbol,
                    amount: converted,
                    amountNote: `what the AMM converted from the ${v.collateralSymbol}, as the Controller states at head`,
                    price: 1,
                    priceNote: `1 ${v.borrowedSymbol} is counted as $1`,
                    face: true,
                  },
                ]
              : []),
          ],
          block: coll ? v.priceBlock : undefined,
          via: "the Controller and AMM read at head",
          caveat: "To the cent.",
        });
  if (!r) return null;
  return (
    <Prov info={{ ...llamalendUsdProv(what, v.borrowedSymbol, v.amm ?? undefined), ...r.prov }}>
      <span className="font-bold text-green-400">{formatUsdValue(r.usd)}</span>
    </Prov>
  );
}

/** The LlamaLend position's slots for the shared position card: the heads, the
 *  panel, the tag, the ⋮ and the counters, from the position's view and the
 *  page's live read. */
export function useLlamalendCardSlots({
  v,
  surface,
  chain,
  chainPending = false,
}: LlamalendPositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const open = v.status === "open";

  // What the position is doing NOW, neutral unless anyone may liquidate it.
  // The position's page says that in its notice, a listing row in its pill.
  const liquidatable = open && v.liquidatable === true && v.healthFull != null;
  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : !detail && liquidatable
          ? { word: "Liquidatable", tone: "danger" }
          : v.inSoftLiq
            ? { word: "In soft-liquidation", tone: "caution" }
            : null;
  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    liquidationCount: v.liquidationCount,
    ...(detail ? { order: "age-last" as const } : {}),
  };
  // The position's name: the market and the user (lib/shared/position-name.ts).
  const name = positionName({ market: v.marketLabel, noun: POSITION_NOUN.llamalend, id: v.user });
  const common = {
    status,
    identity: <PositionIdentity v={v} wallet={!detail} />,
    tag: <ListingTag market={v.marketLabel} />,
    counters,
    name,
  };

  // Closed / liquidated: the last emitted absolutes are back at zero, so the
  // card states the outcome (no USD: the oracle prices the PRESENT, not
  // history). The LIQUIDATED outcome appears only here: an open survivor never
  // reaches this branch.
  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  if (!open) {
    // The values are the LAST emitted absolutes (usually zero on an unwound
    // position) — never claim the shared "Peak" labels: the API carries no
    // peak figures. A closed loan holds nothing: the Controller
    // withdraws the collateral when the debt reaches 0, so an unstated
    // collateral here is 0.
    heads = [
      {
        id: "final-collateral",
        label: CARD_VOCAB.finalCollateral,
        // An unstated collateral (the sentinel) shows 0 by the rule above,
        // and its receipt says so.
        value:
          v.collateral != null ? (
            <Prov info={stateProv(v, v.collateralSymbol, "collateral")}>
              <AssetAmount
                value={v.collateral}
                symbol={v.collateralSymbol}
                exact={v.collateralRaw != null ? formatUnitsExact(v.collateralRaw, v.collateralDecimals) : undefined}
              />
            </Prov>
          ) : (
            <Prov info={positionClosedCollateralProv(v.collateralSymbol, v.controller)}>
              <AssetAmount value={0} symbol={v.collateralSymbol} exact="0" />
            </Prov>
          ),
      },
      {
        id: "final-debt",
        label: CARD_VOCAB.finalDebt,
        value: (
          <Prov info={stateProv(v, v.borrowedSymbol, "debt")}>
            <AssetAmount
              value={v.debt}
              symbol={v.borrowedSymbol}
              exact={formatUnitsExact(v.debtRaw, v.borrowedDecimals)}
            />
          </Prov>
        ),
      },
    ];
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: v.lastActivityAt ? [{ at: v.lastActivityAt }] : undefined,
    };
  } else {
    const hasColl = v.collateral != null && v.collateral > 0;
    // What the AMM converted still backs the loan: beside the collateral left,
    // or the whole of the figure once none is.
    const convertedAmount = llamalendConverted(v.converted);
    const converted =
      convertedAmount > 0 ? (
        <Prov
          info={llamalendConvertedProv(
            v.borrowedSymbol,
            v.convertedCrossCheckExact ?? null,
            v.controller,
            v.amm ?? undefined,
          )}
        >
          <AssetAmount
            value={convertedAmount}
            symbol={v.borrowedSymbol}
            exact={v.convertedRaw != null ? formatUnitsExact(v.convertedRaw, v.borrowedDecimals) : undefined}
            {...(hasColl ? { iconSize: 14 } : {})}
          />
        </Prov>
      ) : null;
    heads = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        value: hasColl ? (
          <Prov info={stateProv(v, v.collateralSymbol, "collateral")}>
            <AssetAmount
              value={v.collateral!}
              symbol={v.collateralSymbol}
              exact={v.collateralRaw != null ? formatUnitsExact(v.collateralRaw, v.collateralDecimals) : undefined}
            />
          </Prov>
        ) : v.collateral == null ? (
          // ⚠️ The chain did not state this figure (the deployed controller's
          // sentinel path) — unstated, never zero. The live read repairs it.
          <span
            className="text-xs text-rb-500"
            title="The last emitted UserState carried the controller's 2^256−1 sentinel here. The chain did not state the figure; the live read on the position page carries the current one."
          >
            unstated
          </span>
        ) : (
          converted
        ),
        ...(converted && v.collateral != null
          ? {
              below: hasColl ? (
                <span
                  className="inline-flex items-center gap-1"
                  data-anatomy="C25·llamalend"
                  data-llamalend-converted=""
                >
                  and {converted} converted
                </span>
              ) : (
                <span data-anatomy="C25·llamalend" data-llamalend-converted="">
                  all converted from {v.collateralSymbol}
                </span>
              ),
            }
          : {}),
        usd: hasColl || (converted && v.collateral != null) ? usdLine(v, v.collateralUsd, "Collateral") : undefined,
      },
      {
        id: "debt",
        label: CARD_VOCAB.debt,
        value:
          v.debt > 0 ? (
            <Prov info={stateProv(v, v.borrowedSymbol, "debt")}>
              <AssetAmount
                value={v.debt}
                symbol={v.borrowedSymbol}
                exact={formatUnitsExact(v.debtRaw, v.borrowedDecimals)}
              />
            </Prov>
          ) : null,
        usd: v.debt > 0 ? usdLine(v, v.debtUsd, "Borrowed") : undefined,
      },
    ];
    // The health rides the detail page's live read; the listing carries none,
    // so a listing card has two headlines.
    if (detail) {
      heads.push({
        id: "health",
        label: "Health",
        labelTip:
          "The Controller's health for this position: what its bands would hold with the price through their bottom, less the liquidation discount, over the debt, minus 1. Below 0 anyone may liquidate it.",
        value: chain && llamalendHasRisk(chain) ? <LlamalendHealth chain={chain} /> : null,
        pending: chainPending && !chain,
      });
    }
  }

  if (!detail) return { ...common, heads, surface: "listing", menu: null, outcome };

  const detailCommon = {
    ...common,
    heads,
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: llamalendPositionContent(
      open
        ? { status: v.status, inSoftLiq: v.inSoftLiq ?? undefined, bands: chain?.hasLoan ? chain.bands : null }
        : { status: v.status, liquidationCount: v.liquidationCount },
    ),
    menu: null,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
    };
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    outcome: undefined,
    panel: chain && open ? llamalendRiskRows(chain) : [[], []],
  };
}

/** The LlamaLend position card: its slots, drawn by the shared card. */
export function LlamalendPositionCard(props: LlamalendPositionCardProps) {
  return <PositionCard slots={useLlamalendCardSlots(props)} />;
}

/** Build a card view from the LIVE chain read alone — the degrade path while
 *  the index is unavailable (or hasn't caught this position yet): every
 *  figure is a head-block eth_call, so the card renders chain-state-first
 *  with empty history metadata (0 counts, no timestamp — the meta cluster
 *  simply omits them; nothing is fabricated). */
export function viewFromChain(
  c: import("@/lib/api/fetch-llamalend-position").LlamalendChainResponse,
): LlamalendPositionView {
  return {
    controller: c.controller,
    user: c.user,
    amm: c.amm || null,
    version: c.version,
    marketLabel: `${c.collateralSymbol} / ${c.borrowedSymbol}`,
    collateralSymbol: c.collateralSymbol,
    collateralDecimals: c.collateralDecimals,
    borrowedSymbol: c.borrowedSymbol,
    borrowedDecimals: c.borrowedDecimals,
    borrowedIsCrvusd: c.borrowedIsCrvusd,
    status: "open",
    everLiquidated: false,
    liquidationCount: 0,
    collateral: c.collateral ?? 0,
    collateralRaw: c.collateralRaw ?? "0",
    debt: c.debt ?? 0,
    debtRaw: c.debtRaw ?? "0",
    stateBasis: "chain",
    readBy: serverReadOf(c),
    converted: c.converted,
    convertedRaw: c.convertedRaw,
    inSoftLiq: c.inSoftLiq,
    healthFull: c.healthFull,
    healthFullRaw: c.healthFullRaw,
    liquidatable: c.hasLoan && c.healthFull != null ? c.healthFull < 0 : null,
    convertedCrossCheckExact: c.convertedCrossCheckExact,
    priceOracle: c.priceOracle,
    priceBlock: serverReadOf(c)?.block ?? null,
    collateralUsd: c.borrowedIsCrvusd ? llamalendHeldUsd(c.collateral, c.priceOracle, c.converted) : null,
    debtUsd: c.borrowedIsCrvusd && c.debt != null ? c.debt : null,
    eventCount: 0,
    txCount: 0,
    lastActivityAt: 0,
  };
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: LlamalendPositionSummary): LlamalendPositionView {
  return {
    controller: s.controller,
    user: s.user,
    amm: s.amm,
    version: s.version,
    factory: s.factory ?? null,
    marketLabel: s.marketLabel,
    collateralSymbol: s.collateralSymbol,
    collateralDecimals: s.collateralDecimals,
    borrowedSymbol: s.borrowedSymbol,
    borrowedDecimals: s.borrowedDecimals,
    borrowedIsCrvusd: s.borrowedIsCrvusd,
    status: s.status,
    everLiquidated: s.everLiquidated,
    liquidationCount: s.liquidationCount,
    collateral: s.collateral,
    collateralRaw: s.collateralRaw,
    debt: s.debt,
    debtRaw: s.debtRaw,
    stateBasis: s.stateBasis,
    converted: s.converted,
    convertedRaw: s.convertedRaw,
    inSoftLiq: s.inSoftLiq,
    healthFull: s.healthFull,
    healthFullRaw: s.healthFullRaw,
    liquidatable: s.liquidatable,
    priceOracle: s.priceOracle,
    priceBlock: s.priceBlock ?? null,
    collateralUsd: s.collateralUsd,
    debtUsd: s.debtUsd,
    eventCount: s.eventCount,
    txCount: s.txCount,
    lastActivityAt: s.lastActivityAt,
  };
}
