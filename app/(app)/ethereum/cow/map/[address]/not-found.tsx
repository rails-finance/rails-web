// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function CowMapNotFound() {
  return (
    <RouteNotFound
      session="cow"
      heading="Not a CoW Protocol map"
      backHref="/ethereum/cow"
      backLabel="Find a CoW wallet"
    >
      A CoW Protocol map is named by a wallet’s address.
    </RouteNotFound>
  );
}
