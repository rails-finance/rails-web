// The Polaris CDP page's fixture switch, a dev aid:
// `?fixture=<name>` reads scripts/fixtures/polaris-position-page/<name>.json
// in place of the index's reads and the live read, on a Vercel preview and in
// local dev only (`railFixturesAllowed`); any other deployment, or a name not
// listed, reads the backend. scripts/verify/build-polaris-page-fixtures.mjs
// writes the files from saved CDPs.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import path from "node:path";
import type { PolarisChainResponse } from "../api/fetch-polaris-position";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import { buildPolarisTimeline, type PolarisTimelineRow } from "../sources/api/polaris-timeline";
import type { PolarisMarket } from "./asset-catalog";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each):
 *  open CDPs in each market, one whose recorded debt is none, a repaid and a
 *  liquidated one, then live reads no saved CDP had: none, under the minimum,
 *  defensive mode, another minimum ratio, and a debt below zero. */
export const POLARIS_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "gold",
  "settled",
  "repaid",
  "liquidated",
  "unread",
  "below",
  "defensive",
  "other-minimum",
  "owed",
]);

/** The fixture file `name` names, or null. */
export function polarisPageFixturePath(
  name: string | null | undefined,
  env: RailFixtureEnv,
  cwd: string,
): string | null {
  if (!name || !POLARIS_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/polaris-position-page", `${name}.json`);
}

export interface PolarisPageFixture {
  rows: PolarisTimelineRow[];
  totalEvents: number;
  /** The live read; null where the fixture's did not answer. */
  chain: PolarisChainResponse | null;
  /** When the CDP was saved, in unix seconds. */
  now: number;
}

/** The fixture's reads where the file holds this CDP; null otherwise, or where
 *  the file cannot be read. */
export async function readPolarisPageFixture(
  file: string,
  market: PolarisMarket,
  id: string,
): Promise<PolarisPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as Partial<PolarisPageFixture> & {
      market?: string;
      id?: string;
    };
    if (json.market !== market || json.id !== id || !json.rows || json.now == null) return null;
    return {
      rows: json.rows,
      totalEvents: json.totalEvents ?? json.rows.length,
      chain: json.chain ?? null,
      now: json.now,
    };
  } catch (err) {
    console.error("polaris position page fixture unreadable:", err);
    return null;
  }
}

/** A page's `?fixture=`: null where it names none in force, else its events and
 *  live read, `events` null where the file holds another CDP. */
export async function polarisFixtureEvents(
  d: PolarisDeployment,
  searchParams: Promise<Record<string, string | string[] | undefined>> | undefined,
  market: PolarisMarket,
  id: string,
) {
  const raw = (await searchParams)?.fixture;
  const name = Array.isArray(raw) ? raw[0] : raw;
  const file = polarisPageFixturePath(name, process.env, process.cwd());
  if (!name || !file) return null;
  const saved = await readPolarisPageFixture(file, market, id);
  if (!saved) return { name, events: null };
  const { events } = buildPolarisTimeline(d, saved.rows, market, id, saved.totalEvents);
  return { name, events, chain: saved.chain, now: saved.now };
}
