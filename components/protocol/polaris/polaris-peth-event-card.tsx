"use client";

// One timeline row of a Polaris pETH account (ui-jobs 865): one transaction
// of the address's, as the server's classifier named it, on the shared
// event-card shell as the redeemer row draws it
// (components/protocol/liquity/redeemer-event-card.tsx). T1 the kind with the
// tokens it moved on the spine, T2 the effect, the ETH figures, the curve fee,
// the trade's price, any valuation at its block and the transaction, T3
// the row in words (T10·polaris), closed by the link to the place its tokens
// went to or came from (T10.1·polaris; ui-jobs 872). A valuation is labelled
// as one and is never added into ETH out.

import { POLARIS_PETH_NOTES } from "@/lib/polaris/receipt-notes";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import Link from "next/link";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import type { SpineTokenRow } from "@/components/shared/spine-column";
import { txCell } from "@/components/shared/event-tx-cell";
import { LinkedValue } from "@/components/shared/linked-value";
import type { Provenance } from "@/components/shared/provenance";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";
import { FPETH, PETH, POLARIS_VENUES, POLARIS_WETH, SVPETH, VPETH } from "@/lib/polaris/asset-catalog";
import {
  big,
  exactUnits,
  PETH_EFFECTS,
  pethAmountText,
  pethIsPrimaryLine,
  pethIsZapLeg,
  pethKindLabel,
  pethLineLabel,
  NATIVE_ETH,
  pethLineToken,
  pethPlaceWords,
  pethRowBullets,
  pethRowEffect,
  pethRowId,
  pethRowLines,
  pethSpineAmountLink,
  units,
  ZERO,
  type PethTokenNames,
} from "@/lib/polaris/peth-ledger";
import { pethLineProv, pethRowEthProv, pethRowPriceProv, pethRowValuationProv } from "@/lib/polaris/peth-provenance";
import { PETH_PLACE_NAMES, pethPlaceHref } from "@/lib/polaris/peth-place-links";
import { polarisTokens, polarisTokensByAddress, polarisVenues } from "@/lib/polaris/contracts";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import type { PethLedgerRow } from "@/lib/sources/api/polaris-peth";
import { OutArrow } from "@/components/shared/out-arrow";
import { polarisPethSheet } from "./polaris-peth-sheet";

/** The pETH family's tokens on one testnet, by the ledger's names for them. */
export const pethNames = (d: PolarisDeployment): PethTokenNames => {
  const { peth, fpeth, vpeth, svpeth, weth } = polarisTokens(d.contracts);
  return { peth, fpeth, vpeth, svpeth, weth, others: polarisTokensByAddress(d.contracts) };
};

/** The flanks' words on a phone, in each row's spoken label: a pETH row's
 *  right flank is what left the wallet. */
const PETH_FLANK_CAPTIONS = { left: "to the wallet", right: "from the wallet" };

/** The event page's notice for a Swap router trade the ledger does not list (the route's
 *  `tx_row_note` "dropped_non_peth_zap", ruled 28 Nov 2026). */
export const PETH_DROPPED_ZAP_WORDS =
  "This Swap router trade moved no pETH-family token, so the pETH account doesn't list it.";

/** The event page's notice for a transaction newer than the history shown
 *  for the address (the route's `tx_row_note` "above_watermark", ui-jobs 886).
 *  The page does not read again on its own, so the words ask for a reload. */
export const PETH_ABOVE_WATERMARK_WORDS =
  "This transaction is newer than the history shown for this address. Reload the page later to see it here.";

const EFFECT_WORD = Object.fromEntries(PETH_EFFECTS.map((e) => [e.key, e.label]));

/** `address`: the token whose mark follows; null for a total of ETH and WETH, which has none. */
function amountCell(
  key: string,
  label: string,
  raw: bigint,
  symbol: string,
  address: string | null,
  info: Provenance,
): EventCellSpec {
  return {
    kind: "stat",
    key,
    label,
    changed: true,
    figure: `polaris-peth-${key}`,
    value: {
      after: { text: `${pethAmountText(raw)} ${symbol}`, info, value: exactUnits(raw), symbol },
      ...(address != null ? { icon: symbol, iconAddress: address } : {}),
    },
  };
}

/** The row's primary place as a link: its page (→) or the contract on the
 *  block explorer (↗), with the T3 line's text, or with `direction` the words
 *  for one line's amount. Null where the row has none. */
function pethPlaceLinkOf(
  d: PolarisDeployment,
  row: PethLedgerRow,
  direction?: "in" | "out",
): { href: string; tip: string; words: string; external: boolean } | null {
  const p = row.place;
  const to = p ? pethPlaceHref(d, p) : null;
  if (!p || !to) return null;
  const words = pethPlaceWords(row, p, PETH_PLACE_NAMES, direction);
  return { ...to, words, tip: `${words} ${to.external ? "↗" : "→"}` };
}

