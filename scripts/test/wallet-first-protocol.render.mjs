// The panel's first protocol and the heading's count, run under tsx for
// scripts/test/wallet-first-protocol.test.mjs.
import { firstProtocol } from "../../lib/wallet/position-protocol.ts";
import { positionsLine } from "../../components/wallet/wallet-header.tsx";

const A = "0x2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a";
const p = (family, status, more = {}) => ({
  chain: "ethereum",
  family,
  positionId: `${family}-${status}`,
  status,
  href: null,
  ...more,
});
const line = (...statuses) => positionsLine(statuses.map((status) => ({ status })));
console.log(
  JSON.stringify({
    openLeads: firstProtocol([p("aave-v3", "closed"), p("liquity-v2", "open")], A),
    roster: firstProtocol([p("liquity-v2", "open"), p("aave-v3", "open")], A),
    vault: firstProtocol([p("vaults", "open", { vault: "yearn" })], A),
    none: firstProtocol([], A),
    lines: [
      line("open"),
      line("open", "open"),
      line("open", "closed", "liquidated"),
      line("closed"),
      line("closed", "moved"),
      positionsLine([{ status: "closed", noLifecycle: true }]),
    ],
  }),
);
