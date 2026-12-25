// An asset page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/asset-page/<name>.json in place of every read the page
// makes, on a Vercel preview and in local dev only (`railFixturesAllowed`); a
// name not listed, or a file made for another page, reads the backend. A file
// holds the answers as rails-server gives them (the roster, the daily store,
// the stored rounds and the prices now), the page they are for, and the time
// they stand at. The page is then worked out from them as from live ones.
//
// The explorers' lists that need a read (LlamaLend's markets, Pendle's, the
// symbols of Morpho's tokens) are left out of a fixture page.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { RouteNowAnswer } from "../shared/asset-prices-now";
import type { AssetRosterAnswer } from "../shared/asset-roster";
import type { DailyAnswer } from "./fetch-daily-prices";
import type { RoundsAnswer } from "./fetch-price-rounds";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const ASSET_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample"]);

/** The answers a fixture page is drawn from. */
export interface SavedAssetAnswers {
  /** The time the answers stand at, in unix seconds: the page's clock. */
  readAt: number;
  roster: AssetRosterAnswer;
  daily: DailyAnswer;
  rounds: RoundsAnswer;
  now: RouteNowAnswer;
}

/** The fixture file `name` names, or null. */
export function assetPageFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !ASSET_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/asset-page", `${name}.json`);
}

/** The fixture's answers where it was made for this explorer's page of this
 *  token; null otherwise, or where the file cannot be read. */
export async function readAssetPageFixture(
  file: string,
  protocol: string,
  token: string,
): Promise<SavedAssetAnswers | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as SavedAssetAnswers & { protocol?: string; token?: string };
    if (json.protocol !== protocol || json.token !== token.toLowerCase()) return null;
    const { readAt, roster, daily, rounds, now } = json;
    return { readAt, roster, daily, rounds, now };
  } catch {
    return null;
  }
}

/** The saved answer to an api path the Prices list's build reads. */
export function savedAnswer(saved: SavedAssetAnswers, apiPath: string): unknown {
  switch (apiPath.split("?")[0]) {
    case "/api/prices/assets":
      return { ...saved.roster, assets: [...saved.roster.assets, ...saved.roster.related] };
    case "/api/prices/daily":
      return saved.daily;
    case "/api/prices/rounds":
      return saved.rounds;
  }
  throw new Error(`the asset page's fixture holds no answer to ${apiPath}`);
}