const MOVED_NONE = "This transaction moved no pETH for this address.";

/** The row's place line in T3. Null where the row has none. A place outside
 *  Rails is a LinkedValue (anatomy L14) whose tooltip is "View on Etherscan
 *  ↗"; a Rails page's line names the page and takes none. */
export function PlaceLine({ row }: { row: PethLedgerRow }) {
  const to = pethPlaceLinkOf(usePolarisDeployment(), row);
  if (!to) return null;
  const address = row.place?.address;
  return (
    <p className="mt-2 text-sm leading-relaxed" data-anatomy="T10.1·polaris" data-peth-row-place={row.place?.kind}>
      {to.external && address ? (
        <LinkedValue
          explorer={{ chainId: SEPOLIA_CHAIN_ID, kind: "address", value: address }}
          label={to.words}
          className={INLINE_LINK}
        >
          {to.words} <OutArrow />
        </LinkedValue>
      ) : (
        <Link href={to.href} prefetch={false} className={INLINE_LINK}>
          {to.tip}
        </Link>
      )}
    </p>
  );
}

/** The row's spine: each token the address's lines moved, one row per token
 *  and direction, toward the wallet (left) or away from it (right). A Swap router trade's
 *  ETH or swap leg draws on its side; its change draws none (pethRowLines). */
export function pethSpineTokens(d: PolarisDeployment, row: PethLedgerRow): SpineTokenRow[] {
  const lines = pethRowLines(row);
  const byToken = new Map<string, { symbol: string; address: string; raw: bigint; dir: "in" | "out" }>();
  // Keyed by token address, symbol and direction, as `primary` below is.
  for (const l of lines) {
    const t = pethLineToken(l.token, pethNames(d), polarisVenues(d.contracts));
    const k = `${t.address}:${t.symbol}:${l.direction}`;
    const prev = byToken.get(k);
    byToken.set(k, { ...t, raw: (prev?.raw ?? ZERO) + big(l.amount_raw), dir: l.direction });
  }
  // The amounts of the row's primary lines open its place where it has a
  // Rails page, each with the T3 line's words for its line's direction as the
  // tooltip (ui-jobs 872, 878): a CDP's collateral sent reads "Went to USDp
  // CDP #12", a deposit's gain paid "Came from USDp deposit #3". The spine
  // links no page outside Rails: a place on the block explorer leaves its
  // amounts plain. A Swap router trade's ETH or swap leg is not a primary line, so it takes no
  // link.
  const primary = new Set(
    lines
      .filter((l) => pethIsPrimaryLine(row, l))
      .map((l) => {
        const t = pethLineToken(l.token, pethNames(d), polarisVenues(d.contracts));
        return `${t.address}:${t.symbol}:${l.direction}`;
      }),
  );
  return [...byToken.entries()].map(([k, t]): SpineTokenRow => {
    const place = primary.has(k) ? pethPlaceLinkOf(d, row, t.dir) : null;
    const amountLink = pethSpineAmountLink(place);
    return {
      symbol: t.symbol,
      address: t.address,
      direction: t.dir === "in" ? "left" : "right",
      popover: true,
      value: units(t.raw),
      display: pethAmountText(t.raw),
      ...(amountLink ? { amountLink } : {}),
    };
  });
}

/** The row's lines as T2 cells, one each, in line order: a Swap router trade's legs
 *  among them, its change left out. */
export function pethLineCells(d: PolarisDeployment, row: PethLedgerRow): EventCellSpec[] {
  return pethRowLines(row).map((l, i) => {
    const t = pethLineToken(l.token, pethNames(d), polarisVenues(d.contracts));
    return amountCell(
      `line-${i}`,
      pethLineLabel(l, t.symbol),
      big(l.amount_raw),
      t.symbol,
      t.address,
      pethLineProv(d, row, l, t.symbol),
    );
  });
}

