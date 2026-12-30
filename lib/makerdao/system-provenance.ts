// MakerDAO SYSTEM-lane provenance vocabulary — the /makerdao/system view.
// ----------------------------------------------------------------------------
// The vault lane lives in event-provenance.ts and traces a single urn through
// captured Vat LogNotes. This lane traces the OTHER direction: the Vat's own
// balance sheet, read live at head, decomposed by ilk. Different route,
// different reads, so it gets its own file and its own `via` prefix — a receipt
// on this page must say which request delivered the figure, and every builder
// here names SYSTEM_VIA.
//
// The kinds follow the house rule. A value the Vat stores is `chain`. A value we
// multiply or divide out of Vat slots is `chain-derived`, carrying its formula
// and inputs — including `art × rate`, which is Maker's own §2 multiply but is
// still arithmetic we do here. The ilk GROUPING is `chain-derived` too, and
// deliberately so: the registry class and the ilk name are both chain values,
// but reading "PSM-USDC-A is not a vault type" out of them is our inference, and
// a receipt should say that out loud rather than pass it off as a slot.

import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { MAKER_ADDRESSES } from "./asset-catalog";
import { STUSDS_ADDRESS } from "./ceiling-state";
import { MAKER_SYSTEM_NOTES, MAKER_TYPE_NOTES } from "./receipt-notes";
import { sumRows } from "@/lib/shared/sum-receipt";

const VAT = { name: "Vat", address: MAKER_ADDRESSES.VAT };
const SPOTTER = { name: "Spotter", address: MAKER_ADDRESSES.SPOTTER };
const JUG = { name: "Jug", address: MAKER_ADDRESSES.JUG };
const DOG = { name: "Dog", address: MAKER_ADDRESSES.DOG };
const REGISTRY = { name: "IlkRegistry", address: MAKER_ADDRESSES.ILK_REGISTRY };
const AUTO_LINE = { name: "DssAutoLine", address: MAKER_ADDRESSES.DSS_AUTO_LINE };

/** The route every figure on this page arrives through. */
const SYSTEM_VIA = "GET /api/chain/makerdao/system";

/** Every value here is a head-block eth_call: re-running it IS the check. No
 *  deep link — explorers read head only, which is exactly what this reads. */
const STATE_VERIFY: ProvVerify = { kind: "recompute", text: "Re-run the eth_call against any node" };

/** The rows of a sum over collateral types, all read at one block. */
const typeRows = (count: number) => sumRows({ events: count, of: "collateral types", within: "one block" });

/** An amount in DAI that a receipt lists. */
const daiRow = (label: string, value: string, note?: string): ProvInput => ({
  label,
  value: `${value} DAI`,
  kind: "chain-derived",
  pclass: "state",
  ...(note ? { note } : {}),
});
/** What every collateral type owes, the amount a share is of. */
const ALL_DEBT = "every collateral type's debt";
const allDebtRow = (dai: string) => daiRow(ALL_DEBT, dai, "Σ Art × rate over every collateral type");

/** A stored value that goes into the figure and is not in this page's answer. */
const unsent = (label: string, note: string): ProvInput => ({
  label,
  value: "—",
  kind: "chain",
  pclass: "state",
  note,
});

const RAY_ROW: ProvInput = {
  label: "RAY",
  value: "10^27",
  kind: "derived",
  note: "the scale MakerDAO stores rates in",
};

// ── The Vat's balance sheet ──────────────────────────────────────────────────

/** Vat.debt — every DAI in existence. */
export const systemDebtProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.dai,
  pclass: "state",
  summary:
    "Every DAI in existence, as the Vat itself counts it — one slot, updated on every draw, repayment and fee accrual. This is not a token balance: DAI's ERC-20 supply is only the portion that has been withdrawn through a Join. The Vat's `debt` is the internal ledger's total, and it is the number the rest of this page decomposes.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.debt() @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

/** Vat.Line — the global ceiling. */
export const globalLineProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.ceiling,
  pclass: "state",
  summary: "The most DAI the whole system may owe, the Vat's global ceiling. Only a governance spell changes it.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.Line() @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

