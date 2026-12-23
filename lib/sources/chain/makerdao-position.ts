// Live MakerDAO vault state for the per-position chain overlay. A vault's
// collateral and debt are the Vat's own slots:
// `Vat.urns(ilk, urn)` returns (ink, art) DIRECTLY — a bucket-1 chain read, even
// more literal than reconstructing them from the deltas.
//
// EVERY READ IS PINNED TO ONE BLOCK, and the read says which. `getBlock()` runs
// FIRST and its number pins the multicalls that follow, so a vault's ink, art,
// rate, spot, duty and the ilk's own parameters are all the same instant's
// state rather than whatever block each call happened to land on — and
// `atBlock`/`blockTimestamp` name that instant. (The route used to leave
// `atBlock` at a hardcoded 0 whenever it read unpinned, which is why the card's
// "read at block" line was absent on a live read and why nothing could state
// how old the reading was.) A caller may still pass its own block; the
// timestamp then comes from that block's header.
//
// chain-state compliant by construction: every value here is a slot read or the
// §2 multiply (art × rate, ink × price). No health factor, no governance-modeled
// state — just the chain's own numbers. The rate is the Vat's, carried from the
// ilk's last drip (Jug rho) to the block's time with Jug's math
// (lib/makerdao/drip.ts), so the debt includes the fee to the read block.
//
// SERVER-ONLY (reads ALCHEMY_URL via lib/sources/chain/rpc).

import { parseAbi, getAddress, stringToHex, type ContractFunctionParameters } from "viem";
import { headReadsClient } from "@/lib/sources/api/head-reads-client";
import { serverHeadStampAt } from "@/lib/sources/api/server-head-stamps";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import { MAKER_ADDRESSES, ilkToCollateralSymbol, isLseIlk } from "@/lib/makerdao/asset-catalog";
import { DOG_ABI, readClipperStop, readLockstakeUrn, readPriceCap } from "./makerdao-lse-oracle";
import { compoundedYearlyRate } from "./makerdao-fee";
import { makerDrip, type MakerDripRead } from "../../makerdao/drip";

const RAY = BigInt(10) ** BigInt(27);
const wad = (x: bigint): number => Number(x) / 1e18;

const CDP_MANAGER_ABI = parseAbi([
  "function urns(uint256) view returns (address)",
  "function owns(uint256) view returns (address)",
  "function ilks(uint256) view returns (bytes32)",
]);
const DSPROXY_ABI = parseAbi(["function owner() view returns (address)"]);
// Sky LockStake Engine v2 (decision 0013): engine urns are cdp-less — the urn
// address is the identity, urnOwners is the (transfer-free) owner record, and
// the ilk is the engine's own immutable.
const LOCKSTAKE_ENGINE_ABI = parseAbi([
  "function urnOwners(address) view returns (address)",
  "function ilk() view returns (bytes32)",
]);
const VAT_ABI = parseAbi([
  "function urns(bytes32, address) view returns (uint256 ink, uint256 art)",
  "function ilks(bytes32) view returns (uint256 Art, uint256 rate, uint256 spot, uint256 line, uint256 dust)",
  "function debt() view returns (uint256)",
  "function Line() view returns (uint256)",
]);
const AUTO_LINE_ABI = parseAbi([
  "function ilks(bytes32) view returns (uint256 line, uint256 gap, uint48 ttl, uint48 last, uint48 lastInc)",
]);
const SPOTTER_ABI = parseAbi([
  "function ilks(bytes32) view returns (address pip, uint256 mat)",
  "function par() view returns (uint256)",
]);
const JUG_ABI = parseAbi([
  "function base() view returns (uint256)",
  "function ilks(bytes32) view returns (uint256 duty, uint256 rho)",
]);

const SECONDS_PER_YEAR = 31536000;

const bytes32ToStr = (b32: string): string => Buffer.from(b32.slice(2), "hex").toString("utf8").replace(/\0+$/, "");

