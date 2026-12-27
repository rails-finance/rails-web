// What the page states about its holder beside the address: the ENS name, what
// the address is, and whether it is an IPOR Fusion vault. The server reads
// them beside the page's reads and hands them over with the page (rails-ops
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

/** How long the page waits for the name and the kind once its reads are
 *  done and the holder is known. */
export const HOLDER_FACTS_WAIT_MS = 150;

type Kind = AddressKind | null | undefined;

/** One holder's lookups. Each answers undefined, or throws, where it failed. */
export interface HolderReaders {
  /** What Rails already holds. */
  held: {
    name: (address: string) => Promise<string | null | undefined>;
    kind: (address: string, chainId: number) => Promise<Kind>;
  };
  /** The chain, for what Rails does not hold. Asked once the page has found
   *  its position, so an address that has none is neither read nor stored. */
  chain: {
    name: (address: string) => Promise<string | null | undefined>;
    kind: (address: string, chainId: number) => Promise<Kind>;
  };
  ipor: (address: string, chainId: number) => IporFusionVaultHit | null;
}

export interface HolderFactsRead {
  /** Called when the page's reads are done, with whether they found the
   *  position: what has answered, waiting `HOLDER_FACTS_WAIT_MS` at most from
   *  this call or from the holder being known, the later of the two. Null
   *  where there is no holder. */
  settle: (found: boolean) => Promise<HolderFacts | null>;
  /** For after the response: ends when every lookup has, late ones included.
   *  A page that never settled found no position. Never rejects. */
  finish: () => Promise<void>;
}

type Owner = string | null | undefined;

const ADDRESS = /^0x[0-9a-f]{40}$/;

/** Whether a page's reads found its position: its row, or any event of it. */
export const foundPosition = (tail: { position?: unknown; events?: readonly unknown[] | null }): boolean =>
  tail.position != null || (tail.events?.length ?? 0) > 0;

/** Starts the lookups at once for an address. A function gives the owner the
 *  page's read names: they start when it answers, and the position is found. */
export function readHolderFacts(
  owner: Owner | (() => Owner | Promise<Owner>),
  chainId: number,
  readers: HolderReaders,
  waitMs = HOLDER_FACTS_WAIT_MS,
): HolderFactsRead {
  let say: (found: boolean) => void = () => {};
  const found = new Promise<boolean>((resolve) => {
    say = resolve;
  });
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
    const known = async <T>(held: Promise<T | undefined>, chain: () => Promise<T | undefined>) => {
      const answer = await held.catch(() => undefined);
      return answer !== undefined || !(await found) ? answer : chain();
    };
    const reads = Promise.allSettled([
      known(readers.held.name(address), () => readers.chain.name(address)).then((n) => void (facts.name = n)),
      known<Kind>(readers.held.kind(address, chainId), () => readers.chain.kind(address, chainId)).then(
        (k) => void (facts.kind = k ?? undefined),
      ),
    ]).then(() => undefined);
    return { facts, reads };
  };
  const named = async (read: () => Owner | Promise<Owner>) => {
    const s = begin(await read());
    if (s) say(true);
    return s;
  };
  const started = typeof owner === "function" ? named(owner).catch(() => null) : Promise.resolve(begin(owner));
  return {
    finish: async () => {
      say(false);
      await (
        await started
      )?.reads;
    },
    settle: async (hasPosition) => {
      say(hasPosition);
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
