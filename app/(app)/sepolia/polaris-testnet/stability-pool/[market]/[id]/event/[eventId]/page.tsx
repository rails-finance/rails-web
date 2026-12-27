import { depositEventPage } from "@/components/protocol/polaris/pages/deposit-event";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = depositEventPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
