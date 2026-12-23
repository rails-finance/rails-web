// The receipt of a Liquity V2 family branch's minimum collateral ratio (MCR),
// or of the Max LTV worked from it, as a glance tip's figure states it.
// Each deployment keeps the value in its own place, and the receipt says
// where and on what basis:
//   • Liquity V2 — BorrowerOperations' `MCR`, an immutable set in the
//     constructor from the AddressesRegistry (liquity/bold
//     contracts/src/BorrowerOperations.sol), so no block dates it.
//   • Asymmetry — BorrowerOperations' MCR(), dated by the recorded read at
//     block 26,399,084; its repository is not public, so the receipt makes no
//     claim that the value is fixed.
//   • Basedollar — BorrowerOperations' MCR() on Base, dated by the day it was
//     read.
//   • Ebisu — MCR() on the branch's EbisuBranchManager, which governance can
//     move: the receipt names the log that set the current value, and a branch
//     whose catalog records no such log has no receipt.
// No figure is read live: every value is the branch catalog's.

import type { Provenance } from "@/components/shared/provenance";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { ASYMMETRY_MCR_READ_BLOCK, resolveBranch as asymmetryBranch } from "@/lib/asymmetry/asset-catalog";
import { BASEDOLLAR_CONSTANTS_READ, resolveBranch as basedollarBranch } from "@/lib/basedollar/asset-catalog";
import { resolveBranch as ebisuBranch } from "@/lib/ebisu/asset-catalog";
import { liquityFamilyTerms, type LiquityFamilyTermsId } from "@/lib/liquity/ltv";

/** What dates the catalog's MCR. */
export type BranchMcrBasis =
  | { kind: "immutable" }
  | { kind: "read-at"; block: number }
  | { kind: "read-on"; day: string }
  | { kind: "set"; block: number; txHash: string };

export interface BranchMcr {
  protocol: string;
  branch: string;
  chain: "Ethereum" | "Base";
  contract: { name: string; address: string };
  /** As a multiple: 1.1 = 110%. */
  mcr: number;
  /** The figure is the Max LTV, 1 ÷ MCR, as the deployment's docs state it. */
  ltv: boolean;
  basis: BranchMcrBasis;
}

const n = (x: number): string => x.toLocaleString("en-US");
const pctOf = (x: number, places: number): string => `${(x * 100).toFixed(places).replace(/\.0+$/, "")}%`;
const shortTx = (tx: string): string => `${tx.slice(0, 10)}…${tx.slice(-5)}`;

const BASIS_SENTENCE: { [K in BranchMcrBasis["kind"]]: (b: Extract<BranchMcrBasis, { kind: K }>) => string } = {
  immutable: () => "The contract sets MCR once, in its constructor, and no function changes it.",
  "read-at": (b) => `Read at block ${n(b.block)}.`,
  "read-on": (b) => `Read on ${b.day}.`,
  set: (b) =>
    `The branch manager set this value at block ${n(b.block)} (tx ${shortTx(b.txHash)}); governance can move it.`,
};

const basisSentence = (b: BranchMcrBasis): string => (BASIS_SENTENCE[b.kind] as (x: BranchMcrBasis) => string)(b);

/** The receipt, from a branch's MCR and where it is held. */
export function branchMcrProv(m: BranchMcr): Provenance {
  const mcr = pctOf(m.mcr, 0);
  const call = `${m.contract.name}.MCR()`;
  const block = m.basis.kind === "read-at" || m.basis.kind === "set" ? m.basis.block : undefined;
  const verify: Provenance["verify"] = {
    kind: "recompute",
    text:
      block != null
        ? `To check: ask any ${m.chain} archive node for MCR() on ${m.contract.address} at block ${n(block)}.`
        : `To check: ask any ${m.chain} node for MCR() on ${m.contract.address}.`,
  };
  const where = `${m.protocol}'s ${m.branch} branch, ${call}`;
  const source = block != null ? { block, network: m.chain } : undefined;
  if (!m.ltv)
    return {
      kind: "chain",
      pclass: "state",
      verify,
      ...(source ? { source } : {}),
      summary: `Minimum collateral ratio, ${mcr} — ${where}. ${basisSentence(m.basis)}`,
      contract: m.contract,
      via: call,
    };
  return {
    kind: "chain-derived",
    pclass: "state",
    verify,
    ...(source ? { source } : {}),
    summary: `Max LTV, ${pctOf(1 / m.mcr, 2)} — 1 ÷ the MCR of ${mcr}, ${where}. ${basisSentence(m.basis)}`,
    contract: m.contract,
    via: `${call} · 1 ÷ MCR`,
    formula: "1 ÷ MCR",
    inputs: [{ label: "MCR", value: mcr, kind: "chain", pclass: "state", contract: m.contract }],
  };
}

/** The branch's MCR with where its catalog took it from; null where the
 *  catalog records no source for the value in force. */
export function branchMcr(family: LiquityFamilyTermsId, collateralType: string): BranchMcr | null {
  const ltv = liquityFamilyTerms(family).ltv;
  const key = (collateralType === "ETH" ? "WETH" : collateralType).toLowerCase();
  if (family === "liquity-v2") {
    const b = LIQUITY_V2_BRANCHES[key];
    if (!b) return null;
    return {
      protocol: "Liquity V2",
      branch: b.symbol,
      chain: "Ethereum",
      contract: { name: "BorrowerOperations", address: b.borrowerOperations },
      mcr: b.mcr,
      ltv,
      basis: { kind: "immutable" },
    };
  }
  if (family === "asymmetry") {
    const b = asymmetryBranch(collateralType);
    if (!b) return null;
    return {
      protocol: "Asymmetry",
      branch: b.symbol,
      chain: "Ethereum",
      contract: { name: "BorrowerOperations", address: b.borrowerOperations },
      mcr: b.mcr,
      ltv,
      basis: { kind: "read-at", block: ASYMMETRY_MCR_READ_BLOCK },
    };
  }
  if (family === "basedollar") {
    const b = basedollarBranch(collateralType);
    if (!b) return null;
    return {
      protocol: "Basedollar",
      branch: b.symbol,
      chain: "Base",
      contract: { name: "BorrowerOperations", address: b.borrowerOperations },
      mcr: b.mcr,
      ltv,
      basis: { kind: "read-on", day: BASEDOLLAR_CONSTANTS_READ },
    };
  }
  const b = ebisuBranch(collateralType);
  // The latest step's log set the value in force.
  const set = b?.mcrBefore?.reduce((x, y) => (y.untilBlock > x.untilBlock ? y : x));
  if (!b || !set?.setBy) return null;
  return {
    protocol: "Ebisu",
    branch: b.symbol,
    chain: "Ethereum",
    contract: { name: "EbisuBranchManager", address: b.branchManager },
    mcr: b.mcr,
    ltv,
    basis: { kind: "set", block: set.untilBlock, txHash: set.setBy.txHash },
  };
}

/** The receipt for a branch, or null where its value has no recorded source. */
export function branchMcrProvOf(family: LiquityFamilyTermsId, collateralType: string): Provenance | null {
  const m = branchMcr(family, collateralType);
  return m ? branchMcrProv(m) : null;
}
