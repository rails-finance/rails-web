import { cdpEventPage } from "@/components/protocol/polaris/pages/cdp-event";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = cdpEventPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
