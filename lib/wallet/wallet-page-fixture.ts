// The wallet page's fixture switch, a dev aid: `?fixture=<name>` reads
// scripts/fixtures/wallet-page/<name>.json in place of the page's reads, on a
// Vercel preview and in local dev only (`railFixturesAllowed`); any other
// deployment, or a name not listed, reads the backend.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { CowWalletEntry } from "../cow/types";
import { walletElsewhere, type PendleHeld, type WalletElsewhere } from "./elsewhere";
import { firstProtocol } from "./position-protocol";
import type { WalletLiquidity, WalletRead } from "./types";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts
 *  opens each): `sample` holds nine positions over six explorers,
 *  `troves` Liquity V2 Troves of every status with three deposits,
 *  `protocols` made-up positions of each other protocol whose wallet page draws a table, and the
 *  last five a wallet with no protocol to draw: liquidity, CoW trades, both,
 *  both with two reads that failed, and Pendle positions alone. */
export const WALLET_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "troves",
  "protocols",
  "liquidity",
  "trades",
  "liquidity-and-trades",
  "read-failed",
  "pendle",
]);

/** The fixture file `name` names, or null. */
export function walletPageFixturePath(name: string | null, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !WALLET_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/wallet-page", `${name}.json`);
}

export interface WalletPageFixture {
  address: string;
  ensName: string | null;
  read: WalletRead;
  cow: CowWalletEntry | null;
  /** The trades did not answer. */
  cowFailed?: true;
  /** What the Pendle read answers; absent, the wallet holds none. */
  pendle?: PendleHeld;
  liquidity: WalletLiquidity | null;
}

/** The fixture's answers where they are this wallet's, narrowed to `protocol`
 *  or, with none asked for, to the first in the panel; null otherwise, or where the file cannot be read. */
export async function readWalletPageFixture(
  file: string,
  address: string,
  asked?: string,
): Promise<(WalletPageFixture & { elsewhere: WalletElsewhere }) | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as WalletPageFixture;
    if (json.address !== address) return null;
    const elsewhere = walletElsewhere(
      address,
      json.liquidity,
      { entry: json.cow, failed: json.cowFailed ?? false },
      [],
    );
    const first = asked ? null : firstProtocol(json.read.trail ?? [], address);
    const protocol = asked ?? first?.protocol;
    if (!protocol) return { ...json, elsewhere };
    const positions = json.read.positions.filter((p) => p.family === protocol);
    const read = { ...json.read, protocol, positions, ...(first ? { chosen: { vault: first.vault } } : {}) };
    return { ...json, cow: null, liquidity: null, read, elsewhere };
  } catch (err) {
    console.error("wallet page fixture unreadable:", err);
    return null;
  }
}
