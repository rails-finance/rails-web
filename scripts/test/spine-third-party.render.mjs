// Run by scripts/test/spine-third-party.test.mjs through tsx (the spine is
// .tsx and imports through `@/`): renders each spine server-side and prints the
// markup as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpineColumn } from "@/components/shared/spine-column";

const party = { externalParty: true, isLast: false };
const CASES = {
  noTokens: { ...party, tokens: undefined },
  emptyTokens: { ...party, tokens: [] },
  flow: { ...party, tokens: [{ symbol: "USDC", direction: "right", value: 1234 }] },
  check: { ...party, tokens: [{ symbol: "USDC", badge: "check" }] },
  liquidation: { ...party, icon: "warning", warningTone: "critical" },
  owner: { isLast: false, tokens: [{ symbol: "USDC", direction: "right", value: 1234 }] },
};
process.stdout.write(
  JSON.stringify(
    Object.fromEntries(Object.entries(CASES).map(([k, c]) => [k, renderToStaticMarkup(h(SpineColumn, c))])),
  ),
);
