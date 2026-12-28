// The event-page titles event-titles.test.mjs compares: every saved Alchemix,
// LlamaLend and PWN event's first sentence as firstSentenceText reads it, and as
// each family's reader before it did. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import React, { isValidElement } from "react";

globalThis.React = React;
const { AmountText } = await import("@/components/shared/amount-text");
const { alchemixEventTeaser } = await import("@/lib/alchemix/event-sentence");
const { llamalendExplainerTeaser } = await import("@/lib/llamalend/explainer-clauses");
const { pwnExplainerTeaser } = await import("@/lib/pwn/explainer-clauses");
const { splitFirstSentence } = await import("@/lib/shared/explainer-prose");
const { formatCompact } = await import("@/lib/shared/format-compact");
const { firstSentenceText } = await import("@/lib/shared/sentence-words");
const { formatNumber } = await import("@/lib/utils/format");

/** The readers' one difference was how each wrote an AmountText. */
const before = (amount) => {
  const text = (node) => {
    if (node == null || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(text).join("");
    if (!isValidElement(node)) return "";
    if (amount && node.type === AmountText) return amount(node.props);
    const { children, address } = node.props;
    if (children == null && typeof address === "string") return `${address.slice(0, 6)}…${address.slice(-4)}`;
    return text(children);
  };
  return (teaser) =>
    (teaser != null &&
      text(splitFirstSentence(teaser).head)
        .replace(/\s+/g, " ")
        .replace(/\s+([.,;:)])/g, "$1")
        .trim()) ||
    null;
};

const FAMILIES = {
  alchemix: {
    dirs: ["alchemix-position-page", "alchemix-v2-position-page", "transmuter-position-page"],
    teaser: (e, rows) => alchemixEventTeaser(e, rows),
    was: before(({ value, format }) => (format === "compact" ? formatCompact(value) : formatNumber(value))),
  },
  llamalend: {
    dirs: ["llamalend-position-page"],
    teaser: (e) => {
      const ctx = e.context.data;
      const at = { txHash: e.txHash, blockNumber: e.blockNumber, controller: ctx.controller, user: e.wallet };
      return llamalendExplainerTeaser(ctx, at, null);
    },
    was: before(),
  },
  pwn: {
    dirs: ["pwn-position-page"],
    teaser: (e, rows) => {
      const { loanId, version } = e.context.data;
      const at = { txHash: e.txHash, blockNumber: e.blockNumber, loanId, version };
      const beside = rows.filter((x) => x.txHash === e.txHash);
      return pwnExplainerTeaser(e.context.data, at, beside, e);
    },
    was: before(({ value }) => formatNumber(value)),
  },
};

/** Every list of events a saved page holds. */
function lists(node, out = []) {
  if (Array.isArray(node)) {
    if (node[0]?.context?.protocol && node[0].txHash) out.push(node);
    else node.forEach((x) => lists(x, out));
  } else if (node && typeof node === "object") Object.values(node).forEach((x) => lists(x, out));
  return out;
}

const got = {};
for (const [family, { dirs, teaser, was }] of Object.entries(FAMILIES)) {
  const rows = [];
  const kinds = new Set();
  for (const dir of dirs)
    for (const f of readdirSync(`scripts/fixtures/${dir}`).filter((x) => x.endsWith(".json")))
      for (const events of lists(JSON.parse(readFileSync(`scripts/fixtures/${dir}/${f}`, "utf8"))))
        for (const e of events) {
          const node = teaser(e, events);
          kinds.add(e.actionType);
          rows.push({ id: `${dir}/${f} ${e.actionType}`, was: was(node), is: firstSentenceText(node) });
        }
  got[family] = {
    count: rows.length,
    kinds: [...kinds],
    none: rows.filter((r) => r.is == null).map((r) => r.id),
    differ: rows.filter((r) => r.was !== r.is),
  };
}
const Unknown = () => null;
got.hole = firstSentenceText(["It paid ", "5 DAI", React.createElement(Unknown, { key: "u" }), " to the pool"]);
process.stdout.write(JSON.stringify(got));
