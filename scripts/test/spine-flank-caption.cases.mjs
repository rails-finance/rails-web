// The spines scripts/test/spine-flank-caption.test.mjs renders inside a
// timeline row (SpineRowContext with a `legsId`, so the column states its legs
// as spoken): rows of other families that pass no `flankCaptions`, whose
// markup was captured from the spine before the prop existed into
// scripts/fixtures/spine-flank-caption/expected.json (ui-jobs 881), and a pETH
// account row that passes it.
export const CASES = {
  liquityAdjust: {
    isLast: false,
    tokens: [
      { symbol: "WETH", address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", direction: "right", value: 2.5 },
      { symbol: "BOLD", direction: "left", value: 4200, popover: true },
    ],
  },
  aaveWithdraw: {
    isLast: true,
    tokens: [{ symbol: "USDC", direction: "left", value: 1234.5678, display: "1,234.57", unit: "USDC" }],
  },
  sparkSent: {
    isLast: false,
    tokens: [{ symbol: "DAI", direction: "right", value: 50, verb: "sent" }],
  },
  custody: {
    isLast: false,
    tokens: [{ symbol: "aUSDC", value: 10, badge: "send" }],
  },
};

/** A pETH Swap router buy: the pETH received on the left, the WETH paid on the right. */
export const PETH_ROW = {
  isLast: false,
  flankCaptions: { left: "to the wallet", right: "from the wallet" },
  tokens: [
    { symbol: "pETH", direction: "left", value: 30.02, display: "30.02" },
    { symbol: "WETH", direction: "right", value: 50, display: "50" },
  ],
};
