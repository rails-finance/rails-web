// The tokens Fluid's Supplying and Borrowing filters offer: each side's, over
// the vaults that hold a position, by address. A smart side is a pool's shares
// and names none.

export interface FluidToken {
  /** Lowercased; native ETH is Fluid's sentinel. */
  address: string;
  symbol: string;
}

export interface FluidTokens {
  supply: FluidToken[];
  borrow: FluidToken[];
}

export async function fetchFluidTokens(
  p: { baseUrl?: string; signal?: AbortSignal; headers?: HeadersInit } = {},
): Promise<FluidTokens> {
  const res = await fetch(`${p.baseUrl ?? ""}/api/fluid/tokens`, {
    cache: "no-store",
    signal: p.signal,
    headers: p.headers,
  });
  if (!res.ok) throw new Error(`fetchFluidTokens failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as FluidTokens;
}
