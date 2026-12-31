// The 404 body for a URL that names no Asymmetry stability-pool deposit.
import { ForkSpDepositNotFound } from "@/lib/liquity-fork/sp-pages";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default function AsymmetryDepositNotFound() {
  return <ForkSpDepositNotFound fork="asymmetry" />;
}