export const globalFillProv = (debtDai: string, lineDai: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.ceilingUsed,
  pclass: "state",
  summary:
    "How much of the global ceiling is drawn. Only a governance spell moves that ceiling, so the share says how near the system is to it. The collateral-type table opposite shows no such share, because an autoline keeps a collateral type's ceiling a set amount above its debt.",
  contract: VAT,
  via: `${SYSTEM_VIA} · derived ratio`,
  formula: "Vat.debt ÷ Vat.Line",
  inputs: [
    { label: "Vat.debt", value: debtDai, kind: "chain", pclass: "state", note: "every DAI in existence" },
    { label: "Vat.Line", value: lineDai, kind: "chain", pclass: "state", note: "the global ceiling" },
  ],
  verify: STATE_VERIFY,
});

/** Vat.vice — unbacked DAI. */
export const viceProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.unbacked,
  pclass: "state",
  summary:
    "DAI that exists with no collateral behind it — the Vat's `vice` slot. It is created by `suck`, which mints DAI and charges an equal `sin` to the Vow in the same call, so it is never unaccounted: it is a debt the protocol owes itself. Liquidation shortfalls and the savings rate's accrual both land here, and the Vow's surplus buffer heals it. It is part of `debt`, which is why the reconcile above has to add it back.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.vice() @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

export const vowSurplusProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.surplus,
  pclass: "state",
  summary:
    "The surplus buffer — DAI the Vow holds, accrued from stability fees and liquidation penalties. It is what heals `sin` before the protocol ever has to auction MKR for it.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.dai(Vow) @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

export const vowSinProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.owedToItself,
  pclass: "state",
  summary:
    "The `sin` charged to the Vow — the matching entry for every DAI of `vice`. The Vow is the system's only sin holder, so this equals `vice`: reading both is the check.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.sin(Vow) @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

/** Vat.live — the Emergency Shutdown flag. */
export const vatLiveProv = (): Provenance => ({
  kind: "chain",
  words: MAKER_SYSTEM_NOTES.live,
  pclass: "state",
  summary:
    "Whether the Vat still accepts changes. Emergency Shutdown sets this to 0 and freezes the system — collateral prices are fixed and vault owners redeem against them. A live Vat means normal operation; it is the one flag under which every other figure on this page is meaningful.",
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.live() @ head`,
  verify: STATE_VERIFY,
});

// ── The reconcile — the page's spine ─────────────────────────────────────────

/**
 * The Vat's own identity, asserted live. This is the one builder whose summary
 * has to be exactly true whether the check passes or fails, so it takes the
 * verdict rather than assuming it.
 */
export const reconcileProv = (
  reconciles: boolean,
  ilkCount: number,
  dai: { debts: string; unbacked: string; all: string },
): Provenance => ({
  kind: "chain-derived",
  words: reconciles ? MAKER_SYSTEM_NOTES.addsUp : MAKER_SYSTEM_NOTES.doesNotAddUp,
  pclass: "state",
  summary: reconciles
    ? `The Vat's own identity, checked at this block. Sum every ilk's debt, add the DAI that has no collateral behind it, and you have every DAI in existence — exactly, to the last rad (10^-45 DAI). Nothing is rounded to make it close. That the ${ilkCount} rows below account for all of it is what makes the decomposition trustworthy.`
    : `The Vat's own identity does NOT close at this block. Summing every ilk's debt and adding the uncollateralized DAI leaves a gap against Vat.debt. That means this read is not accounting for every DAI in existence — most likely an ilk carrying debt that IlkRegistry.list() no longer returns. The decomposition below is incomplete by the residual shown, and should be read as such.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · exact BigInt check in rad, before any rounding`,
  // Every identifier here must be carried by a traced input below — the
  // receipt's own self-audit checks it, and an `ilk.Art` qualifier names an
  // operand ("ilk") that no input carries.
  formula: "Vat.debt − (Σ Art × rate + Vat.vice)",
  inputs: [
    {
      label: "Σ Art × rate",
      value: `${dai.debts} DAI`,
      kind: "chain-derived",
      pclass: "state",
      note: `the debt of ${ilkCount} collateral types, summed in rad`,
    },
    {
      label: "Vat.vice",
      value: `${dai.unbacked} DAI`,
      kind: "chain",
      pclass: "state",
      note: "matched by sin at the Vow",
    },
    { label: "Vat.debt", value: `${dai.all} DAI`, kind: "chain", pclass: "state", note: "the Vat's total" },
  ],
  verify: STATE_VERIFY,
});

/** Σ (Art × rate) — the sum the table's rows add up to. */
export const ilkDebtTotalProv = (ilkCount: number): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.allDebt,
  pclass: "state",
  summary: `Every collateral type's DAI debt, summed across all ${ilkCount} of them. Each term is that collateral type's debt as the Vat holds it, and the sum is taken at the Vat's full precision, so the reconcile against the Vat's total debt is exact.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · Σ over the roster · rad ÷10^45`,
  formula: "Σ (Art × rate)",
  inputs: typeRows(ilkCount),
  verify: STATE_VERIFY,
});

// ── The roster ───────────────────────────────────────────────────────────────

/**
 * How the roster was enumerated. Worth its own receipt because the honest answer
 * is "the protocol's list, plus the ilks it forgot" — and a reader has no way to
 * know that from the numbers.
 */
export const rosterProv = (listedCount: number, unlistedCount: number): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.types,
  pclass: "state",
  summary: `The ilks this page reads. The Vat keeps no iterable list — \`ilks\` is a bare mapping you can only reach with a key you already have — so the IlkRegistry is the protocol's only enumerator, and it returns ${listedCount}. It is a curated list, not the Vat's truth: governance drops an ilk from it on wind-down while the Vat keeps the slot forever. ${unlistedCount} such ilk${unlistedCount === 1 ? "" : "s"} still hold${unlistedCount === 1 ? "s" : ""} a wei of debt each, so ${unlistedCount === 1 ? "it is" : "they are"} read by name alongside the registry's list. The reconcile above is what proves the roster complete.`,
  contract: REGISTRY,
  via: `${SYSTEM_VIA} · IlkRegistry.list() @ head + named delisted ilks`,
  verify: STATE_VERIFY,
});

