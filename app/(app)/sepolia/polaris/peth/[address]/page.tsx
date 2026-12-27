import { pethPage } from "@/components/protocol/polaris/pages/peth";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = pethPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
