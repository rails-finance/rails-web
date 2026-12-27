// focus: the explorer's explainer; the shell's gate stands over the explorer
import { infoPage } from "@/components/protocol/polaris/pages/info";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

const { generateMetadata, Page } = infoPage(POLARIS_TESTNET);
export { generateMetadata };
export default Page;