/** An ilk's debt — the Vat's §2 multiply. */
export const ilkDebtProv = (
  ilk: string,
  artHuman: string,
  rateRay: string,
  debtSymbol = "DAI",
  via = SYSTEM_VIA,
): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.debt,
  pclass: "state",
  summary: `The ${debtSymbol} ${ilk} owes. The Vat stores the collateral type's normalized debt and its fee accumulator separately; the debt is their product, as the Vat computes it. Both are live reads.`,
  contract: VAT,
  via: `${via} · Vat.ilks(ilk) @ head · Art × rate · rad ÷10^45`,
  formula: "Art × rate",
  inputs: [
    { label: "Art", value: artHuman, kind: "chain", pclass: "state", note: "normalized debt, wad" },
    { label: "rate", value: rateRay, kind: "chain", pclass: "state", note: "fee accumulator, ray" },
  ],
  verify: STATE_VERIFY,
});

export const ilkShareProv = (ilk: string, debtDai: string, allDai: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.debtShare,
  pclass: "state",
  summary: `${ilk}'s share of all the DAI minted against collateral — its own \`Art × rate\` over the sum across every ilk.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · derived ratio`,
  formula: `debt ÷ ${ALL_DEBT}`,
  inputs: [daiRow("debt", debtDai, `${ilk}'s Art × rate`), allDebtRow(allDai)],
  verify: STATE_VERIFY,
});

/**
 * The ilk's group. Chain-derived rather than chain: both operands are chain
 * values but the reading is ours, and the receipt says so.
 */
