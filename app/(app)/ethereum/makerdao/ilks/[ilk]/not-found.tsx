// The 404 body for a name the Vat has never inited as a collateral type. No
// loading boundary sits above this route, so the status is a real 404; see
// components/shared/route-not-found.tsx.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function MakerIlkNotFound() {
  return (
    <RouteNotFound
      session="makerdao"
      heading="No such collateral type"
      backHref="/ethereum/makerdao/system"
      backLabel="Browse MakerDAO collateral types"
    >
      MakerDAO has no collateral type with the name in the URL.
    </RouteNotFound>
  );
}
