// The fork Trove pages' fixture switch (Ebisu, Asymmetry), a dev aid:
// `?fixture=<name>` reads scripts/fixtures/liquity-fork-trove-page/<fork>-<name>.json
// in place of the tail's backend reads and the branch's live read, on a Vercel
// preview and in local dev only (`railFixturesAllowed`); any other deployment,
// or a name not listed, reads the backend. A file holds the page's shapes:
// the Trove's row, its events, the live read, and the Trove they are for.
// scripts/fixtures/liquity-fork-trove-page/build.ts makes the files.

import path from "node:path";
import { railFixturesAllowed } from "../shared/rail-map/fixture";
import type { LiquityForkTroveChainResponse } from "../api/fetch-liquity-fork-position";
import type { ForkTroveTail } from "../shared/liquity-fork-trove-page-data";
import type { LiquityForkTroveSummaryLike } from "../../components/protocol/liquity-family/liquity-position-card";

/** The names each fork's `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const FORK_TROVE_FIXTURE_NAMES: Readonly<Record<"ebisu" | "asymmetry", readonly string[]>> = {
  ebisu: ["sample", "closed"],
  asymmetry: ["sample", "dormant", "delegate", "liquidated", "several"],
};

type Tail = ForkTroveTail<LiquityForkTroveSummaryLike>;

interface FixtureFile {
  collateralType: string;
  troveId: string;
  trove: Tail["trove"];
  events: NonNullable<Tail["events"]>;
  chain: LiquityForkTroveChainResponse | null;
}

export interface ForkTroveFixture {
  name: string;
  /** Null where the fixture was made for another Trove, or cannot be read. */
  tail: Tail | null;
  chain: LiquityForkTroveChainResponse | null;
}

/** The fixture `?fixture=` names; null where the page reads the backend. */
export async function readForkTroveFixture(
  fork: keyof typeof FORK_TROVE_FIXTURE_NAMES,
  asked: string | string[] | undefined,
  collateralType: string,
  troveId: string,
): Promise<ForkTroveFixture | null> {
  const name = Array.isArray(asked) ? asked[0] : asked;
  if (!name || !FORK_TROVE_FIXTURE_NAMES[fork].includes(name) || !railFixturesAllowed(process.env)) return null;
  const none = { name, tail: null, chain: null };
  try {
    const { readFile } = await import("node:fs/promises");
    const file = path.join(process.cwd(), "scripts/fixtures/liquity-fork-trove-page", `${fork}-${name}.json`);
    const json = JSON.parse(await readFile(file, "utf8")) as FixtureFile;
    if (json.collateralType !== collateralType || json.troveId !== troveId) return none;
    return {
      name,
      tail: { trove: json.trove, events: json.events, cutoffBlock: null, opening: null, missing: false, grouped: null },
      chain: json.chain,
    };
  } catch (err) {
    console.error("fork trove page fixture unreadable:", err);
    return none;
  }
}
