"use client";

// Where a Polaris address's pETH sits (C24·polaris; ui-jobs 865): one figure
// for each place, in its unit, each linking to the page that place already
// has, which keeps its card. Beside the card's lozenge in the Lifetime flows
// slot (P2.1), in the position card's frame. The places are in different units
// (pETH, fpETH, vpETH), so the box states no total. Each CDP, deposit, loan,
// pool and the svpETH vault carries "N events →" (C24.1·polaris; ui-jobs
// 872), which narrows the timeline to that place's rows on the Place axis.

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { ListToggle } from "@/components/shared/list-disclosure";
import { LIST_OPEN_MAX, listSummary } from "@/lib/shared/list-summary";
import { usePathname } from "next/navigation";
import { SectionSidebar } from "@/components/shared/section-sidebar";
import { SectionCollapseScript, SectionCollapseToggle, useSectionCollapse } from "@/components/shared/section-collapse";
import { flowsCollapseKeyForPathname } from "@/lib/shared/flows-collapse-store";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { TokenFigure } from "@/components/shared/token-figure";
import { CARD_PAD_X, INLINE_LINK, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import {
  FPETH,
  PETH,
  POLARIS_MARKET_CONFIG,
  POLARIS_VENUES,
  POLARIS_WETH,
  SVPETH,
  VPETH,
  type PolarisVenueKey,
} from "@/lib/polaris/asset-catalog";
import { polarisDepositHref, polarisLoanHref, polarisPositionHref } from "@/lib/polaris/routes";
import { exactUnits, NATIVE_ETH, ZERO, type PethPlaces } from "@/lib/polaris/peth-ledger";
import type { PethPlace } from "@/lib/sources/api/polaris-peth";
import {
  pethCdpPlaceProv,
  pethCdpTotalProv,
  pethLoanTotalProv,
  pethLpTotalProv,
  pethSpTotalProv,
  pethHeadProv,
  pethLoanPlaceProv,
  pethLpProv,
  pethSpPlaceProv,
  pethSvpethRewardsProv,
  pethValuedProv,
} from "@/lib/polaris/peth-provenance";
import { SVPETH_REWARDS_WORDS, svpethRewardsOwed } from "@/lib/polaris/svpeth-rewards";
import { RawFigure } from "./polaris-sp-loan-parts";
import { pethAsOfWords } from "@/lib/polaris/peth-as-of";
import { PETH_UNREAD } from "./polaris-peth-card";

function Figure({ raw, symbol, address, info }: { raw: bigint; symbol: string; address: string; info: Provenance }) {
  return (
    <TokenFigure symbol={symbol} address={address} figure={`${exactUnits(raw)} ${symbol}`}>
      <span className="tabular-nums">
        <Prov info={info}>
          <RawFigure raw={raw} symbol={symbol} />
        </Prov>{" "}
        {symbol}
      </span>
    </TokenFigure>
  );
}

function Place({
  id,
  label,
  note,
  figure,
  items,
  summary,
  after,
}: {
  id: string;
  label: string;
  note?: string;
  figure: ReactNode;
  items?: ReactNode[];
  /** The list's one line while it stands closed (more than LIST_OPEN_MAX
   *  items), as the protocol map's boxes say it. */
  summary?: string | null;
  /** A line under the note: the place's "N events" link. */
  after?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = `peth-place-${id}-${useId().replace(/:/g, "")}`;
  const n = items?.length ?? 0;
  const closes = n > LIST_OPEN_MAX;
  return (
    <li className="py-2.5 first:pt-0 last:pb-0" data-peth-place={id}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">{label}</div>
          {note && <div className="text-xs text-rb-500">{note}</div>}
          {after}
        </div>
        <div className="text-sm">{figure}</div>
      </div>
      {closes && (
        <div
          className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 pl-3 text-xs"
          data-peth-place-list=""
          data-anatomy="C24.2·polaris"
        >
          <span className="min-w-0 text-rb-500">{summary}</span>
          <ListToggle open={open} count={n} panelId={panelId} onToggle={() => setOpen(!open)} />
        </div>
      )}
      {items && n > 0 && (!closes || open) && (
        <ul id={closes ? panelId : undefined} className="mt-1.5 space-y-1 pl-3">
          {items.map((it, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 text-xs text-rb-500">
              {it}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const unread = (why: string) => <span className="text-xs text-rb-500">{why}</span>;

/** The svpETH row's line of the pETH rewards owed to the address that the
 *  Fee router has not forwarded (lib/polaris/svpeth-rewards.ts), with the
 *  estimate's receipt; the map's svpETH box says the same. */
function SvpethRewardsLine({
  svpeth,
  headBlock,
}: {
  svpeth: NonNullable<PethPlaces["svpeth"]>;
  headBlock: string | null;
}) {
  const deployment = usePolarisDeployment();
  const owed = svpethRewardsOwed(svpeth.raw, svpeth.supply, svpeth.claimable);
  if (owed == null) return null;
  return (
    <div className="text-xs text-rb-500" data-peth-svpeth-rewards="">
      {SVPETH_REWARDS_WORDS.before}{" "}
      <span className="tabular-nums text-foreground">
        <Prov info={pethSvpethRewardsProv(deployment, headBlock, svpeth)}>
          <RawFigure raw={owed} symbol={PETH.symbol} />
        </Prov>{" "}
        {PETH.symbol}
      </span>{" "}
      {SVPETH_REWARDS_WORDS.after}
    </div>
  );
}

/** What a place's "N events" link needs: the place's row count, the link
 *  that opens the timeline narrowed to it, and the in-page apply. */
export type PethPlaceEvents = (match: (p: PethPlace) => boolean) => {
  rows: number;
  /** The place in a sentence ("USDp CDP #26"), for the link's name. */
  name: string;
  href: string;
  show: () => void;
} | null;

function EventsLink({ events, match }: { events?: PethPlaceEvents; match: (p: PethPlace) => boolean }) {
  const e = events?.(match);
  if (!e) return null;
  return (
    <a
      href={e.href}
      className={`${INLINE_LINK} text-xs`}
      data-anatomy="C24.1·polaris"
      data-peth-place-events={e.rows}
      aria-label={`${e.rows.toLocaleString("en-US")} ${e.rows === 1 ? "event" : "events"} on ${e.name}`}
      onClick={(ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
        ev.preventDefault();
        e.show();
      }}
    >
      {e.rows.toLocaleString("en-US")} {e.rows === 1 ? "event" : "events"} →
    </a>
  );
}

const linkRow = (link: ReactNode, events: ReactNode) => (
  <span className="flex flex-wrap items-baseline gap-x-2">
    {link}
    {events}
  </span>
);

const PLACES_TITLE = "Where this address\u2019s pETH sits";
/** The toggle's name after "Show"/"Hide". */
const PLACES_LABEL = "where this address\u2019s pETH sits";

export function PolarisPethPlaces({
  places: p,
  headRead,
  headBlock,
  storedAsOf,
  events,
}: {
  /** The "N events" links' reader; absent, no place carries one. */
  events?: PethPlaceEvents;
  places: PethPlaces;
  headRead: boolean;
  headBlock: string | null;
  /** The head was not read (`ledger.complete` null): the places the stored
   *  index states (CDPs, deposits, loans) are as of its last read. */
  storedAsOf?: boolean;
}) {
  const deployment = usePolarisDeployment();
  const registry = useReceiptRegistry();
  // Collapsed by its heading as the Lifetime flows panel is (F1), under the
  // explorer's key and this panel's name.
  const explorer = flowsCollapseKeyForPathname(usePathname());
  const collapseKey = explorer ? `${explorer}:peth-places` : null;
  const { collapsed, set: setCollapsed, sectionAttrs } = useSectionCollapse(collapseKey);
  const asOfWords = pethAsOfWords(storedAsOf === true);
  const headUnread = unread(headRead ? "Not read" : PETH_UNREAD.head);
  const lpTotal = p.lp.every((x) => x.share != null) ? p.lp.reduce((s, x) => s + (x.share ?? ZERO), ZERO) : null;
  const lpHeld = p.lp.filter((x) => x.lp != null && x.lp > ZERO);
  return (
    <SectionSidebar section="flows">
      <ProvReceiptsScope registry={registry}>
        {/* The Lifetime flows panel's frame and heading row (P2, F1): the
            page's sections read as one family. */}
        <section
          className={`rounded-2xl bg-raised ${CARD_PAD_X} py-4`}
          data-prov-scope="peth-places"
          data-anatomy="C24·polaris"
          aria-labelledby="peth-places-heading"
          {...sectionAttrs}
          suppressHydrationWarning
        >
          <SectionCollapseScript collapseKey={collapseKey} />
          <div className="pointer-events-none relative z-10 flex min-h-[28px] items-center" data-peth-places-head="">
            {/* The heading holds the title alone; the toggle beside it says
                Show or Hide (F1's row). */}
            <h2
              id="peth-places-heading"
              className={collapseKey ? "sr-only" : `${SECTION_HEADING} pointer-events-auto text-rb-500`}
            >
              {PLACES_TITLE}
            </h2>
            {collapseKey && (
              <SectionCollapseToggle
                title={PLACES_TITLE}
                label={PLACES_LABEL}
                collapsed={collapsed}
                bodyId="peth-places-body"
                onToggle={() => setCollapsed(!collapsed)}
              />
            )}
          </div>
          <div id="peth-places-body" {...(collapseKey ? { "data-flows-body": "" } : {})}>
            <p className="mt-1 text-sm leading-relaxed text-rb-500">
              The list below shows one figure for each place, in its token.
            </p>
            <ul className="mt-3 divide-y divide-[var(--edge-raised)]">
              <Place
                id="wallet"
                label="In the wallet"
                figure={
                  p.wallet != null ? (
                    <Figure
                      raw={p.wallet}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethHeadProv(deployment, "pethHeld", headBlock)}
                    />
                  ) : (
                    headUnread
                  )
                }
              />
              <Place
                id="cdp"
                label="CDP collateral"
                note={`At each CDP's last event${asOfWords}.`}
                figure={
                  p.cdp ? (
                    <Figure
                      raw={p.cdp.total}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethCdpTotalProv(storedAsOf === true, p.cdp.items)}
                    />
                  ) : (
                    unread("Not read")
                  )
                }
                summary={
                  p.cdp &&
                  listSummary(
                    p.cdp.items.length,
                    "CDP",
                    "CDPs",
                    p.cdp.items.map((c) => POLARIS_MARKET_CONFIG[c.market].stable.symbol),
                  )
                }
                items={p.cdp?.items.map((c) => (
                  <>
                    {linkRow(
                      <Link
                        href={polarisPositionHref(deployment, c.market, c.id)}
                        prefetch={false}
                        className={INLINE_LINK}
                      >
                        {POLARIS_MARKET_CONFIG[c.market].stable.symbol} CDP #{c.id}
                      </Link>,
                      <EventsLink
                        events={events}
                        match={(p) => p.kind === "cdp" && p.market === c.market && p.id === c.id}
                      />,
                    )}
                    <Figure
                      raw={c.raw}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethCdpPlaceProv(deployment, c.market, c.id, c.block, c.tx)}
                    />
                  </>
                ))}
              />
              <Place
                id="sp"
                label="Earn Pool deposits"
                note={`pETH gains unclaimed at each deposit's last event${asOfWords}. Gains paid in since are not counted.`}
                figure={
                  p.sp ? (
                    <Figure
                      raw={p.sp.total}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethSpTotalProv(storedAsOf === true, p.sp.items)}
                    />
                  ) : (
                    unread("Not read")
                  )
                }
                summary={
                  p.sp &&
                  listSummary(
                    p.sp.items.length,
                    "deposit",
                    "deposits",
                    p.sp.items.map((s) => POLARIS_MARKET_CONFIG[s.market].stable.symbol),
                  )
                }
                items={p.sp?.items.map((s) => (
                  <>
                    {linkRow(
                      <Link
                        href={polarisDepositHref(deployment, s.market, s.id)}
                        prefetch={false}
                        className={INLINE_LINK}
                      >
                        {POLARIS_MARKET_CONFIG[s.market].stable.symbol} deposit #{s.id}
                      </Link>,
                      <EventsLink
                        events={events}
                        match={(p) => p.kind === "sp_deposit" && p.market === s.market && p.id === s.id}
                      />,
                    )}
                    <Figure
                      raw={s.raw}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethSpPlaceProv(deployment, s.market, s.id, s.block, s.tx)}
                    />
                  </>
                ))}
              />
              <Place
                id="loans"
                label="Floor Loan collateral"
                note={`fpETH, the floor part of pETH, held by the loans${asOfWords}.`}
                figure={
                  p.loans ? (
                    <Figure
                      raw={p.loans.total}
                      symbol={FPETH.symbol}
                      address={deployment.contracts.tokens.fpeth}
                      info={pethLoanTotalProv(storedAsOf === true, p.loans.items)}
                    />
                  ) : (
                    unread("Not read")
                  )
                }
                summary={p.loans && listSummary(p.loans.items.length, "Floor Loan", "Floor Loans", [])}
                items={p.loans?.items.map((l) => (
                  <>
                    {linkRow(
                      <Link href={polarisLoanHref(deployment, l.id)} prefetch={false} className={INLINE_LINK}>
                        Floor Loan #{l.id}
                      </Link>,
                      <EventsLink events={events} match={(p) => p.kind === "loan" && p.id === l.id} />,
                    )}
                    <Figure
                      raw={l.raw}
                      symbol={FPETH.symbol}
                      address={deployment.contracts.tokens.fpeth}
                      info={pethLoanPlaceProv(deployment, l.id)}
                    />
                  </>
                ))}
              />
              <Place
                id="fpeth"
                label="fpETH in the wallet"
                note="Valued at the floor."
                figure={
                  p.fpeth ? (
                    <span className="flex flex-col items-end gap-0.5">
                      <Figure
                        raw={p.fpeth.raw}
                        symbol={FPETH.symbol}
                        address={deployment.contracts.tokens.fpeth}
                        info={pethHeadProv(deployment, "fpethHeld", headBlock)}
                      />
                      {p.fpeth.atFloor != null && p.fpeth.raw > ZERO && (
                        <Figure
                          raw={p.fpeth.atFloor}
                          symbol={NATIVE_ETH.symbol}
                          address={NATIVE_ETH.address}
                          info={pethValuedProv(deployment, "fpethFloor", headBlock, {
                            held: p.fpeth.raw,
                            floor: p.fpeth.floor,
                          })}
                        />
                      )}
                    </span>
                  ) : (
                    headUnread
                  )
                }
              />
              <Place
                id="lp"
                label="Share of the liquidity pools' pETH"
                note="This address's share of the pETH in three pools. LP tokens staked in another contract are not counted."
                figure={
                  lpTotal != null ? (
                    <Figure
                      raw={lpTotal}
                      symbol={PETH.symbol}
                      address={deployment.contracts.tokens.peth}
                      info={pethLpTotalProv(headBlock, p.lp)}
                    />
                  ) : (
                    headUnread
                  )
                }
                items={lpHeld.map((x) => (
                  <>
                    {linkRow(
                      <span>{POLARIS_VENUES[x.venue as PolarisVenueKey]?.label ?? x.address}</span>,
                      <EventsLink events={events} match={(p) => p.kind === "venue" && p.market === x.venue} />,
                    )}
                    {x.share != null ? (
                      <Figure
                        raw={x.share}
                        symbol={PETH.symbol}
                        address={deployment.contracts.tokens.peth}
                        info={pethLpProv(deployment, x.venue as PolarisVenueKey, headBlock, x)}
                      />
                    ) : (
                      headUnread
                    )}
                  </>
                ))}
              />
              <Place
                id="vpeth"
                label="vpETH in the wallet"
                note="The part of pETH above the floor. Splitting one pETH gives one fpETH and one vpETH, and merging them gives the pETH back. Not valued here."
                figure={
                  p.vpeth != null ? (
                    <Figure
                      raw={p.vpeth}
                      symbol={VPETH.symbol}
                      address={deployment.contracts.tokens.vpeth}
                      info={pethHeadProv(deployment, "vpethHeld", headBlock)}
                    />
                  ) : (
                    headUnread
                  )
                }
              />
              <Place
                id="svpeth"
                label="svpETH in the wallet"
                note="vpETH deposited in the svpETH vault, which supplies it to a Morpho Blue market. Shown with the vpETH it converts to. Not valued here."
                after={
                  <>
                    {p.svpeth && <SvpethRewardsLine svpeth={p.svpeth} headBlock={headBlock} />}
                    <EventsLink events={events} match={(p) => p.kind === "svpeth"} />
                  </>
                }
                figure={
                  p.svpeth ? (
                    <span className="flex flex-col items-end gap-0.5">
                      <Figure
                        raw={p.svpeth.raw}
                        symbol={SVPETH.symbol}
                        address={deployment.contracts.tokens.svpeth}
                        info={pethHeadProv(deployment, "svpethHeld", headBlock)}
                      />
                      {p.svpeth.vpeth != null && p.svpeth.raw > ZERO && (
                        <Figure
                          raw={p.svpeth.vpeth}
                          symbol={VPETH.symbol}
                          address={deployment.contracts.tokens.vpeth}
                          info={pethHeadProv(deployment, "svpethVpeth", headBlock)}
                        />
                      )}
                    </span>
                  ) : (
                    headUnread
                  )
                }
              />
            </ul>
          </div>
        </section>
      </ProvReceiptsScope>
    </SectionSidebar>
  );
}
