import { loanEventPage } from "@/components/protocol/polaris/pages/loan-event";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = loanEventPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
