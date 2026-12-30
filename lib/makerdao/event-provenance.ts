// MakerDAO provenance vocabulary (chain-state tier).
// ----------------------------------------------------------------------------
// Every vault value traces to a Vat slot / LogNote field (`chain`) or to math over
// those on-chain reads that mirrors Maker's own logic — the §2 `art × rate` DAI
// debt, the §3 OSM-priced USD, the accrued stability fee (`chain-derived`). Both
// kinds are read from the chain, so this whole file is the On-chain-values surface. Only
// a figure that leaves the chain (an APR forward-projection, say) would belong to a
// later `<Layer>`, not here.
//
// Every value replays from the chain-captured maker_* tables (the rails-server index).

import { priceDigits, priceOperand } from "@/lib/shared/price-operand";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { MAKER_ADDRESSES } from "./asset-catalog";
import { MAKER_PRICE_FORMULA, makerPriceNote } from "./price-notes";
import { priceText } from "@/lib/shared/shown-usd";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { MakerDripRead } from "./drip";
import type { MakerDAOContext } from "@/lib/shared/types/event-shape";
import { decimalSub, DIFFERENCE_NOTE, formatExactDecimal, groupDigits, shiftDecimal } from "@/lib/utils/format";
import type { MakerIlkAt } from "./chain-history-types";
import { MAKER_EVENT_NOTES, MAKER_TYPE_NOTES, MAKER_VAULT_NOTES, sinceReopened } from "./receipt-notes";

const VAT = { name: "Vat", address: MAKER_ADDRESSES.VAT };
const CDP_MANAGER = { name: "CdpManager", address: MAKER_ADDRESSES.CDP_MANAGER };

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const MAKER_VIA = "captured Vat LogNotes (maker_frob / maker_grab / maker_fork)";

export interface MakerCoords {
  txHash?: string;
  blockNumber?: number;
  /** The price at the event's block in every digit the row holds. */
  priceExact?: string;
  /** The block's risk state, where the page has read it. */
  ilkAt?: Pick<MakerIlkAt, "spotRaw" | "parRaw" | "matRaw">;
  urn?: string;
  ilk?: string;
}

export const atBlock = (coords?: MakerCoords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** Etherscan tx-logs link for an emitted (LogNote) value — zero-RPC, link only. */
const txVerify = (coords?: MakerCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** Replay check: re-run the Vat.urns eth_call yourself (an archive node for a
 *  historical block) and compare. No third-party deep link — explorers read head
 *  only, so the re-run IS the check. The replayed values are Σ dink/dart, not a
 *  slot read — they match urn.ink/urn.art when the captured history is complete
 *  (collateral doesn't accrue; art is normalized). */
const stateVerify = (coords?: MakerCoords): ProvVerify => ({
  kind: "recompute",
  text:
    coords?.blockNumber != null
      ? `Check against the Vat.urns eth_call at block ${coords.blockNumber} (archive node) — the replay matches the slot when the captured history is complete`
      : "Check against the Vat.urns eth_call — the replay matches the slot when the captured history is complete",
});

export function eventInputs(coords: MakerCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.ilk) inputs.push({ label: "ilk", value: coords.ilk, kind: "chain", note: "collateral type" });
  if (coords?.urn) inputs.push({ label: "urn", value: coords.urn, kind: "chain", note: "vault address" });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords?.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain",
      note: "captured log",
    });
  return inputs;
}

/** Signed collateral delta `dink` this frob/grab/fork applied. */
export const dinkProv = (collSym: string, coords: MakerCoords): Provenance => ({
  kind: "chain",
  words: MAKER_EVENT_NOTES.heldMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Collateral (${collSym}) moved by this operation — the signed collateral change this frob/grab/fork applied to the vault's urn${atBlock(coords)}. Decoded from the Vat's anonymous LogNote calldata, never recomputed.`,
  contract: VAT,
  via: `${MAKER_VIA} · frob/grab/fork LogNote · dink · wad ÷10^18`,
  inputs: eventInputs(coords),
});

/** Signed normalized-debt delta `dart` this frob/grab/fork applied. */
export const dartProv = (coords: MakerCoords): Provenance => ({
  kind: "chain",
  words: MAKER_EVENT_NOTES.units,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Normalized debt (art) change from this operation — the signed change this frob/grab/fork applied to the vault's normalized debt${atBlock(coords)}. Multiply by the ilk's rate accumulator for the DAI figure. Decoded from the Vat's anonymous LogNote calldata, never recomputed.`,
  contract: VAT,
  via: `${MAKER_VIA} · frob/grab/fork LogNote · dart · wad ÷10^18`,
  inputs: eventInputs(coords),
});

/** Collateral `ink` after this event = Σ dink (truth-preserving replay). */
export const inkAfterProv = (collSym: string, coords: MakerCoords): Provenance => ({
  kind: "chain",
  words: MAKER_EVENT_NOTES.heldAfter,
  pclass: "indexed",
  verify: stateVerify(coords),
  summary: `Collateral (${collSym}) the vault held AFTER this event — the vault's running collateral, replayed by summing the signed dink of its own frob/grab/fork operations in log order up to this block${atBlock(coords)}. A replay of the urn.ink slot — it matches when the captured history is complete.`,
  contract: VAT,
  via: `${MAKER_VIA} · Σ ±dink → urn.ink · in on-chain order`,
  inputs: eventInputs(coords),
});

/** Collateral `ink` BEFORE this event = ink after − dink. A derived quantity —
 *  arithmetic over two chain-direct figures (the replayed ink and the LogNote
 *  dink) — both inputs are on-chain, so it is chain-derived and shows in the
 *  chain-state view alongside the after it pairs with. Exact (collateral doesn't
 *  accrue). */
export const inkBeforeProv = (
  collSym: string,
  coords: MakerCoords,
  row: Pick<MakerDAOContext, "inkAfter" | "dink" | "isOpen">,
): Provenance => ({
  kind: "chain-derived",
  words: row.isOpen ? MAKER_EVENT_NOTES.opened : MAKER_EVENT_NOTES.heldLast,
  pclass: "indexed",
  summary: `Collateral (${collSym}) the vault held BEFORE this event — the urn.ink after minus the signed dink this frob/grab/fork applied (after − change), reconstructed in the browser from the replayed ink and the LogNote dink. Exact (collateral doesn't accrue).`,
  contract: VAT,
  via: "urn.ink after − dink",
  formula: "after − change",
  inputs: eventInputs(coords, [
    {
      label: "after",
      value: row.inkAfter,
      kind: "chain",
      pclass: "indexed",
      note: `replayed urn.ink (${collSym}) after this event`,
    },
    { label: "change", value: row.dink, kind: "chain", pclass: "emitted", note: "the LogNote dink (signed)" },
  ]),
});

/** The debt fields of a row its debt receipts are worked from. */
export type MakerDebtRow = Pick<
  MakerDAOContext,
  "dart" | "artAfter" | "rateAtBlock" | "previousRateAtBlock" | "debtAfter" | "debtChange" | "isOpen"
>;