export interface MakerVaultState {
  /** CdpManager id — null for LockStake engine urns and direct-Vat urns
   *  (urn-addressed). */
  cdpId: string | null;
  /** LockStake engine urn (decision 0013). */
  lse: boolean;
  urn: string;
  ilk: string;
  collateralSymbol: string;
  owner: string;
  /** The block every read below was taken at — the chain head when the caller
   *  named none. Never 0 on a successful read. */
  atBlock: number;
  /** rails-server's read of `atBlock`, when it answered every read. */
  head?: PositionHeadStamp;
  /** That block's own header timestamp, Unix seconds. Lets a surface date the
   *  reading (the live market note's later end) instead of only numbering it. */
  blockTimestamp: number;
  /** Collateral `ink` — Vat.urns slot (chain-direct). */
  ink: number;
  inkRaw: string;
  /** Normalized debt `art` — Vat.urns slot (chain-direct). */
  art: number;
  artRaw: string;
  /** Stability-fee accumulator `rate` (ray, raw), carried to the block's
   *  timestamp as Jug.drip would set it (lib/makerdao/drip.ts). The Vat's
   *  stored value is `drip.rateStored`. */
  rate: string;
  /** DAI debt at the block = art × rate, the fee since the ilk's last drip
   *  included (lib/makerdao/drip.ts). */
  debtDai: number;
  /** The operands of `rate`: the stored rate, Jug base, duty and rho, and the
   *  block's timestamp. */
  drip: MakerDripRead;
  /** Liquidation ratio `mat` (ray, raw) — carried for the (toggleable) ratio layer. */
  mat: string;
  /** Liquidation ratio as a plain multiplier (1.45 = 145%) — mat / RAY. */
  matRatio: number | null;
  /** OSM USD price for the ilk, derived from spot × mat (charter §3). */
  priceUsd: number | null;
  /** Collateral USD = ink × price (§3 overlay). */
  collateralUsd: number | null;
  /** Collateral price at which the Vat safety line (ink·spot ≥ art·rate) is
   *  crossed = debtDai × mat ÷ ink. Algebraically EQUIVALENT to the Vat's own
   *  predicate (verify-makerdao-chain.mjs §4), so this is the contract's line,
   *  not a client model. Null while the vault has no debt. */
  liquidationPriceUsd: number | null;
  /** Stability fee APR = ((Jug.base + duty) / RAY)^seconds-per-year − 1 — the
   *  ilk's live per-second rate compounded to a year. Null if the Jug read
   *  failed. */
  stabilityFeeApr: number | null;
  /** The same per-second rate as a simple yearly rate: ((Jug.base + duty) /
   *  RAY − 1) × seconds per year, uncompounded. Null if the Jug read failed. */
  stabilityFeeSimple: number | null;
  /** The ilk's minimum vault debt (`dust`, RAD → DAI). RAD (1e45), NOT ray —
   *  the scale the verify script caught. */
  dustDai: number | null;
  /** The ilk's debt ceiling (`line`, RAD → DAI). */
  lineDai: number | null;
  /** The ilk's total debt against the ceiling — Art × rate (DAI), at the
   *  same dripped rate as `debtDai`. */
  ilkDebtDai: number | null;
  /** The global ceiling (`Vat.Line`, RAD → DAI). */
  systemLineDai: number | null;
  /** The Vat's total debt (`Vat.debt`, RAD → DAI), the figure Line bounds. */
  systemDebtDai: number | null;
  /** The DssAutoLine's maximum for the ilk (RAD → DAI); null on a fixed line. */
  maxLineDai: number | null;
  /** The rest of the ilk's DssAutoLine entry, where it runs: how far above
   *  the ilk's debt one exec lifts `line` (DAI), the seconds between lifts,
   *  the last lift's time, and the block's time to measure it against. */
  autoline: { gapDai: number; ttlSeconds: number; lastIncAt: number; at: number } | null;
  /** A capped price feed (LockStake): the governance cap and the OSM price
   *  behind it. `priceUsd` is the lower of the two. Null for a plain OSM. */
  priceCap?: { capUsd: number; oracleUsd: number | null } | null;
  /** The ilk's auction terms: the Clipper breaker (0 auctions run, 1–3 new
   *  auctions refused, 3 also purchases) and the Dog's penalty. Null when not read. */
  auction?: { stopped: number; chop: number } | null;
  /** A LockStake urn's engine settings (exit fee, farm, vote delegate). */
  lockstake?: { exitFee: number; farm: string | null; voteDelegate: string | null } | null;
}

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

