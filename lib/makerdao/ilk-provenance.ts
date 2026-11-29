// The receipts the ilk page (/ethereum/makerdao/ilks/<ilk>, ui-jobs 893) adds
// to the system lane's: a vault's share of its ilk's debt. The head's figures
// reuse system-provenance.ts, read through the same loader.

import type { Provenance } from "@/components/shared/provenance";
import { MAKER_ADDRESSES } from "./asset-catalog";

const VAT = { name: "Vat", address: MAKER_ADDRESSES.VAT };
const n = (v: number) => v.toLocaleString("en-US");

/** One vault's share of the ilk's debt at the block the ilk was read at. */
export function ilkVaultShareProv(c: {
  ilk: string;
  block: number;
  /** The vault's normalized debt, wad decimal string, as the index holds it. */
  artRaw: string;
  /** The ilk's normalized debt `Art`, wad decimal string, at `block`. */
  ilkArt: string;
  /** The ilk's rate accumulator at `block`, ray decimal string. */
  rate: string;
}): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `The vault's share of ${c.ilk}'s debt. The vault's debt is its art × the ilk's rate and the ilk's is Art × the same rate, both at block ${n(c.block)}, so the share is art ÷ Art. The vault's art is the index's record of its last event; Art is the Vat's at that block.`,
    contract: VAT,
    source: { block: c.block },
    via: `Vat.ilks(ilk) @ block ${n(c.block)} · art from the index · art × rate ÷ (Art × rate)`,
    formula: "art × rate ÷ (Art × rate)",
    inputs: [
      {
        label: "art",
        value: c.artRaw,
        kind: "chain",
        pclass: "indexed",
        note: "the vault's normalized debt, wad, from the index",
      },
      { label: "Art", value: c.ilkArt, kind: "chain", pclass: "state", note: "the ilk's normalized debt, wad" },
      { label: "rate", value: c.rate, kind: "chain", pclass: "state", note: "the ilk's fee accumulator, ray" },
    ],
    verify: {
      kind: "recompute",
      text: `To check: ask any archive node for Vat.ilks("${c.ilk}") at block ${n(c.block)} and Vat.urns for the vault, and divide art by Art.`,
    },
  };
}
