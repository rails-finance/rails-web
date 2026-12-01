// An endpoint is asked which chain it serves before its first answer is used
// (ui-jobs 932).
// ----------------------------------------------------------------------------
// A state URL pointed at the wrong network answers every call: contracts that
// have no code there return empty data, and a reader that maps a failed call
// to 0 would state zeros as current. `chainIdChecked` wraps a transport so the
// first request through it is preceded by one `eth_chainId`, compared with the
// id of the chain the client was built for. A match is cached for the life of
// the client; a mismatch is cached too, and every request then throws
// `ChainMismatchError`, which each reader takes as "not read". A check that
// fails to answer is not cached: the request throws its error and the next
// request asks again.
//
// `eth_chainId` itself passes through unchecked. Imports nothing through `@/`
// and is not server-only, so a test loads it directly.

import type { Transport } from "viem";

export class ChainMismatchError extends Error {
  readonly expected: number;
  readonly answered: number;
  constructor(expected: number, answered: number) {
    super(`RPC endpoint for chain ${expected} answered eth_chainId ${answered}; its reads are not used`);
    this.name = "ChainMismatchError";
    this.expected = expected;
    this.answered = answered;
  }
}

/** Wrap `inner` so its answers are used only once the endpoint has said it
 *  serves the client's chain. A client built without a chain is passed
 *  through. The URL never appears in the error. */
export function chainIdChecked(inner: Transport): Transport {
  return (params) => {
    const transport = inner(params);
    const expected = params.chain?.id;
    if (expected == null) return transport;
    let verdict: Promise<void> | null = null;
    const check = (): Promise<void> => {
      if (!verdict) {
        const pending = (transport.request({ method: "eth_chainId" }) as Promise<unknown>).then((hex) => {
          const answered = Number(BigInt(String(hex)));
          if (answered !== expected) throw new ChainMismatchError(expected, answered);
        });
        verdict = pending;
        pending.catch((error) => {
          if (!(error instanceof ChainMismatchError) && verdict === pending) verdict = null;
        });
      }
      return verdict;
    };
    const request = (async (args: Parameters<typeof transport.request>[0], options?: unknown) => {
      if (args.method !== "eth_chainId") await check();
      return transport.request(args, options as never);
    }) as typeof transport.request;
    return { ...transport, request };
  };
}