export const ilkGroupProv = (ilk: string, cls: number | null): Provenance => ({
  kind: "chain-derived",
  words: cls == null ? MAKER_TYPE_NOTES.kindDelisted : MAKER_TYPE_NOTES.kind,
  pclass: "state",
  summary:
    cls == null
      ? `What ${ilk} is. The IlkRegistry doesn't list it, which is the tell: an ilk is dropped from the registry when it is wound down, and the Vat keeps its slot forever. So it is grouped as delisted.`
      : `What ${ilk} is — read from the registry's own class (${cls}) and the ilk's own name. The class alone won't answer it: the legacy PSMs are class 1 (\`CLASS_GEM\`) exactly like ETH-A, because a PSM really is a GemJoin — just one no user borrows through. Where the name and the class disagree about that, the name wins, because putting module inventory in the "user borrowing" bucket would misstate the split this page is about. Both inputs are chain values; the grouping is a reading of them.`,
  contract: REGISTRY,
  via: `${SYSTEM_VIA} · IlkRegistry.info(ilk).class @ head + ilk name`,
  verify: STATE_VERIFY,
});

/** The group's Σ debt. */
export const groupTotalProv = (label: string, ilkCount: number): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.groupDebt,
  pclass: "state",
  summary: `The DAI minted by ${label}. It is the debt of the ${ilkCount} collateral type${ilkCount === 1 ? "" : "s"} in this group, summed.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · Σ Art × rate over the group`,
  formula: "Σ (Art × rate)",
  inputs: typeRows(ilkCount),
  verify: STATE_VERIFY,
});

/** The group's share of all the DAI minted against collateral. */
export const groupShareProv = (label: string, groupDai: string, allDai: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.groupShare,
  pclass: "state",
  summary: `How much of the DAI minted against collateral comes from ${label} — the group's summed debt over the sum across every ilk.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · derived ratio`,
  formula: `the group's debt ÷ ${ALL_DEBT}`,
  inputs: [daiRow("the group's debt", groupDai, `Σ Art × rate over ${label}`), allDebtRow(allDai)],
  verify: STATE_VERIFY,
});

/**
 * The headline: what fraction of Maker the vault explorer actually covers.
 */
export const userVaultShareProv = (vaultIlkCount: number, vaultDai: string, allDai: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_SYSTEM_NOTES.vaultShare,
  pclass: "state",
  summary: `How much of Maker's debt is a user's vault. The ${vaultIlkCount} collateral types a wallet can open a vault in, summed, over every collateral type's debt. The rest is minted by modules — the PSM swapping DAI for stablecoins it holds, the Allocators funding protocol-owned strategies — which are Maker positions but nobody's position. That is why this explorer's roster is thousands of vaults against a system of billions.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · Σ Art × rate over the vault-type ilks ÷ Σ over all`,
  formula: `the vault types' debt ÷ ${ALL_DEBT}`,
  inputs: [daiRow("the vault types' debt", vaultDai, `Σ Art × rate over ${vaultIlkCount} types`), allDebtRow(allDai)],
  verify: STATE_VERIFY,
});

// ── Per-ilk parameters ───────────────────────────────────────────────────────

/**
 * The ceiling. Takes the state because "what limits this ilk" has a genuinely
 * different answer per state — and the autoline case is the one where the naive
 * reading (debt ÷ line) is worst.
 */
/** stUSDS's source, where `_setLine` sets LSEV2-SKY-A's ceiling. */
const STUSDS_SOURCE = "https://github.com/sky-ecosystem/stusds/blob/master/src/StUsds.sol";

