// The 404 body for a Lido Lend position URL that names no position.
import { RouteNotFound } from "@/components/shared/route-not-found";
import { LIDO_LEND_BASE_PATH } from "@/lib/lido-lend/deployment";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function LidoLendPositionNotFound() {
  return (
    <RouteNotFound
      session="lido-lend"
      heading="No Lido Lend position"
      backHref={LIDO_LEND_BASE_PATH}
      backLabel="Browse Lido Lend positions"
    >
      A Lido Lend position is one account in one market on Ethereum, named by the market id and the account. The index
      holds no event for this pair, or the URL does not carry one.
    </RouteNotFound>
  );
}
