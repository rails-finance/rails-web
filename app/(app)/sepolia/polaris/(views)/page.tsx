import { listingPage } from "@/components/protocol/polaris/pages/listing";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const { generateMetadata, Page } = listingPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