export const ceilingProv = (
  ilk: string,
  state: "auto" | "fixed" | "stusds" | "closed" | "dormant",
  via = SYSTEM_VIA,
): Provenance => {
  if (state === "stusds")
    return {
      kind: "chain",
      words: MAKER_TYPE_NOTES.ceilingStusds,
      pclass: "state",
      summary: `${ilk}'s ceiling is set by stUSDS. stUSDS is a ward of the Vat and names ${ilk} as the collateral type it sets; on every deposit, withdrawal and drip it sets the ceiling to its deposits less the debt in auctions, capped by a ceiling governance sets.`,
      contract: VAT,
      via: `${via} · Vat.wards(stUSDS), StUsds.ilk() and Vat.ilks(ilk).line @ head · line = totalSupply × chi − clip.Due(), capped`,
      inputs: [
        {
          label: `Vat.wards(${STUSDS_ADDRESS.slice(0, 6)}…${STUSDS_ADDRESS.slice(-4)})`,
          value: "1",
          kind: "chain",
          pclass: "state",
          note: "stUSDS may set the line",
          contract: VAT,
        },
        {
          label: "StUsds.ilk()",
          value: ilk,
          kind: "chain",
          pclass: "state",
          note: "the ilk stUSDS sets",
          contract: { name: "StUsds", address: STUSDS_ADDRESS },
        },
      ],
      verify: { kind: "link", href: STUSDS_SOURCE, text: "StUsds._setLine in sky-ecosystem/stusds on GitHub" },
    };
  const summary = {
    auto: `What still can be drawn against ${ilk}. The DssAutoLine sets this ceiling, raising it to a fixed amount above current debt, no more than once per waiting period, up to a hard maximum. So the ceiling chases debt, and debt over the ceiling would only restate the gap: the figure shown is the maximum, the most the ceiling can reach.`,
    fixed: `What still can be drawn against ${ilk}: its ceiling, a constant only a governance spell moves. Debt against it is a genuine measure here, unlike the autoline-managed collateral types.`,
    closed: `${ilk} is closed. Its ceiling is 0 while debt is still outstanding, which is governance winding the collateral type down: nothing new can be drawn, and the vaults that exist carry on and keep accruing the fee. This is not "fully utilised" — there is no ceiling left to be under.`,
    dormant: `${ilk} is dormant — no ceiling and no debt. The Vat keeps the slot; the ilk does nothing.`,
  }[state];
  const words = {
    auto: MAKER_TYPE_NOTES.ceilingAuto,
    fixed: MAKER_TYPE_NOTES.ceilingFixed,
    closed: MAKER_TYPE_NOTES.ceilingClosed,
    dormant: MAKER_TYPE_NOTES.ceilingDormant,
  }[state];
  return {
    kind: "chain",
    words,
    pclass: "state",
    summary,
    contract: state === "auto" ? AUTO_LINE : VAT,
    via:
      state === "auto"
        ? `${via} · DssAutoLine.ilks(ilk) @ head · line (maxLine), gap, ttl · rad ÷10^45`
        : `${via} · Vat.ilks(ilk).line @ head · rad ÷10^45`,
    verify: STATE_VERIFY,
  };
};

export const availableProv = (ilk: string, lineDai: string, debtDai: string, globalRoomDai: string): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.drawable,
  pclass: "state",
  summary: `What can be drawn against ${ilk} now. Its ceiling less its debt, held to what the whole Vat can still take, and never below zero.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.Line() and Vat.debt() @ head · derived`,
  // Names only what the inputs carry (the receipt self-audits this): the debt
  // leg's own Art × rate derivation is stated on that input, not here.
  formula: "max(0, min(line − debt, Line − Vat.debt))",
  inputs: [
    { label: "line", value: lineDai, kind: "chain", pclass: "state", note: "Vat.ilks(ilk).line, the ceiling now" },
    { label: "debt", value: debtDai, kind: "chain-derived", pclass: "state", note: "Art × rate" },
    {
      label: "Line − Vat.debt",
      value: globalRoomDai,
      kind: "chain-derived",
      pclass: "state",
      note: "the Vat's room",
    },
  ],
  verify: STATE_VERIFY,
});

export const systemMatProv = (ilk: string): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.minimumRatio,
  pclass: "state",
  summary: `The minimum collateralization ${ilk} vaults must keep — the Spotter's \`mat\` for the ilk. Below it, the vault can be liquidated.`,
  contract: SPOTTER,
  via: `${SYSTEM_VIA} · Spotter.ilks(ilk).mat @ head · ray ÷10^27`,
  verify: STATE_VERIFY,
});

