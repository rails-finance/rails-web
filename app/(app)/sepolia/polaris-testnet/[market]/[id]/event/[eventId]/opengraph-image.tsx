import { cdpEventImage } from "@/components/protocol/polaris/pages/cdp-event-image";
import { POLARIS_TESTNET } from "@/lib/polaris/deployments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This event's immutable Polaris share card";

export default cdpEventImage(POLARIS_TESTNET);
