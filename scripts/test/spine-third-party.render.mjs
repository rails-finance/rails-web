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
  // A row with a word (a timeline's), which draws its flows from the spine.
  wordHandover: { isLast: false, icon: "handover", pill: { words: "Transferred", tone: "owner" } },
  wordNothing: { isLast: false, tokens: [], pill: { words: "Cloned position", tone: "owner" } },
  wordParty: { ...party, tokens: [], pill: { words: "Transferred", tone: "owner" } },
  wordWarning: { isLast: false, icon: "warning", adverseLegs: [], pill: { words: "Liquidated", tone: "critical" } },
  wordFlow: {
    isLast: false,
    tokens: [{ symbol: "USDC", direction: "right", value: 1234 }],
    pill: { words: "Added", tone: "owner" },
  },
  wordMark: { isLast: false, icon: "emode", pill: { words: "E-Mode", tone: "owner", mark: "emode" } },
  owner: { isLast: false, tokens: [{ symbol: "USDC", direction: "right", value: 1234 }] },
};
process.stdout.write(
  JSON.stringify(
    Object.fromEntries(Object.entries(CASES).map(([k, c]) => [k, renderToStaticMarkup(h(SpineColumn, c))])),
  ),
);
