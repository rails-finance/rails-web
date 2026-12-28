// The Balancer V3 position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/balancer-position-page/<name>.json in place of the
// page's backend reads, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds one wallet's position and the values per BPT at its
// events, each as rails-server gives it. All of it is made up.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { BalPositionRead, BalShareValues } from "./types";

export interface BalFixture {
  position: BalPositionRead;
  /** Null where the read behind them failed. */
  values: BalShareValues | null;
}

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): two tokens with a stake, a four-token pool in recovery mode
 *  whose newest event is not in the index, a position left, one that nothing
 *  can be drawn for and whose values were not read, and an answer from before
 *  the api served the whole history, which keeps the card and table. */
export const BALANCER_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "many", "closed", "gaps", "before"]);

/** The fixture file `name` names, or null. */
export function balancerFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !BALANCER_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/balancer-position-page", `${name}.json`);
}

/** What `?fixture=` answers: null where it names none and the page reads the
 *  backend, `data` null where the file is another position's or cannot be
 *  read, which is a 404. */
export async function balancerFixture(
  search: Promise<{ fixture?: string | string[] }> | undefined,
  pool: string,
  wallet: string,
): Promise<{ name: string; data: BalFixture | null } | null> {
  const asked = (await search)?.fixture;
  const name = Array.isArray(asked) ? asked[0] : asked;
  const file = balancerFixturePath(name, process.env, process.cwd());
  if (!file) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const data = JSON.parse(await readFile(file, "utf8")) as BalFixture;
    const { position: p } = data;
    const same = p.pool.toLowerCase() === pool.toLowerCase() && p.wallet.toLowerCase() === wallet.toLowerCase();
    return { name: name!, data: same ? data : null };
  } catch (err) {
    console.error("balancer position page fixture unreadable:", err);
    return { name: name!, data: null };
  }
}
