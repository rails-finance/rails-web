import { loanEventPage } from "@/components/protocol/polaris/pages/loan-event";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const dynamic = "force-dynamic";

const { generateMetadata, Page } = loanEventPage(POLARIS_2026_08);
export { generateMetadata };
export default Page;
