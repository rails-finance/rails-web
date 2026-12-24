// Run by scripts/test/vault-group-units.test.mjs through tsx: a vault holder's
// group of like events, as its header sums it (lib/aave-vaults/timeline-runs.tsx),
// as its opened card sums it (components/shared/group-sheet.tsx over
// components/vaults/vault-sheet.tsx) and as each member's sheet states it.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { mergeGroupSheet } = await import("@/components/shared/group-sheet");
const { TimelineRunCard } = await import("@/components/shared/timeline-run-card");
const { vaultSheet } = await import("@/components/vaults/vault-sheet");
const { aaveVaultTimelineRuns, vaultEventToActivity } = await import("@/lib/aave-vaults/timeline-runs");

const prov = new Proxy({}, { get: () => () => ({ kind: "chain", summary: "A made-up figure." }) });

/** The element the run's folder draws its card with. */
const cardOf = (node) => (node.type === TimelineRunCard ? node : cardOf(node.props.children));
const figures = (sheet) =>
  sheet.sides[0].rows
    .filter((r) => !/interest/.test(r.key))
    .map((r) => ({ symbol: r.amount.symbol, text: r.amount.text, value: r.amount.value }));

const out = JSON.parse(process.argv[2]).map(({ kind, asset, share, shareDecimals, assetDecimals, rows, withheld }) => {
  const comesIn = kind === "deposit" || kind === "transfer-in";
  let held = comesIn ? 0n : rows.reduce((a, r) => a + BigInt(r.shares), 0n);
  const events = rows.map((r, i) => {
    const shares = comesIn ? BigInt(r.shares) : -BigInt(r.shares);
    held += shares;
    return {
      id: `0x${i}:1`,
      kind,
      txHash: `0x${i}`,
      blockNumber: 100 + i,
      timestamp: 1_760_000_000 + i,
      logIndex: 1,
      counterparty: kind.startsWith("transfer") ? "0x2" : null,
      sharesDelta: String(shares),
      balanceAfter: String(held),
      assets: kind.startsWith("transfer") ? null : r.assets,
      shareDecimals,
      assetDecimals,
      sharePriceAtBlock: String(10n ** BigInt(assetDecimals)),
    };
  });
  const [spec] = aaveVaultTimelineRuns(new Map(events.map((e) => [e.id, e])), {
    shareUnit: share,
    assetSymbol: asset,
    shareDecimals,
    assetDecimals,
  });
  const card = cardOf(
    spec.render(
      events.map((e) => vaultEventToActivity(e, 1, "0x1")),
      { isLast: true, children: [] },
    ),
  );
  const cards = events.map((event, i) => ({
    id: event.id,
    timestamp: event.timestamp,
    sheet: vaultSheet({
      event,
      earlier: events[i - 1],
      coords: { blockNumber: event.blockNumber, txHash: event.txHash },
      shareUnit: share,
      assetSymbol: asset,
      vaultAddress: "0x0",
      prov,
      withheld,
    }),
  }));
  const group = mergeGroupSheet(cards, "Group");
  return {
    header: card.props.aggregates.map((a) => ({ symbol: a.symbol, value: a.value })),
    group: group && figures(group),
    members: cards.map((c) => figures(c.sheet)),
  };
});
process.stdout.write(JSON.stringify(out));
