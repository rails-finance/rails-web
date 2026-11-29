// Live state of ONE MakerDAO ilk, for its page (/ethereum/makerdao/ilks/<ilk>,
// ui-jobs 893): the Vat's slot, the fee, the autoline entry, the system's
// Line and debt, whether stUSDS is a Vat ward and which ilk it sets, in one
// multicall beside the block number. The system loader (makerdao-system.ts)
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

const VAT = getAddress(MAKER_ADDRESSES.VAT);
const JUG = getAddress(MAKER_ADDRESSES.JUG);
const AUTO_LINE = getAddress(MAKER_ADDRESSES.DSS_AUTO_LINE);
const STUSDS = getAddress(STUSDS_ADDRESS);
const STUSDS_ABI = parseAbi(["function ilk() view returns (bytes32)"]);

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
        ],
      }),
    ]);
    const [vatR, baseR, jugR, alR, globalLineR, globalDebtR, wardR, stusdsIlkR] = reads;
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
        ceilingState: ceilingStateOf(ilk, autoOn, line, Art, {
          ward: wardR.status === "success" && wardR.result === BigInt(1),
          ilk:
            stusdsIlkR.status === "success" ? hexToString(stusdsIlkR.result, { size: 32 }).replace(/\0+$/, "") : null,
        }),
        maxLineDai: autoOn ? rad(al[0]) : null,
        stabilityFeeApr: jugR.status === "success" && perSecond >= 1 ? Math.pow(perSecond, SECONDS_PER_YEAR) - 1 : null,
      },
    };
  } catch (err) {
    rethrowAtBuild(err);
    console.error(`makerdao-ilk: chain read failed for ${ilk}`, err);
    return { state: "failed" };
  }
}
