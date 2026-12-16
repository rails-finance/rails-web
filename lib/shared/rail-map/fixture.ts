// The rail maps' fixture gate (ui-jobs 963): where a map may read its
// made-up answers (scripts/fixtures/<family>-rail-map/) in place of its
// route. Morpho's, SparkLend's, Aave V4's and Compound V3's maps read it
// (lib/morpho/rail-map-fixture.ts, lib/spark/rail-map-fixture.ts,
// lib/aave-v4/rail-map-fixture.ts on Ethereum and Base,
// lib/compound-v3/rail-map-fixture.ts on Ethereum, Base and Arbitrum). Pure, and
// imports nothing through `@/`. A page that drew a fixture's answer also sets
// the client's fixture context (components/shared/page-fixture.tsx), so its
// client reads make no request.

export type RailFixtureEnv = Record<string, string | undefined>;

/** Whether this deployment may read fixtures: a Vercel preview, or `next dev`.
 *  Production never does, and neither does a plain `next build` / `next start`
 *  (`NODE_ENV` "production" with no `VERCEL_ENV`). */
export const railFixturesAllowed = (env: RailFixtureEnv): boolean =>
  env.VERCEL_ENV === "preview" || env.NODE_ENV === "development";
