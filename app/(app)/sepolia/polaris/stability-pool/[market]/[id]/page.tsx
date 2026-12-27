import { depositPage } from "@/components/protocol/polaris/pages/deposit";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = depositPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
