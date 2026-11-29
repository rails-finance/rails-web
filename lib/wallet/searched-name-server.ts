// The server's check of a searched ENS name (`?ens=`, ui-jobs 892;
// lib/wallet/searched-name.ts): the name is ENS-normalised (viem's
// `normalize`, ENSIP-15), so a look-alike spelling (fullwidth letters, a soft
// hyphen, the long s) is shown and compared as the name it normalises to, and
// one that does not normalise names nothing. It is then resolved, and kept
// only where it resolves to the page's address. The page renders without
// waiting on it and the tag streams in (`readWalletEns`, ui-jobs 904); a
// lookup that has not answered in `SEARCHED_NAME_TIMEOUT_MS` keeps no name.

import { normalize } from "viem/ens";
import type { SearchedName } from "./searched-name";

// As `searchedNameOf` (lib/wallet/searched-name.ts), on the normalised name;
// a tested module imports no sibling at run time.
const ENS_NAME = /^[^\s?&#/]+\.eth$/;

/** How long the tag waits on the check. */
export const SEARCHED_NAME_TIMEOUT_MS = 2000;

/** `work`'s answer, or null where it has not settled in `ms`; the timer is
 *  cleared when `work` wins. */
export async function withinMs<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The name in its normalised form, or null for a value that names no `.eth`
 *  name or does not normalise. */
export function normalizedEnsName(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.length > 255) return null;
  let name: string;
  try {
    name = normalize(trimmed);
  } catch {
    return null;
  }
  return name.length >= 7 && name.length <= 255 && ENS_NAME.test(name) ? name : null;
}

/** The name and its address, or null where it names nothing, resolves to
 *  nothing, or the lookup failed. `resolve` is the page's forward resolver
 *  (`resolveEnsAddress`, lib/ens/resolve-ens.ts). */
export async function resolveSearchedName(
  raw: string | null | undefined,
  resolve: (name: string) => Promise<string | null>,
  timeoutMs: number = SEARCHED_NAME_TIMEOUT_MS,
): Promise<SearchedName | null> {
  const name = normalizedEnsName(raw);
  if (!name) return null;
  let resolved: string | null;
  try {
    resolved = await withinMs(resolve(name), timeoutMs);
  } catch {
    return null;
  }
  return resolved && /^0x[0-9a-fA-F]{40}$/.test(resolved) ? { name, address: resolved.toLowerCase() } : null;
}

/** The name, where it resolves to `address`; null where it resolves elsewhere,
 *  to nothing, or the lookup failed. */
export async function validSearchedName(
  raw: string | null | undefined,
  address: string | null | undefined,
  resolve: (name: string) => Promise<string | null>,
  timeoutMs: number = SEARCHED_NAME_TIMEOUT_MS,
): Promise<string | null> {
  if (!address) return null;
  const searched = await resolveSearchedName(raw, resolve, timeoutMs);
  return searched && searched.address === address.toLowerCase() ? searched.name : null;
}

/** The searched name where the reverse record does not name it, else null:
 *  the two compared normalised, so a reverse record that differs only in case
 *  or emoji presentation (U+FE0F) is the same name and draws no tag. */
export function searchedBesideReverse(
  searched: string | null | undefined,
  reverse: string | null | undefined,
): string | null {
  if (!searched) return null;
  return normalizedEnsName(reverse) === searched ? null : searched;
}

/** How the reverse record's lookup ended: a name or none. `resolveEnsNames`
 *  answers a failed lookup as no name, so a failure reads `none`. */
type ReverseOutcome = "name" | "none";
/** How the searched-name check ended: the name kept, none kept, none kept
 *  because the lookup outran `SEARCHED_NAME_TIMEOUT_MS`, none kept because
 *  the lookup did not answer (`resolve` threw), or no name searched. */
type SearchedOutcome = "valid" | "none" | "timeout" | "failed" | "skip";

/** Where the wallet page's two ENS lookups spent their time (ui-jobs 904), in
 *  ms from the page starting them. */
export interface EnsTiming {
  reverseMs: number;
  reverse: ReverseOutcome;
  /** Null where no name was searched. */
  searchedMs: number | null;
  searched: SearchedOutcome;
}

/** The one server log line a wallet page's ENS lookups leave, beside
 *  `[wallet-timing]`. Fixed words and numbers: it names no wallet and no name. */
export const ensTimingLine = (t: EnsTiming): string =>
  `[wallet-ens-timing] reverseMs=${t.reverseMs} reverse=${t.reverse} ` +
  `searchedMs=${t.searchedMs ?? "-"} searched=${t.searched}`;

/** The wallet page's ENS reads, started together (ui-jobs 904). */
export interface WalletEns {
  /** The reverse record, by lower-cased address; `{}` where the lookup threw.
   *  The page awaits it: it names the h1. */
  names: Promise<Record<string, string | null>>;
  /** The searched name the page tags, where it resolves to the address and
   *  the reverse record does not name it (`searchedBesideReverse`); null for
   *  no `?ens=`. Never rejects. The page does not await it: the tag streams in. */
  searched: Promise<string | null> | null;
}

/** Start the reverse lookup and the searched-name check for `address`, and
 *  write their `ensTimingLine` once both have settled. `resolve` throws where
 *  the lookup did not answer (`lookUpEnsAddress`'s `failed`). The logging adds
 *  no wait to the page. */
export function readWalletEns(
  address: string,
  raw: string | null | undefined,
  resolveNames: (addresses: string[]) => Promise<Record<string, string | null>>,
  resolve: (name: string) => Promise<string | null>,
  {
    timeoutMs = SEARCHED_NAME_TIMEOUT_MS,
    log = console.info,
  }: { timeoutMs?: number; log?: (line: string) => void } = {},
): WalletEns {
  const t0 = Date.now();
  const names = resolveNames([address]).catch(() => ({}) as Record<string, string | null>);
  let failed = false;
  const marked = (name: string) =>
    resolve(name).catch((err: unknown) => {
      failed = true;
      throw err;
    });
  const valid = normalizedEnsName(raw) ? validSearchedName(raw, address, marked, timeoutMs) : null;
  const searched = valid
    ? Promise.all([valid, names])
        .then(([name, n]) => searchedBesideReverse(name, n[address]))
        .catch(() => null)
    : null;

  const since = () => Date.now() - t0;
  const reverseMark = names.then((n) => ({
    reverseMs: since(),
    reverse: (n[address] ? "name" : "none") as ReverseOutcome,
  }));
  const searchedMark = valid
    ? valid.then(
        (name) => {
          const ms = since();
          const outcome: SearchedOutcome = name ? "valid" : ms >= timeoutMs ? "timeout" : failed ? "failed" : "none";
          return { searchedMs: ms, searched: outcome };
        },
        () => ({ searchedMs: since(), searched: "failed" as SearchedOutcome }),
      )
    : Promise.resolve({ searchedMs: null, searched: "skip" as SearchedOutcome });
  void Promise.all([reverseMark, searchedMark]).then(([r, s]) => log(ensTimingLine({ ...r, ...s })));
  return { names, searched };
}
