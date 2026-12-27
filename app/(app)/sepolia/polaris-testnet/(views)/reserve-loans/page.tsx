import { loansPage } from "@/components/protocol/polaris/pages/loans";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const { generateMetadata, Page } = loansPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
