// How one address used SparkLend on Ethereum, as a rail map (ui-jobs 963):
// Aave V3's model (lib/aave-v3/rail-map.ts) on SparkLend's deployment
// (lib/spark/rail-map-family.ts). The rail answer (GET
// /api/spark/rail/<address>) is in Aave V3's contract with markets
// ["spark"], so Aave V3's adapter reads it.
//
// Pure, and imports nothing through `@/`, so scripts/test loads it directly.

import type { RailModel } from "../shared/rail-map/types";
import {
  aaveRailAnswer,
  aaveRailAnswerReserves,
  buildAaveRailModel,
  type AaveRailAnswer,
  type AaveRailContext,
} from "../aave-v3/rail-map";
import { SPARK_RAIL } from "./rail-map-family";

/** The adapter: SparkLend's rail answer as the map reads it. */
export const sparkRailAnswer = (json: unknown): AaveRailAnswer => aaveRailAnswer(json, SPARK_RAIL);

/** Every reserve the answer names, for the reserves list. */
export const sparkRailAnswerReserves = (a: AaveRailAnswer, symbolOf: (address: string) => string) =>
  aaveRailAnswerReserves(a, symbolOf, SPARK_RAIL);

/** The address's SparkLend rail map; with `tx`, that one transaction's. */
export const buildSparkRailModel = (
  a: AaveRailAnswer,
  ctx: Omit<AaveRailContext, "deployment">,
  opts: { tx?: string | null } = {},
): RailModel => buildAaveRailModel(a, { ...ctx, deployment: SPARK_RAIL }, opts);
