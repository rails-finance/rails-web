// The sentences lido-lend-export-words.test.mjs compares: each fixture event's
// as its open card draws them and as the copy words them, over every kind of
// row and what its log may leave out. Run through tsx.
import { readdirSync, readFileSync } from "node:fs";
import { drawnText, h, headSays, report } from "./export-words.mjs";

const { LidoLendEventCard } = await import("@/components/protocol/lido-lend/lido-lend-event-card");
const { OnEventPage } = await import("./family-links.providers");
const { tellLidoLendEvent } = await import("@/lib/lido-lend/export-events");
const { WETH_WSTETH_MARKET } = await import("@/lib/lido-lend/deployment");
const { lidoLendPageParts } = await import("@/lib/lido-lend/rows");

const DIR = "scripts/fixtures/lido-lend-position-page/";
const OTHER = `0x${"9".repeat(40)}`;
const wei = (n) => `${n}000000000000000000`;
const SIDE = {
  borrow: ["borrow", "repay", "supply_collateral", "withdraw_collateral", "liquidation", "settle"],
  lend: ["supply", "withdraw", "settle"],
  vault: [
    ...["vault_deposit", "vault_withdraw", "vault_transfer_in", "vault_transfer_out", "vault_transfer_self"],
    ...["vault_settle", "fallback_exit"],
  ],
  market: ["frozen", "unfrozen", "paused", "resumed", "supply_cap_set"],
  account: ["banned", "unbanned"],
};
const STEPS = ["collateral_activating", "collateral_activated", "collateral_dusted", "collateral_drained"];
const position = { activating: wei(7), dust: wei(1), activatingStart: "1796280707", activatingDelay: "7200" };
/** What a kind's log states: nothing, its fields, and them at the other ends. */
const details = (src) =>
  STEPS.includes(src)
    ? [
        null,
        { amount: wei(7), position },
        { amount: wei(7), position: { ...position, dust: "0", activatingStart: "0" } },
      ]
    : src === "liquidation"
      ? [null, { repaidAssets: wei(15), seizedAssets: wei(13) }]
      : src === "settle"
        ? [OTHER, WETH_WSTETH_MARKET.vault.address].map((lender) => ({
            ...{ lender, borrower: OTHER, receiver: OTHER, borrowAssetsCanceled: wei(5), seizedAssets: wei(4) },
          }))
        : src === "fallback_exit" || src === "vault_settle"
          ? [
              ["4", "2", "3"],
              ["4", "0", "0"],
              ["0", "2", "3"],
              ["0", "2", "0"],
            ].map(([paid, debt, seized]) => ({
              ...{ owner: OTHER, receiver: OTHER, sharesBurned: wei(6) },
              ...{ assetsWithdrawn: wei(paid), debtCanceled: wei(debt), collateralSeized: wei(seized) },
            }))
          : src === "paused"
            ? [{}, { duration: "1814400" }, { duration: "7200" }]
            : src === "supply_cap_set"
              ? [{}, { cap: "0" }, { cap: wei(500) }]
              : src.startsWith("vault_transfer")
                ? [{ value: wei(20) }, {}]
                : [{}];

/** The row as recorded, and as each kind on its side, holding something and nothing after. */
const shapes = (e) => {
  const at = (side, src, detail, after, who) => ({
    ...e,
    context: {
      ...e.context,
      riders: undefined,
      data: {
        ...e.context.data,
        ...{ side, src, detail, role: side === "lend" ? "lender" : "borrower" },
        ...{ coll: wei(3), borr: wei(2), supply: wei(2), vassets: wei(2), coll_after: after, vsh_after: after },
        ...{ debt_before: wei(2), debt_after: after },
        ...{ supply_value_before: side === "lend" ? wei(1) : null, supply_value_after: side === "lend" ? after : null },
        ...{ tx_from: who, caller: who },
      },
    },
  });
  const kinds = [
    ...Object.entries(SIDE).flatMap(([side, list]) => list.map((src) => [side, src])),
    ...STEPS.map((s) => ["borrow", s]),
  ];
  return [
    e,
    ...kinds.flatMap(([side, src]) =>
      details(src).flatMap((detail) =>
        [wei(9), "0"].flatMap((after) => [e.wallet, OTHER].map((who) => at(side, src, detail, after, who))),
      ),
    ),
  ];
};

/** The open card's bullets: its title's sentence, then the explanation's. */
const openBullets = (event) => {
  const said = drawnText(h(OnEventPage, null, h(LidoLendEventCard, { event })));
  const [, rest] = said.split("Explanation•");
  return [said.split("Event1 of 1")[0], ...(rest?.split("•") ?? [])];
};

const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const { positionId, positions, timeline } = JSON.parse(readFileSync(DIR + f, "utf8"));
  const tl = lidoLendPageParts(positionId.split("-")[1], positions, timeline).timeline;
  for (const e of tl.events)
    for (const [i, event] of shapes(e).entries()) {
      const said = tellLidoLendEvent(event, new Set());
      const page = openBullets(event);
      // The figures follow the last bullet with nothing between.
      const last = page.length - 1;
      const words = said.sentences;
      if (page[last].startsWith(words[last] ?? "\n")) page[last] = words[last];
      rows.push({
        id: `${f} ${e.id}, shape ${i}`,
        kind: event.context.data.src,
        page,
        words,
        title: said.title,
        event,
      });
    }
}

report(
  rows.map(({ event: _, ...r }) => r),
  {
    steps: rows.filter((r) => r.event.context.riders?.length).length,
    actors: [...new Set(rows.filter((r) => / · by 0x9999…9999$/.test(r.title)).map((r) => r.kind))].sort(),
    unnamed: rows
      .filter((_, i) => i % 5 === 0)
      .filter((r) => !headSays(h(LidoLendEventCard, { event: r.event }), r.title.replace(/ · by .*/, "")))
      .map((r) => r.title),
  },
);
