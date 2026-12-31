// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function LidoLendMapNotFound() {
  return (
    <RouteNotFound
      session="lido-lend"
      heading="Not a Lido Lend map"
      backHref="/ethereum/lido-lend"
      backLabel="Browse Lido Lend positions"
    >
      A Lido Lend map is named by an address.
    </RouteNotFound>
  );
}
