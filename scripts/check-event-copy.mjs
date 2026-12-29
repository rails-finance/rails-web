/**
 * Static gate: every page with event cards gives each event a Copy for LLM
 * (ui-jobs 1244).
 *
 * A card copies its event where its page hands the cards over through
 * `copiedCards` (components/shared/event-copy-context.tsx), which the shared
 * `LendingPositionPage` and `LiquityV1PoolPositionPage` do for theirs. A page
 * that does neither fails here, unless it is listed below with its reason. A
 * listed page that is wired, or gone, fails too.
 *
 *   node scripts/check-event-copy.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAUSED = "a Base or Arbitrum page, and work on those is paused (ui-jobs 1252)";
const WITHOUT = {
  "components/protocol/liquity/position-page.tsx": "its card builds the text the event's .md route serves",
  "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx":
    "its rows open the Trove's event, whose page copies it",
  "components/protocol/aave-v3/aave-v3-pool-position-page.tsx": PAUSED,
  "components/protocol/aave-v4/aave-v4-base-spoke-view.tsx": PAUSED,
  "components/protocol/alchemix/alchemist-position-view.tsx": PAUSED,
  "components/protocol/compound/compound-wallet-page.tsx": PAUSED,
  "components/protocol/morpho-base/position-section.tsx": PAUSED,
  "components/protocol/morpho-base/vault-timeline.tsx": PAUSED,
  "app/(app)/base/basedollar/[collateralType]/[troveId]/trove-view.tsx": PAUSED,
  "app/(app)/base/moonwell/[wallet]/moonwell-base-view.tsx": PAUSED,
  "app/(app)/base/seamless/[wallet]/position-view.tsx": PAUSED,
};
/** A page's cards, one an event: `renderCard={(event, meta) =>`. A listing's take
 *  the row alone, and a picker's its props. */
const CARDS = /\brenderCard(?:=\{|: )(?:copiedCards\([\s\S]*?)?\(\w+, (?!props)\w+\) =>/;
const COPIES = /\bcopiedCards\(|<LendingPositionPage\b|<LiquityV1PoolPositionPage\b/;
const TELLS = /\bcopiedCards\(/;

/** A run drawn as one event's card is no `renderCard`'s, so its spec hands it over (`CopiedRun`). */
const ONE_CARD = /\basOneEvent: true\b/;

const files = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    return e.isDirectory() ? files(at) : at.endsWith(".tsx") ? [at] : [];
  });

const pages = [...files("app"), ...files("components")]
  .map((file) => ({ file, src: fs.readFileSync(path.join(ROOT, file), "utf8") }))
  .filter(({ src }) => CARDS.test(src));
const without = pages.filter(({ src }) => !COPIES.test(src)).map(({ file }) => file);
const bad = [
  ...without.filter((f) => !(f in WITHOUT)).map((f) => `its events have no Copy for LLM: ${f}`),
  ...Object.keys(WITHOUT)
    .filter((f) => !without.includes(f))
    .map((f) => `wired or gone, take it off the list: ${f}`),
  ...["position-page/lending-position-page.tsx"]
    .map((f) => `components/shared/${f}`)
    .concat("components/protocol/liquity/v1-pool-position-page.tsx")
    .filter((f) => !TELLS.test(fs.readFileSync(path.join(ROOT, f), "utf8")))
    .map((f) => `the shared page no longer copies its events: ${f}`),
];
const specs = [...files("components"), ...files("lib")].map((file) => ({
  file,
  src: fs.readFileSync(path.join(ROOT, file), "utf8"),
}));
bad.push(
  ...specs
    .filter(({ src }) => ONE_CARD.test(src) && !/<CopiedRun\b/.test(src))
    .map(({ file }) => `a transaction drawn as one card has no Copy for LLM: ${file}`),
);
console.log(
  `check:event-copy: ${pages.length} pages with event cards: ${pages.length - without.length} copy each event, ${without.length} listed without`,
);
for (const b of bad) console.log(`  ${b}`);
if (bad.length || pages.length === 0) process.exit(1);