const rateRow = (row: Pick<MakerDebtRow, "rateAtBlock">): ProvInput => ({
  label: "rate",
  value: row.rateAtBlock,
  kind: "chain-derived",
  pclass: "indexed",
  note: "Vat.ilks(ilk).rate at the block, ray",
});

const owedRow = (label: string, value: string | null | undefined, symbol: string, note?: string): ProvInput => ({
  label,
  value: value != null ? `${formatExactDecimal(value)} ${symbol}` : undefined,
  kind: "chain-derived",
  pclass: "indexed",
  ...(note ? { note } : {}),
});

/** The art the vault held between its previous row and this one. */
const artBeforeRow = (row: MakerDebtRow): ProvInput => ({
  label: "art before",
  value: (row.artAfter != null ? decimalSub(row.artAfter, row.dart) : null) ?? "—",
  kind: "derived",
  step: true,
  note: `art after less dart: art after ${row.artAfter ?? "—"}, dart ${row.dart}`,
});
const previousRateRow = (row: MakerDebtRow): ProvInput => ({
  label: "previous rate",
  value: row.previousRateAtBlock ?? "—",
  kind: "chain-derived",
  pclass: "indexed",
  note: "the rate at the previous event, ray",
});

/** Debt owed AFTER this event = urn.art after × the ilk's rate at the block. */
export const debtAfterProv = (symbol: string, coords: MakerCoords, row: MakerDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.owedAfter,
  pclass: "indexed",
  verify: stateVerify(coords),
  summary: `${symbol} the vault owed AFTER this event${atBlock(coords)} — the urn's normalized debt (art) after this frob/grab/fork times the ilk's rate accumulator at the block, the Vat's debt figure. Equals Vat.urns(ilk, urn).art × Vat.ilks(ilk).rate ÷ 10^27 read at the block; the stability fee accrued up to the block is in it.`,
  contract: VAT,
  via: `${MAKER_VIA} · Σ ±dart → urn.art × rate at the block (Σ captured fold deltas)`,
  formula: "art after × rate ÷ 10^27",
  inputs: eventInputs(coords, [
    { label: "art after", value: row.artAfter, kind: "chain", pclass: "indexed", note: "replayed urn.art" },
    rateRow(row),
  ]),
});

/** Debt owed BEFORE this event = debt after − the change. */
export const debtBeforeProv = (symbol: string, coords: MakerCoords, row: MakerDebtRow): Provenance => ({
  kind: "chain-derived",
  words: row.isOpen ? MAKER_EVENT_NOTES.opened : MAKER_EVENT_NOTES.owedJustBefore,
  pclass: "indexed",
  summary: `${symbol} the vault owed just BEFORE this event — the art before it (art after − dart) times the same block's rate accumulator. It includes the stability fee accrued since the previous row.`,
  contract: VAT,
  via: "(urn.art after − dart) × rate at the block",
  formula: "after − change",
  inputs: eventInputs(coords, [
    owedRow("after", row.debtAfter, symbol, "owed after this event (art × rate)"),
    { ...owedRow("change", row.debtChange, symbol, "dart × rate at the block (signed)"), pclass: "emitted" },
  ]),
});

/** Debt owed once the vault's previous event had run. */
export const debtLastProv = (symbol: string, coords: MakerCoords, row: MakerDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.owedLast,
  pclass: "indexed",
  summary: `${symbol} the vault owed once its previous event had run. The normalized debt (art) it held between the two events times the ilk's rate accumulator at the previous event's block.`,
  contract: VAT,
  via: "urn.art before × rate at the previous row",
  formula: "floor(art before × previous rate ÷ 10^27)",
  inputs: eventInputs(coords, [artBeforeRow(row), previousRateRow(row)]),
});

/** The collateral a transferred vault held: `give` moves none, so the figure
 *  is the one its last operation left. */
export const inkAtGiveProv = (collSym: string, coords: MakerCoords): Provenance => ({
  ...inkAfterProv(collSym, coords),
  words: MAKER_EVENT_NOTES.heldAtTransfer,
  summary: `Collateral (${collSym}) the vault held when it was transferred${atBlock(coords)}. A transfer changes the owner and moves no collateral, so this is the vault's running collateral, replayed from its operations up to this block.`,
});

/** The debt a transferred vault owed, at the transfer's block. */
export const debtAtGiveProv = (symbol: string, coords: MakerCoords, row: MakerDebtRow): Provenance => ({
  ...debtAfterProv(symbol, coords, row),
  words: MAKER_EVENT_NOTES.owedAtTransfer,
  summary: `${symbol} the vault owed when it was transferred${atBlock(coords)}. A transfer changes the owner and moves no debt, so this is the normalized debt (art) its last operation left times the ilk's rate accumulator at this block, the stability fee up to the block included.`,
});

/** The debt this event added or removed = dart × the rate at the block. */
export const debtChangeProv = (
  symbol: string,
  coords: MakerCoords,
  row: Pick<MakerDebtRow, "dart" | "rateAtBlock">,
): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.owedMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `${symbol} of debt this operation added or cleared${atBlock(coords)} — the signed normalized-debt change (dart) from the Vat LogNote times the ilk's rate accumulator at the block: the ${symbol} the Vat credited or debited for it.`,
  contract: VAT,
  via: `${MAKER_VIA} · frob/grab/fork LogNote · dart × rate at the block`,
  formula: "dart × rate ÷ 10^27",
  inputs: eventInputs(coords, [
    { label: "dart", value: row.dart, kind: "chain", pclass: "emitted", note: "the Vat LogNote's dart (signed)" },
    rateRow(row),
  ]),
});

/** The debt figure a row's header, spine and explainer draw for this event:
 *  dart × rate (the debt token minted or burned) where the row carries its
 *  block's rate, the bare dart with an "art" tag where it does not. One source,
 *  so the three receipts key on the same value. */
export function debtDeltaOf(
  ctx: Pick<MakerDebtRow, "dart" | "debtChange" | "rateAtBlock">,
  symbol: string,
  coords: MakerCoords,
): { value: number; raw: string; prov: Provenance; suffix?: string } {
  if (ctx.debtChange != null)
    return { value: Number(ctx.debtChange) || 0, raw: ctx.debtChange, prov: debtChangeProv(symbol, coords, ctx) };
  return { value: Number(ctx.dart) || 0, raw: ctx.dart, prov: dartProv(coords), suffix: "art" };
}

/** Stability fee accrued between the previous row and this one. */
export const interestSincePreviousProv = (symbol: string, coords: MakerCoords, row: MakerDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.fee,
  pclass: "indexed",
  summary: `Stability fee the debt accrued since the vault's previous event, up to this one${atBlock(coords)} — the debt just before this event less the debt just after the previous one. Art did not move between them, so this is art × the rate at this block, less art × the rate at the previous event, each rounded down to 1 wei.`,
  contract: VAT,
  via: "urn.art before × (rate at this block − rate at the previous row)",
  formula: "floor(art before × rate ÷ 10^27) − floor(art before × previous rate ÷ 10^27)",
  inputs: eventInputs(coords, [artBeforeRow(row), rateRow(row), previousRateRow(row)]),
});

