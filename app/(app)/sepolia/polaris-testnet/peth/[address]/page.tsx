import { pethPage } from "@/components/protocol/polaris/pages/peth";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = pethPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
