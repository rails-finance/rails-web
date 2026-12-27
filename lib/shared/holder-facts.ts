// What the page states about its holder beside the address: the ENS name, what
// the address is, and whether it is an IPOR Fusion vault. The server reads
// them beside the page's own reads and hands them over with the page (rails-ops
// ui-jobs 1212), so nothing is added to the heading after it has shown.
//
// `name` and `kind` are undefined where the read failed or had not answered in
// time: not known, which is not "no name" or "a plain wallet".

import type { AddressKind } from "../api/fetch-address-kind.ts";
import type { IporFusionVaultHit } from "../ipor-fusion/vault-lookup.ts";

export interface HolderFacts {
  /** Lower-cased. */
  address: string;
  chainId: number;
  /** The primary ENS name; null where the address has none. */
  name: string | null | undefined;
  kind: AddressKind | undefined;
  ipor: IporFusionVaultHit | null;
}

/** How long the page waits for the name and the kind once its own reads are
 *  done and the holder is known. */
export const HOLDER_FACTS_WAIT_MS = 150;

/** One holder's reads. Each answers undefined, or throws, where it failed. */
export interface HolderReaders {
  name: (address: string) => Promise<string | null | undefined>;
  kind: (address: string, chainId: number) => Promise<AddressKind | null | undefined>;
  ipor: (address: string, chainId: number) => IporFusionVaultHit | null;
}

export interface HolderFactsRead {
  /** Called when the page's own reads are done: what has answered, waiting
   *  `HOLDER_FACTS_WAIT_MS` at most from this call or from the holder being
   *  known, the later of the two. Null where there is no holder. */
  settle: () => Promise<HolderFacts | null>;
  /** Settles when every read has, late ones included; never rejects. */
  done: Promise<void>;
}

type Owner = string | null | undefined;

const ADDRESS = /^0x[0-9a-f]{40}$/;

/** Starts the reads as soon as `owner` is known: at once for an address, or
 *  when the page's read that names the holder answers. */
export function readHolderFacts(
  owner: Owner | Promise<Owner>,
  chainId: number,
  readers: HolderReaders,
  waitMs = HOLDER_FACTS_WAIT_MS,
): HolderFactsRead {
  const begin = (raw: Owner) => {
    const address = raw?.toLowerCase() ?? "";
    if (!ADDRESS.test(address)) return null;
    const facts: HolderFacts = {
      address,
      chainId,
      name: undefined,
      kind: undefined,
      ipor: readers.ipor(address, chainId),
    };
    const reads = Promise.allSettled([
      readers.name(address).then((n) => void (facts.name = n)),
      readers.kind(address, chainId).then((k) => void (facts.kind = k ?? undefined)),
    ]).then(() => undefined);
    return { facts, reads };
  };
  const started = owner instanceof Promise ? owner.then(begin).catch(() => null) : Promise.resolve(begin(owner));
  return {
    done: started.then((s) => s?.reads),
    settle: async () => {
      const s = await started;
      if (!s) return null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
      });
      await Promise.race([s.reads, late]);
      clearTimeout(timer);
      // A copy: a read that answers later does not change what the page states.
      return { ...s.facts };
    },
  };
}
