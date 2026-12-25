// What the pages' own rule makes of a saved Aave-family life: its last life in
// the server's words (rails-server services/aave-family-last-life.ts). Its
// caller registers the "@/" resolver first.

/** `life` as fixtures/aave-family-last-lives.json.br saves it: `rows` are the
 *  stored rows with their chain balances, `swaps` the rows each paired swap is
 *  made of, `tokens` the decimals by reserve. */
export async function pageLastLife({ family, rows, swaps, tokens }) {
  const { aaveFamilyLastLife, statesChainBalances } = await import("@/lib/aave-family/last-life");
  const metas = new Map(
    Object.entries(tokens).map(([address, decimals]) => [
      address,
      { address, symbol: address.slice(2, 8), decimals, lt: null },
    ]),
  );
  const wallet = "0x00000000000000000000000000000000000000aa";
  // The pages read a life's lives from priced legs, so a liquidation needs its debt's price.
  const debtPrice = { debt_price_usd: "1", debt_price_source: "iaave-oracle" };
  const full = rows.map((r) => ({ amount: "1", wallet, market: "core", ...debtPrice, ...r }));
  let events;
  let lives;
  if (family === "spark") {
    const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
    const { sparkLives } = await import("@/lib/spark/lives");
    ({ events } = sparkRowsToEvents(full, wallet, metas));
    lives = statesChainBalances(events) ? sparkLives(events) : null;
  } else {
    const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
    const { aaveV3Lives } = await import("@/lib/aave-v3/flows-timeline");
    ({ events } = aaveV3RowsToEvents(merged(full, swaps), wallet, metas));
    lives = statesChainBalances(events) ? aaveV3Lives(events) : null;
  }
  const life = aaveFamilyLastLife(lives, events);
  if (!life) return null;
  const { peaks, ...rest } = life;
  return {
    ...rest,
    peaks: Object.entries(peaks).map(([key, { raw }]) => {
      const [side, reserve] = key.split(":");
      return { reserve, side: side === "debt" ? "borrow" : "supply", amount: raw };
    }),
  };
}

/** The rows as `/timeline?swaps=1` serves them: a paired swap is its given row,
 *  with the received one inside. */
function merged(rows, swaps) {
  const byKey = new Map(rows.map((r) => [r.event_key, r]));
  const gone = new Set();
  for (const { given, received, kind, leftovers } of swaps) {
    for (const key of [received, ...leftovers]) if (key) gone.add(key);
    const side = received ? byKey.get(received) : { event_key: null, action: "trade", reserve: null, amount: "1" };
    byKey.get(given).swap = {
      role: "given",
      kind,
      route: "paraswap",
      pair_event_key: received,
      exact: true,
      received: { ...side },
    };
  }
  return rows.filter((r) => !gone.has(r.event_key));
}
