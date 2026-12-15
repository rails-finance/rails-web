import "server-only";

// The Lido wallet page's fixture switch, a dev aid: `?fixture=<name>` on
// /ethereum/lido/<wallet> reads scripts/fixtures/lido-history/<name>.json in
// place of the stake and history routes, on a Vercel preview and in local dev
// only (`railFixturesAllowed`); any other deployment, or a name not listed,
// reads the routes. The fixture carries the stake read too, so the page draws
// whole with no call to the api. Its `address` is the wallet it is made for.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { LidoHistoryRead } from "./history";
import type { LidoStakeRead } from "./types";

const NAMES = new Set(["sample"]);

/** The fixture file `name` names, or null. */
export function lidoHistoryFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !NAMES.has(name) || !railFixturesAllowed(env)) return null;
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
