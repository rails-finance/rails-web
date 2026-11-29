// The vault roster's search and its wallet line (ui-jobs 906; app anatomy V6.1).
// The roster's search narrows its vaults by what a row prints: the live name,
// the catalogue's snapshot, the symbol and the address. It lists no holders, so
// a wallet address or an ENS name that matches no vault draws one line saying
// the roster searches vaults, with a link to that wallet's page (the Pendle
// roster's wallet row, N1.1, is the model). A vault's own address still finds
// the vault. Relative imports of modules with no imports of their own, so the
// unit test reads this file (scripts/test/vault-roster-wallet.test.mjs).

/** The fields of a vault the search reads. */
export interface RosterSearchable {
  name?: string | null;
  catalogName?: string | null;
  symbol?: string | null;
  address: string;
}

/** A vault matches a lowercased, trimmed query when any printed field holds it. */
export function vaultMatchesQuery(v: RosterSearchable, want: string): boolean {
  return (
    want === "" || [v.name, v.catalogName, v.symbol, v.address].some((x) => x != null && x.toLowerCase().includes(want))
  );
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
// The shared search's rule (components/shared/front-door-search.tsx `lookable`):
// a name under 7 characters is no .eth registration.
const ENS = /^[^\s]+\.eth$/i;

/** The wallet line's kind for a typed query: "address" or "ens" where the
 *  query is a wallet and no vault of the roster matches it, whatever the
 *  facets; null otherwise. */
export function rosterWalletKind(query: string, vaults: readonly RosterSearchable[]): "address" | "ens" | null {
  const typed = query.trim();
  const kind = ADDRESS.test(typed) ? "address" : ENS.test(typed) && typed.length >= 7 ? "ens" : null;
  if (kind == null) return null;
  const want = typed.toLowerCase();
  return vaults.some((v) => vaultMatchesQuery(v, want)) ? null : kind;
}

/** The wallet page the line links to: the address, or the name, which the
 *  wallet page resolves. */
export function rosterWalletHref(query: string): string {
  return `/wallet/${encodeURIComponent(query.trim().toLowerCase())}`;
}
