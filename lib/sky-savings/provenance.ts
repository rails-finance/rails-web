// Receipts for every Sky Savings figure. Each names what the figure is read
// from: a sUSDS log (Deposit, Withdraw, Transfer, Referral, Drip, File), the
// sealed ledger rails-server replays from them, or the LitePSM fee that prices
// USDS in USDC. The rules are rails-ops reference/sky-savings-pipeline.md.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { SkySavingsContext, SkySavingsEventType } from "@/lib/shared/types/event-shape";
import { explorerUrl } from "@/lib/shared/chains";
import { RAY, jugRpow } from "@/lib/makerdao/drip";
import { LITE_PSM, SKY_CHAIN_ID, SUSDS, USDS_PSM_WRAPPER } from "@/lib/sky-savings/constants";
import { SKY_EVENT_NOTES as E, SKY_POSITION_NOTES as P } from "@/lib/sky-savings/receipt-notes";
import type { SkyAsOf, SkyDrip, SkyRateChange, SkyRates } from "@/lib/sky-savings/types";

const SUSDS_CONTRACT = { name: "sUSDS (Savings USDS)", address: SUSDS.address };
const LEDGER = "Rails index · sky-savings ledger, sealed at the page's block";
const n = (v: number) => v.toLocaleString("en-US");

const holdingsLink = (holder: string) => ({
  kind: "etherscan" as const,
  href: `${explorerUrl(SKY_CHAIN_ID, "token", SUSDS.address)}?a=${holder}`,
  text: "This address's sUSDS balance on Etherscan",
});

const scaling18 = (raw: string, from: "log" | "call" = "call") => ({
  raw,
  from,
  places: 18,
  why: "sUSDS and USDS both carry 18 decimals",
});

// ── the position, at the sealed block ───────────────────────────────────────

/** The block the ledger was last compared with the contract at. */
export const checkedBlockProv = (block: number): Provenance => ({
  kind: "chain-derived",
  words: P.checked,
  pclass: "state",
  summary: `Block checked — at block ${n(block)} Rails compared every holder's sUSDS, replayed from the contract's events, with the contract's balanceOf, and their sum with its totalSupply.`,
  contract: SUSDS_CONTRACT,
  via: "sUSDS.balanceOf(holder) and sUSDS.totalSupply()",
  source: { block },
});

export const sharesHeldProv = (holder: string, block: number, raw: string): Provenance => ({
  kind: "chain-derived",
  words: P.held,
  pclass: "indexed",
  summary: `sUSDS held — the address's share balance at block ${n(block)}: every Deposit, Withdraw and Transfer that names it, replayed in order. The latest check compared it with balanceOf for every holder.`,
  contract: SUSDS_CONTRACT,
  via: `${LEDGER} · Σ shares in − shares out`,
  source: { block },
  scaling: scaling18(raw),
  verify: holdingsLink(holder),
});

export const valueProv = (block: number, raw: string, shares: string, chi: string | null): Provenance => ({
  kind: "chain-derived",
  words: P.worth,
  pclass: "indexed",
  summary: `Worth in USDS — the sUSDS held times the share price at block ${n(block)}, rounded down as the contract's convertToAssets rounds.`,
  contract: SUSDS_CONTRACT,
  formula: "shares × chi ÷ 10^27",
  inputs: chi
    ? [
        { label: "shares held (sUSDS, 18 decimals)", value: shares, kind: "chain-derived" },
        { label: "chi (USDS per sUSDS, 27 decimals)", value: chi, kind: "chain-derived" },
      ]
    : undefined,
  source: { block },
  scaling: scaling18(raw),
});

export const earnedProv = (
  block: number,
  raw: string,
  worthRaw: string,
  inRaw: string,
  outRaw: string,
): Provenance => ({
  kind: "chain-derived",
  words: P.earned,
  pclass: "indexed",
  summary: `Interest earned — what the position is worth at block ${n(block)}, plus every USDS amount that left it, less every USDS amount that came in. Shares received by transfer count at their value on arrival.`,
  contract: SUSDS_CONTRACT,
  formula: "worth + USDS out − USDS in",
  inputs: [
    { label: "worth (USDS, 18 decimals)", value: worthRaw, kind: "chain-derived" },
    { label: "USDS in (deposits, and transfers in at the share price then)", value: inRaw, kind: "chain-derived" },
    {
      label: "USDS out (withdrawals, and transfers out at the share price then)",
      value: outRaw,
      kind: "chain-derived",
    },
  ],
  source: { block },
  scaling: scaling18(raw),
});

