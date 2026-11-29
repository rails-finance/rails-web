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
    summary: `What can be drawn against ${c.ilk} now. Its ceiling less its debt, held to what the whole Vat can still take, and never below zero.`,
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
    summary: `The vault's debt over the collateral type's debt. Both grow by the same fee accumulator, so the share is the vault's normalized debt over the collateral type's: the vault's as of its last indexed event, the collateral type's at block ${n(c.block)}.`,
    contract: VAT,
    source: { block: c.block },
    via: `Vat.ilks(ilk) @ block ${n(c.block)} · art ÷ Art`,
    formula: "art × rate ÷ (Art × rate)",
    inputs: [
      {
        label: "art",
        value: c.artRaw,
        kind: "chain",
        pclass: "indexed",
        note: "the vault's normalized debt, wad, from the index",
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

// ── The stUSDS strip (ui-jobs 902) ──────────────────────────────────────────

const STUSDS_SOURCE = "https://github.com/sky-ecosystem/stusds/blob/master/src/StUsds.sol";
const WHERE = "stUSDS's address comes from the chainlog, read in the same multicall.";

/** The via line's lead for the strip's figures. */
export function stusdsStripVia(block: number): string {
  return `One read of StUsds, the chainlog (STUSDS), the clipper, Vat and Jug at block ${n(block)}`;
}

/** StUsds.totalAssets(): deposits with the savings carried to the block's time. */
export function stusdsTotalAssetsProv(c: { address: string; via: string; raw: string }): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    summary: `The USDS held for stUSDS holders. It is the supply times the savings accumulator, carried forward at the savings rate to the block's time. ${WHERE}`,
    contract: { name: "StUsds", address: c.address },
    via: `${c.via} · StUsds.totalAssets() = totalSupply × chi carried at str @ head · wad ÷10^18`,
    scaling: { raw: c.raw, from: "call", places: 18, why: "USDS has 18 decimals" },
    verify: { kind: "recompute", text: `To check: ask any node for StUsds.totalAssets() at ${c.address}.` },
  };
}

/** Redeemable now: the bound StUsds.maxWithdraw puts on every holder, with
 *  every raw input it reads so the figure can be recomputed. */
export function stusdsWithdrawableProv(c: {
  address: string;
  ilk: string;
  via: string;
  depositsUsds: string;
  debtUsds: string;
  dueUsds: string;
  raw: {
    timestamp: number;
    totalSupply: string;
    chi: string;
    rho: number;
    str: string;
    Art: string;
    rate: string;
    duty: string;
    jugRho: number;
    due: string;
  };
}): Provenance {
  const r = c.raw;
  const raw = (label: string, value: string, note: string) => ({
    label,
    value,
    kind: "chain" as const,
    pclass: "state" as const,
    note,
  });
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `The most USDS stUSDS lets out now, across all its holders. Its total assets less what ${c.ilk}'s vaults owe and the debt in auctions, never below zero. The savings accumulator and the collateral type's fee accumulator are each carried forward at their rates to the block's time, as the contract does. For one holder, the most is the lesser of this figure and the holder's assets. ${WHERE}`,
    contract: { name: "StUsds", address: c.address },
    via: `${c.via} · StUsds.totalSupply(), chi(), rho(), str() and clip(), Clipper.Due(), Vat.ilks(ilk), Jug.ilks(ilk) and Multicall3.getCurrentBlockTimestamp() @ head · derived · maxWithdraw(holder) = min(this, the holder's assets)`,
    formula:
      "max(0, totalSupply × chi′ − (Art × rate′ + Due)) ÷ RAY, chi′ = str^(t − rho) × chi, rate′ = duty^(t − Jug rho) × rate",
    inputs: [
      {
        label: "totalSupply × chi′",
        value: c.depositsUsds,
        kind: "chain-derived",
        pclass: "state",
        note: "stUSDS's total assets, USDS",
      },
      {
        label: "Art × rate′",
        value: c.debtUsds,
        kind: "chain-derived",
        pclass: "state",
        note: `${c.ilk}'s debt, USDS`,
      },
      { label: "Due", value: c.dueUsds, kind: "chain", pclass: "state", note: "Clipper.Due(): debt in auctions, USDS" },
      raw("t", String(r.timestamp), "the block's timestamp, Multicall3.getCurrentBlockTimestamp()"),
      raw("totalSupply", r.totalSupply, "StUsds.totalSupply(), wad"),
      raw("chi", r.chi, "StUsds.chi(), ray, as stored"),
      raw("rho", String(r.rho), "StUsds.rho(), the time of its last drip"),
      raw("str", r.str, "StUsds.str(), ray per second"),
      raw("Art", r.Art, "Vat.ilks(ilk).Art, wad"),
      raw("rate", r.rate, "Vat.ilks(ilk).rate, ray, as stored"),
      raw("duty", r.duty, "Jug.ilks(ilk).duty, ray per second"),
      raw("Jug rho", String(r.jugRho), "Jug.ilks(ilk).rho, the time of its last drip"),
      raw("Due (raw)", r.due, "Clipper.Due(), rad"),
    ],
    verify: { kind: "link", href: STUSDS_SOURCE, text: "StUsds.maxWithdraw in sky-ecosystem/stusds on GitHub" },
  };
}

/** StUsds.str compounded to a year. */
export function stusdsRateProv(c: { address: string; via: string; str: string }): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    summary: `stUSDS's savings rate. Deposits earn the contract's per-second rate compounded over a year's seconds. It is the current rate: its wards can change it at any block. ${WHERE}`,
    contract: { name: "StUsds", address: c.address },
    via: `${c.via} · StUsds.str() @ head · compounded`,
    formula: "(str ÷ RAY) ^ 31,536,000 − 1",
    inputs: [{ label: "str", value: c.str, kind: "chain", pclass: "state", note: "StUsds.str(), ray" }],
    verify: { kind: "recompute", text: `To check: ask any node for StUsds.str() at ${c.address}.` },
  };
}
