// Provenance vocabulary for the Frankencoin live position reads — the chain
// overlay's sources (/api/chain/frankencoin/position). A position is its own
// contract, so every lane here is an eth_call against THE POSITION ITSELF at
// the latest block — `state`-class throughout:
//
//   • STATE — minted(), the collateral token's balanceOf(position), price()
//     (the owner-declared liquidation price), annualInterestPPM() /
//     riskPremiumPPM() / reserveContribution(), start() / expiration() /
//     cooldown(), challengedAmount() / challengePeriod(), isClosed(),
//     original(), owner().
//   • DERIVED — arithmetic over those slots (the reserve held back, the
//     minting ceiling the declared price implies, countdowns against the
//     clock), graded chain-derived with the formula stated.
//
// There is NO oracle lane and NO USD lane — Frankencoin is oracle-free, risk
// is challenge status + the owner-declared price + expiry + cooldown, and no
// health factor is synthesized.

import type { Provenance, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { FRANKENCOIN_POSITION_NOTES } from "./receipt-notes";

const LANE_VIA = "GET /api/chain/frankencoin/position";

const positionContract = (position?: string) => ({ name: "Frankencoin Position", address: position });

const recompute = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `Re-run the position's ${method} eth_call against any node`,
});

/** ZCHF minted — the live minted() slot. */
export function liveMintedProv(position?: string, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: FRANKENCOIN_POSITION_NOTES.debt,
      pclass: "state",
      verify: recompute("minted()"),
      summary:
        "ZCHF this position has minted NOW — the position's own minted() slot at the latest block. This is the debt owed to the system, in native ZCHF (Frankencoin runs no oracle; nothing here is a dollar). Repaying it (less the reserve contribution already held back) is what closes the position.",
      contract: positionContract(position),
      via: `${LANE_VIA} · Position.minted(): minted ZCHF`,
    },
    readBy,
  );
}

/** Collateral balance — the token's balanceOf(position) at head. */
export function liveCollateralProv(sym: string, position?: string, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: FRANKENCOIN_POSITION_NOTES.collateral,
      pclass: "state",
      verify: recompute("collateral token balanceOf(position)"),
      summary: `${sym} this position holds NOW — the collateral token's balanceOf(position) at the latest block. The position contract itself custodies the collateral; MintingUpdate's emitted collateral figure equals exactly this read at its block.`,
      contract: positionContract(position),
      via: `${LANE_VIA} · collateral().balanceOf(position): collateral balance`,
    },
    readBy,
  );
}

/** The owner-declared liquidation price — price() scaled per-token. */
export function liveLiqPriceProv(
  sym: string,
  decimals: number,
  position?: string,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: FRANKENCOIN_POSITION_NOTES.liquidationPrice,
      pclass: "state",
      verify: recompute("price()"),
      summary: `The liquidation price, ZCHF per ${sym} — the position's own price() slot at the latest block, divided by its on-chain scale of 1e(36 − ${decimals} collateral decimals). ⚠️ OWNER-DECLARED, not an oracle: Frankencoin has no price feed, and this figure is enforced socially — anyone who thinks it too high can start a challenge auction against it. Raising it triggers a 3-day minting cooldown.`,
      contract: positionContract(position),
      via: `${LANE_VIA} · Position.price(): liquidation price, ÷ 1e${36 - decimals}`,
    },
    readBy,
  );
}

/** annualInterestPPM — the position's fixed annual interest rate. */
export function liveInterestProv(hub: "v1" | "v2", position?: string, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: FRANKENCOIN_POSITION_NOTES.interest,
      pclass: "state",
      verify: recompute("annualInterestPPM()"),
      summary: `The rate a mint would pay today — the position's annualInterestPPM() at the latest block (parts-per-million ÷ 10,000 = percent). Each earlier mint paid the rate in force at its own block, which an opened mint shows. Frankencoin charges interest UP FRONT at minting time, not as an ongoing accrual: each mint deducts the fee for the remaining term, so no interest lane ever grows on this page. ${
        hub === "v2"
          ? "On V2 the rate is the system Leadrate plus this position's fixed riskPremiumPPM — the premium is set at open; the Leadrate part moves by governance."
          : "On V1 the rate was fixed at the position's opening."
      }`,
      contract: positionContract(position),
      via: `${LANE_VIA} · Position.annualInterestPPM(): annual interest, parts per million`,
    },
    readBy,
  );
}

/** The share of a mint its fee would take today, over the term left. */
export function liveMintFeeProv(
  hub: "v1" | "v2",
  yearly: number,
  days: number,
  position?: string,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "derived",
      words: FRANKENCOIN_POSITION_NOTES.mintFee,
      summary: `The fee on a mint made today, as a share of its amount. The yearly rate times the days left to expiry, over 365.${hub === "v1" ? " Hub V1 charges at least 28 days." : ""}`,
      contract: positionContract(position),
      via: `${LANE_VIA} · Position.annualInterestPPM() · expiration()`,
      formula: "yearly rate × days ÷ 365",
      inputs: [
        { kind: "chain", label: "yearly rate", value: `${yearly.toFixed(2)}%`, note: "annualInterestPPM() ÷ 10,000" },
        { kind: "chain", label: "days", value: days.toFixed(1), note: "to expiration() from now" },
      ],
    },
    readBy,
  );
}

/** A fixed term of the position (expiry, reserve requirement, challenge
 *  period) or the challenge in the auction now: one getter on the position at
 *  the latest block. */
export function liveTermProv(
  method: string,
  words: ReceiptNote,
  summary: string,
  position?: string,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: words,
      pclass: "state",
      verify: recompute(method),
      summary,
      contract: positionContract(position),
      via: `${LANE_VIA} · Position.${method}`,
    },
    readBy,
  );
}

/** The length of each of a challenge's two phases, as the Explanation states it. */
export const liveChallengePeriodProv = (position?: string, readBy?: ServerRead | null): Provenance =>
  liveTermProv(
    "challengePeriod()",
    FRANKENCOIN_POSITION_NOTES.challengePhase,
    "Challenge phases — the length of each of a challenge's two phases: the position's challengePeriod() at the latest block, in seconds.",
    position,
    readBy,
  );

/** The collateral under challenge now. */
export const liveChallengedProv = (position?: string, readBy?: ServerRead | null): Provenance =>
  liveTermProv(
    "challengedAmount()",
    FRANKENCOIN_POSITION_NOTES.challenged,
    "Under challenge. The collateral in running challenges: the position's challengedAmount() at the latest block.",
    position,
    readBy,
  );

/** The reserve share of each mint. */
export const liveReserveShareProv = (position?: string, readBy?: ServerRead | null): Provenance =>
  liveTermProv(
    "reserveContribution()",
    FRANKENCOIN_POSITION_NOTES.reserveShare,
    "Reserve share. The part of each mint held in the system reserve against this position: its reserveContribution() at the latest block, parts per million.",
    position,
    readBy,
  );