const utc = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 19).replace("T", " ") + " UTC";

/** Where a drip operand was read: rails-server's at-block store or the page's chain read. */
const dripRead = (fn: "chi" | "rho", block: number, drip: SkyDrip): string =>
  drip.readBy === "rails-server"
    ? `sUSDS.${fn}() @ block ${n(block)}, read once by rails-server and kept in its at-block store (GET /api/at-block/sky-savings/drip)`
    : `sUSDS.${fn}() @ block ${n(block)}, read from the chain by this page`;

/** Everything the vault holds, in USDS: the latest check's totalSupply times
 *  the page's chi. Each operand keeps its own block, since the check can lag
 *  the page's block. Null without a chi. */
export const vaultTotalProv = (
  gate: { block: number; totalSupply: string },
  asOf: { block: number; chi: string | null },
): Provenance | null => {
  if (asOf.chi == null) return null;
  const apart = gate.block !== asOf.block;
  return {
    kind: "chain-derived",
    words: apart ? P.vaultTotalApart : P.vaultTotal,
    pclass: "state",
    summary: `The vault's total in USDS. It counts every sUSDS share at the latest check, block ${n(gate.block)}, times the share price at block ${n(asOf.block)}.${apart ? " The two blocks differ, so shares minted or burned between them are not in it." : ""}`,
    contract: SUSDS_CONTRACT,
    formula: "totalSupply × chi ÷ 10^27",
    inputs: [
      {
        label: "totalSupply (sUSDS, 18 decimals)",
        value: gate.totalSupply,
        note: `sUSDS.totalSupply() @ block ${n(gate.block)}, the latest check`,
        kind: "chain",
        pclass: "state",
      },
      {
        label: "chi (USDS per sUSDS, 27 decimals)",
        value: asOf.chi,
        note: `@ block ${n(asOf.block)}`,
        kind: "chain-derived",
      },
    ],
    source: { block: asOf.block },
  };
};

/** The holder's part of the vault: its shares over the vault's. */
export const vaultShareProv = (
  gate: { block: number; totalSupply: string },
  asOf: { block: number },
  shares: string,
): Provenance => ({
  kind: "chain-derived",
  words: gate.block !== asOf.block ? P.vaultShareApart : P.vaultShare,
  pclass: "state",
  summary: `Share of the vault. This address's sUSDS at block ${n(asOf.block)} over every sUSDS share at the latest check, block ${n(gate.block)}.`,
  contract: SUSDS_CONTRACT,
  formula: "balance ÷ totalSupply",
  inputs: [
    {
      label: "balance (sUSDS, 18 decimals)",
      value: shares,
      note: `sUSDS.balanceOf() @ block ${n(asOf.block)}`,
      kind: "chain",
      pclass: "state",
    },
    {
      label: "totalSupply (sUSDS, 18 decimals)",
      value: gate.totalSupply,
      note: `sUSDS.totalSupply() @ block ${n(gate.block)}, the latest check`,
      kind: "chain",
      pclass: "state",
    },
  ],
  source: { block: gate.block },
});

/** The share price at the sealed block. With the drip state read there, the
 *  receipt carries every operand of the contract's convertToAssets. */
export const chiProv = (asOf: SkyAsOf): Provenance => {
  const { block, drip, timestamp } = asOf;
  const traced = drip != null && timestamp != null;
  return {
    kind: "chain-derived",
    words: P.sharePrice,
    pclass: "indexed",
    summary: `Share price — the USDS one sUSDS redeems for at block ${n(block)}: the last Drip's chi grown at the Savings Rate to that block, with the contract's rounding.`,
    contract: SUSDS_CONTRACT,
    formula: traced ? "rpow(ssr, t − rho) × chi ÷ 10^27" : undefined,
    inputs: traced
      ? [
          {
            label: "chi at the last Drip (27 decimals)",
            value: drip.chi,
            note: dripRead("chi", block, drip),
            kind: "chain",
          },
          { label: "ssr (per second, 27 decimals)", value: asOf.ssr, kind: "chain" },
          {
            label: "rho, the time of the last Drip",
            value: String(drip.rho),
            note: `${utc(drip.rho)} · ${dripRead("rho", block, drip)}`,
            kind: "chain",
          },
          { label: "t, this block's time", value: String(timestamp), note: utc(timestamp), kind: "chain" },
          {
            label: "rpow",
            value: jugRpow(BigInt(asOf.ssr), BigInt(timestamp - drip.rho), RAY).toString(),
            step: true,
            note: `ssr to the power t − rho (${n(timestamp - drip.rho)} seconds), at 27 decimals, rounded half up`,
            kind: "chain-derived",
          },
        ]
      : undefined,
    source: { block },
  };
};