/** Current debt = art × rate — the one §2 multiply, both operands chain reads.
 *  With `drip` (a live read with Jug's rho), the rate is the Vat's carried to
 *  the read block as Jug.drip would set it (lib/makerdao/drip.ts), and the
 *  receipt states every operand. `symbol` names the token the Vat unit mints
 *  for THIS vault: DAI through the DaiJoin for CdpManager vaults, USDS through
 *  the UsdsJoin for LockStake urns (decision 0013). */
export const daiDebtProv = (
  artHuman: string,
  rateRay: string,
  symbol: string = "DAI",
  drip?: MakerDripRead | null,
): Provenance =>
  drip
    ? {
        kind: "chain-derived",
        pclass: "state",
        words: MAKER_VAULT_NOTES.debt,
        summary: `Current ${symbol} debt of the vault, the stability fee up to the read block included. The Vat's rate holds the fee up to the ilk's last Jug.drip (rho); the rate is carried from rho to the block's time with Jug's rpow, as the next drip would set it, and multiplied by the normalized art.`,
        contract: VAT,
        via: "urn.art × Jug.drip's rate at the block (Vat.ilks(ilk).rate, Jug.base, Jug.ilks(ilk).duty and rho)",
        formula: "art × rmul(rpow(base + duty, now − rho), rate) ÷ 10^27",
        inputs: [
          { label: "art", value: artHuman, kind: "chain", pclass: "state", note: "Vat.urns(ilk, urn).art" },
          {
            label: "rate",
            value: drip.rateStored,
            kind: "chain",
            pclass: "state",
            note: "Vat.ilks(ilk).rate, ray, as of the last drip",
          },
          { label: "base", value: drip.base, kind: "chain", pclass: "state", note: "Jug.base, ray per second" },
          {
            label: "duty",
            value: drip.duty,
            kind: "chain",
            pclass: "state",
            note: "Jug.ilks(ilk).duty, ray per second",
          },
          {
            label: "rho",
            value: String(drip.rho),
            kind: "chain",
            pclass: "state",
            note: "Jug.ilks(ilk).rho, the last drip's time",
          },
          {
            label: "now",
            value: String(drip.timestamp),
            kind: "chain",
            pclass: "state",
            note: "the read block's timestamp",
          },
          {
            label: "rmul(rpow(base + duty, now − rho), rate)",
            value: rateRay,
            kind: "derived",
            step: true,
            note: "the rate Jug.drip would set at the block, ray",
          },
        ],
      }
    : {
        kind: "chain-derived",
        pclass: "state",
        words: MAKER_VAULT_NOTES.debtLogged,
        summary: `Current ${symbol} debt of the vault — the normalized art multiplied by the ilk's rate accumulator. Both operands are chain reads (the §2 index resolution) and the product is Maker's own debt figure, so it's chain-derived. The rate accumulator holds the stability fee up to its last update (Jug.drip); the fee accrued since then is added at the next drip and is not counted here.`,
        contract: VAT,
        via: "urn.art (Σ dart replay) × Vat.ilks(ilk).rate (live)",
        formula: "art × rate ÷ 10^27",
        inputs: [
          {
            label: "art",
            value: artHuman,
            kind: "chain",
            pclass: "indexed",
            note: "Σ dart (replay of the urn.art slot)",
          },
          {
            label: "rate",
            value: rateRay,
            kind: "chain",
            pclass: "state",
            note: "Vat.ilks(ilk).rate, ray — live read",
          },
        ],
      };

// ── Liquidation forensics (the valued grab legs) ─────────────────────────────
//
// A grab moves the vault's seized collateral (dink) and cleared debt (dart)
// into the liquidation system. The collateral leg is valued at the ilk's own
// OSM price recovered from the protocol's risk state AT the grab block:
// Spotter.poke writes spot = price ÷ par ÷ mat, so spot × par × mat gives the
// price back (lib/makerdao/price-notes.ts MAKER_PRICE_FORMULA). The DAI leg
// needs no price: dart × rate is the protocol's unit of account. The cushion
// (seized ÷ cleared − 1) is what the seizure carried into the Dutch auction;
// the penalty and any surplus settle there.

const SPOTTER = { name: "Spot (Spotter)", address: MAKER_ADDRESSES.SPOTTER };

const RAY = BigInt(10) ** BigInt(27);

/** An OSM price's working. `rows` are the three values it is worked from, listed
 *  only where they give the printed price to its last digit; `says` states the
 *  rounding that takes them there or, where they give another price, that price
 *  and `why`. Neither is given where the row's read holds no values. */
function priceWorking(coords: MakerCoords, priceUsd: number, why: string): { rows?: ProvInput[]; says: string } {
  const { spotRaw, parRaw, matRaw } = coords.ilkAt ?? {};
  if (!spotRaw || !parRaw || !matRaw) return { says: "" };
  const [spot, par, mat] = [BigInt(spotRaw), BigInt(parRaw), BigInt(matRaw)];
  // The at-block read's price: each product divided by RAY and rounded down.
  const worked = shiftDecimal(((((spot * par) / RAY) * mat) / RAY).toString(), 27);
  const printed = coords.priceExact;
  let says: string | null = null;
  if (printed != null ? worked === printed : Number(worked) === priceUsd)
    says = " Each multiplication is divided by RAY and rounded down, and the result is in units of 10^-27.";
  else if (printed != null && Math.abs(Number(worked) - Number(printed)) <= 1e-12 * Number(worked))
    says = roundedOnce(spot * par * mat, printed);
  if (says == null)
    return {
      says: ` Spot, par and mat at this block give $${priceDigits(Number(worked), worked)}, which is not the price shown, so they are not listed. ${why}`,
    };
  const ray = (label: string, raw: string): ProvInput => ({
    label,
    value: groupDigits(raw),
    kind: "chain",
    pclass: "state",
    note: "as stored, in units of 10^-27",
  });
  return {
    rows: [
      ray("Vat.ilks(ilk).spot", spotRaw),
      ray("Spotter.par", parRaw),
      ray("Spotter.ilks(ilk).mat", matRaw),
      { label: "RAY", value: groupDigits(RAY.toString()), kind: "derived", definition: true, note: "10^27" },
    ],
    says,
  };
}

/** The words for a price stored as the whole product (in units of 10^-81)
 *  rounded once to the places its column holds, as a liquidation's is
 *  (rails-server scripts/fill-maker-prices.mjs); null where it is not that. */
function roundedOnce(product: bigint, printed: string): string | null {
  const [whole, fraction = ""] = printed.split(".");
  const places = fraction.length;
  if (!/^\d+$/.test(whole + fraction) || places > 81) return null;
  const unit = BigInt(10) ** BigInt(81 - places);
  if ((product + unit / BigInt(2)) / unit !== BigInt(whole + fraction)) return null;
  return ` The result is rounded to ${places} decimal ${places === 1 ? "place" : "places"}, as Rails stores it.`;
}

/** Why a liquidation's stored price can differ from the values read at its block. */
const STORED_APART = "Rails stored the price with the event, from a separate read.";
/** The same for a price that comes with its values. */
const ONE_ANSWER = "The price and the three values come in one answer, and the page can't tell which is wrong.";

