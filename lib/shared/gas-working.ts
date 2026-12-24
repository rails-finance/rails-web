// How a transaction's gas cost is worked out, for its receipt: the gas used
// times the effective gas price, each stated (components/shared/event-price-row.tsx,
// lib/liquity/event-provenance.ts).

import type { ProvInput } from "@/components/shared/provenance";
import { PAUSED_CHAINS, type ChainId } from "./chains";
import { decimalProduct, formatExactDecimal, numberText, shiftDecimal } from "../utils/format";

/** The receipt's formula and rows. The gas price is the read one; where the
 *  source sends the cost and the gas used alone it is their quotient, and the
 *  receipt is `approximate`. A run's figure, and one with no gas used, states
 *  its cost alone: there is no single price to multiply by. A paused chain's
 *  receipt states no price: a rollup's cost can hold a fee beyond the product. */
export function gasWorking(
  gas: {
    eth: number;
    usd: number;
    gasUsed?: number;
    gasPriceWei?: string;
    run?: number | null;
  },
  chainId?: ChainId,
): { formula?: string; inputs: ProvInput[]; approximate?: true } {
  const used = gas.run != null && gas.run > 1 ? 0 : (gas.gasUsed ?? 0);
  const wei = gas.gasPriceWei != null && /^\d+$/.test(gas.gasPriceWei) ? gas.gasPriceWei : null;
  const inputs: ProvInput[] = [];
  const paused = chainId != null && PAUSED_CHAINS.includes(chainId);
  if (used > 0) inputs.push({ label: "gas used", value: used.toLocaleString("en-US"), kind: "chain" });
  if (used > 0 && !paused)
    inputs.push(
      wei != null
        ? {
            label: "effective gas price",
            value: `${formatExactDecimal(shiftDecimal(wei, 9))} gwei`,
            kind: "chain",
          }
        : {
            label: "effective gas price",
            value: `≈ ${numberText((gas.eth / used) * 1e9, { maximumSignificantDigits: 9 })} gwei`,
            kind: "derived",
            step: true,
            note: "worked out: the gas cost ÷ the gas used",
          },
    );
  const cost = used > 0 && wei != null && !paused ? decimalProduct([String(used), shiftDecimal(wei, 18)]) : null;
  inputs.push(
    cost != null
      ? { label: "gas cost", value: `${formatExactDecimal(cost)} ETH`, kind: "chain-derived", step: true }
      : { label: "gas cost", value: `${gas.eth} ETH`, kind: "chain" },
  );
  if (gas.usd > 0) inputs.push({ label: "USD", value: `$${gas.usd.toFixed(2)}`, kind: "chain-derived" });
  if (paused) return { formula: "gasUsed × effectiveGasPrice", inputs };
  return {
    ...(used > 0 ? { formula: "gas used × effective gas price" } : {}),
    inputs,
    ...(used > 0 && wei == null ? { approximate: true as const } : {}),
  };
}