/** The operands of a completed day's share price, for its receipt. `ssr` is the
 *  last change at or before the day's last Drip: a File('ssr') lands only in a
 *  block that also dripped, and it starts at 10^27. Where rails-server's answer
 *  leaves out the Drip's chi and time, the page holds them only if one of the
 *  position's events (`event`) is in that block. */
export function chiDayInputs(
  c: SkyRates["chiDaily"][number],
  changes: readonly Pick<SkyRateChange, "blockNumber" | "ssr" | "previousAnnualRate">[],
  event?: { chi: string; timestamp: number },
): ProvInput[] {
  const set = changes
    .filter((r) => r.blockNumber <= c.lastDripBlock)
    .reduce<(typeof changes)[number] | null>((a, r) => (a && a.blockNumber > r.blockNumber ? a : r), null);
  // A list from the start opens with the change from the starting value, a rate of zero.
  const first = changes.reduce<(typeof changes)[number] | null>(
    (a, r) => (a && a.blockNumber <= r.blockNumber ? a : r),
    null,
  );
  const unset = !set && first != null && Number(first.previousAnnualRate) === 0;
  const ssr = set?.ssr ?? (unset ? RAY.toString() : null);
  const served = c.chi != null && c.rho != null ? { chi: c.chi, timestamp: c.rho } : undefined;
  const at = served ?? event;
  const end = (c.day + 1) * 86_400;
  const drip = `block ${n(c.lastDripBlock)}`;
  const grown = ssr && at ? jugRpow(BigInt(ssr), BigInt(end - at.timestamp), RAY) : null;
  const apart = grown != null && at && (grown * BigInt(at.chi)) / RAY !== BigInt(c.chiAtDayEnd);
  const lacks = [...(at ? [] : ["chi", "rho"]), ...(ssr ? [] : ["ssr"])];
  return [
    {
      label: "chi at the day's last Drip (27 decimals)",
      value: at?.chi ?? "—",
      note: at
        ? `${served ? "the Drip log" : "this position's event"} at ${drip}`
        : `the Drip log at ${drip} states it; rails-server's rates answer leaves it out`,
      kind: "chain",
    },
    {
      label: "ssr (per second, 27 decimals)",
      value: ssr ?? "—",
      note: set
        ? `set at block ${n(set.blockNumber)}, in force at ${drip}`
        : unset
          ? "the starting value, before the first Savings Rate change"
          : `the page holds no Savings Rate change at or before ${drip}`,
      kind: "chain",
    },
    { label: "day end", value: String(end), note: utc(end), kind: "chain-derived", definition: true },
    {
      label: "rho, the time of that Drip",
      value: at ? String(at.timestamp) : "—",
      note: at
        ? `${utc(at.timestamp)}, the time of ${drip}`
        : `the time of ${drip}; rails-server's rates answer leaves it out`,
      kind: "chain",
    },
    {
      label: "rpow",
      value: grown?.toString() ?? "—",
      step: true,
      note:
        grown != null && at
          ? `ssr to the power day end − rho (${n(end - at.timestamp)} seconds), at 27 decimals, rounded half up`
          : `ssr to the power day end − rho: it needs ${lacks.filter((x) => x !== "chi").join(" and ")}`,
      kind: "chain-derived",
    },
    {
      label: "the result, 27 decimals",
      value: c.chiAtDayEnd,
      note: `worked by rails-server from the Drip at ${drip}${
        lacks.length
          ? `; it cannot be reworked here without ${lacks.length > 1 ? `${lacks.slice(0, -1).join(", ")} and ${lacks.at(-1)}` : lacks[0]}`
          : apart
            ? "; the rows above give a different figure"
            : ""
      }`,
      kind: "chain-derived",
    },
  ];
}

