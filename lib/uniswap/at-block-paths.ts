// The paths of rails-server's Uniswap-family at-block routes (lib/api/fetch-uniswap.ts reads
// them). Ethereum's Uniswap is asked without `chain`, as before; every other deployment names
// its chain. A position read always names its `version`: Base's V4 position route answers 400
// to a read that names none. Base answers V4 on its wallet and pair routes only when asked
// (`v4OnAsk`, ui-jobs 1011), so those reads send `versions=v3,v4`.
//
// Pure: scripts/test/uniswap-at-block-paths.test.mjs reads it.

import { uniDeployment, type UniChainId, type UniProtocol } from "./deployments";
import type { UniswapVersion } from "./types";

/** The route's path and its `chain` parameter, which Ethereum's Uniswap leaves out. */
const route = (protocol: UniProtocol, chainId: UniChainId, page: string, qs: Record<string, string>) => {
  const q = new URLSearchParams(protocol === "uniswap" && chainId === 1 ? qs : { chain: String(chainId), ...qs });
  return `/api/at-block/${protocol}/${page}?${q}`;
};

/** Whether the deployment's wallet and pair reads ask for V4 (Base). */
export const asksV4 = (protocol: UniProtocol, chainId: UniChainId): boolean =>
  uniDeployment(protocol, chainId).v4OnAsk === true;

const askV4 = (protocol: UniProtocol, chainId: UniChainId): Record<string, string> =>
  asksV4(protocol, chainId) ? { versions: "v3,v4" } : {};

/** GET /api/at-block/<protocol>/position */
export const positionPath = (version: UniswapVersion, id: string, protocol: UniProtocol, chainId: UniChainId) =>
  route(protocol, chainId, "position", { version, id });

/** GET /api/at-block/<protocol>/pair */
export const pairPath = (a: string, b: string, protocol: UniProtocol, chainId: UniChainId) =>
  route(protocol, chainId, "pair", { a, b, ...askV4(protocol, chainId) });

/** GET /api/at-block/<protocol>/positions */
export const positionsPath = (owner: string, protocol: UniProtocol, chainId: UniChainId) =>
  route(protocol, chainId, "positions", { owner: owner.toLowerCase(), ...askV4(protocol, chainId) });