export const systemFeeProv = (ilk: string, via = SYSTEM_VIA): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.stabilityFee,
  pclass: "state",
  summary: `The stability fee ${ilk} debt accrues: Maker's per-second rate, the base rate plus the collateral type's, compounded over a year's seconds. Governance sets both; nothing about it responds to how much is drawn, so it is not a curve and there is no utilisation behind it. It is the current rate: a spell can change it at any block.`,
  contract: JUG,
  via: `${via} · Jug.base() + Jug.ilks(ilk).duty @ head · compounded`,
  // A rule: the page has the rate and neither of its parts.
  rule: "((base + duty) ÷ RAY) ^ 31,536,000 − 1",
  inputs: [
    unsent("base", "Jug.base(); the yearly rate is worked from it"),
    unsent("duty", "Jug.ilks(ilk).duty; the yearly rate is worked from it"),
    RAY_ROW,
  ],
  verify: STATE_VERIFY,
});

export const systemDustProv = (ilk: string): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.minimumDebt,
  pclass: "state",
  summary: `The least debt a ${ilk} vault may carry — the Vat's \`dust\` floor. A vault must be above it or hold nothing at all, which is what stops positions too small to be worth liquidating from existing.`,
  contract: VAT,
  via: `${SYSTEM_VIA} · Vat.ilks(ilk).dust @ head · rad ÷10^45`,
  verify: STATE_VERIFY,
});

export const systemChopProv = (ilk: string): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.penalty,
  pclass: "state",
  summary: `The liquidation penalty on ${ilk} — the Dog's \`chop\`, applied to the debt when a vault is barked. It is carried into the auction as a cushion; the surplus settles at the Vow.`,
  contract: DOG,
  via: `${SYSTEM_VIA} · Dog.ilks(ilk).chop @ head · wad ÷10^18`,
  verify: STATE_VERIFY,
});

export const systemPriceCapProv = (ilk: string, collSym: string): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.priceCap,
  pclass: "state",
  summary: `${ilk}'s price feed is a capped wrapper, not a plain OSM: Spotter.ilks(ilk).pip answers the lower of a cap governance sets (cap()) and the ${collSym} OSM behind it (osm().peek()). While the cap sits under the oracle, every ${ilk} vault is valued at the cap — the price above, the vault list's ratios and its liquidation prices.`,
  contract: SPOTTER,
  via: `${SYSTEM_VIA} · pip.cap() · pip.osm().peek() @ head`,
  verify: STATE_VERIFY,
});

export const systemAuctionStopProv = (ilk: string, stopped: number): Provenance => ({
  kind: "chain",
  words: MAKER_TYPE_NOTES.auctionsOff,
  pclass: "state",
  summary: `${ilk}'s auction contract (Dog.ilks(ilk).clip) has its breaker set to ${stopped}: 1 refuses new auctions, 2 also refuses restarts, 3 also refuses purchases. While it stands, a ${ilk} vault under the minimum ratio is not sold.`,
  contract: DOG,
  via: `${SYSTEM_VIA} · Clipper.stopped() @ head`,
  verify: STATE_VERIFY,
});

/** `mat`: the minimum ratio as the row states it. */
export const systemOsmPriceProv = (ilk: string, collSym: string, mat: string | null): Provenance => ({
  kind: "chain-derived",
  words: MAKER_TYPE_NOTES.price,
  pclass: "oracle",
  summary: `The ${collSym} price Maker itself acts on for ${ilk} — the OSM (Oracle Security Module) price, recovered by inverting Spotter.poke: price = spot × par × mat ÷ RAY³. The OSM passes each price on an hour after it is set, so the price in use is one to two hours behind the market, and this is the protocol's operative price, not the spot market's.`,
  contract: SPOTTER,
  via: `${SYSTEM_VIA} · Vat.ilks(ilk).spot × Spotter.par × Spotter.ilks(ilk).mat ÷ RAY³ @ head`,
  // A rule: the page has the price and not every part of it.
  rule: "spot × par × mat ÷ RAY³",
  inputs: [
    unsent("spot", "Vat.ilks(ilk).spot, not in this page's read"),
    unsent("par", "Spotter.par(), not in this page's read"),
    mat != null
      ? {
          label: "mat",
          value: mat,
          kind: "chain",
          pclass: "state",
          note: "Spotter.ilks(ilk).mat ÷ RAY, as a percentage",
        }
      : unsent("mat", "Spotter.ilks(ilk).mat, the minimum ratio; not read"),
    RAY_ROW,
  ],
  verify: STATE_VERIFY,
});
