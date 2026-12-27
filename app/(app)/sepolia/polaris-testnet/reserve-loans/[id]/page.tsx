import { loanPage } from "@/components/protocol/polaris/pages/loan";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = loanPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
