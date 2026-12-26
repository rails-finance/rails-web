// The endpoint a vault history's sweeps ran on, in the words an api answer
// states it in: a server variable's name stays on the server. Imports nothing,
// so scripts/test/logs-lane.test.mjs loads it directly.

const WORDS: Record<string, string> = {
  ALCHEMY_URL: "state endpoint",
  ETHEREUM_BACKFILL_RPC_URL: "log endpoint",
  BASE_BACKFILL_RPC_URL: "log endpoint",
  ETHEREUM_LOGS_RPC_URL: "wide-range log endpoint",
};

/** `env`: the variable the endpoint is read from. One with no words here is "endpoint". */
export const laneWords = (env: string): string => WORDS[env] ?? "endpoint";
