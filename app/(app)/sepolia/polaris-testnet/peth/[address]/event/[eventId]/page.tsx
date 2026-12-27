import { pethEventPage } from "@/components/protocol/polaris/pages/peth-event";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = pethEventPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
