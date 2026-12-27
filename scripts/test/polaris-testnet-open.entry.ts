// What polaris-testnet-open.test.mjs reads, bundled twice: with the switch
// (lib/polaris/testnet.ts) as it stands, and with it filled.
import { hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import nextConfig from "@/next.config";
import { polarisLayout } from "@/components/protocol/polaris/pages/layout";
import { opened } from "@/components/protocol/polaris/pages/open-page";
import { polarisTokens } from "@/lib/polaris/contracts";
import { POLARIS_2026_08, POLARIS_LISTED, POLARIS_TESTNET } from "@/lib/polaris/deployments";
import { polarisApiUrl, requestedPolarisDeployment } from "@/lib/polaris/reads";
import { artworkAddress, polarisRingedToken } from "@/lib/polaris/token-rings";
import { polaris as family } from "@/lib/wallet/families/polaris";
import { moduleOnWallet, rowOnWallet } from "@/lib/wallet/read-wallet";
import { CLOSED_PATHS } from "@/lib/shared/crawl-rules";
import { coverageExplorers, COVERAGE_NOTES, DEPTH, VIEW_NOTES } from "@/lib/shared/coverage";
import { STANDARD } from "@/lib/shared/standard";
import {
  LAUNCHED_PROTOCOLS,
  PROTOCOLS,
  protocolForHref,
  protocolIconSrc,
  protocolForSession,
} from "@/lib/shared/protocols";
import { getTokenContract } from "@/lib/shared/token-addresses";

export {
  artworkAddress,
  CLOSED_PATHS,
  coverageExplorers,
  COVERAGE_NOTES,
  DEPTH,
  family,
  getTokenContract,
  hasProtocolGlyph,
  LAUNCHED_PROTOCOLS,
  moduleOnWallet,
  nextConfig,
  opened,
  POLARIS_2026_08,
  POLARIS_LISTED,
  POLARIS_TESTNET,
  polarisApiUrl,
  polarisLayout,
  polarisRingedToken,
  polarisTokens,
  PROTOCOLS,
  protocolForHref,
  protocolForSession,
  protocolIconSrc,
  requestedPolarisDeployment,
  rowOnWallet,
  STANDARD,
  VIEW_NOTES,
};
