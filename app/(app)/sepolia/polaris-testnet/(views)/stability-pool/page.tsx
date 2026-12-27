import { depositsPage } from "@/components/protocol/polaris/pages/deposits";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const { generateMetadata, Page } = depositsPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
