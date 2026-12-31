// The 404 body for a Lido transfer URL that names no transfer of the wallet.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function LidoEventNotFound() {
  return (
    <RouteNotFound
      session="lido"
      heading="No such Lido transfer"
      backHref="/ethereum/lido"
      backLabel="Look up a Lido wallet"
    >
      A Lido transfer page names one stETH or wstETH transfer of a wallet. This wallet has no such transfer, the URL
      names none, or Rails does not serve Lido&rsquo;s history yet.
    </RouteNotFound>
  );
}
