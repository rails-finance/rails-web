// Live state of ONE MakerDAO ilk, for its page (/ethereum/makerdao/ilks/<ilk>,
// ui-jobs 893): the Vat's slot, the fee, the autoline entry, the system's
// Line and debt, whether stUSDS is a Vat ward and which ilk it sets, and the
// stUSDS strip's calls (ui-jobs 902: the chainlog's STUSDS entry, StUsds's
// totalAssets, supply, chi, rho, str and clip, the clipper's Due and the
// block's time), in one multicall beside the block number. The system loader (makerdao-system.ts)
// reads every ilk; this page needs one, so it reads one.
//
// SERVER-ONLY (reads through lib/sources/api/head-reads-client).

import { parseAbi, getAddress, hexToString, stringToHex } from "viem";
import { headReadsClient } from "@/lib/sources/api/head-reads-client";
import { serverHeadStampAt } from "@/lib/sources/api/server-head-stamps";
import type { PositionHeadStamp } from "@/lib/api/fetch-aave-v3-position";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { MAKER_ADDRESSES, ilkToCollateralSymbol } from "@/lib/makerdao/asset-catalog";
import { rethrowAtBuild } from "@/lib/sources/api/route-gate";
import { ceilingStateOf, STUSDS_ADDRESS, type MakerCeilingState } from "@/lib/makerdao/ceiling-state";
import { perSecondOf, stusdsStripOf, type StusdsStrip } from "@/lib/makerdao/stusds-strip";
import { compoundedYearlyRate } from "@/lib/sources/chain/makerdao-fee";

const VAT = getAddress(MAKER_ADDRESSES.VAT);
const JUG = getAddress(MAKER_ADDRESSES.JUG);
const AUTO_LINE = getAddress(MAKER_ADDRESSES.DSS_AUTO_LINE);
const STUSDS = getAddress(STUSDS_ADDRESS);
const STUSDS_ABI = parseAbi([
  "function ilk() view returns (bytes32)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function chi() view returns (uint192)",
  "function rho() view returns (uint64)",
  "function str() view returns (uint256)",
  "function clip() view returns (address)",
]);
/** Sky's chainlog; its STUSDS entry must name STUSDS_ADDRESS for the strip to show. */
export const CHAINLOG_ADDRESS = "0xdA0Ab1e0017DEbCd72Be8599041a2aa3bA7e740F";
const CHAINLOG = getAddress(CHAINLOG_ADDRESS);
const CHAINLOG_ABI = parseAbi(["function getAddress(bytes32) view returns (address)"]);
const STUSDS_KEY = stringToHex("STUSDS", { size: 32 });
/** The clipper whose `Due` the strip reads; StUsds.clip() must name it. */
const CLIP = getAddress(MAKER_ADDRESSES.LOCKSTAKE_CLIPPER);
const CLIP_ABI = parseAbi(["function Due() view returns (uint256)"]);
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
const MULTICALL3_ABI = parseAbi(["function getCurrentBlockTimestamp() view returns (uint256)"]);

const VAT_ABI = parseAbi([
  "function ilks(bytes32) view returns (uint256 Art, uint256 rate, uint256 spot, uint256 line, uint256 dust)",
  "function Line() view returns (uint256)",
  "function debt() view returns (uint256)",
  "function wards(address) view returns (uint256)",
]);
const JUG_ABI = parseAbi([
  "function base() view returns (uint256)",
  "function ilks(bytes32) view returns (uint256 duty, uint256 rho)",
]);
const AUTO_LINE_ABI = parseAbi([
  "function ilks(bytes32) view returns (uint256 line, uint256 gap, uint48 ttl, uint48 last, uint48 lastInc)",
]);

const ZERO = BigInt(0);
const RAY = BigInt(10) ** BigInt(27);
const SECONDS_PER_YEAR = 31536000;
const rad = (x: bigint): number => Number(x) / 1e45;

/** One ilk at one head block. */
export interface MakerIlkHead {
  ilk: string;
  blockNumber: number;
  head?: PositionHeadStamp;
  collateralSymbol: string;
  /** Normalized debt `Art` (wad) and the rate accumulator (ray), decimal strings. */
  artRaw: string;
  rate: string;
  /** Art × rate, DAI (or USDS). */
  debtDai: number;
  /** The Vat's `line`, rad → DAI. */
  lineDai: number;
  /** What can be drawn now: max(0, min(line − debt, Vat.Line − Vat.debt)),
   *  the ilk's room clamped by the system's, DAI. */
  availableDai: number;
  /** The system's room, Vat.Line − Vat.debt, DAI (may be negative). */
  globalRoomDai: number;
  ceilingState: MakerCeilingState;
  /** The autoline's cap, where it runs. */
  maxLineDai: number | null;
  /** (Jug.base + duty) compounded over a year. Null where the Jug never inited the ilk. */
  stabilityFeeApr: number | null;
  /** The stUSDS strip: on the ilk stUSDS sets, where every strip call
   *  answered and the chainlog names the address read. */
  stusds: (StusdsStrip & { savingsRate: number | null }) | null;
}

/** The read: the ilk, `unknown` where the Vat has never inited it (rate 0),
 *  or `failed` where the chain did not answer. */
export type MakerIlkRead = { state: "ok"; ilk: MakerIlkHead } | { state: "unknown" } | { state: "failed" };

