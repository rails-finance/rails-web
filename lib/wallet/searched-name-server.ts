// The server's check of a searched ENS name (`?ens=`, ui-jobs 892;
// lib/wallet/searched-name.ts): the name is ENS-normalised (viem's
// `normalize`, ENSIP-15), so a look-alike spelling (fullwidth letters, a soft
// hyphen, the long s) is shown and compared as the name it normalises to, and
// one that does not normalise names nothing. It is then resolved, and kept
// only where it resolves to the page's address.

import { normalize } from "viem/ens";
import type { SearchedName } from "./searched-name";

// As `searchedNameOf` (lib/wallet/searched-name.ts), on the normalised name;
// a tested module imports no sibling at run time.
const ENS_NAME = /^[^\s?&#/]+\.eth$/;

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
): Promise<SearchedName | null> {
  const name = normalizedEnsName(raw);
  if (!name) return null;
  let resolved: string | null;
  try {
    resolved = await resolve(name);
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
): Promise<string | null> {
  if (!address) return null;
  const searched = await resolveSearchedName(raw, resolve);
  return searched && searched.address === address.toLowerCase() ? searched.name : null;
}
