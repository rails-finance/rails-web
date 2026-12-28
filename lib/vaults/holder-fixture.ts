// The vault holder pages' fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/vault-holder/<file>.json in place of the page's reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads live. A file holds what the family's
// readers answered for one holder at one block (`facts`, `timeline`, its whole
// history packed as `events`) and the store's share price a day (`daily`), with
// the time it was captured. The page's block and its time are the file's.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { VaultHolderTimeline } from "../shared/vault-holder-timeline";
import {
  unpackEvents,
  vaultHolderData,
  type PackedEvents,
  type VaultHolderData,
  type VaultHolderFacts,
} from "./holder-data";

export type VaultHolderRoute = "yearn" | "aave" | "morpho";

/** The names `?fixture=` may take on each route, and each one's file
 *  (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const VAULT_HOLDER_FIXTURES: Record<VaultHolderRoute, Readonly<Record<string, string>>> = {
  yearn: { sample: "yearn", long: "yearn-long" },
  aave: { sample: "sgho", closed: "sgho-closed" },
  morpho: { sample: "morpho", open: "morpho-open", "unread-price": "morpho-unread-price" },
};

/** The fixture file `name` names on this route, or null. */
export function vaultHolderFixturePath(
  route: VaultHolderRoute,
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  const names = VAULT_HOLDER_FIXTURES[route];
  if (!name || !Object.hasOwn(names, name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/vault-holder", `${names[name]}.json`);
}

/** What `?fixture=` answers for this holder of this vault: null where it names
 *  no fixture and the page reads live, `data` null where the fixture was read
 *  for another holder, which is a 404. */
export async function vaultHolderFixture(
  route: VaultHolderRoute,
  search: Promise<{ fixture?: string | string[] }> | undefined,
  vault: string,
  holder: string,
): Promise<{ name: string; data: VaultHolderData | null } | null> {
  const asked = (await search)?.fixture;
  const name = Array.isArray(asked) ? asked[0] : asked;
  const file = vaultHolderFixturePath(route, name, process.env, process.cwd());
  return file ? { name: name!, data: await readVaultHolderFixture(file, vault, holder) } : null;
}

/** The fixture's page where it was read for this holder of this vault; null
 *  otherwise, or where the file cannot be read. */
async function readVaultHolderFixture(file: string, vault: string, holder: string): Promise<VaultHolderData | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const f = JSON.parse(await readFile(file, "utf8")) as {
      /** A made-up name its holder may be typed as. */
      name?: string;
      facts: VaultHolderFacts;
      timeline: Omit<VaultHolderTimeline, "events">;
      events: PackedEvents;
      daily: [day: number, raw: string, block: number][];
    };
    if (![f.facts.holder, f.name].includes(holder.toLowerCase()) || f.facts.vault.address !== vault.toLowerCase())
      return null;
    const events = unpackEvents(f.events);
    const daily = f.daily.map(([day, raw, block]) => ({ day, raw, block }));
    return vaultHolderData(f.facts, { ...f.timeline, events }, events, daily);
  } catch (err) {
    console.error("vault holder page fixture unreadable:", err);
    return null;
  }
}
