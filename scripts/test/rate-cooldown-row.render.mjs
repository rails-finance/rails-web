// Run by scripts/test/rate-cooldown-row.test.mjs through tsx (the row is .tsx
// and imports through `@/`): renders the rate-change cooldown row's open
// words and its Learn more's clocks with each deployment's terms, and prints
// the text as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OnChain } from "./family-links.providers.tsx";
import { RateCooldownBody, RateCooldownClocks } from "@/components/protocol/liquity-family/rate-cooldown-row";
import { rateCooldown } from "@/lib/liquity-v2/rate-cooldown";
import { LIQUITY_FAMILY_TERMS } from "@/lib/liquity/ltv";
import { liquityRateCooldownContent } from "@/lib/shared/learn-more-content";
import { EBISU_FORK } from "@/components/protocol/ebisu/ebisu-event-card";
import { ASYMMETRY_FORK } from "@/components/protocol/asymmetry/asymmetry-event-card";
import { BASEDOLLAR_FORK } from "@/components/protocol/basedollar/basedollar-event-card";

const DAY = 86_400;
const T0 = 1_760_000_000;
let n = 0;
const row = (op, timestamp, batchManager) => ({
  id: `e${++n}`,
  op,
  timestamp,
  blockNumber: timestamp / 12,
  txHash: `0x${n}`,
  batchManager,
});
const text = (el) =>
  renderToStaticMarkup(h(OnChain, { chainId: 1 }, el))
    .replace(/<[^>]*>/g, "")
    .replace(/&#x27;/g, "'");

// A batched Trove whose delegate changed the batch's rate after the join, and
// a Trove on its own whose rate changed.
const batched = rateCooldown(
  [
    row("openTrove", T0),
    row("setInterestBatchManager", T0 + 10 * DAY, "0xabc"),
    row("setBatchManagerAnnualInterestRate", T0 + 12 * DAY, "0xabc"),
  ],
  { now: T0 + 13 * DAY },
);
const solo = rateCooldown([row("openTrove", T0), row("adjustTroveInterestRate", T0 + 10 * DAY)], {
  now: T0 + 13 * DAY,
});

const out = {};
for (const [name, fork] of [
  ["liquity-v2", null],
  ["ebisu", EBISU_FORK],
  ["asymmetry", ASYMMETRY_FORK],
  ["basedollar", BASEDOLLAR_FORK],
]) {
  const terms = fork?.terms ?? LIQUITY_FAMILY_TERMS["liquity-v2"];
  const p = fork ? { family: "fork", fork } : { family: "liquity-v2", protocolName: "Liquity V2" };
  out[name] = {
    body: text(h(RateCooldownBody, { batched: false, terms, onLearnMore: () => {} })),
    batchedBody: text(h(RateCooldownBody, { batched: true, terms, onLearnMore: () => {} })),
    batchedClocks: text(h(RateCooldownClocks, { state: batched, terms, positionPath: "/t" })),
    soloClocks: text(h(RateCooldownClocks, { state: solo, terms, positionPath: "/t" })),
    intro: liquityRateCooldownContent(p, true).intro,
  };
}
process.stdout.write(JSON.stringify(out));
