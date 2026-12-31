// The body for a vault address the baked roster lacks when the box's roster was
// not read or not taken (lib/vaults/served-roster.ts). The vault may be newer
// than the baked census, so the page does not say it has none.

import { RouteNotFound } from "@/components/shared/route-not-found";
import type { SessionProtocol } from "@/lib/shared/sessions";

export function VaultRosterUnread({
  session,
  backHref,
  censusBlock,
}: {
  session: SessionProtocol;
  backHref: string;
  /** The baked roster's block. */
  censusBlock: number;
}) {
  return (
    <RouteNotFound
      unread
      session={session}
      heading="This vault could not be looked up just now"
      backHref={backHref}
      backLabel="Browse the vaults"
    >
      The list of newer vaults is not available, and this address is not among the vaults made by block{" "}
      {censusBlock.toLocaleString("en-US")}. It may be a newer one; reloading the page asks again.
    </RouteNotFound>
  );
}
