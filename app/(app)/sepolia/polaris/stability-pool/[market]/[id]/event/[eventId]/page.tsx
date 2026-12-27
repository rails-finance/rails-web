import { depositEventPage } from "@/components/protocol/polaris/pages/deposit-event";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = depositEventPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
