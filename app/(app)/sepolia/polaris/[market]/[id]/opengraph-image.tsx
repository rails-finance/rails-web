import { cdpImage } from "@/components/protocol/polaris/pages/cdp-image";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This position's live Polaris position card";

export default cdpImage(POLARIS_2026_08);
