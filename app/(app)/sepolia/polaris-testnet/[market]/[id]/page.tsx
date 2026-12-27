import { cdpPage } from "@/components/protocol/polaris/pages/cdp";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = cdpPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
