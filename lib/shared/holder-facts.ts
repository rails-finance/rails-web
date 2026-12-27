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

/** One holder's lookups. Each answers undefined, or throws, where it failed. */
export interface HolderReaders {
  name: (address: string) => Promise<string | null | undefined>;
  kind: (address: string, chainId: number) => Promise<AddressKind | null | undefined>;
  /** Stores the kind that was read. Called once the kind has answered and the
   *  page has found its position, so an address that has none is not stored. */
  storeKind: (address: string, chainId: number) => Promise<void>;
  ipor: (address: string, chainId: number) => IporFusionVaultHit | null;
}

export interface HolderFactsRead {
  /** Called when the page's reads are done, with whether they found the
   *  position: what has answered, waiting `HOLDER_FACTS_WAIT_MS` at most from
   *  this call or from the holder being known, the later of the two. A
   *  promise of `found` is not waited for. Null where there is no holder. */
  settle: (found: boolean | Promise<boolean>) => Promise<HolderFacts | null>;
  /** For after the response: ends when every lookup has, late ones included, and the kind is stored.
   *  A page that never settled found no position. Never rejects. */
  finish: () => Promise<void>;
}

type Owner = string | null | undefined;

const ADDRESS = /^0x[0-9a-f]{40}$/;

/** Whether a page's reads found its position: its row, or any event of it. */
export const foundPosition = (tail: { position?: unknown; events?: readonly unknown[] | null }): boolean =>
  tail.position != null || (tail.events?.length ?? 0) > 0;

/** Whether a vault holder page found a holding: shares now, or any event. The
 *  history is asked only where there are no shares. */
export const foundHolding = (
  sharesRaw: string | null | undefined,
  history: () => Promise<{ allEvents: readonly unknown[] } | null>,
): boolean | Promise<boolean> =>
  (sharesRaw ?? "0") !== "0" ||
  history().then(
    (h) => (h?.allEvents.length ?? 0) > 0,
    () => false,
  );

/** Starts the lookups at once for an address. A function gives the owner the
 *  page's read names: they start when it answers, and the position is found. */
export function readHolderFacts(
  owner: Owner | (() => Owner | Promise<Owner>),
  chainId: number,
  readers: HolderReaders,
  waitMs = HOLDER_FACTS_WAIT_MS,
): HolderFactsRead {
  let say: (found: boolean | Promise<boolean>) => void = () => {};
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
    const kind = readers.kind(address, chainId).then((k) => void (facts.kind = k ?? undefined));
    const reads = Promise.allSettled([readers.name(address).then((n) => void (facts.name = n)), kind]);
    const stored = Promise.all([found, kind])
      .then(([yes]) => (yes && facts.kind ? readers.storeKind(address, chainId) : undefined))
      .catch(() => undefined);
    return { facts, reads, stored };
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
      const s = await started;
      await Promise.all([s?.reads, s?.stored]);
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
