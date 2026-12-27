import { marketsPage } from "@/components/protocol/polaris/pages/markets";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = marketsPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
