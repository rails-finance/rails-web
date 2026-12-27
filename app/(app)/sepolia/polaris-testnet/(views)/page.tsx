import { listingPage } from "@/components/protocol/polaris/pages/listing";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const { generateMetadata, Page } = listingPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
