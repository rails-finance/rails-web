// The Sky Savings position page's fixture switch, a dev aid (ui-jobs 1033):
// `?fixture=<name>` reads scripts/fixtures/sky-savings-position-page/<name>.json
// in place of the page's backend reads and its drip read, on a Vercel preview
// and in local dev only (`railFixturesAllowed`); any other deployment, or a
// name not listed, reads the backend. A file holds the raw answers
// `loadSkyPosition` reads (`position`, `timeline`, `flowsDaily`, `rates`,
// `drip`) and the holder they were read for.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { loadSkyPosition } from "./position-page-data";
import type { SkyDrip, SkyEnvelope, SkyFlowDay, SkyPosition, SkyRates, SkyTimeline } from "./types";

type SkyPage = NonNullable<Awaited<ReturnType<typeof loadSkyPosition>>>;

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const SKY_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample"]);

/** The fixture file `name` names, or null. */
export function skyFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !SKY_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/sky-savings-position-page", `${name}.json`);
}

/** The fixture's page where it was read for this holder; null otherwise, or
 *  where the file cannot be read. */
export async function readSkyFixture(file: string, holder: string): Promise<SkyPage | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      holder?: string;
      position?: SkyEnvelope & { data: SkyPosition };
      timeline?: SkyEnvelope & {
        data: { events: SkyTimeline["events"]; marketNotes: SkyTimeline["marketNotes"] };
        pagination: { total: number };
      };
      flowsDaily?: { data?: { days?: SkyFlowDay[] } };
      rates?: SkyEnvelope & { data: Omit<SkyRates, keyof SkyEnvelope> };
      drip?: { block?: number; chi?: string; rho?: number };
    };
    if (json.holder?.toLowerCase() !== holder || !json.position || !json.timeline) return null;
    const { position, timeline, rates, drip } = json;
    const env = (e: SkyEnvelope): SkyEnvelope => ({ asOf: e.asOf, gate: e.gate, coverage: e.coverage });
    const dripAt: SkyDrip | null =
      drip?.block === position.asOf.block && drip.chi && drip.rho != null
        ? { chi: drip.chi, rho: drip.rho, readBy: "rails-server" }
        : null;
    return {
      position,
      timeline: {
        events: timeline.data.events,
        marketNotes: timeline.data.marketNotes,
        total: timeline.pagination.total,
        ...env(timeline),
      },
      days: json.flowsDaily?.data?.days ?? null,
      rates: rates ? { ...rates.data, ...env(rates) } : null,
      asOf: { ...position.asOf, drip: dripAt },
      firstAt: null,
    };
  } catch (err) {
    console.error("sky savings page fixture unreadable:", err);
    return null;
  }
}