export const rateProv = (block: number, ssr: string, annual: string): Provenance => ({
  kind: "chain",
  words: P.rate,
  pclass: "emitted",
  summary: `Savings Rate — the ssr the last File('ssr') log set, in force at block ${n(block)}, as a yearly figure (${annual}).`,
  contract: SUSDS_CONTRACT,
  formula: "ssr ^ 31,536,000 − 1",
  inputs: [{ label: "ssr (per second, 27 decimals)", value: ssr, kind: "chain" }],
  source: { block },
});

export const psmPriceProv = (block: number, usdcPerUsds: string, tout: string | null): Provenance => ({
  kind: "chain",
  words: P.psmPrice,
  pclass: "emitted",
  summary: `USDS in USDC — the PSM exit rate at block ${n(block)}: 1 USDS buys 1 ÷ (1 + tout) USDC. The LitePSM's fee logs set tout, and it has been 0 since the PSM was deployed.`,
  contract: { name: "LitePSM MCD_LITE_PSM_USDC_A", address: LITE_PSM },
  via: `UsdsPsmWrapper ${USDS_PSM_WRAPPER} → LitePSM File('tout') logs`,
  formula: tout != null ? "1 ÷ (1 + tout)" : undefined,
  inputs: [
    ...(tout != null ? [{ label: "tout (the exit fee, 18 decimals)", value: tout, kind: "chain" as const }] : []),
    { label: "USDC per USDS", value: usdcPerUsds, kind: "chain" },
  ],
  source: { block },
});

// ── one event ───────────────────────────────────────────────────────────────

export interface SkyEventCoords {
  block: number;
  txHash: string;
  holder: string;
}

const src = (c: SkyEventCoords) => ({ block: c.block, txHash: c.txHash });

const SHARES_NOTE = {
  deposit: "minted",
  withdrawal: "burned",
  received: "received",
  sent: "sent",
  self: "self",
} as const satisfies Record<SkySavingsEventType, keyof typeof E>;

export const eventSharesProv = (c: SkyEventCoords, kind: SkySavingsEventType, raw: string): Provenance => ({
  kind: "chain",
  words: E[SHARES_NOTE[kind]],
  pclass: "emitted",
  summary:
    kind === "deposit"
      ? "sUSDS minted — the shares word of this transaction's Deposit log, minted to this address."
      : kind === "withdrawal"
        ? "sUSDS burned — the shares word of this transaction's Withdraw log, burned from this address."
        : kind === "received"
          ? "sUSDS received — the value word of this transaction's Transfer log to this address."
          : kind === "sent"
            ? "sUSDS sent — the value word of this transaction's Transfer log from this address."
            : "Transfer to self — a Transfer log whose sender and receiver are both this address.",
  contract: SUSDS_CONTRACT,
  source: src(c),
  scaling: scaling18(raw, "log"),
});

export const eventUsdsProv = (
  c: SkyEventCoords,
  kind: SkySavingsEventType,
  raw: string,
  source: "log" | "chi",
  chi: string,
  shares: string,
): Provenance =>
  source === "log"
    ? {
        kind: "chain",
        words: kind === "deposit" ? E.usdsIn : E.usdsOut,
        pclass: "emitted",
        summary:
          kind === "deposit"
            ? "USDS deposited — the assets word of this transaction's Deposit log."
            : "USDS withdrawn — the assets word of this transaction's Withdraw log.",
        contract: SUSDS_CONTRACT,
        source: src(c),
        scaling: scaling18(raw, "log"),
      }
    : {
        kind: "chain-derived",
        words: E.usdsMoved,
        pclass: "indexed",
        summary: `Value in USDS — the shares this transfer moved at the share price of its block, rounded down as convertToAssets rounds.`,
        contract: SUSDS_CONTRACT,
        formula: "shares × chi ÷ 10^27",
        inputs: [
          { label: "shares moved (sUSDS, 18 decimals)", value: shares, kind: "chain" },
          { label: "chi at this block (27 decimals)", value: chi, kind: "chain-derived" },
        ],
        source: src(c),
        scaling: scaling18(raw),
      };

