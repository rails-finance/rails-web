// Run by scripts/test/zero-dollars.test.mjs through tsx.
import { formatUsd } from "@/lib/shared/format-event";
import { fmtPositionUsd } from "@/components/shared/position-row";
import { fmtUsdWhole } from "@/lib/liquity/figure-format";
import { baseToUsd, rawToUsd } from "@/lib/aave-v3/position-state";

const AT = [0, 0.00004, 0.004, 0.01, 1234.56, -5, -0.004, Number.NaN, undefined, null];
const formats = Object.fromEntries(
  Object.entries({ formatUsd, fmtPositionUsd, fmtUsdWhole }).map(([k, f]) => [k, AT.map((v) => f(v))]),
);
console.log(
  JSON.stringify({
    formats,
    zero: rawToUsd("0", "100000000", 6),
    // 0.00004 USDC at $1.
    dust: rawToUsd("40", "100000000", 6),
    held: rawToUsd("2500123456", "100000000", 6),
    baseDust: baseToUsd("4000"),
    base: baseToUsd("1234567890"),
  }),
);
