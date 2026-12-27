import { depositPage } from "@/components/protocol/polaris/pages/deposit";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = depositPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
