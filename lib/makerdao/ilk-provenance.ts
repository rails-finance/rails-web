// The receipts the ilk page (/ethereum/makerdao/ilks/<ilk>, ui-jobs 893) adds
// to the system lane's: the ilk's ceiling figure, and a vault's share of the
// ilk's debt. The head's other figures reuse system-provenance.ts.

import type { Provenance } from "@/components/shared/provenance";
import { MAKER_ADDRESSES } from "./asset-catalog";

const VAT = { name: "Vat", address: MAKER_ADDRESSES.VAT };
const n = (v: number) => v.toLocaleString("en-US");

/** The read behind every figure in the ilk page's head: the via line's lead. */
export function ilkHeadVia(block: number): string {
  return `One read of Vat, Jug and DssAutoLine at block ${n(block)}`;
}

/** The ilk's `line`, the ceiling figure. `ceilingProv` explains what sets it. */
export function ilkLineProv(ilk: string, debtSymbol: string, via: string): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    summary: `${ilk}'s ceiling. The most ${debtSymbol} the collateral type's vaults may owe now, as the Vat stores it.`,
    contract: VAT,
    via: `${via} · Vat.ilks(ilk).line @ head · rad ÷10^45`,
    verify: { kind: "recompute", text: `To check: ask any node for Vat.ilks("${ilk}") and divide line by 10^45.` },
  };
}

/** What can be drawn against the ilk now: its room, clamped by the system's. */
export function ilkDrawableProv(c: {
  ilk: string;
  via: string;
  lineDai: string;
  debtDai: string;
  globalRoomDai: string;
}): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `What can be drawn against ${c.ilk} now. Its \`line\` less its debt, held to what the whole Vat can still take (Line less debt), and never below zero.`,
    contract: VAT,
    via: `${c.via} · Vat.Line() and Vat.debt() @ head · derived`,
    formula: "max(0, min(line − debt, Line − Vat debt))",
    inputs: [
      { label: "line", value: c.lineDai, kind: "chain", pclass: "state", note: "Vat.ilks(ilk).line" },
      { label: "debt", value: c.debtDai, kind: "chain-derived", pclass: "state", note: "Art × rate" },
      {
        label: "Line − Vat debt",
        value: c.globalRoomDai,
        kind: "chain-derived",
        pclass: "state",
        note: "the Vat's room",
      },
    ],
    verify: { kind: "recompute", text: `To check: ask any node for Vat.ilks("${c.ilk}"), Vat.Line() and Vat.debt().` },
  };
}

/** One vault's share of the ilk's debt: its art from the index, Art from the head. */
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
    summary: `The vault's debt over the collateral type's debt. Both carry the same rate, so the share is art ÷ Art. The vault's art is the index's record as of its last event; Art is the Vat's at block ${n(c.block)}.`,
    contract: VAT,
    source: { block: c.block },
    via: `Vat.ilks(ilk) @ block ${n(c.block)} · art from the index at the vault's last event · art ÷ Art`,
    formula: "art × rate ÷ (Art × rate)",
    inputs: [
      {
        label: "art",
        value: c.artRaw,
        kind: "chain",
        pclass: "indexed",
        note: "the vault's normalized debt, wad, as of its last indexed event",
      },
      {
        label: "Art",
        value: c.ilkArt,
        kind: "chain",
        pclass: "state",
        note: "the collateral type's normalized debt, wad",
      },
      {
        label: "rate",
        value: c.rate,
        kind: "chain",
        pclass: "state",
        note: "the collateral type's fee accumulator, ray",
      },
    ],
    verify: {
      kind: "recompute",
      text: `To check: ask any archive node for Vat.ilks("${c.ilk}") at block ${n(c.block)} and Vat.urns for the vault, and divide art by Art.`,
    },
  };
}
