// Run by scripts/test/liquity-v2-sp-unread.test.mjs through tsx: the line in
// each state of the read, and the error a refused read throws. Prints them as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpLiquidationsUnread } from "@/components/protocol/liquity/sp-liquidations-unread";
import { spLiquidationsMiss } from "@/lib/liquity-v2/sp-liquidations";
import { readLiquityV2Sp } from "@/lib/sources/api/liquity-v2-sp";

const text = (read) =>
  renderToStaticMarkup(h(SpLiquidationsUnread, { read, ask: () => {} }))
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|");

const miss = async (status, body) => {
  globalThis.fetch = async () => new Response(body, { status });
  return readLiquityV2Sp("stability-pool/liquidations", {}).then(
    () => "answered",
    (e) => [e.name, e.status, e.reason, spLiquidationsMiss(e)],
  );
};

console.log(
  JSON.stringify({
    text: Object.fromEntries(["reading", "asking", "failed", "refused", "done"].map((r) => [r, text(r)])),
    refused: await miss(
      503,
      JSON.stringify({ error: "replay does not hold", reason: "a touch shares transaction 0xb9dd" }),
    ),
    gateway: await miss(503, "<html>unavailable</html>"),
    missing: await miss(404, JSON.stringify({ error: "deposit not found" })),
    bare: await miss(500, JSON.stringify({ error: "Internal server error" })),
  }),
);
