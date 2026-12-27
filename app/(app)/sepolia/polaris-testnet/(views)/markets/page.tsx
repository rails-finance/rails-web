import { marketsPage } from "@/components/protocol/polaris/pages/markets";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = marketsPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
