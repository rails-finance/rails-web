import { cdpPage } from "@/components/protocol/polaris/pages/cdp";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = cdpPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
