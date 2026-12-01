// Run by scripts/test/polaris-map-hub.test.mjs through tsx (the page is .tsx
// and imports through `@/`): the Polaris map page for 0xc513…acc2 from its
// composed answer (polaris-map-hub.fixture.mjs), rendered on the server,
// printed as JSON with the model the page built.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { HolderStrip } from "@/components/shared/holder-strip";
import { walletSections } from "@/lib/wallet/wallet-sections";
import { MapPageTree, hubModelOf } from "./polaris-map-hub.tree.tsx";
import { composeHubAnswer, C513_TOKENS, withDeposit } from "./polaris-map-hub.fixture.mjs";

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const answer = composeHubAnswer(
  fx("map-c513.shape2-synthetic"),
  fx("moves-server-1ba3b480"),
  fx("hub-server-f7280c4e"),
  "map-c513",
  C513_TOKENS,
);
// The same answer read as a first page of a longer ledger: the PSM and POLAR
// links then count the newest rows.
const partial = { ...answer, total_rows: answer.total_rows + 5 };
// The shape-2 answer before rails-server f7280c4e: no protocol rows, held
// tokens, PSM legs or conversions.
const bare = { ...fx("map-c513.shape2-synthetic"), moves: fx("moves-server-1ba3b480")["map-c513"] };
// 0x38d7's answer with a synthetic Earn Pool deposit (withDeposit).
const places = withDeposit(fx("map-38d7.shape2-synthetic"));
// The wallet page's Polaris section for c513, as walletSections builds it.
const sections = walletSections(
  [
    {
      chain: 11155111,
      family: "polaris",
      familyName: "Polaris",
      positionId: "usdp:1",
      href: "/sepolia/polaris/usdp/1",
      status: "open",
      card: { kind: "polaris" },
      headRead: "read",
      usdOwnOracle: true,
    },
  ],
  { bands: true, address: answer.address },
);
const band = sections.find((x) => x.slug === "polaris")?.band ?? null;
process.stdout.write(
  JSON.stringify({
    html: renderToString(h(MapPageTree, { answer })),
    model: hubModelOf(answer),
    partialModel: hubModelOf(partial),
    bareModel: hubModelOf(bare),
    placesModel: hubModelOf(places),
    placesHtml: renderToString(h(MapPageTree, { answer: places })),
    walletStrip: band ? renderToStaticMarkup(h(HolderStrip, { ...band, scoped: true })) : null,
    answer,
  }),
);