/** Read a vault's state from chain at ONE block. `vaultId` is a CDP Manager id,
 *  or a urn ADDRESS — a LockStake engine urn (decision 0013 — cdp-less;
 *  resolved via the engine's own urnOwners/ilk reads) or a direct-Vat urn. A
 *  direct urn has no owner record to resolve it: the Vat keys its slots by
 *  (ilk, urn) and nothing on chain maps the urn to its ilk, so the caller passes
 *  `directIlk` from the index row, and the owner is the urn itself. `atBlock`
 *  pins the eth_calls to a named past block; omit it and the head is resolved
 *  first and pins them instead — never left unpinned, so the reads cannot
 *  straddle two blocks and the answer always names the block it came from.
 *  Returns null for an unknown / never-opened cdp, or a urn address that is
 *  neither an engine urn nor given a `directIlk`. */
export async function loadMakerVaultStateFromChain(
  vaultId: string,
  atBlock?: number,
  directIlk?: string | null,
): Promise<MakerVaultState | null> {
  const isCdp = /^\d+$/.test(vaultId);
  const isUrnAddr = /^0x[0-9a-fA-F]{40}$/.test(vaultId);
  if (!isCdp && !isUrnAddr) return null;
  const client = headReadsClient("makerdao-position");
  // FIRST, and before any state read: the block everything below is pinned to,
  // with its own header timestamp. A caller's named block is resolved the same
  // way, so `blockTimestamp` is that block's header either way.
  const head = await client.getBlock(atBlock != null ? { blockNumber: BigInt(atBlock) } : {});
  const blk = { blockNumber: head.number };

  let urn: `0x${string}`;
  let ilkB: `0x${string}`;
  let owner: string;
  let cdpId: string | null;
  let lse: boolean;

  if (isCdp) {
    const id = BigInt(vaultId);
    const cdpManager = getAddress(MAKER_ADDRESSES.CDP_MANAGER);
    const [u, owns, i] = await client.multicall({
      allowFailure: false,
      contracts: [
        { address: cdpManager, abi: CDP_MANAGER_ABI, functionName: "urns", args: [id] },
        { address: cdpManager, abi: CDP_MANAGER_ABI, functionName: "owns", args: [id] },
        { address: cdpManager, abi: CDP_MANAGER_ABI, functionName: "ilks", args: [id] },
      ],
      ...blk,
    });
    if (!u || u === ZERO_ADDR) return null;
    urn = u;
    ilkB = i;
    cdpId = vaultId;
    lse = false;
    // The DSProxy's owner is read in the state round below.
    owner = owns;
  } else {
    // A urn address: the LockStake engine's own owner record is the resolver —
    // urnOwners(urn) is nonzero exactly for engine-minted urns. Owner is the
    // acting address directly (no DSProxy hop, no transfers).
    const engine = getAddress(MAKER_ADDRESSES.LOCKSTAKE_ENGINE);
    const [o, i] = await client.multicall({
      allowFailure: false,
      contracts: [
        { address: engine, abi: LOCKSTAKE_ENGINE_ABI, functionName: "urnOwners", args: [getAddress(vaultId)] },
        { address: engine, abi: LOCKSTAKE_ENGINE_ABI, functionName: "ilk", args: [] },
      ],
      ...blk,
    });
    urn = vaultId as `0x${string}`;
    cdpId = null;
    if (o && o !== ZERO_ADDR) {
      ilkB = i;
      owner = o;
      lse = true;
    } else if (directIlk) {
      ilkB = stringToHex(directIlk, { size: 32 });
      owner = urn;
      lse = false;
    } else {
      return null;
    }
  }

  // One round for the vault's state and what follows from its ilk and owner:
  // the Dog's entry for the auctions, and on a cdp the DSProxy's owner. The
  // owner probe may fail (an EOA, or a contract with no owner()), so the round
  // allows failure and the state reads are checked one by one.
  const VAT = getAddress(MAKER_ADDRESSES.VAT);
  const SPOTTER = getAddress(MAKER_ADDRESSES.SPOTTER);
  const JUG = getAddress(MAKER_ADDRESSES.JUG);
  const contracts: ContractFunctionParameters[] = [
    { address: VAT, abi: VAT_ABI, functionName: "urns", args: [ilkB, urn] },
    { address: VAT, abi: VAT_ABI, functionName: "ilks", args: [ilkB] },
    { address: SPOTTER, abi: SPOTTER_ABI, functionName: "ilks", args: [ilkB] },
    { address: SPOTTER, abi: SPOTTER_ABI, functionName: "par", args: [] },
    { address: JUG, abi: JUG_ABI, functionName: "base", args: [] },
    { address: JUG, abi: JUG_ABI, functionName: "ilks", args: [ilkB] },
    // The global ceiling and the debt it bounds, as makerdao-system.ts reads them.
    { address: VAT, abi: VAT_ABI, functionName: "debt", args: [] },
    { address: VAT, abi: VAT_ABI, functionName: "Line", args: [] },
    // The DssAutoLine's maximum for the ilk; 0 where it does not manage the line.
    { address: getAddress(MAKER_ADDRESSES.DSS_AUTO_LINE), abi: AUTO_LINE_ABI, functionName: "ilks", args: [ilkB] },
    { address: getAddress(MAKER_ADDRESSES.DOG), abi: DOG_ABI, functionName: "ilks", args: [ilkB] },
  ];
  if (isCdp) contracts.push({ address: getAddress(owner), abi: DSPROXY_ABI, functionName: "owner", args: [] });
  const round = await client.multicall({ allowFailure: true, contracts, ...blk });
  const must = <T>(r: { status: "success"; result: unknown } | { status: "failure"; error: Error }): T => {
    if (r.status !== "success") throw r.error;
    return r.result as T;
  };
  const urnSlot = must<readonly [bigint, bigint]>(round[0]);
  const vatIlk = must<readonly [bigint, bigint, bigint, bigint, bigint]>(round[1]);
  const spotIlk = must<readonly [`0x${string}`, bigint]>(round[2]);
  const par = must<bigint>(round[3]);
  const jugBase = must<bigint>(round[4]);
  const jugIlk = must<readonly [bigint, bigint]>(round[5]);
  const vatDebt = must<bigint>(round[6]);
  const vatLine = must<bigint>(round[7]);
  const autoLine = must<readonly [bigint, bigint, bigint, bigint, bigint]>(round[8]);
  const dogIlk =
    round[9].status === "success" ? (round[9].result as readonly [`0x${string}`, bigint, bigint, bigint]) : null;
  // A cdp's `owns` is a DSProxy (its owner() names the wallet), an EOA or
  // another contract: anything but an address answer leaves `owns` the owner.
  const ownerRead = isCdp ? round[10] : undefined;
  if (ownerRead?.status === "success" && /^0x[0-9a-fA-F]{40}$/.test(String(ownerRead.result)))
    owner = String(ownerRead.result);

  const ink = urnSlot[0];
  const art = urnSlot[1];
  const ilkArt = vatIlk[0];
  const rate = vatIlk[1];
  const spot = vatIlk[2];
  const line = vatIlk[3];
  const dust = vatIlk[4];
  const mat = spotIlk[1];
  const duty = jugIlk[0];
  // The fee since the ilk's last drip, carried to this block's time: the one
  // computation behind debtDai, ilkDebtDai and the liquidation price.
  const dripped = makerDrip({ art, ilkArt, rate, base: jugBase, duty, rho: jugIlk[1], now: head.timestamp });
  // OSM price (§3): invert Spotter.poke, which sets spot = rdiv(rdiv(price·1e9,
  // par), mat) — so P0 (ray, 1e27 = $1) = spot · par · mat / RAY² and the USD
  // price is P0 / 1e27.
  const priceUsd = mat > BigInt(0) ? Number(((spot * par) / RAY) * mat) / 1e27 / 1e27 : null;
  const inkNum = wad(ink);
  const debtDai = dripped.debtDai;
  const matRatio = mat > BigInt(0) ? Number(mat) / 1e27 : null;
  // Stability fee: (base + duty) is the ilk's live per-second rate in ray;
  // compounding it over a year gives the APR the card captions.
  const perSecond = Number(jugBase + duty) / 1e27;
  const stabilityFeeApr = compoundedYearlyRate(perSecond);
  const stabilityFeeSimple = perSecond >= 1 ? (Number(jugBase + duty - RAY) / 1e27) * SECONDS_PER_YEAR : null;
  const ilk = bytes32ToStr(ilkB);
  const [priceCap, auction, lockstake] = await Promise.all([
    isLseIlk(ilk) ? readPriceCap(client, spotIlk[0], head.number) : Promise.resolve(null),
    dogIlk ? readClipperStop(client, dogIlk[0], dogIlk[1], head.number) : Promise.resolve(null),
    lse ? readLockstakeUrn(client, urn, head.number) : Promise.resolve(null),
  ]);

  return {
    cdpId,
    lse,
    urn: urn.toLowerCase(),
    ilk,
    collateralSymbol: ilkToCollateralSymbol(ilk),
    owner: owner.toLowerCase(),
    atBlock: Number(head.number),
    head: serverHeadStampAt(MAINNET_CHAIN_ID, head.number),
    blockTimestamp: Number(head.timestamp),
    ink: inkNum,
    inkRaw: ink.toString(),
    art: wad(art),
    artRaw: art.toString(),
    rate: dripped.read.rate,
    debtDai,
    drip: dripped.read,
    mat: mat.toString(),
    matRatio,
    priceUsd,
    collateralUsd: priceUsd != null ? inkNum * priceUsd : null,
    // The Vat's own safety line, restated as a price (equivalence verified in
    // verify-makerdao-chain.mjs §4). par == RAY so the human form is exactly
    // debtDai × mat ÷ ink.
    liquidationPriceUsd: matRatio != null && inkNum > 0 && debtDai > 0 ? (debtDai * matRatio) / inkNum : null,
    stabilityFeeApr,
    stabilityFeeSimple,
    // dust / line are RAD (1e45) — NOT ray (the verify script caught this).
    dustDai: Number(dust) / 1e45,
    lineDai: Number(line) / 1e45,
    ilkDebtDai: dripped.ilkDebtDai,
    // Vat.Line and Vat.debt are RAD, like line.
    systemLineDai: Number(vatLine) / 1e45,
    systemDebtDai: Number(vatDebt) / 1e45,
    maxLineDai: autoLine[0] > BigInt(0) ? Number(autoLine[0]) / 1e45 : null,
    autoline:
      autoLine[0] > BigInt(0)
        ? {
            gapDai: Number(autoLine[1]) / 1e45,
            ttlSeconds: Number(autoLine[2]),
            lastIncAt: Number(autoLine[4]),
            at: Number(head.timestamp),
          }
        : null,
    priceCap,
    auction,
    lockstake,
  };
}
