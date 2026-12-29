// Aave V4 on Ethereum and Base, for the wallet view (decisions 0050 step 3 and
// 0071; SERVER-ONLY). The card is the family's spoke-positions listing row, as
// rails-server's route answers it and the listing proxies pass it on
// unchanged, so no builder runs.

import type { AaveV4SpokePositionRow } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { hfLabelV4 } from "@/lib/aave-v4/format";
import { aaveV4ListedHealth, aaveV4RowAtLastEvent, healthUnpricedWhy } from "@/lib/aave-v4/stale-row";
import { BASE_CHAIN_ID, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import type { WalletPosition, WalletPositionStatus } from "@/lib/wallet/types";
import {
  amountText,
  bufferFromHealth,
  historyBase,
  opt,
  plural,
  storeStamp,
  type WalletSummaryRow,
} from "@/lib/wallet/summary-row";
import type { FamilyModule } from "./module";

/** "$2.1M": a peak in dollars, for the History table. */
const usdText = (n: number | null | undefined) => (n != null && n > 0 ? `$${amountText(n, null)}` : undefined);

function sizeOf(supply: string | undefined, debt: string | undefined) {
  if (!supply && !debt) return {};
  return { size: [supply ?? "nothing supplied", debt].filter(Boolean).join(" / "), sizeNote: "highest recorded" };
}

const liquidations = (n: number | null | undefined) => (n != null && n > 0 ? plural(n, "liquidation") : undefined);

const asStatus = (s: WalletSummaryRow["status"]): WalletPositionStatus => s;

/** The risk fields of a stored row, as its card works them out; none without
 *  debt. A debt with no health factor draws a dash with its reason, and no
 *  verdict. */
function healthOf(row: AaveV4SpokePositionRow, lane: "ethereum" | "base") {
  const health = aaveV4ListedHealth(aaveV4RowAtLastEvent(row), lane === "base" ? "aave-v4-base" : "aave-v4");
  if (health.is === "none") return {};
  if (health.is !== "figure")
    return {
      riskFigure: {
        value: NO_FIGURE,
        label: "Health factor",
        limit: health.is === "unpriced" ? healthUnpricedWhy(health.symbols) : "Not read.",
      },
    };
  return {
    buffer: bufferFromHealth(health.hf),
    riskFigure: {
      value: `${row.chainHfStale ? "~" : ""}${hfLabelV4(health.hf)}`,
      label: "Health factor",
      limit: "Can be liquidated below 1.",
    },
    liquidatable: health.hf < 1,
  };
}

// ── Aave V4, Ethereum and Base ──────────────────────────────────────────────

function aaveV4Lane(lane: "ethereum" | "base"): FamilyModule {
  const chain: ChainId = lane === "ethereum" ? MAINNET_CHAIN_ID : BASE_CHAIN_ID;
  const oracle = lane === "ethereum" ? "Aave V4 oracle" : "Aave V4 Base oracle";
  return {
    id: lane === "ethereum" ? "aave-v4" : "aave-v4-base",
    name: "Aave V4",
    chain,
    summaryChain: lane,
    summaryFamily: "aave-v4",
    async shape(rows) {
      return rows.map((r): WalletPosition => {
        const row = r.card as AaveV4SpokePositionRow;
        const status = asStatus(r.status);
        const base: WalletPosition = {
          chain,
          family: "aave-v4",
          familyName: "Aave V4",
          market: row.spokeName ?? opt(r.market),
          positionId: r.positionId,
          href: r.href,
          status,
          card: { kind: "aave-v4", lane, row, storedAtBlock: opt(r.readBlock) },
          collateralUsd: opt(r.collateralUsd),
          debtUsd: opt(r.debtUsd),
          usdSource: r.usdSource ?? oracle,
          usdOwnOracle: r.collateralUsd != null || r.debtUsd != null,
          headRead: "none",
          ...storeStamp(r),
        };
        if (status !== "open") {
          return {
            ...base,
            history: {
              ...historyBase(r),
              ...sizeOf(usdText(row.peakSupplyUsd), usdText(row.peakDebtUsd)),
              result: liquidations(row.liquidationCount),
            },
          };
        }
        return { ...base, ...healthOf(row, lane), headRead: "stored" };
      });
    },
  };
}

export const aaveV4Ethereum = aaveV4Lane("ethereum");
export const aaveV4Base = aaveV4Lane("base");
