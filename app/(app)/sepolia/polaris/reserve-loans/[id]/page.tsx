import { loanPage } from "@/components/protocol/polaris/pages/loan";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = loanPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