/** The ilk's own OSM price at the grab block. */
export const atBlockPriceProv = (collSym: string, coords: MakerCoords, priceUsd: number): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.price,
  pclass: "oracle",
  formula: MAKER_PRICE_FORMULA,
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the Vat.ilks, Spotter.par and Spotter.ilks eth_calls at block ${coords.blockNumber.toLocaleString("en-US")} (archive node) and multiply spot × par × mat`
        : "Re-run the Vat.ilks, Spotter.par and Spotter.ilks eth_calls (archive node) and multiply spot × par × mat",
  },
  summary: `${collSym}:USD at this event's block. The OSM price recovered from the protocol's risk state${atBlock(coords)}. Spotter.poke writes spot = price ÷ par ÷ mat, so spot × par × mat gives the OSM's figure back, the price the Dog's unsafety test (ink × spot < art × rate) judged this vault against. Read from public Vat and Spotter views at the block and captured into the index; the OSM is read-whitelisted.${priceWorking(coords, priceUsd, STORED_APART).says}`,
  contract: SPOTTER,
  via: "Vat.ilks · spot × Spotter.par × Spotter.ilks · mat at the event's block",
  inputs: [
    ...(priceWorking(coords, priceUsd, STORED_APART).rows ?? [
      {
        label: `${collSym} price`,
        kind: "chain" as const,
        ...priceOperand(priceUsd, coords.priceExact, { before: "$", note: makerPriceNote(coords.blockNumber) }),
      },
    ]),
    ...eventInputs(coords),
  ],
});

/** Position-card slot phrasing: the replay reconstructs the Vat.urns slot from the
 *  vault's own frob/grab/fork deltas. */
export const vaultSlotPhrase = (): string => "replayed from the vault's own Vat frob/grab/fork operations (Σ dink)";

/** Stated on a terminal vault's sub-dust balance: why a "closed" record still
 *  shows a figure, and why it isn't rounded away. */
const RESIDUE_SENTENCE =
  " This is a wei-scale residue on a terminal record — the remainder left in the slot when the record emptied, below the 0.000001 dust line the lifecycle status reads balances against; it renders at its true magnitude.";

/** Where a position-card slot figure came from. The card renders from whichever
 *  of the two landed (`MakerVaultView.source`), and the two are NOT the same
 *  claim: the api arm replays the slot from the vault's own captured LogNotes,
 *  the chain arm reads the slot itself with an eth_call. Defaulted to `"api"`,
 *  the older of the two and the one every caller meant before the overlay
 *  existed. */
type MakerSlotSource = "api" | "chain";

/** Vault collateral `ink` on the position card. `residue` marks a terminal
 *  vault's sub-dust remainder — the receipt then says what the trace is.
 *  `atBlock` is the block the figure is true at: the eth_call's own block on
 *  the chain arm (the loader pins every read to one head block and names it),
 *  the replay's last captured event on the api arm. */
export const vaultInkProv = (
  collSym: string,
  atBlock?: number,
  residue?: boolean,
  source: MakerSlotSource = "api",
): Provenance => ({
  kind: "chain",
  words: source === "chain" ? MAKER_VAULT_NOTES.collateral : MAKER_VAULT_NOTES.collateralLogged,
  pclass: source === "chain" ? "state" : "indexed",
  verify: stateVerify({ blockNumber: atBlock }),
  summary:
    source === "chain"
      ? `Collateral (${collSym}) the vault holds — the Vat's own \`urns(ilk, urn).ink\` slot, read by eth_call${atBlock ? ` at block ${atBlock}` : ""}. A slot read: the same block pins every other figure on this card.${residue ? RESIDUE_SENTENCE : ""}`
      : `Collateral (${collSym}) the vault holds — ${vaultSlotPhrase()}${atBlock ? ` at block ${atBlock}` : ""}. A replay of the urn.ink slot.${residue ? RESIDUE_SENTENCE : ""}`,
  contract: VAT,
  via: source === "chain" ? "Vat.urns(ilk, urn) · ink, eth_call at the block" : `${MAKER_VIA} · Σ ±dink → urn.ink`,
});

/** Vault normalized debt `art` on the position card. `residue` as on ink. */
export const vaultArtProv = (atBlock?: number, residue?: boolean, source: MakerSlotSource = "api"): Provenance => ({
  kind: "chain",
  words: MAKER_VAULT_NOTES.debtUnits,
  pclass: source === "chain" ? "state" : "indexed",
  verify: stateVerify({ blockNumber: atBlock }),
  summary:
    source === "chain"
      ? `Normalized debt (art) the vault holds — the Vat's own \`urns(ilk, urn).art\` slot, read by eth_call${atBlock ? ` at block ${atBlock}` : ""}. A slot read. Multiply by the ilk rate for the DAI figure.${residue ? RESIDUE_SENTENCE : ""}`
      : `Normalized debt (art) the vault holds — ${vaultSlotPhrase().replace("Σ dink", "Σ dart")}${
          atBlock ? ` at block ${atBlock}` : ""
        }. A replay of the urn.art slot. Multiply by the ilk rate for the DAI figure.${residue ? RESIDUE_SENTENCE : ""}`,
  contract: VAT,
  via: source === "chain" ? "Vat.urns(ilk, urn) · art, eth_call at the block" : `${MAKER_VIA} · Σ ±dart → urn.art`,
});

/** Third-party action: the vault owner neither signed the transaction nor
 *  initiated it through their own proxy. Maker-shaped facts: the Vat has no
 *  per-event party param (the LogNote usr is always the CdpManager — one
 *  contract for everyone), so the second fact is the transaction envelope's
 *  entry contract. A DSProxy is auth-gated — a stranger cannot call the
 *  owner's proxy — so tx_to on the owner (or their proxy) means the owner
 *  initiated the transaction whoever signed it. The owner is the one IN FORCE
 *  at the event's block (era-aware — `give` transfers re-home a vault, so a
 *  pre-give event judges against the owner of its own era, not the current
 *  one). */
export const externalActorProv = (
  args: { owner: string; txFrom: string; txTo: string },
  coords: MakerCoords,
): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.sender,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Executed by a third party — the vault owner neither signed the transaction nor initiated it through their own proxy. The transaction sender and the transaction's entry contract are both chain facts${atBlock(coords)}; each is compared against the owner AS OF this event's block — the vault's give history decides which owner was in force — and the entry contract also against that owner's DSProxy, which only its owner can call. Routed owner flows keep the owner as signer, and proxy-initiated owner flows keep the owner's proxy as the entry contract — this operation has neither.`,
  contract: VAT,
  via: `${MAKER_VIA} · tx envelope from + to vs owner-at-block + vault proxy`,
  inputs: eventInputs(coords, [
    {
      label: "vault owner",
      value: args.owner,
      kind: "chain",
      note: "owner in force at this event's block (give history; CdpManager owns → DSProxy.owner)",
    },
    {
      label: "transaction sender",
      value: args.txFrom,
      kind: "chain",
      note: "signed the transaction (tx envelope from)",
    },
    {
      label: "entry contract",
      value: args.txTo,
      kind: "chain",
      note: "the transaction's to — not the owner, nor the owner's auth-gated proxy",
    },
  ]),
});

