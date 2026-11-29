// The ENS name the reader searched, carried past the redirect to the address
// (ui-jobs 892): `/wallet/<name>` lands on `/wallet/<address>?ens=<name>`, and
// the page shows the name beside the address. The param is the reader's to
// edit, so a page keeps it only where the name, ENS-normalised, resolves to
// that same address today (lib/wallet/searched-name-server.ts). This module
// carries the checked name on through links; it stays free of the normaliser
// so the client bundle does not take it.

/** The query param that carries the name. */
export const SEARCHED_NAME_PARAM = "ens";

// As `isWalletEnsName` (lib/wallet/wallet-filters.ts), with a length cap: a
// name past 255 characters is no lookup worth making.
const ENS_NAME = /^[^\s?&#/]+\.eth$/;

/** A `.eth` name as a link carries it, lower-cased, or null. The page that
 *  reads it normalises and checks it again. */
export function searchedNameOf(raw: string | null | undefined): string | null {
  const name = raw?.trim().toLowerCase();
  if (!name || name.length < 7 || name.length > 255 || !ENS_NAME.test(name)) return null;
  return name;
}

/** A normalised searched name and a reverse record are the same name, case
 *  and emoji presentation (U+FE0F) aside: the client's check, without the
 *  normaliser the server runs. */
export function sameEnsName(searched: string, reverse: string | null | undefined): boolean {
  return (
    !!reverse &&
    reverse
      .trim()
      .toLowerCase()
      .replace(/\uFE0F/g, "") === searched
  );
}

/** A searched name and the address it resolves to today. */
export interface SearchedName {
  /** ENS-normalised. */
  name: string;
  /** Lower-cased. */
  address: string;
}

/** The searched name where it resolves to `wallet`, else null. */
export function searchedNameFor(
  searched: SearchedName | null | undefined,
  wallet: string | null | undefined,
): string | null {
  return searched && wallet && searched.address === wallet.toLowerCase() ? searched.name : null;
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
