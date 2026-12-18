// The shape page's fixtures, in the standard's section order: one wallet per
// shape, Morpho's stack, then the CoW and Lido Lend wallets in their shapes.
// Pure, and imports only types and the fixtures.

import type { RailShapeFixture } from "./fixture";
import { CDP_FIXTURE } from "./cdp";
import { POOLED_FIXTURE } from "./pooled";
import { ISOLATED_FIXTURE } from "./isolated";
import { VAULTS_FIXTURE } from "./vaults";
import { COW_FIXTURE, SWAPS_FIXTURE } from "./swaps";
import { LIDO_LEND_FIXTURE, MORPHO_FIXTURE } from "./morpho-lido";

export const RAIL_SHAPE_FIXTURES: RailShapeFixture[] = [
  CDP_FIXTURE,
  POOLED_FIXTURE,
  ISOLATED_FIXTURE,
  VAULTS_FIXTURE,
  SWAPS_FIXTURE,
  MORPHO_FIXTURE,
  COW_FIXTURE,
  LIDO_LEND_FIXTURE,
];
