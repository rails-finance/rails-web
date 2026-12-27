import { mapPage } from "@/components/protocol/polaris/pages/map";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = mapPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
