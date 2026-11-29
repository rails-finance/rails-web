// The ENS name the reader searched, carried past the redirect to the address
// (ui-jobs 892): `/wallet/<name>` lands on `/wallet/<address>?ens=<name>`, and
// a page that reads `?ens=` shows the name beside the address as the name the
// reader searched. The param is the reader's to edit, so a page keeps it only
// where the name resolves to that same address today: a crafted `?ens=` never
// labels an address with a name that points elsewhere.

/** The query param that carries the name. */
export const SEARCHED_NAME_PARAM = "ens";

// As `isWalletEnsName` (lib/wallet/wallet-filters.ts), with a length cap: a
// name past 255 characters is no lookup worth making.
const ENS_NAME = /^[^\s?&#/]+\.eth$/i;

/** The name as a page carries it, lower-cased, or null for a value that names
 *  no `.eth` name. */
export function searchedNameOf(raw: string | null | undefined): string | null {
  const name = raw?.trim().toLowerCase();
  if (!name || name.length < 7 || name.length > 255 || !ENS_NAME.test(name)) return null;
  return name;
}

/** A searched name and the address it resolves to today. */
export interface SearchedName {
  name: string;
  /** Lower-cased. */
  address: string;
}

/** The name and its address, or null where it names nothing, resolves to
 *  nothing, or the lookup failed. `resolve` is the page's forward resolver
 *  (`resolveEnsAddress`, lib/ens/resolve-ens.ts). */
export async function resolveSearchedName(
  raw: string | null | undefined,
  resolve: (name: string) => Promise<string | null>,
): Promise<SearchedName | null> {
  const name = searchedNameOf(raw);
  if (!name) return null;
  let resolved: string | null;
  try {
    resolved = await resolve(name);
  } catch {
    return null;
  }
  return resolved && /^0x[0-9a-fA-F]{40}$/.test(resolved) ? { name, address: resolved.toLowerCase() } : null;
}

/** The searched name where it resolves to `wallet`, else null. */
export function searchedNameFor(
  searched: SearchedName | null | undefined,
  wallet: string | null | undefined,
): string | null {
  return searched && wallet && searched.address === wallet.toLowerCase() ? searched.name : null;
}

/** The name, where it resolves to `address`; null where it resolves elsewhere,
 *  to nothing, or the lookup failed. */
export async function validSearchedName(
  raw: string | null | undefined,
  address: string | null | undefined,
  resolve: (name: string) => Promise<string | null>,
): Promise<string | null> {
  if (!address) return null;
  return searchedNameFor(await resolveSearchedName(raw, resolve), address);
}

/** `href` with the name added as `?ens=`, or as it was where there is no name. */
export function withSearchedName(href: string, name: string | null | undefined): string {
  const n = searchedNameOf(name);
  if (!n) return href;
  const hash = href.indexOf("#");
  const base = hash >= 0 ? href.slice(0, hash) : href;
  const tail = hash >= 0 ? href.slice(hash) : "";
  const q = base.indexOf("?");
  const sp = new URLSearchParams(q >= 0 ? base.slice(q + 1) : "");
  sp.set(SEARCHED_NAME_PARAM, n);
  return `${q >= 0 ? base.slice(0, q) : base}?${sp.toString().replace(/%2C/gi, ",")}${tail}`;
}
