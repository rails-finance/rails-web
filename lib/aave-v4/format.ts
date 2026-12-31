// Shared number formatters for Aave V4 position surfaces. Lifted out of
// components/protocol/aave-v4/aave-v4-spoke-card.tsx so the listing card
// (AaveV4PositionListingCard) renders identical values to the detail card —
// same "< $0.01" rule, same HF rounding, same liq-price magnitude scaling.
// The dollar figures take the shared compact form (lib/shared/format-compact.ts).

import { formatCompactTitled } from "@/lib/shared/format-compact";
import { exactDifference } from "@/lib/shared/shown-usd";
import { formatUsdValue, numberText } from "@/lib/utils/format";
import { healthFactorProse, healthFactorText } from "@/lib/shared/health-factor-text";

// A compact dollar figure ("$575.4K", "$0.40") with its cents for the
// tooltip. Only dust collapses to "< $0.01", where the cents-rounding would
// lie ("$0.00" is worse than "< $0.01").
export function fmtUsd(n: number): { display: string; title: string } {
  if (n < 0.01) return { display: "< $0.01", title: "< $0.01" };
  const c = formatCompactTitled(n, { decimals: 2 });
  return { display: `$${c.display}`, title: `$${c.title}` };
}

// Signed USD for P&L-style figures (net interest carry). Unlike fmtUsd this
// keeps the sign and never collapses a negative to "< $0.01" (fmtUsd's `n <
// 0.01` guard would mis-handle −$46). Under a cent it reads "< $0.01", or
// "−< $0.01"; "$0.00" is zero alone. Intentionally NOT color-coded —
// the sign carries the meaning, as the health factor is never coloured.
export function fmtSignedUsd(n: number): { display: string; title: string } {
  const net = exactDifference(n);
  if (Math.abs(net) < 0.01) {
    const small = `${net < 0 ? "−" : ""}${formatUsdValue(Math.abs(net))}`;
    return { display: small, title: small };
  }
  const sign = n < 0 ? "−" : "+";
  const c = formatCompactTitled(Math.abs(n), { decimals: 2 });
  return { display: `${sign}$${c.display}`, title: `${sign}$${c.title}` };
}

// Compact token amount for interest figures — scales decimals to the magnitude
// so sub-unit interest (0.0312 ETH, 0.00041 WBTC) stays legible without
// underflowing to "0". Returns the bare number; callers append the symbol/icon.
export function fmtTokenAmount(n: number): string {
  const abs = Math.abs(n);
  if (abs === 0) return "0";
  if (abs >= 1_000) return numberText(n, { maximumFractionDigits: 0 });
  if (abs >= 1) return numberText(n, { maximumFractionDigits: 4 });
  const decimals = Math.min(8, Math.ceil(-Math.log10(abs)) + 2);
  return numberText(n, { maximumFractionDigits: decimals });
}

/** The Aave V4 and SparkLend health factor (lib/shared/health-factor-text.ts). */
export const hfLabelV4 = healthFactorText;
export const hfProseV4 = healthFactorProse;

/** A health factor this close above 1 (under 1% of collateral value to spare)
 *  is at the liquidation line: the runway rounds to 0%. */
export const AT_LINE_HF = 1.01;

/** A token amount on an Aave V4 event (T2 rows and the T3 prose), at the
 *  timeline header's precision: whole units from 1,000, four decimals from
 *  0.0001 up, more below that down to 0.000001, and "<0.000001" under it,
 *  never "0" for a non-zero amount. */
export function fmtV4Amount(v: string | number | undefined): string {
  if (v == null || v === "") return "0";
  const n = typeof v === "string" ? parseFloat(v) : v;
  if (!isFinite(n) || n === 0) return "0";
  const abs = Math.abs(n);
  if (abs < 0.000001) return n < 0 ? "−<0.000001" : "<0.000001";
  if (abs >= 1_000) return numberText(n, { maximumFractionDigits: 0 });
  const decimals = abs >= 0.0001 ? 4 : Math.min(6, Math.ceil(-Math.log10(abs)) + 1);
  return numberText(n, { maximumFractionDigits: decimals });
}

// Liq prices vary wildly: BTC at $100k vs USDC at $1. Scale formatting to the
// magnitude so we don't get either "$100,000.00" or "$0".
export function fmtLiqPrice(p: number): string {
  if (p < 0.01) return "< $0.01";
  if (p < 1) return "$" + p.toFixed(3);
  if (p < 100) return "$" + p.toFixed(2);
  if (p < 1_000) return "$" + p.toFixed(0);
  if (p < 1_000_000) return "$" + (p / 1000).toFixed(p < 10_000 ? 2 : 1) + "K";
  return "$" + (p / 1_000_000).toFixed(2) + "M";
}
