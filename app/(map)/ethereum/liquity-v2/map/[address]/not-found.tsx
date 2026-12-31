// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";
import { LIQUITY_V2_BASE_PATH } from "@/lib/liquity-v2/sp-routes";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function LiquityMapNotFound() {
  return (
    <RouteNotFound
      session="liquity-v2"
      heading="Not a Liquity V2 map"
      backHref={LIQUITY_V2_BASE_PATH}
      backLabel="Browse Liquity V2 Troves"
    >
      A Liquity V2 map is named by an address.
    </RouteNotFound>
  );
}
