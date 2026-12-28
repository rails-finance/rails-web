// The Pendle position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/pendle-position-page/<name>.json in place of the
// page's backend read, on a Vercel preview and in local dev only
// (`railFixturesAllowed`); any other deployment, or a name not listed, reads
// the backend. A file holds the wallet's answer as `readPendleWallet` gives it
// and the market it is drawn for. All of it is made up.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { PendleWalletPositions } from "./types";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): PT and LP on the chart with YT left out, a matured market, a
 *  position left, one that nothing can be drawn for, and one whose PT balance
 *  was not read. */
export const PENDLE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "matured", "closed", "sent", "unread"]);

/** The fixture file `name` names, or null. */
export function pendleFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !PENDLE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/pendle-position-page", `${name}.json`);
}

/** What `?fixture=` answers: null where it names none and the page reads the
 *  backend, `data` null where the file is another position's or cannot be
 *  read, which is a 404. */
export async function pendleFixture(
  search: Promise<{ fixture?: string | string[] }> | undefined,
  wallet: string,
  market: string,
): Promise<{ name: string; data: PendleWalletPositions | null } | null> {
  const asked = (await search)?.fixture;
  const name = Array.isArray(asked) ? asked[0] : asked;
  const file = pendleFixturePath(name, process.env, process.cwd());
  if (!file) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as { market: string; data: PendleWalletPositions };
    return { name: name!, data: json.market === market && json.data.wallet === wallet ? json.data : null };
  } catch (err) {
    console.error("pendle position page fixture unreadable:", err);
    return { name: name!, data: null };
  }
}