export async function loadMakerIlkFromChain(ilk: string): Promise<MakerIlkRead> {
  try {
    const client = headReadsClient();
    const b32 = stringToHex(ilk, { size: 32 });
    const [blockNumber, reads] = await Promise.all([
      client.getBlockNumber().then(Number),
      client.multicall({
        allowFailure: true,
        contracts: [
          { address: VAT, abi: VAT_ABI, functionName: "ilks", args: [b32] },
          { address: JUG, abi: JUG_ABI, functionName: "base" },
          { address: JUG, abi: JUG_ABI, functionName: "ilks", args: [b32] },
          { address: AUTO_LINE, abi: AUTO_LINE_ABI, functionName: "ilks", args: [b32] },
          { address: VAT, abi: VAT_ABI, functionName: "Line" },
          { address: VAT, abi: VAT_ABI, functionName: "debt" },
          { address: VAT, abi: VAT_ABI, functionName: "wards", args: [STUSDS] },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "ilk" },
          { address: CHAINLOG, abi: CHAINLOG_ABI, functionName: "getAddress", args: [STUSDS_KEY] },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "totalAssets" },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "totalSupply" },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "chi" },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "rho" },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "str" },
          { address: STUSDS, abi: STUSDS_ABI, functionName: "clip" },
          { address: CLIP, abi: CLIP_ABI, functionName: "Due" },
          { address: MULTICALL3, abi: MULTICALL3_ABI, functionName: "getCurrentBlockTimestamp" },
        ],
      }),
    ]);
    const [
      vatR,
      baseR,
      jugR,
      alR,
      globalLineR,
      globalDebtR,
      wardR,
      stusdsIlkR,
      chainlogR,
      totalAssetsR,
      totalSupplyR,
      chiR,
      rhoR,
      strR,
      clipR,
      dueR,
      tsR,
    ] = reads;
    if (
      vatR.status !== "success" ||
      baseR.status !== "success" ||
      globalLineR.status !== "success" ||
      globalDebtR.status !== "success"
    )
      return { state: "failed" };
    const [Art, rate, , line] = vatR.result;
    if (rate === ZERO) return { state: "unknown" };

    const debtRad = Art * rate;
    const debtDai = Number(debtRad / RAY) / 1e18;
    const lineDai = rad(line);
    // In rad, before any rounding: the ilk's room, clamped by the system's.
    const ilkRoom = line - debtRad;
    const globalRoom = globalLineR.result - globalDebtR.result;
    const room = ilkRoom < globalRoom ? ilkRoom : globalRoom;
    const al = alR.status === "success" ? alR.result : null;
    const autoOn = al != null && al[0] > ZERO;
    const duty = jugR.status === "success" ? jugR.result[0] : ZERO;
    const perSecond = Number(baseR.result + duty) / 1e27;
    // stUSDS counts as setting the line only where the chainlog's STUSDS
    // entry is the address the wards and ilk() reads asked.
    const chainlog = chainlogR.status === "success" ? chainlogR.result : null;
    const listed = chainlog != null && chainlog.toLowerCase() === STUSDS.toLowerCase();
    if (chainlog != null && !listed)
      console.error(`makerdao-ilk: chainlog STUSDS is ${chainlog}, not ${STUSDS}; no stUSDS state or strip`);
    const ceilingState = ceilingStateOf(ilk, autoOn, line, Art, {
      ward: listed && wardR.status === "success" && wardR.result === BigInt(1),
      ilk: stusdsIlkR.status === "success" ? hexToString(stusdsIlkR.result, { size: 32 }).replace(/\0+$/, "") : null,
    });
    const ok = <T>(r: { status: "success"; result: T } | { status: "failure" }): T | null =>
      r.status === "success" ? r.result : null;
    const strip = stusdsStripOf(
      ceilingState,
      STUSDS,
      CLIP,
      {
        chainlog,
        clip: ok(clipR),
        totalAssets: ok(totalAssetsR),
        totalSupply: ok(totalSupplyR),
        chi: ok(chiR),
        rho: ok(rhoR),
        str: ok(strR),
        due: ok(dueR),
        timestamp: ok(tsR),
      },
      {
        Art,
        rate,
        duty: jugR.status === "success" ? jugR.result[0] : null,
        jugRho: jugR.status === "success" ? jugR.result[1] : null,
      },
    );
    if (strip.strip == null && strip.error) console.error(`makerdao-ilk: no stUSDS strip for ${ilk}: ${strip.error}`);

    return {
      state: "ok",
      ilk: {
        ilk,
        blockNumber,
        head: serverHeadStampAt(MAINNET_CHAIN_ID, blockNumber),
        collateralSymbol: ilkToCollateralSymbol(ilk),
        artRaw: Art.toString(),
        rate: rate.toString(),
        debtDai,
        lineDai,
        availableDai: room > ZERO ? rad(room) : 0,
        globalRoomDai: rad(globalRoom),
        ceilingState,
        maxLineDai: autoOn ? rad(al[0]) : null,
        stabilityFeeApr: jugR.status === "success" && perSecond >= 1 ? Math.pow(perSecond, SECONDS_PER_YEAR) - 1 : null,
        stusds: strip.strip
          ? { ...strip.strip, savingsRate: compoundedYearlyRate(perSecondOf(BigInt(strip.strip.strRaw))) }
          : null,
      },
    };
  } catch (err) {
    rethrowAtBuild(err);
    console.error(`makerdao-ilk: chain read failed for ${ilk}`, err);
    return { state: "failed" };
  }
}
