import { cdpEventPage } from "@/components/protocol/polaris/pages/cdp-event";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = cdpEventPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