/** The vault's new holder on a `give` (ownership transfer) row — the dst
 *  argument of CdpManager.give, decoded from the CdpManager's LogNote. The
 *  CdpManager's owner record points here from this event on; often a DSProxy
 *  rather than the end user (the resolved owner is its own trace). */
export const giveDstProv = (coords: MakerCoords): Provenance => ({
  kind: "chain",
  words: MAKER_EVENT_NOTES.passedTo,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The vault's new holder — the dst argument of CdpManager.give(cdp, dst), decoded from the CdpManager's LogNote (topic 3)${atBlock(coords)}. The CdpManager's owner record for this vault points here from this event on. Often a DSProxy (a user's proxy contract) — the resolved owner beside it traces the hop.`,
  contract: CDP_MANAGER,
  via: "captured CdpManager give LogNotes (maker_give) · topic3 dst",
  inputs: eventInputs(coords),
});

/** The owner before a give: the previous give's destination, or for the
 *  vault's first give the account that held it (the give's caller, which the
 *  CDP manager requires to be the owner or an address it allowed). */
export const ownerBeforeProv = (coords: MakerCoords): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.lastOwner,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The vault's owner before this transfer — the destination of the vault's previous give, or, before any give, the account that held it (this give's caller: CdpManager.give requires the owner or an address the owner allowed)${atBlock(coords)}. An Instadapp account or a DSProxy is named by the transaction read at its block (owner(), the Proxy Registry, the Instadapp index).`,
  contract: CDP_MANAGER,
  via: "captured CdpManager give LogNotes (maker_give) · previous dst / caller",
  inputs: eventInputs(coords),
});

/** The new owner behind a give's dst, resolved through the DSProxy hop —
 *  a head-time chain read (the chain keeps no per-block proxy-owner history),
 *  recorded as such. */
export const giveOwnerProv = (coords: MakerCoords): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.newOwner,
  pclass: "state",
  summary: `The new owner behind this transfer — the give's dst resolved through the DSProxy hop (DSProxy.owner()), the same resolution the vault's owner column uses. A chain read taken at scan time (head): the chain keeps no per-block history of a proxy's internal owner, so if the proxy's owner later changed without a give, this names the current one${atBlock(coords)}.`,
  contract: CDP_MANAGER,
  via: "give dst → DSProxy.owner() eth_call (head read at scan)",
  inputs: eventInputs(coords),
});

/** The collateral price at which the Vat's own safety line is crossed —
 *  liqPrice = DAI debt × mat ÷ ink. Algebraically EQUIVALENT to the Vat
 *  predicate ink·spot ≥ art·rate (equivalence machine-verified in
 *  scripts/verify-makerdao-chain.mjs §4), so this is the contract's line
 *  restated as a price, not a client risk model. */
export const liquidationPriceProv = (
  debtDaiHuman: string,
  matPct: string,
  inkHuman: string,
  /** The result as the inputs above make it (ui-jobs 743). */
  result?: string,
  /** How far Maker's price can fall to it, as the figure's tip states it. */
  fall?: { price: string; drop: string },
  /** The debt is at the rate Jug.drip would set at the read block
   *  (lib/makerdao/drip.ts). The event sheet passes none. */
  dripped?: boolean,
  words: ReceiptNote = MAKER_VAULT_NOTES.liquidationPrice,
): Provenance => ({
  kind: "chain-derived",
  words: words,
  pclass: "state",
  summary: dripped
    ? `The collateral price at which this vault crosses the liquidation line. The Vat's safety line is ink × spot ≥ art × rate, which rearranges to price ≥ DAI debt × mat ÷ ink. The debt is taken at the rate Jug.drip would set at the block, so it includes the stability fee since the last drip. Dog.bark tests the stored rate until someone calls drip, and any caller can drip and bark in one transaction.`
    : `The collateral price at which this vault crosses the liquidation line — the vault is safe exactly while ink × spot ≥ art × rate (the Vat's own predicate), which rearranges to price ≥ DAI debt × mat ÷ ink. Every input is a live chain read; the equivalence to the Vat's predicate is machine-verified, so this is the contract's line.`,
  contract: VAT,
  via: "Vat safety line (ink·spot ≥ art·rate), rearranged for price",
  formula: "DAI debt × mat ÷ ink",
  inputs: [
    {
      label: "DAI debt",
      value: debtDaiHuman,
      kind: "chain-derived",
      pclass: "state",
      note: dripped ? "art × the rate Jug.drip would set at the block, the Debt figure" : "art × rate (Vat)",
    },
    { label: "mat", value: matPct, kind: "chain", pclass: "state", note: "Spotter.ilks(ilk).mat — liquidation ratio" },
    { label: "ink", value: inkHuman, kind: "chain", pclass: "state", note: "urn.ink collateral" },
    ...(result ? [{ label: "debt × mat ÷ ink", value: result, kind: "derived" as const, step: true as const }] : []),
    ...(fall
      ? [
          { label: "Maker's price", value: fall.price, kind: "chain" as const, note: "spot × par × mat" },
          {
            label: "1 − liquidation price ÷ Maker's price",
            value: fall.drop,
            kind: "derived" as const,
            step: true as const,
          },
        ]
      : []),
  ],
});

/** The ilk's liquidation ratio `mat` (Spotter slot, live). */
export const matProv = (ilk: string): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.minimumRatio,
  pclass: "state",
  summary: `The minimum collateralization ${ilk} vaults must keep — the Spotter's mat slot for the ilk. Below it the vault can be liquidated (Dog.bark). A live chain read of Maker's own parameter.`,
  contract: { name: "Spotter", address: MAKER_ADDRESSES.SPOTTER },
  via: "Spotter.ilks(ilk).mat · ray ÷10^27",
});

/** The ilk's live stability fee, compounded to an APR. The per-second rate
 *  (Jug base + duty) is the chain's own parameter; the yearly figure only
 *  compounds it over a year's seconds — the same restatement every rate UI
 *  makes, with the formula on its face. */
export const stabilityFeeAprProv = (
  ilk: string,
  /** The vault's debt and the fee on it over a year, as shown. */
  onDebt?: { debt: string; yearly: string },
  /** The live read's Jug figures; absent where the page has the yearly fee alone. */
  jug?: Pick<MakerDripRead, "base" | "duty"> | null,
): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.stabilityFee,
  pclass: "state",
  summary: `The stability fee ${ilk} debt accrues — Maker's own per-second rate (Jug.base + Jug.ilks(ilk).duty, ray) compounded over a year's seconds. The per-second rate is a live chain read; the APR restates it at the familiar grain. Governance can change the duty at any time, so this is the CURRENT rate.`,
  contract: { name: "Jug", address: MAKER_ADDRESSES.JUG },
  via: "Jug.base + Jug.ilks(ilk).duty · compounded",
  formula: "((base + duty) ÷ RAY) ^ 31,536,000 − 1",
  ...(jug || onDebt
    ? {
        inputs: [
          ...(jug
            ? [
                { label: "base", value: jug.base, kind: "chain" as const, note: "Jug.base, ray per second" },
                { label: "duty", value: jug.duty, kind: "chain" as const, note: "Jug.ilks(ilk).duty, ray per second" },
                { label: "RAY", value: "10^27", kind: "chain" as const, definition: true as const },
              ]
            : []),
          ...(onDebt
            ? [
                {
                  label: "debt",
                  value: onDebt.debt,
                  kind: "chain-derived" as const,
                  pclass: "state" as const,
                  note: "art × rate, the Debt figure",
                },
                {
                  label: "debt × fee",
                  value: onDebt.yearly,
                  kind: "chain-derived" as const,
                  note: "a year's fee, today's debt and rate held",
                  step: true as const,
                },
              ]
            : []),
        ],
      }
    : {}),
});

