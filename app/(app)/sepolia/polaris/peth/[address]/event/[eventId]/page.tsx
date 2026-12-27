import { pethEventPage } from "@/components/protocol/polaris/pages/peth-event";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = pethEventPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
