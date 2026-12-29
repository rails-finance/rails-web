// The paths of rails-server's Uniswap-family at-block routes (lib/api/fetch-uniswap.ts reads
// them). Ethereum's Uniswap is asked without `chain`, as before; every other deployment names
// its chain. A position read always names its `version`: Base's V4 position route answers 400
// to a read that names none. Base answers V4 on its wallet and pair routes only when asked
// (`v4OnAsk`, ui-jobs 1011), so its wallet reads and its V4 pair reads send `versions=v3,v4`.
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

/** GET /api/at-block/<protocol>/position. Ethereum's Uniswap V4 asks for a burned position too
 *  (`burned=show`, ui-jobs 1230): a server that does not read the parameter answers it 404. */
export const positionPath = (version: UniswapVersion, id: string, protocol: UniProtocol, chainId: UniChainId) =>
  route(protocol, chainId, "position", {
    version,
    id,
    ...(protocol === "uniswap" && chainId === 1 && version === "v4" ? { burned: "show" } : {}),
  });

/** GET /api/at-block/<protocol>/pair; asks for V4 only for a V4 explorer's pair page. */
export const pairPath = (a: string, b: string, protocol: UniProtocol, chainId: UniChainId, version?: UniswapVersion) =>
  route(protocol, chainId, "pair", { a, b, ...(version === "v4" ? askV4(protocol, chainId) : {}) });

/** GET /api/at-block/<protocol>/positions */
export const positionsPath = (owner: string, protocol: UniProtocol, chainId: UniChainId) =>
  route(protocol, chainId, "positions", { owner: owner.toLowerCase(), ...askV4(protocol, chainId) });

/** Whether a wallet answer that asked for V4 left V4 unread: it says so (`v4Unread`), or it carries
 *  no V4 checkpoint, which is how the server answers V3 alone when its Base V4 flag is unset. */
export const v4NotRead = (asked: boolean, data: { v4Unread?: boolean; checkpoint?: unknown }): boolean =>
  asked && (data.v4Unread === true || data.checkpoint == null);