/** Borrow headroom to the mat line — how much more DAI the vault could draw
 *  before crossing the ilk's minimum collateralization. */
export const borrowHeadroomProv = (
  matPct: string,
  /** The inputs as shown and the result (ui-jobs 743). With `ceilings`, the
   *  room is the least of the three bounds and `bound` names the one that
   *  applies (ui-jobs 895). */
  shown?: {
    collateralUsd: string;
    debt: string;
    result: string;
    ceilings?: {
      ilk: string;
      bound: "ratio" | "ilk" | "system";
      ratioRoom: string;
      /** `line` is the Vat's current line. `autoline`, on a DssAutoLine
       *  ilk: its maxLine, and with the gap and ttl the line one draw can
       *  reach (`reach`) and whether ttl has passed since the last lift.
       *  Without them the bound is maxLine (ui-jobs 900). */
      ilkLine?: {
        line: string;
        ilkDebt: string;
        room: string;
        autoline?: {
          maxLine: string;
          gap?: string;
          ttl?: string;
          reach?: string;
          liftReady?: boolean;
          /** A lift applies now: the reach is above line. */
          lifts?: boolean;
          /** The reach is maxLine. */
          atMax?: boolean;
        };
      };
      /** `lift`: what one exec adds to Line beside line, where a lift applies. */
      system?: { line: string; debt: string; room: string; lift?: string };
    };
    /** The debt is at the rate Jug.drip would set at the read block. */
    dripped?: boolean;
  },
): Provenance => {
  const c = shown?.ceilings;
  // A dripped debt is Jug's rpow over chain reads: the receipt names it.
  const readsTail = shown?.dripped
    ? "The vault's debt includes the stability fee since the last drip, at the rate Jug.drip would set at the block."
    : "Every input is a live chain read.";
  const ratioRows: ProvInput[] = shown
    ? [
        {
          label: "collateral USD",
          value: shown.collateralUsd,
          kind: "chain-derived",
          pclass: "oracle",
          note: "ink × the OSM price, the card's figure",
        },
        { label: "mat", value: matPct, kind: "chain", pclass: "state", note: "Spotter.ilks(ilk).mat" },
        {
          label: "debt",
          value: shown.debt,
          kind: "chain-derived",
          pclass: "state",
          note: "art × rate, the Debt figure",
        },
      ]
    : [];
  if (!c)
    return {
      kind: "chain-derived",
      pclass: "state",
      words: MAKER_VAULT_NOTES.roomByRatio,
      summary: `How much more DAI this vault could draw before crossing the ${matPct} minimum collateralization — collateral USD ÷ mat − current DAI debt. ${shown?.dripped ? readsTail : "Every input is a live chain read (Vat slots + the OSM price)."} The algebra rearranges Maker's own safety line.`,
      contract: VAT,
      via: "collateral USD ÷ mat − DAI debt",
      formula: "collateral USD ÷ mat − debt",
      ...(shown
        ? {
            inputs: [
              ...ratioRows,
              {
                label: "collateral USD ÷ mat − debt",
                value: shown.result,
                kind: "derived" as const,
                step: true as const,
              },
            ],
          }
        : {}),
    };
  const auto = c.ilkLine?.autoline;
  // With the gap read, the bound is the line one draw can reach; without it, maxLine.
  const lifted = auto?.reach != null;
  const lineLabel = !auto ? "line" : lifted ? "reachable line" : "maxLine";
  const which =
    c.bound === "ilk"
      ? auto
        ? lifted && !auto.atMax
          ? auto.lifts
            ? `the ${c.ilk} ceiling applies, as high as one autoline lift raises it, less the collateral type's total debt`
            : `the ${c.ilk} ceiling applies as it stands, less the collateral type's total debt`
          : `the ${c.ilk} autoline maximum applies, less the collateral type's total debt`
        : `the ${c.ilk} ceiling applies, less the collateral type's total debt`
      : c.bound === "system"
        ? `the global ceiling applies, less the Vat's total debt${c.system?.lift ? ", with the global ceiling raised by the same lift" : ""}`
        : `the ${matPct} minimum applies, collateral USD ÷ mat − debt`;
  const ilkRows: ProvInput[] = [];
  if (c.ilkLine) {
    if (!auto || lifted)
      ilkRows.push({
        label: "line",
        value: c.ilkLine.line,
        kind: "chain",
        pclass: "state",
        note: "Vat.ilks(ilk).line",
      });
    if (auto) {
      ilkRows.push({
        label: "maxLine",
        value: auto.maxLine,
        kind: "chain",
        pclass: "state",
        note: "DssAutoLine.ilks(ilk).line, the most exec can raise line to",
      });
      if (auto.gap != null)
        ilkRows.push({
          label: "gap",
          value: auto.gap,
          kind: "chain",
          pclass: "state",
          note: "DssAutoLine.ilks(ilk).gap, how far above the ilk debt exec sets line",
        });
      if (auto.ttl != null)
        ilkRows.push({
          label: "ttl",
          value: auto.ttl,
          kind: "chain",
          pclass: "state",
          note: `DssAutoLine.ilks(ilk).ttl, the wait after a lift (lastInc) before the next; ${auto.liftReady ? "passed" : "not passed"} at this block`,
        });
    }
    ilkRows.push({
      label: "ilk debt",
      value: c.ilkLine.ilkDebt,
      kind: "chain-derived",
      pclass: "state",
      note: "Art × rate, at the Debt figure's rate",
    });
    if (lifted)
      ilkRows.push({
        label: "reachable line",
        value: auto.reach as string,
        kind: "derived",
        step: true,
        note: auto.lifts
          ? "min(ilk debt + gap, maxLine), what one exec lifts line to"
          : auto.liftReady
            ? "line, at or above what exec would set it to"
            : "line, since ttl has not passed and exec cannot lift it yet",
      });
    ilkRows.push({ label: `${lineLabel} − ilk debt`, value: c.ilkLine.room, kind: "derived", step: true });
  }
  const terms = [
    "collateral USD ÷ mat − debt",
    ...(c.ilkLine ? [`${lineLabel} − ilk debt`] : []),
    ...(c.system ? [c.system.lift ? "Line + lift − Vat.debt" : "Line − Vat.debt"] : []),
  ];
  return {
    kind: "chain-derived",
    pclass: "state",
    words: c.ilkLine && c.system ? MAKER_VAULT_NOTES.room : MAKER_VAULT_NOTES.roomInPart,
    summary: `How much more the vault could draw. It is the least of the room before its ratio falls to the ${matPct} minimum, the room under the ${c.ilk} ceiling and the room under the global ceiling. The one that applies: ${which}.${auto ? ` On ${c.ilk} anyone can run the autoline, which raises the ceiling to a set amount above the collateral type's debt, at most once per waiting period and never past its maximum.` : ""} ${readsTail}`,
    contract: VAT,
    via: "least of the ratio, ilk-ceiling and global-ceiling bounds",
    formula: `min(${terms.join(", ")})`,
    inputs: [
      ...ratioRows,
      { label: "collateral USD ÷ mat − debt", value: c.ratioRoom, kind: "derived", step: true },
      ...ilkRows,
      ...(c.system
        ? ([
            { label: "Line", value: c.system.line, kind: "chain", pclass: "state", note: "Vat.Line" },
            {
              label: "Vat.debt",
              value: c.system.debt,
              kind: "chain",
              pclass: "state",
              note: "Vat.debt as stored: the fee since each ilk's last drip is not in it",
            },
            ...(c.system.lift
              ? [
                  {
                    label: "lift",
                    value: c.system.lift,
                    kind: "derived",
                    step: true,
                    note: "exec sets Line to Line − line + lineNew, so Line rises by it",
                  } as const,
                ]
              : []),
            {
              label: c.system.lift ? "Line + lift − Vat.debt" : "Line − Vat.debt",
              value: c.system.room,
              kind: "derived",
              step: true,
            },
          ] satisfies ProvInput[])
        : []),
      { label: "the least", value: shown.result, kind: "derived", step: true },
    ],
  };
};

