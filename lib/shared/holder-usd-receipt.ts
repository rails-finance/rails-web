// The receipt for a dollar figure in a wallet's band (ui-jobs 737): every
// dollar is worked out from on-chain values. It names each token's amount,
// each token's price (an on-chain read, at its block where the read states
// one; a stablecoin's $1 face is a definition, said as one) and the
// arithmetic: amount × price, and across tokens the sum of those legs.
//
// The shown-values arithmetic (shownUsd, amountText, priceText) is shared with
// every dollar figure whose receipt shows its rows: the Liquity-family
// position cards' collateral USD.
//
// THE ROWS REBUILD THE FIGURE. Each amount is shown to six decimal places and
// each price to six decimals (six significant figures below $1), each product
// is worked out from the two values as shown and rounded to the cent, and the
// sum is the sum of those cents. The figure the band draws is that sum (`usd`), so a reader who
// multiplies and adds the rows lands on it.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { decimalAdd, decimalProduct, formatExactDecimal, formatUsdValue, numberText } from "@/lib/utils/format";
import { centsOf, shownUsd, shownEth, amountText, priceText } from "@/lib/shared/shown-usd";

export interface UsdLeg {
  /** The token's symbol ("WETH", "BOLD"). */
  token: string;
  /** The rows' name for the leg where the token alone does not tell two
   *  legs apart (two Morpho markets lending USDC); the token by default. */
  label?: string;
  amount: number;
  /** Where the amount comes from, in a phrase. */
  amountNote: string;
  /** USD per token. */
  price: number;
  /** The digits of `amount` and `price`. Where every leg has them, the rows
   *  and the figure are stated in full. */
  exact?: { amount: string; price: string };
  /** Whose price and how it is composed, in a phrase. */
  priceNote: string;
  /** A $1 face the protocol defines, not a read. */
  face?: boolean;
  /** The contract the price is read from. */
  priceContract?: { name: string; address?: string };
  /** Rows ahead of the leg's amount: the reads it is worked out from (a
   *  30-day interest's shares, totals and rate; a composed price's raw
   *  oracle read). */
  before?: ProvInput[];
  /** The amount row's class where it is worked out rather than read (a
   *  difference of two reads); a read by default. */
  amountKind?: { kind: ProvInput["kind"]; pclass?: ProvInput["pclass"] };
}

// The shown-values arithmetic lives in lib/shared/shown-usd.ts, dependency-free.
export {
  heldUsd,
  printedUsd,
  underCentFace,
  toTheCent,
  shownPrice,
  shownUsd,
  shownComposedPrice,
  amountText,
  priceText,
} from "@/lib/shared/shown-usd";
const cents = centsOf;

/** The receipt and the figure it rebuilds. */
/** How a whole-dollar face relates to a receipt its rows rebuild to the cent. */
export const FACE_WORDS = "To the cent, shown to the dollar.";

