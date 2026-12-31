// The 404 body for a URL that names no address.
import { RouteNotFound } from "@/components/shared/route-not-found";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function SparkMapNotFound() {
  return (
    <RouteNotFound
      session="spark"
      heading="Not a SparkLend map"
      backHref="/ethereum/spark"
      backLabel="Browse SparkLend positions"
    >
      A SparkLend map is named by an address.
    </RouteNotFound>
  );
}