export const eventSharesAfterProv = (c: SkyEventCoords, raw: string): Provenance => ({
  kind: "chain-derived",
  words: E.heldAfter,
  pclass: "indexed",
  summary:
    "sUSDS held after — this address's balance after this log, replayed from every log that names it up to here.",
  contract: SUSDS_CONTRACT,
  via: LEDGER,
  source: src(c),
  scaling: scaling18(raw),
});

export const eventSharesBeforeProv = (
  c: SkyEventCoords,
  raw: string,
  row: Pick<SkySavingsContext, "sharesAfter" | "sharesDelta">,
): Provenance => ({
  kind: "chain-derived",
  words: E.heldBefore,
  pclass: "indexed",
  summary: "sUSDS held before — the balance after this log less the shares it moved.",
  contract: SUSDS_CONTRACT,
  formula: "held after − shares moved",
  inputs: [
    { label: "held after (sUSDS, 18 decimals)", value: row.sharesAfter, kind: "chain-derived" },
    { label: "shares moved (sUSDS, 18 decimals; negative where they left)", value: row.sharesDelta, kind: "chain" },
  ],
  source: src(c),
  scaling: scaling18(raw),
});

export const eventValueProv = (
  c: SkyEventCoords,
  which: "before" | "after",
  raw: string,
  shares: string,
  chi: string,
): Provenance => ({
  kind: "chain-derived",
  words: which === "after" ? E.worthAfter : E.worthBefore,
  pclass: "indexed",
  summary:
    which === "after"
      ? "Worth after — the sUSDS held after this log times the share price of its block."
      : "Worth before — the sUSDS held before this log times the share price of its block.",
  contract: SUSDS_CONTRACT,
  formula: "shares × chi ÷ 10^27",
  inputs: [
    { label: `shares held ${which} (sUSDS, 18 decimals)`, value: shares, kind: "chain-derived" },
    { label: "chi at this block (27 decimals)", value: chi, kind: "chain-derived" },
  ],
  source: src(c),
  scaling: scaling18(raw),
});

export const eventEarnedProv = (
  c: SkyEventCoords,
  row: Pick<SkySavingsContext, "earnedAfter" | "valueAfter" | "usdsInAfter" | "usdsOutAfter">,
): Provenance => ({
  kind: "chain-derived",
  words: E.earnedAfter,
  pclass: "indexed",
  summary:
    "Interest earned since the first event — the worth after this log, plus the USDS that had left, less the USDS that had come in.",
  contract: SUSDS_CONTRACT,
  formula: "worth + USDS out − USDS in",
  inputs: [
    { label: "worth after this log (USDS, 18 decimals)", value: row.valueAfter, kind: "chain-derived" },
    { label: "USDS in by then (transfers in at the share price then)", value: row.usdsInAfter, kind: "chain-derived" },
    {
      label: "USDS out by then (transfers out at the share price then)",
      value: row.usdsOutAfter,
      kind: "chain-derived",
    },
  ],
  source: src(c),
  scaling: scaling18(row.earnedAfter),
});

export const eventChiProv = (c: SkyEventCoords, chi: string, fromLog: boolean): Provenance => ({
  kind: "chain-derived",
  words: fromLog ? E.sharePriceUpdated : E.sharePriceGrown,
  pclass: fromLog ? "emitted" : "indexed",
  summary: fromLog
    ? "Share price at this block — the chi of the Drip every deposit and withdrawal runs first, in this transaction."
    : "Share price at this block — the last Drip's chi grown at the Savings Rate to this block, with the contract's rounding.",
  contract: SUSDS_CONTRACT,
  inputs: [{ label: "chi (27 decimals)", value: chi, kind: fromLog ? "chain" : "chain-derived" }],
  source: src(c),
});

export const eventRateProv = (c: SkyEventCoords, ssr: string, annual: string): Provenance => ({
  kind: "chain",
  words: E.rate,
  pclass: "emitted",
  summary: `Savings Rate in force — the ssr the last File('ssr') log before this block set, as a yearly figure (${annual}).`,
  contract: SUSDS_CONTRACT,
  formula: "ssr ^ 31,536,000 − 1",
  inputs: [{ label: "ssr (per second, 27 decimals)", value: ssr, kind: "chain" }],
  source: src(c),
});