export function PolarisPethEventCard({
  row,
  isLast,
  eventNumber,
  shape,
}: {
  row: PethLedgerRow;
  isLast: boolean;
  eventNumber?: number;
  /** The answer's `shape`: 2 draws the flanks' words; a row without it (the
   *  api before its ui-jobs 881 deploy) draws as before. */
  shape?: 2;
}) {
  const deployment = usePolarisDeployment();
  const label = pethKindLabel(row.kind);
  const effect = pethRowEffect(row);
  const lines = pethRowLines(row);
  const ethIn = big(row.eth_in_raw);
  const ethOut = big(row.eth_out_raw);
  const fee = big(row.curve_fee_raw);
  const v = row.valuation;

  const tokens = pethSpineTokens(usePolarisDeployment(), row);
  const lineCells = pethLineCells(deployment, row);

  const cells: EventCellSpec[] = [
    {
      kind: "stat",
      key: "effect",
      label: "Effect",
      changed: false,
      value: { lines: [<span key="effect">{EFFECT_WORD[effect] ?? effect}</span>] },
    },
    ...lineCells,
    ...(ethIn > ZERO
      ? [amountCell("eth-in", "ETH in", ethIn, NATIVE_ETH.symbol, null, pethRowEthProv(deployment, row, "ethIn"))]
      : []),
    ...(ethOut > ZERO
      ? [amountCell("eth-out", "ETH out", ethOut, NATIVE_ETH.symbol, null, pethRowEthProv(deployment, row, "ethOut"))]
      : []),
    ...(fee > ZERO
      ? [
          amountCell(
            "fee",
            "Curve fee",
            fee,
            PETH.symbol,
            deployment.contracts.tokens.peth,
            pethRowEthProv(deployment, row, "fee"),
          ),
        ]
      : []),
    ...(row.event_price_raw
      ? [
          {
            kind: "stat",
            key: "price",
            label: "Price per pETH",
            changed: false,
            figure: "polaris-peth-price",
            value: {
              after: {
                text: `${pethAmountText(big(row.event_price_raw))} ETH`,
                info: pethRowPriceProv(deployment, row),
                value: exactUnits(big(row.event_price_raw)),
              },
            },
          } satisfies EventCellSpec,
        ]
      : []),
    ...(v && v.price_at_block_filled && v.eth_raw != null
      ? [
          amountCell(
            "valued-eth",
            v.kind === "psm_mint" ? "Valued then" : "Valued at the floor then",
            big(v.eth_raw),
            NATIVE_ETH.symbol,
            NATIVE_ETH.address,
            pethRowValuationProv(deployment, row, "eth"),
          ),
        ]
      : []),
    ...(v && v.price_at_block_filled && v.kind === "peth_arrival" && v.eth_at_spot_raw != null
      ? [
          amountCell(
            "valued-spot",
            "Valued at spot then",
            big(v.eth_at_spot_raw),
            NATIVE_ETH.symbol,
            NATIVE_ETH.address,
            pethRowValuationProv(deployment, row, "spot"),
          ),
        ]
      : []),
    ...(v && v.price_at_block_filled && v.kind === "peth_arrival" && v.eth_at_floor_raw != null
      ? [
          amountCell(
            "valued-floor",
            "Valued at the floor then",
            big(v.eth_at_floor_raw),
            NATIVE_ETH.symbol,
            NATIVE_ETH.address,
            pethRowValuationProv(deployment, row, "floor"),
          ),
        ]
      : []),
    txCell({
      txHash: row.tx_hash,
      block: row.block_number,
      info: {
        kind: "chain",
        pclass: "emitted",
        words: POLARIS_PETH_NOTES.block,
        summary: "Block — the block this transaction landed in.",
        source: { block: row.block_number, txHash: row.tx_hash },
      },
      chainId: SEPOLIA_CHAIN_ID,
    }),
  ];

  const headline = lines.find((l) => !pethIsZapLeg(l)) ?? lines[0];
  const headToken = headline
    ? pethLineToken(headline.token, pethNames(deployment), polarisVenues(deployment.contracts))
    : null;
  const bullets = pethRowBullets(row, pethNames(deployment));
  const slots: EventCardSlots = {
    event: {
      id: pethRowId(row),
      family: "polaris-peth",
      txHash: row.tx_hash,
      blockNumber: Number(row.block_number),
      timestamp: Number(row.block_timestamp ?? 0),
      number: eventNumber,
    },
    spine: { tokens, isLast, ...(shape === 2 ? { flankCaptions: PETH_FLANK_CAPTIONS } : {}) },
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label,
      clauses: [],
      deltas:
        headline && headToken
          ? [
              {
                label: EFFECT_WORD[effect] ?? effect,
                value: units(big(headline.amount_raw)),
                symbol: headToken.symbol,
                address: headToken.address,
                exact: exactUnits(big(headline.amount_raw)),
                display: pethAmountText(big(headline.amount_raw)),
                prov: pethLineProv(deployment, row, headline, headToken.symbol),
              },
            ]
          : [],
    },
    caption: label,
    cells,
    sheet: polarisPethSheet(deployment, row),
    ledgers: { off: "Each balance is its side's total.", standard: "S129" },
    explainer: {
      body: (
        <>
          {bullets.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed" data-anatomy="T10·polaris">
              {bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm leading-relaxed" data-anatomy="T10·polaris">
              {MOVED_NONE}
            </p>
          )}
          <PlaceLine row={row} />
        </>
      ),
    },
    // The place line is a link, so the copy takes the sentences alone.
    tell: () => ({ title: label, sentences: bullets.length > 0 ? bullets : [MOVED_NONE] }),
    learnMore: { off: "No learn-more modal is written for Polaris's pETH events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
