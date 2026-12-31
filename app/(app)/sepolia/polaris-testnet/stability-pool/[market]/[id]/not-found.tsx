import { depositNotFound } from "@/components/protocol/polaris/pages/not-found";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";

export default depositNotFound(POLARIS_TESTNET);