/** Collateralization ratio — collateral USD (ink × OSM price) ÷ DAI debt (art ×
 *  rate), as a percentage. More than one derivation step from chain, but EVERY
 *  leaf is on-chain (Vat slots + Maker's own OSM oracle, not an off-chain feed),
 *  so it is chain-derived and shows in the chain-state view. What would push it out
 *  is an off-chain leaf (a DefiLlama price), never the step count. */
export const collateralRatioProv = (collUsdHuman: string, daiDebtHuman: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_VAULT_NOTES.ratio,
  summary: `Collateralization ratio — the vault's collateral USD (ink × OSM price) divided by its DAI debt (art × rate), as a percentage. Every input is on-chain: the Vat slots and Maker's own OSM (Spotter) price. No off-chain feed, so it is chain-derived.`,
  contract: VAT,
  via: "collateral USD ÷ DAI debt",
  // Formula at the grain the inputs are traced at (the two composites); the
  // ink×price / art×rate leaf story rides each input's note.
  formula: "collateral USD ÷ DAI debt × 100",
  inputs: [
    {
      label: "collateral USD",
      value: collUsdHuman,
      kind: "chain-derived",
      pclass: "oracle",
      note: "ink × Maker OSM price",
    },
    {
      label: "DAI debt",
      value: daiDebtHuman,
      kind: "chain-derived",
      pclass: "state",
      note: "art × rate, the Debt figure",
    },
  ],
});

/** Peak collateral on a terminal card — the peak ink over the
 *  vault's life. Exact at recorded events: ink is a Vat slot that only moves
 *  when a frob / grab / fork touches it, so the replayed maximum IS the peak. */
export const peakInkProv = (collSym: string, coords?: MakerCoords, lastLife = false): Provenance => ({
  kind: "derived",
  words: sinceReopened(MAKER_VAULT_NOTES.peakCollateral, lastLife),
  pclass: "indexed",
  summary: `The highest ${collSym} collateral this vault ${lastLife ? "recorded since it was last opened" : "ever recorded"} — the maximum of the running ink balance after each captured event (frobs, liquidation seizures, vault-to-vault moves), from open to close. Ink only moves when an event touches it, so the recorded maximum is the vault's true peak. A token amount in the vault's own collateral.`,
  contract: VAT,
  via: `${MAKER_VIA} · max(ink after each event) · open → close${coords?.ilk ? ` · ${coords.ilk}` : ""}`,
});

/** Peak DAI/USDS debt on a terminal card — each event's normalized art repriced
 *  at the Vat rate accumulator in force AT that event (mig 051), so it is the
 *  debt actually owed at each on-chain touch, not a head-rate approximation. */
export const peakDebtProv = (symbol: string, coords?: MakerCoords, lastLife = false): Provenance => ({
  kind: "derived",
  words: sinceReopened(MAKER_VAULT_NOTES.peakDebt, lastLife),
  pclass: "indexed",
  summary: `The most ${symbol} this vault owed at any of its events${lastLife ? " since it was last opened" : ""}, stability fee accrued to that event included — the larger of each event's normalized art before and after it, repriced at the Vat rate accumulator in force at that event. A liquidation's debt before is what it seized against. Measured at recorded events: the fee also accrues between events with no log of its own.`,
  contract: VAT,
  via: `${MAKER_VIA} · max(max(art before, art after) × rate-at-block) · open → close${coords?.ilk ? ` · ${coords.ilk}` : ""}`,
});

// ── The debt split: DAI drawn and the stability fee on it ────────────────────
// One definition for the card, the flows panel and every row
// (lib/makerdao/vault-history.tsx): the fee is the debt less the DAI drawn net
// of repayments since the vault last owed nothing.

// ── The ilk at an event's block (T2 of a row) ────────────────────────────────

