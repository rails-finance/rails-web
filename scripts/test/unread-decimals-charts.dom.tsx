// The browser entry unread-decimals-charts.test.mjs bundles: each family's
// chart hook over a saved history, with every token's decimals read and with
// one token's not.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useAaveV3BaseFlows } from "@/hooks/useAaveV3BaseFlows";
import { useCompoundFlows } from "@/hooks/useCompoundFlows";
import { useDolomiteFlows } from "@/hooks/useDolomiteFlows";
import { useFluidFlows } from "@/hooks/useFluidFlows";
import { fluidLegName } from "@/components/protocol/fluid/fluid-position-card";
import { usePwnFlows } from "@/hooks/usePwnFlows";
import { LifetimeFlowsPanel, type FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { marketOf } from "@/lib/compound/asset-catalog";
import { viewFromSummary } from "@/lib/pwn/economics";
import type { PwnPositionSummary } from "@/lib/sources/api/pwn-positions";
import type { BaseActivityEvent, CompoundContext } from "@/lib/shared/types/event-shape";
import base from "../verify/fixtures/aave-v3-base-flows.json";
import comet from "../fixtures/compound-v3-position-page/sample.json";
import dolomite from "../fixtures/dolomite-position-page/sample.json";
import fluid from "../fixtures/fluid-position-page/sample.json";
import pwn from "../verify/fixtures/pwn-flows.json";

type Case = { unread: boolean };
type State = { read: string; unread?: string; timeline: unknown; focus?: { events: unknown[] } | null };
let state: State & { base?: boolean };

const flag = (events: BaseActivityEvent[], address: string, label: string): BaseActivityEvent[] =>
  events.map((e) =>
    e.flows?.some((f) => f.token?.toLowerCase() === address) ? { ...e, decimalsUnread: [{ address, label }] } : e,
  );

const pool = (base.fixtures as unknown as { name: string; wallet: string; events: BaseActivityEvent[] }[]).find(
  (f) => f.name === "seamless-closed",
)!;
const WETH = "0x4200000000000000000000000000000000000006";
const poolRead = pool.events;
const poolUnread = flag(poolRead, WETH, "WETH");
function Aave({ unread }: Case) {
  const flows = useAaveV3BaseFlows({
    family: "seamless",
    noDailyStore: true,
    wallet: pool.wallet,
    elided: false,
    brand: "Seamless",
    writeOffFrom: null,
    wholeEvents: unread ? poolUnread : poolRead,
    fetchAll: null,
    chain: null,
    prices: NO_PRICES,
  });
  state = flows;
  return <Panel {...flows} />;
}
const NO_PRICES = {};

const cometRead = comet.timeline.events as unknown as BaseActivityEvent[];
const dataOf = (e: BaseActivityEvent) => e.context!.data as CompoundContext;
const posted = cometRead.find((e) => !dataOf(e).isBase)!;
const cometUnread = flag(cometRead, posted.flows![0].token!.toLowerCase(), dataOf(posted).assetSymbol);
const market = marketOf(comet.market)!;
const prices = comet.prices as never;
function Comet({ unread }: Case) {
  const flows = useCompoundFlows({
    wholeEvents: unread ? cometUnread : cometRead,
    fetchAll: null,
    deployment: "ethereum",
    market,
    open: false,
    live: null,
    fixturePrices: prices,
  });
  state = { ...flows, base: flows.replay != null };
  return <Panel {...flows} />;
}

const loan = pwn.fixtures.find((f) => f.name === "repaid-fixed-erc20")!;
const loanEvents = loan.events as unknown as BaseActivityEvent[];
const summary = loan.summary as unknown as PwnPositionSummary;
const loanRead = viewFromSummary(summary);
const loanUnread = viewFromSummary({ ...summary, credit: { ...summary.credit!, decimalsUnread: true } });
function Pwn({ unread }: Case) {
  const flows = usePwnFlows({ wholeEvents: loanEvents, fetchAll: null, view: unread ? loanUnread : loanRead });
  state = flows;
  return <Panel {...flows} />;
}

const named = (events: BaseActivityEvent[], label: string): BaseActivityEvent[] =>
  events.map((e) =>
    e.flows?.some((f) => f.tokenSymbol === label) ? { ...e, decimalsUnread: [{ address: label, label }] } : e,
  );
const accountRead = dolomite.timeline.events as unknown as BaseActivityEvent[];
const accountUnread = named(accountRead, "WETH");
const accountPrices = dolomite.prices as never;
const nothing = async () => ({ events: [], missing: 0 });
function Dolomite({ unread }: Case) {
  const flows = useDolomiteFlows({
    owner: dolomite.owner,
    accountNumber: dolomite.accountNumber,
    pending: false,
    wholeEvents: unread ? accountUnread : accountRead,
    fetchAll: nothing,
    chain: dolomite.chain as never,
    chartsShown: true,
    fixturePrices: accountPrices,
  });
  state = flows;
  return <Panel {...flows} />;
}

const nftRead = fluid.events as unknown as BaseActivityEvent[];
const nftUnread = named(nftRead, "WBTC");
const nftReads = { daily: null, thresholds: null };
// A vault of a type the page does not know, its collateral's decimals read and
// its symbol not: the name is the page's for a side without one.
const nameless = nftRead.map((e) => ({
  ...e,
  context: { ...e.context, data: { ...(e.context as { data: object }).data, vaultType: 50_000, supplySymbol: null } },
})) as unknown as BaseActivityEvent[];
const namelessView = { ...fluid.position, vaultType: 50_000, supplySymbol: null } as never;
function FluidNameless(_: Case) {
  const flows = useFluidFlows({
    vault: fluid.position.vault,
    wholeEvents: nameless,
    fetchAll: nothing,
    collSymbol: fluidLegName(namelessView, "supply", null),
    debtSymbol: "USDC",
    open: true,
    live: null,
    liveSettled: true,
    enabled: true,
    risk: null,
    fixture: nftReads,
  });
  state = flows;
  return <Panel {...flows} />;
}

function Fluid({ unread }: Case) {
  const flows = useFluidFlows({
    vault: fluid.position.vault,
    wholeEvents: unread ? nftUnread : nftRead,
    fetchAll: nothing,
    collSymbol: "WBTC",
    debtSymbol: "USDC",
    open: true,
    live: null,
    liveSettled: true,
    enabled: true,
    risk: null,
    fixture: nftReads,
  });
  state = flows;
  return <Panel {...flows} />;
}

const Panel = (f: { timeline: unknown; read: FlowsRead; unread?: string; noReload?: boolean }) => (
  <LifetimeFlowsPanel
    againstHolding={{ off: "not drawn here", standard: "S86" }}
    scrubber={f.timeline ? <p data-chart="" /> : null}
    read={f.read}
    unread={f.unread}
    noReload={f.noReload}
  />
);

const FAMILIES = { aave: Aave, compound: Comet, pwn: Pwn, dolomite: Dolomite, fluid: Fluid, nameless: FluidNameless };
let asked = 0;
window.fetch = async () => (asked++, new Response("{}", { status: 404 }));
(window as unknown as { t: unknown }).t = {
  mount: (family: keyof typeof FAMILIES, unread: boolean) => {
    const El = FAMILIES[family];
    flushSync(() => createRoot(document.getElementById("root")!).render(<El unread={unread} />));
  },
  state: () => ({
    read: state.read,
    unread: state.unread ?? null,
    drawn: state.timeline != null,
    base: state.base ?? null,
    asked,
    text: document.body.innerText.replace(/\s+/g, " "),
  }),
};