export const eventReferralProv = (c: SkyEventCoords, code: number): Provenance => ({
  kind: "chain",
  words: E.referral,
  pclass: "emitted",
  summary: `Referral code ${code} — the referral topic of this transaction's Referral log, emitted beside the Deposit. The code changes no figure and pays the depositor nothing on chain. No registry names the front end behind a code.`,
  contract: SUSDS_CONTRACT,
  source: src(c),
});

export const eventCounterpartyProv = (c: SkyEventCoords, kind: SkySavingsEventType): Provenance => ({
  kind: "chain",
  words: kind === "deposit" ? E.payer : kind === "withdrawal" ? E.payee : E.otherSide,
  pclass: "emitted",
  summary:
    kind === "deposit"
      ? "Sender — the sender topic of the Deposit log: the address the USDS came from."
      : kind === "withdrawal"
        ? "Receiver — the receiver topic of the Withdraw log: the address the USDS went to."
        : "Other address — the other side of this transaction's Transfer log.",
  contract: SUSDS_CONTRACT,
  source: src(c),
});

// ── the rate history ────────────────────────────────────────────────────────

export const rateChangeProv = (block: number, txHash: string, ssr: string, annual: string): Provenance => ({
  kind: "chain",
  words: P.rateSet,
  pclass: "emitted",
  summary: `Savings Rate set to ${annual} — the File('ssr', data) log of this transaction; data is the per-second rate.`,
  contract: SUSDS_CONTRACT,
  formula: "ssr ^ 31,536,000 − 1",
  inputs: [{ label: "ssr (per second, 27 decimals)", value: ssr, kind: "chain" }],
  source: { block, txHash },
});

/** The rate a change replaced: the File('ssr') log before it where the page
 *  holds that log, else the change's own row, which states the earlier rate
 *  beside the new one. */
export const rateChangeFromProv = (
  change: { blockNumber: number; txHash: string },
  previous: { blockNumber: number; txHash: string; ssr: string } | undefined,
  annual: string,
): Provenance =>
  previous
    ? {
        ...rateChangeProv(previous.blockNumber, previous.txHash, previous.ssr, annual),
        words: P.rateBefore,
        summary: `Savings Rate before this change, ${annual} — set by the previous File('ssr', data) log; data is the per-second rate.`,
      }
    : {
        kind: "chain-derived",
        words: P.rateBefore,
        pclass: "indexed",
        summary: `Savings Rate before this change, ${annual} — the rate the previous File('ssr', data) log set, which the rate history states beside this change.`,
        contract: SUSDS_CONTRACT,
        source: { block: change.blockNumber, txHash: change.txHash },
      };

export const eventInterestSinceProv = (
  c: SkyEventCoords,
  raw: string,
  prevBlock: number,
  prevValueAfter: string,
  valueBefore: string,
): Provenance => ({
  kind: "chain-derived",
  words: E.interestSince,
  pclass: "indexed",
  summary: `Interest since the previous event — the sUSDS held since block ${n(prevBlock)} at this block's share price, less their worth just after that event. No log moved it: it is the share price's growth on a balance that stood still.`,
  contract: SUSDS_CONTRACT,
  formula: "worth just before this event − worth just after the previous event",
  inputs: [
    { label: "Worth after the previous event (raw)", value: prevValueAfter, kind: "chain-derived" },
    { label: "Worth just before this event (raw)", value: valueBefore, kind: "chain-derived" },
  ],
  source: src(c),
  scaling: scaling18(raw),
});

export const yearlyProv = (block: number, valueRaw: string, ssr: string, annual: string): Provenance => ({
  kind: "chain-derived",
  words: P.yearly,
  pclass: "indexed",
  summary: `A year's interest at today's rate — the worth at block ${n(block)} times the Savings Rate in force there (${annual} a year, already compounded). Governance can change the rate at any block.`,
  contract: SUSDS_CONTRACT,
  formula: "worth × (ssr ^ 31,536,000 − 1)",
  inputs: [
    { label: "Worth in USDS (raw)", value: valueRaw, kind: "chain-derived" },
    { label: "ssr (per second, 27 decimals)", value: ssr, kind: "chain" },
  ],
  source: { block },
});
