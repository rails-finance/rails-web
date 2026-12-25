// An About page's figures open their receipts: a <Prov> registers only inside a
// receipts scope (components/shared/provenance.tsx), so ProtocolInfoPage draws its
// text in one (components/shared/info-receipts-scope.tsx).
// Run: npm test
import "tsx";
import "../verify/lib/server-only-hook.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const load = async (p) => {
  const m = await import(p);
  return m.default ?? m;
};
const { ProtocolInfoPage } = await load("../../components/shared/protocol-info-page.tsx");
const { Prov } = await load("../../components/shared/provenance.tsx");

const info = { kind: "chain-derived", summary: "Vaults: 181." };
const page = () =>
  renderToStaticMarkup(
    h(ProtocolInfoPage, {
      session: "ipor-fusion",
      layer: {},
      tracks: h(Prov, { info }, "in the intro"),
      howItWorks: [h(Prov, { info, key: "how" }, "in how it works")],
      glossary: [{ term: "Vault", definition: "A vault.", sources: [{ label: "Docs", href: "https://example.org" }] }],
      views: [{ heading: "The roster", section: "vaults", body: h("p", null, h(Prov, { info }, "181 vaults")) }],
      guide: false,
      docs: { label: "Docs", href: "https://example.org" },
    }),
  );

test("a figure anywhere in an About page's text is inside a receipts scope", () => {
  const html = page();
  // The scope's own stamp (dev): a <Prov> outside one draws its text alone.
  for (const text of ["in the intro", "in how it works", "181 vaults"])
    assert.match(html, new RegExp(`data-prov-covered=""[^>]*>${text}`), text);
});
