// focus: the explorer's explainer; the shell's gate stands over the explorer
import { infoPage } from "@/components/protocol/polaris/pages/info";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

const { generateMetadata, Page } = infoPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
