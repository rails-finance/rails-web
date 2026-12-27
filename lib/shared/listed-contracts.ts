// The contracts an Ethereum position listing leaves out: a protocol's vault,
// router or pool that owns a position (rails-ops decisions/0035). rails-server
// answers every row unless a request says `contracts=hide`.
//
// WHO ASKS. The listings, their counts, the per-market counts beside them and
// the home page's figures. A read that adds up a protocol's debt or supply
// never asks, so its sum stays whole. A look-up by address or id may carry the
// parameter: the server ignores it there, and the page opens.

/** Ask rails-server for the listing without them. */
export function leaveOutContracts(qs: URLSearchParams): void {
  qs.set("contracts", "hide");
}

/** Whether rails-server answered every row although the shorter list was asked
 *  for: it does when its own list of contracts cannot be read. No cache keeps
 *  that answer as the shorter list. */
export function answeredEveryRow(upstream: { headers: Headers }): boolean {
  return upstream.headers.get("x-contracts") === "all";
}
