// The server's check of a searched ENS name (`?ens=`, ui-jobs 892;
// lib/wallet/searched-name.ts): the name is ENS-normalised (viem's
// `normalize`, ENSIP-15), so a look-alike spelling (fullwidth letters, a soft
// hyphen, the long s) is shown and compared as the name it normalises to, and
// one that does not normalise names nothing. It is then resolved, and kept
// only where it resolves to the page's address. A lookup that has not answered
// in `SEARCHED_NAME_TIMEOUT_MS` keeps no name, so the page renders without the
// tag.

import { normalize } from "viem/ens";
import type { SearchedName } from "./searched-name";

// As `searchedNameOf` (lib/wallet/searched-name.ts), on the normalised name;
// a tested module imports no sibling at run time.
const ENS_NAME = /^[^\s?&#/]+\.eth$/;

/** How long a page waits on the check. */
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
