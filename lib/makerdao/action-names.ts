// The names a MakerDAO vault's page gives its events, for the index's keys.
// The page files an event under its composed label ("Deposit & Generate"), and
// the index counts it as `frob:<shape>` (`frob:lock` is collateral in,
// `frob:draw` debt up). A grouped row's counts and the opening balance's are
// named here, so the Type menu and its filter read one name per kind.

/** `frob:<shape>` → the event's label, which for a move of debt alone names
 *  the debt token. */
const FROB_NAMES: Record<string, string | ((debtSymbol: string) => string)> = {
  "frob:open": "Open Vault",
  "frob:lock-draw": "Deposit & Generate",
  "frob:lock-wipe": "Deposit & Repay",
  "frob:free-draw": "Withdraw & Generate",
  "frob:free-wipe": "Repay & Withdraw",
  "frob:lock": "Deposit",
  "frob:free": "Withdraw",
  "frob:draw": (sym) => `Generate ${sym}`,
  "frob:wipe": (sym) => `Repay ${sym}`,
  "frob:zero": "Adjust Vault",
};

/** The other kinds. `grab` keeps its key: the page files a liquidation under
 *  it. */
const OTHER_NAMES: Record<string, string> = {
  "fork-out": "Move to Another Vault",
  "fork-in": "Move from Another Vault",
  give: "Ownership Transferred",
  "lse-kick": "Auction Started",
  "lse-take": "Auction Sale",
  "lse-remove": "Auction Settled",
};

/** The page's name for one of the index's kinds; the key where it has none. */
export function makerActionName(key: string, debtSymbol: string): string {
  const frob = FROB_NAMES[key];
  return (typeof frob === "function" ? frob(debtSymbol) : frob) ?? OTHER_NAMES[key] ?? key;
}
