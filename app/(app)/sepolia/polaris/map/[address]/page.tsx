import { mapPage } from "@/components/protocol/polaris/pages/map";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = mapPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
