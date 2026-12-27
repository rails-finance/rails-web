// Polaris's split tokens, which have no artwork: each draws pETH's mark in its
// kind ring at every size (components/shared/token-kind-ring.tsx; ui-jobs 871),
// and the tip names the token. The token chip resolves them here
// by a testnet's address, or by symbol on the Polaris chain where a caller
// passes no address.

import type { TokenKindRing } from "@/components/shared/token-kind-ring";
import { POLARIS_CHAIN_ID, POLARIS_MARKETS } from "@/lib/polaris/asset-catalog";
import { polarisTokens, type PolarisTokenMeta } from "@/lib/polaris/contracts";
import { POLARIS_2026_08, POLARIS_DEPLOYMENTS } from "@/lib/polaris/deployments";

export interface PolarisRingedToken {
  ring: TokenKindRing;
  /** The token whose mark it draws. */
  base: PolarisTokenMeta;
  /** The icon's tooltip. */
  tip: string;
}

/** Each testnet's split tokens, the August one's first. */
const RINGED: [PolarisTokenMeta, PolarisRingedToken][] = POLARIS_DEPLOYMENTS.flatMap((d) => {
  const { peth: base, fpeth, vpeth, svpeth } = polarisTokens(d.contracts);
  return [
    [fpeth, { ring: "fpeth", base, tip: "fpETH, the floor part of pETH" }],
    [vpeth, { ring: "vpeth", base, tip: "vpETH, the part of pETH above the floor" }],
    [svpeth, { ring: "svpeth", base, tip: "svpETH, staked vpETH" }],
  ] satisfies [PolarisTokenMeta, PolarisRingedToken][];
});

const BY_ADDRESS = new Map(RINGED.map(([t, r]) => [t.address.toLowerCase(), r]));
const BY_SYMBOL = new Map(RINGED.map(([t, r]) => [t.symbol, r]));

/** Another testnet's pETH, USDp and GOLDp → the August token of the same name,
 *  whose address the artwork is filed under (public/icons/tokens). */
const ARTWORK = new Map(
  POLARIS_DEPLOYMENTS.filter((d) => d !== POLARIS_2026_08).flatMap(({ contracts: c }) => {
    const august = POLARIS_2026_08.contracts;
    return [
      [c.tokens.peth, august.tokens.peth],
      ...POLARIS_MARKETS.map((m) => [c.markets[m].stable, august.markets[m].stable]),
    ].map(([to, from]) => [to.toLowerCase(), from] as const);
  }),
);

/** The address a token's local artwork is filed under. */
export const artworkAddress = (address: string): string => ARTWORK.get(address.toLowerCase()) ?? address;

/** The ring and mark a Polaris split token draws, or undefined for any other
 *  token. */
export function polarisRingedToken(
  address: string | undefined,
  symbol: string,
  chainId: number,
): PolarisRingedToken | undefined {
  if (address) return BY_ADDRESS.get(address.toLowerCase());
  return chainId === POLARIS_CHAIN_ID ? BY_SYMBOL.get(symbol) : undefined;
}
