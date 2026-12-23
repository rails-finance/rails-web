// A cToken-family account's lives (lib/aave-family/account-lives.ts), from the
// Lifetime flows replay (lib/shared/ctoken-flows.ts): after each row, every
// market's supply and debt as the rows left them. A market under a cent at
// its last price counts as empty, as the card's dust split does.
//
// Client-safe.

import { accountLives, type AccountLife } from "@/lib/aave-family/account-lives";
import type { CTokenFlowReplay } from "@/lib/shared/ctoken-flows";

/** Under a cent, a balance is dust. */
const DUST_USD = 0.01;
/** A balance in a market no row priced is held above this many tokens. */
const DUST_TOKENS = 1e-9;

export function ctokenLives(replay: CTokenFlowReplay): AccountLife[] {
  const held = new Map<string, { supply: number; debt: number; price: number }>();
  return accountLives(
    replay.replayed.map((r) => {
      const m = r.ev.market;
      const last = held.get(m);
      held.set(m, { supply: r.supply, debt: r.debt, price: r.price > 0 ? r.price : (last?.price ?? 0) });
      const holds = [...held.values()].some((b) =>
        b.price > 0 ? (b.supply + b.debt) * b.price >= DUST_USD : b.supply + b.debt > DUST_TOKENS,
      );
      return { timestamp: r.ev.ts, holds };
    }),
  );
}
