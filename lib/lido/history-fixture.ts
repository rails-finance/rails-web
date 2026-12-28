import "server-only";

// The Lido wallet page's fixture switch, a dev aid: `?fixture=<name>` on
// /ethereum/lido/<wallet> reads scripts/fixtures/lido-history/<name>.json in
// place of the stake and history routes, on a Vercel preview and in local dev
// only (`railFixturesAllowed`); any other deployment, or a name not listed,
// reads the routes. The fixture carries the stake read too, so the page draws
// whole with no call to the api. Its `address` is the wallet it is made for.
// `sample` is made up; `position` is one wallet's answers, read at its `capturedAt`.
// The event page (/ethereum/lido/<wallet>/event/<id>?fixture=<name>) finds its
// row among the fixture's rows; any other id answers as the route's 404.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { eventRowId, type LidoHistoryEventAnswer, type LidoHistoryEventKey, type LidoHistoryRead } from "./history";
import type { LidoStakeRead } from "./types";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const LIDO_HISTORY_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample", "position"]);

/** The fixture file `name` names, or null. */
export function lidoHistoryFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !LIDO_HISTORY_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/lido-history", `${name}.json`);
}

export interface LidoHistoryFixture {
  address: string;
  stake: LidoStakeRead;
  history: LidoHistoryRead;
}

/** The fixture, or null where the file cannot be read (a build that did not
 *  trace it). */
export async function readLidoHistoryFixture(file: string): Promise<LidoHistoryFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as LidoHistoryFixture;
    return { ...json, address: json.address.toLowerCase() };
  } catch (err) {
    console.error("lido history fixture unreadable:", err);
    return null;
  }
}

/** The event route's answer, from the fixture's rows. */
export function fixtureEventAnswer(fixture: LidoHistoryFixture, key: LidoHistoryEventKey): LidoHistoryEventAnswer {
  const id = eventRowId(key);
  const row = fixture.history.rows.find((r) => eventRowId(r) === id);
  if (!row) return { kind: "missing" };
  const { chainId, owner, checkpoint } = fixture.history;
  return { kind: "ok", data: { chainId, owner, checkpoint, row } };
}