/** The OSM price at a row's block. */
export const eventPriceProv = (collSym: string, coords: MakerCoords, priceUsd: number): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.price,
  pclass: "oracle",
  formula: MAKER_PRICE_FORMULA,
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the Vat.ilks and Spotter.ilks eth_calls at block ${coords.blockNumber} (archive node) and multiply spot × mat`
        : "Re-run the Vat.ilks and Spotter.ilks eth_calls (archive node) and multiply spot × mat",
  },
  summary: `${collSym} OSM price at this event — the price the Vat checked this change against${atBlock(coords)}: the Spotter stores spot = price ÷ par ÷ mat, so spot × par × mat gives the price back. Read by eth_call at the block.${priceWorking(coords, priceUsd, ONE_ANSWER).says}`,
  contract: SPOTTER,
  via: "Vat.ilks · spot × Spotter.par × Spotter.ilks · mat, eth_call at the event's block",
  inputs: [
    ...(priceWorking(coords, priceUsd, ONE_ANSWER).rows ?? [
      {
        label: `${collSym} price`,
        kind: "chain" as const,
        ...priceOperand(priceUsd, coords.priceExact, { note: "spot × par × mat" }),
      },
    ]),
    ...eventInputs(coords),
  ],
});

/** The collateral ratio before or after a row, at the row's price. */
export const eventRatioProv = (
  side: "before" | "after",
  coords: MakerCoords,
  vals: { collateralUsd: string; debt: string },
): Provenance => ({
  kind: "chain-derived",
  words: side === "after" ? MAKER_EVENT_NOTES.ratio : MAKER_EVENT_NOTES.ratioBefore,
  pclass: "oracle",
  summary: `Collateral ratio ${side} this event — the collateral ${side} it times the OSM price at the block, divided by the debt ${side} it.`,
  contract: VAT,
  via: `ink ${side} × price at block ÷ debt ${side}`,
  formula: "collateral value ÷ debt × 100",
  inputs: [
    { label: "collateral value", value: vals.collateralUsd, kind: "chain-derived", pclass: "oracle" },
    { label: "debt", value: vals.debt, kind: "chain-derived", pclass: "indexed", note: "art × rate@block" },
    ...eventInputs(coords),
  ],
});

/** A figure's change over a row: the figure after less the figure before. */
export function eventChangeProv(
  what: string,
  after: string,
  before: string,
  words: ReceiptNote = MAKER_EVENT_NOTES.changeAtPrice,
): Provenance {
  return {
    kind: "derived",
    words,
    summary: `${what}. The figure after this event less the figure just before it${words === MAKER_EVENT_NOTES.changeAtPrice ? ", at the OSM price of this block" : ""}.`,
    formula: "after − before",
    inputs: [
      { label: "after", value: after, kind: "derived" },
      { label: "before", value: before, kind: "derived" },
    ],
  };
}

/** The ilk's minimum ratio at a row's block. */
export const matAtBlockProv = (ilk: string, coords: MakerCoords): Provenance => ({
  kind: "chain",
  words: MAKER_EVENT_NOTES.minimumRatio,
  pclass: "state",
  summary: `${ilk}'s minimum collateral ratio at this event — the Spotter's mat for the ilk, read by eth_call${atBlock(coords)}.`,
  contract: SPOTTER,
  via: "Spotter.ilks(ilk).mat at the event's block",
  inputs: eventInputs(coords),
});

/** How much more DAI the vault could have drawn after a row. */
export const roomAtBlockProv = (
  coords: MakerCoords,
  v: { collateralUsd: string; mat: string; debt: string },
): Provenance => ({
  kind: "chain-derived",
  words: MAKER_EVENT_NOTES.room,
  pclass: "oracle",
  summary: `DAI the collateral allows the vault to draw after this event — its collateral value at the block's OSM price divided by the minimum ratio, less the debt after the event. The ilk's debt ceiling at this block is not read, and it can allow less.`,
  contract: VAT,
  via: "ink after × price at block ÷ mat − debt after",
  formula: "max(0, collateral value ÷ mat − debt)",
  inputs: eventInputs(coords, [
    {
      label: "collateral value",
      value: v.collateralUsd,
      kind: "chain-derived",
      pclass: "oracle",
      note: "ink after × price",
    },
    { label: "mat", value: v.mat, kind: "chain", pclass: "state", note: "Spotter.ilks(ilk).mat at the block" },
    { label: "debt", value: v.debt, kind: "chain-derived", pclass: "indexed", note: "after the event, art × rate" },
  ]),
});

// ── The auction behind a liquidation (Dog.Bark, Clipper.Kick / Take) ────────

const DOG = { name: "Dog", address: MAKER_ADDRESSES.DOG };

export type MakerAuctionFigure =
  | "ratio"
  | "tab"
  | "penalty"
  | "penalty share"
  | "sold"
  | "raised"
  | "leftover"
  | "leftover relocked"
  | "shortfall";

/** Each auction figure's words. */
const AUCTION_NOTES: Record<MakerAuctionFigure, ReceiptNote> = {
  ratio: MAKER_EVENT_NOTES.ratioSeized,
  tab: MAKER_EVENT_NOTES.toRaise,
  penalty: MAKER_EVENT_NOTES.penalty,
  "penalty share": MAKER_EVENT_NOTES.penaltyShare,
  sold: MAKER_EVENT_NOTES.sold,
  raised: MAKER_EVENT_NOTES.raised,
  leftover: MAKER_EVENT_NOTES.leftOver,
  "leftover relocked": MAKER_EVENT_NOTES.leftOverRelocked,
  shortfall: MAKER_EVENT_NOTES.unpaid,
};

export const auctionProv = (
  figure: MakerAuctionFigure,
  coords: MakerCoords,
  vals: { clip?: string; auctionId?: string; value?: string } = {},
  /** The figures its formula names. */
  operands: ProvInput[] = [],
): Provenance => {
  const where = vals.auctionId ? ` (auction ${vals.auctionId}${vals.clip ? ` on Clipper ${vals.clip}` : ""})` : "";
  const texts: Record<MakerAuctionFigure, { summary: string; via: string; formula?: string }> = {
    ratio: {
      summary: `Collateral ratio at seizure — the seized collateral at the OSM price of the block divided by the debt the liquidation cleared. The Dog could bark only because it was under the minimum.`,
      via: "Bark.ink × price at block ÷ Bark.due",
      formula: "collateral value ÷ debt × 100",
    },
    tab: {
      summary: `What the auction had to raise — the Clipper's Kick tab${where}: the debt cleared times the ilk's penalty factor.`,
      via: "Clipper Kick · tab ÷ 10^45",
    },
    penalty: {
      summary: `Liquidation penalty — the auction's tab less the debt cleared (Dog Bark · due)${where}. It went to the protocol's surplus.`,
      via: "Kick.tab − Bark.due",
      formula: "tab − due",
    },
    "penalty share": {
      summary: `The liquidation penalty as a share of the debt cleared${where}, rounded to a whole percent. ${DIFFERENCE_NOTE}`,
      via: "(Kick.tab − Bark.due) ÷ Bark.due",
      formula: "penalty ÷ due × 100",
    },
    sold: {
      summary: `Collateral the auction sold — the lot at the Kick less what remained after the closing Take${where}.`,
      via: "Kick.lot − last Take.lot",
      formula: "lot − lot left",
    },
    raised: {
      summary: `DAI raised. What the buyers paid, over every purchase in the auction${where}.`,
      via: "Σ Take.owe ÷ 10^45",
      formula: "Σ owe",
    },
    leftover: {
      summary: `Collateral credited to the vault. What was left when a purchase covered the whole debt and penalty${where}, credited to the vault's address as unlocked collateral.`,
      via: "last Take.lot where Take.tab = 0 · vat.flux to the vault's gem",
    },
    "leftover relocked": {
      summary: `Collateral left after the auction. What was left when a purchase covered the whole debt and penalty${where}, before the LockStake Engine takes its exit fee and locks the rest in the vault.`,
      via: "last Take.lot where Take.tab = 0 · LockstakeEngine.onRemove",
    },
    shortfall: {
      summary: `The part of the debt and penalty the auction did not raise — the tab left when the lot ran out${where}.`,
      via: "last Take.tab where Take.lot = 0",
    },
  };
  const t = texts[figure];
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: AUCTION_NOTES[figure],
    summary: t.summary,
    contract:
      figure === "ratio" || figure.startsWith("penalty") || !vals.clip ? DOG : { name: "Clipper", address: vals.clip },
    via: t.via,
    ...(t.formula ? { formula: t.formula } : {}),
    inputs: eventInputs(coords, [
      ...operands,
      ...(vals.value ? [{ label: figure, value: vals.value, kind: "chain" as const }] : []),
    ]),
  };
};