export function holderUsdReceipt(opts: {
  /** What the figure is ("The wallet's collateral in USD"). */
  what: string;
  legs: UsdLeg[];
  /** The block the prices were read at, where the read states it. */
  block?: number | null;
  /** The route the price read came through. */
  via: string;
  /** One more sentence for the summary (what the amounts leave out). */
  caveat?: string;
  /** List the legs largest product first, those under a cent behind the
   *  receipt's closed dust control (a market's every reserve). */
  byValue?: boolean;
  /** The unit the prices and products are in: dollars by default, or ETH
   *  (a Compound V2 liquidation before the oracle's dollar years), whose
   *  products run to six decimals. `usd` is then that figure in ETH. */
  numeraire?: "USD" | "ETH" | "WETH";
  /** The prices stand at different blocks, each named on its row. */
  blocksPerRow?: boolean;
  /** The summary's clause on where the prices stand, in place of the one
   *  `block` and `blocksPerRow` give (", each price as its row states it"). */
  priceAt?: string;
  /** The face the figure prints as ("$51K"), given its cents and the
   *  amount before that rounding: the last row
   *  says the figure is to the cent, shown as that face (ui-jobs 743). Null
   *  where the face is the row's own figure, which then takes no note. */
  shownAs?: (usd: number, exact: number) => string | null;
}): {
  prov: Provenance;
  usd: number;
  /** `usd` before it was rounded to the cent. */
  exact: number;
  digits: string | null;
} {
  const eth = opts.numeraire === "ETH" || opts.numeraire === "WETH";
  const unit = opts.numeraire === "WETH" ? "WETH" : "ETH";
  const product = eth ? shownEth : shownUsd;
  // A negative amount or product leads with "−", as signedCents does.
  const minus = (v: number) => (v < 0 ? "−" : "");
  const valueText = (v: number) =>
    eth
      ? `${minus(v)}${numberText(Math.abs(v), { maximumFractionDigits: 6 })} ${unit}`
      : `${minus(v)}${formatUsdValue(Math.abs(v))}`;
  const priceOf = (p: number) => (eth ? `${priceText(p).slice(1)} ${unit}` : priceText(p));
  const legs = opts.byValue
    ? [...opts.legs].sort((a, b) => product(b.amount, b.price) - product(a.amount, a.price))
    : opts.legs;
  const wholes = legs.map((l) => (l.exact && !eth ? decimalProduct([l.exact.amount, l.exact.price]) : null));
  const digits =
    legs.length > 0 ? wholes.reduce<string | null>((s, w) => (s && w ? decimalAdd(s, w) : null), "0") : null;
  const whole = (t: string) => `$${formatExactDecimal(t)}`;
  const products = legs.map((l) => product(l.amount, l.price));
  const total = products.reduce((s, p) => s + p, 0);
  // Products that each round to $0.00 still hold something: the sum before
  // rounding, which prints as "< $0.01".
  const unrounded = eth ? 0 : legs.reduce((s, l) => s + l.amount * l.price, 0);
  const dust = digits == null && unrounded > 0 && products.every((p) => p === 0);
  const usd = digits != null ? Number(digits) : eth ? Math.round(total * 1e6) / 1e6 : dust ? unrounded : cents(total);
  const exact = digits != null || eth ? usd : unrounded;
  const many = legs.length > 1;
  const face = opts.shownAs?.(usd, exact);
  const shownNote = face && `${digits != null || dust ? "" : "to the cent, "}shown as ${face}`;
  const inputs: ProvInput[] = legs.flatMap((l, i) => {
    const rows: ProvInput[] = [
      ...(l.before ?? []),
      {
        label: `${l.label ?? l.token} amount`,
        value:
          digits != null
            ? `${formatExactDecimal(l.exact!.amount)} ${l.token}`
            : `${minus(l.amount)}${amountText(Math.abs(l.amount))} ${l.token}`,
        kind: l.amountKind?.kind ?? "chain",
        pclass: l.amountKind ? l.amountKind.pclass : "indexed",
        note: l.amountNote,
      },
      l.face
        ? {
            label: `${l.label ?? l.token} price`,
            value: digits != null ? whole(l.exact!.price) : priceOf(l.price),
            kind: "derived",
            definition: true,
            note: l.priceNote,
          }
        : {
            label: `${l.label ?? l.token} price`,
            value: digits != null ? whole(l.exact!.price) : priceOf(l.price),
            kind: "chain-derived",
            pclass: "oracle",
            note: l.priceNote,
            contract: l.priceContract,
          },
    ];
    // Each leg's product, in full or to the cent: the rows multiply out to the figure.
    rows.push({
      label: `${l.label ?? l.token} amount × price`,
      value: digits != null ? whole(wholes[i]!) : valueText(dust ? l.amount * l.price : products[i]),
      kind: "derived",
      step: true,
      ...(!many && shownNote ? { note: shownNote } : {}),
    });
    return opts.byValue && Math.abs(products[i]) < 0.01 ? rows.map((r) => ({ ...r, dust: true as const })) : rows;
  });
  const allFaces = legs.every((l) => l.face);
  const read = legs.filter((l) => !l.face).length;
  // A face is no read: a receipt of faces alone names no read and no block.
  const at =
    opts.priceAt != null
      ? opts.priceAt
      : allFaces
        ? ""
        : opts.blocksPerRow
          ? ", each price at the block its row names"
          : opts.block != null
            ? `, the ${read > 1 ? "prices" : "price"} at block ${numberText(opts.block)}`
            : `, the ${read > 1 ? "prices" : "price"} at the latest read, which names no block`;
  const faces = legs.filter((l) => l.face).map((l) => `1 ${l.token} is counted as $1`);
  return {
    usd,
    exact,
    digits,
    prov: {
      kind: allFaces ? "derived" : "chain-derived",
      pclass: allFaces ? undefined : "oracle",
      summary: [
        `${opts.what}: ${many ? "each token's amount times its price, summed" : "the amount times the price"}${at}.`,
        faces.length ? `${faces.join("; ")}, a face the protocol defines.` : "",
        // The last row says the face where `shownAs` gives one: said once.
        (shownNote ? opts.caveat?.replace(FACE_WORDS, "").trim() : opts.caveat) ?? "",
      ]
        .filter(Boolean)
        .join(" "),
      via: opts.via,
      formula: many ? "Σ amount × price" : "amount × price",
      inputs: [
        ...inputs,
        ...(many
          ? [
              {
                label: "sum",
                value: digits != null ? whole(digits) : valueText(usd),
                kind: "derived" as const,
                step: true as const,
                ...(shownNote ? { note: shownNote } : {}),
              },
            ]
          : []),
      ],
      source: opts.block != null && !allFaces ? { block: opts.block } : undefined,
    },
  };
}
