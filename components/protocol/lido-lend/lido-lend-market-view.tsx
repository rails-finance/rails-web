"use client";

// The Lido Lend market page (R2 on the shared product shell): the market's
// head (its totals as the index replays them), then Market controls (the
// controller's supply cap, freeze and pause now, with how often each changed,
// and the core's settlement setting), the lender vault, and the parameters
// Lido set at creation. The totals and the controls are rails-server's
// /api/lido-lend reads (lib/sources/api/lido-lend.ts); the rates and the
// oracle's price are a head read of the chain (lib/sources/chain/lido-lend-head.ts),
// stamped with its block.

import { readReceipt } from "@/lib/shared/figure-receipt";
import { shiftDecimal, numberText } from "@/lib/utils/format";
import Link from "next/link";
import type { ReactNode } from "react";
import { MarketPage } from "@/components/shared/product/market-page";
import { Prov } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { MarketModel, ProductSection } from "@/lib/shared/product/model";
import type { ProtocolEntry } from "@/lib/shared/protocols";
import { formatCompact } from "@/lib/shared/format-compact";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { LLTV_TIP, lifBonusText, MORPHO_TERMS, morphoLif } from "@/lib/morpho/terms";
import {
  LIDO_LEND_BASE_PATH,
  LIDO_LEND_CONTRACTS,
  LIDO_LEND_DOCS,
  lidoLendPositionHref,
} from "@/lib/lido-lend/deployment";
import type { LidoLendMarketPage } from "@/lib/lido-lend/page-data";
import { LIDO_LEND_MARKET_NOTES as N, LIDO_LEND_POSITION_NOTES } from "@/lib/lido-lend/receipt-notes";
import { controlChangeWords } from "@/lib/lido-lend/rows";
import { durationWords, timeWords } from "@/lib/lido-lend/words";
import {
  bannedCountProv,
  changeCountProv,
  headOraclePriceProv,
  headRateProv,
  vaultValueProv,
  controllerStateProv,
  marketFromTotalsProv,
  marketLifProv,
  marketLltvProv,
  marketTotalProv,
  settlementProv,
  suppliedProv,
} from "@/lib/lido-lend/provenance";
import {
  LidoLendFixtureNote,
  LidoLendHistoryLoadingNote,
} from "@/components/protocol/lido-lend/lido-lend-fixture-note";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside MarketPage's head and sections, each a ProvSection that holds its receipts scope";

const n = (v: number) => v.toLocaleString("en-US");
const weth = (v: number) => numberText(v, { maximumFractionDigits: 2 });
const pct = (f: number, places = 2) => `${numberText(f * 100, { maximumFractionDigits: places })}%`;
const times = (k: number) => (k === 0 ? "never changed" : k === 1 ? "changed once" : `changed ${n(k)} times`);

function AddressLink({ address }: { address: string }) {
  return (
    <a
      className={`${INLINE_LINK} font-mono`}
      href={explorerUrl(MAINNET_CHAIN_ID, "address", address)}
      target="_blank"
      rel="noreferrer"
    >
      {address.slice(0, 6)}…{address.slice(-4)}
    </a>
  );
}

const docLink = (d: { label: string; href: string }, item: string) => ({
  title: d.label,
  subtitle: "Opens Lido's docs",
  href: d.href,
  item,
});

/** One row of a two-column list: the label, then the value. */
function Row({ label, children, tip }: { label: ReactNode; children: ReactNode; tip?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2" title={tip}>
      <dt className="text-sm text-rb-500">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums text-foreground">{children}</dd>
    </div>
  );
}

export function LidoLendMarketView({ data, protocol }: { data: LidoLendMarketPage; protocol: ProtocolEntry }) {
  const { view, vault, head } = data;
  const hm = head?.market ?? null;
  const m = view.market;
  const s = view.state;
  const k = view.controls;
  const L = m.loan;

  const sections: ProductSection[] = [
    {
      scope: "lido-lend-controls",
      anatomy: "M3.11",
      title: "Market controls",
      tools: { links: [docLink(LIDO_LEND_DOCS.committees, "lido-docs-committees")] },
      raised: "narrow",
      body: k ? (
        <div>
          <p className="mb-2 text-xs text-rb-500">
            The table below shows the market&rsquo;s controls{k.block != null ? ` at block ${n(k.block)}` : ""}, as its
            controller holds them, and how many times each has changed{" "}
            {k.capped ? "in the newest 1,000 changes" : "since the market was deployed"}.
          </p>
          <dl className="divide-y divide-rb-200 dark:divide-rb-800" data-lido-lend-controls="">
            <Row label="Supply cap">
              <Prov
                info={controllerStateProv(
                  "The supply cap",
                  m,
                  k.block,
                  k.supplyCap.raw === "0" ? N.noCap : N.cap,
                  k.supplyCap.raw,
                )}
              >
                <span>{k.supplyCap.raw === "0" ? "None" : `${n(k.supplyCap.n)} ${L.symbol}`}</span>
              </Prov>{" "}
              <Prov info={changeCountProv("Supply cap changes", "SupplyCapSet", m, k.block, k.capped)}>
                <span className="font-normal text-rb-500">· {times(k.changes.supplyCap)}</span>
              </Prov>
            </Row>
            <Row label="Frozen">
              <Prov info={controllerStateProv("Whether the market is frozen", m, k.block, N.frozen)}>
                <span>{k.frozen ? "Yes" : "No"}</span>
              </Prov>{" "}
              <Prov info={changeCountProv("Freezes and unfreezes", "FrozenSet", m, k.block, k.capped)}>
                <span className="font-normal text-rb-500">· {times(k.changes.frozen)}</span>
              </Prov>
            </Row>
            <Row label="Paused">
              <Prov info={controllerStateProv("Whether the market is paused, and until when", m, k.block, N.paused)}>
                <span>{k.pausedUntil != null ? `Until ${timeWords(k.pausedUntil)}` : "No"}</span>
              </Prov>{" "}
              <Prov info={changeCountProv("Pauses and resumes", "Paused and Resumed", m, k.block, k.capped)}>
                <span className="font-normal text-rb-500">· {times(k.changes.paused)}</span>
              </Prov>
            </Row>
            <Row label="Settlement">
              <Prov info={settlementProv(m)}>
                <span>{k.settlementEnabled ? "On" : "Off"}</span>
              </Prov>{" "}
              <span className="font-normal text-rb-500">· set when the market was created</span>
            </Row>
            <Row label="Accounts banned by a guardian">
              <Prov info={bannedCountProv(m, k.block)}>
                <span>{n(k.bannedAccounts)}</span>
              </Prov>
            </Row>
          </dl>
          {k.history.length > 0 && (
            <>
              <p className="mt-4 mb-2 text-xs text-rb-500">
                {k.capped
                  ? "The list below holds the newest 1,000 changes, newest first."
                  : "The list below holds every change, newest first."}
              </p>
              <ol className="space-y-1 text-xs tabular-nums text-rb-500" data-lido-lend-control-changes="">
                {[...k.history]
                  .sort((a, b) => Number(b.block_number) - Number(a.block_number))
                  .map((c, i) => (
                    <li key={`${c.block_number}-${c.kind}-${i}`}>
                      <span className="text-foreground">{controlChangeWords(c, L)}</span>
                      {c.kind === "paused" && c.pause_seconds ? ` for ${durationWords(Number(c.pause_seconds))}` : ""}
                      {" · block "}
                      {n(Number(c.block_number))}
                      {c.block_timestamp ? ` · ${timeWords(Number(c.block_timestamp))}` : ""}
                    </li>
                  ))}
              </ol>
            </>
          )}
        </div>
      ) : (
        <p className="text-sm text-rb-500">The index holds no controller state for this market yet.</p>
      ),
    },
    {
      scope: "lido-lend-vault",
      anatomy: "M3.12",
      title: "Lender vault",
      tools: { links: [docLink(LIDO_LEND_DOCS.architecture, "lido-docs-architecture")] },
      raised: "narrow",
      body: (
        <div className="space-y-2 text-sm">
          <p className="text-rb-500">
            Depositors lend through {m.vault.name}, an ERC-4626 vault that holds one supply position in this market. A
            depositor who cannot be paid from idle WETH can take a fallback exit.
          </p>
          <dl className="divide-y divide-rb-200 dark:divide-rb-800">
            <Row label="Vault">
              <AddressLink address={m.vault.address} />
            </Row>
            <Row label="Supplied by the vault">
              {vault?.lend?.supplied ? (
                <Prov
                  {...readReceipt(
                    suppliedProv(
                      L.symbol,
                      { marketId: m.id, account: m.vault.address, blockNumber: vault.totalsBlock ?? undefined },
                      {
                        raw: vault.lend.supplied.raw,
                        shares: vault.lend.supplyShares,
                        totals: vault.totals ?? undefined,
                      },
                      LIDO_LEND_POSITION_NOTES.suppliedToRead,
                    ),
                    vault.lend.supplied.n,
                    shiftDecimal(vault.lend.supplied.raw, L.decimals),
                  )}
                >
                  <span>
                    {formatCompact(vault.lend.supplied.n)} {L.symbol}
                  </span>
                </Prov>
              ) : (
                <span className="font-normal text-rb-500">not in the index yet</span>
              )}
            </Row>
          </dl>
          <Link className={INLINE_LINK} href={lidoLendPositionHref(m.id, m.vault.address)} prefetch={false}>
            The vault&rsquo;s position and its history
          </Link>
          {data.depositors && data.depositors.rows.length > 0 && (
            <div className="pt-2" data-lido-lend-depositors="">
              <p className="text-rb-500">
                The list below names the vault&rsquo;s depositors, largest first, each with its shares in {L.symbol} at
                the vault&rsquo;s rate
                {data.depositors.total > data.depositors.rows.length
                  ? ` (the largest ${data.depositors.rows.length} of ${data.depositors.total.toLocaleString("en-US")})`
                  : ""}
                .
              </p>
              <dl className="divide-y divide-rb-200 dark:divide-rb-800">
                {data.depositors.rows.map((d) => (
                  <Row
                    key={d.account}
                    label={
                      <Link className={INLINE_LINK} href={lidoLendPositionHref(m.id, d.account)} prefetch={false}>
                        {`${d.account.slice(0, 6)}…${d.account.slice(-4)}`}
                      </Link>
                    }
                  >
                    {d.vault?.value ? (
                      <Prov
                        {...readReceipt(
                          vaultValueProv(
                            m,
                            { marketId: m.id, account: d.account, blockNumber: d.totalsBlock ?? undefined },
                            {
                              shares: d.vault.shares.raw,
                              vaultTotalShares: d.vault.vaultTotalShares,
                              vaultCoreShares: d.vault.vaultCoreShares,
                              totals: d.totals ?? null,
                            },
                          ),
                          d.vault.value.n,
                          shiftDecimal(d.vault.value.raw, L.decimals),
                        )}
                      >
                        <span>
                          {formatCompact(d.vault.value.n)} {L.symbol}
                        </span>
                      </Prov>
                    ) : (
                      <span>{formatCompact(d.vault?.shares.n ?? 0)} shares</span>
                    )}
                  </Row>
                ))}
              </dl>
            </div>
          )}
        </div>
      ),
    },
    {
      scope: "lido-lend-parameters",
      anatomy: "M3.5",
      title: "Parameters",
      tools: { links: [docLink(LIDO_LEND_DOCS.market, "lido-docs-market")] },
      raised: "narrow",
      body: (
        <dl className="divide-y divide-rb-200 dark:divide-rb-800 text-sm">
          <Row label={MORPHO_TERMS.lltv} tip={LLTV_TIP}>
            <Prov info={marketLltvProv(m)}>{pct(m.lltv)}</Prov>
          </Row>
          <Row label={MORPHO_TERMS.lif}>
            <Prov info={marketLifProv(m)}>{lifBonusText(morphoLif(m.lltv))}</Prov>
          </Row>
          <Row label="Oracle">
            {m.oracle.name} · <AddressLink address={m.oracle.address} />
          </Row>
          <Row label="Interest rate model">
            AdaptiveCurveIrm through IrmRouter · <AddressLink address={LIDO_LEND_CONTRACTS.irmRouter} />
          </Row>
          <Row label="Controller">
            <AddressLink address={m.controller} />
          </Row>
          <Row label="Created by">
            LidoLendOwner · <AddressLink address={LIDO_LEND_CONTRACTS.owner} />
          </Row>
        </dl>
      ),
    },
  ];

  const model: MarketModel = {
    head: {
      scope: "lido-lend-market",
      title: m.label,
      subtitle: (
        <span>
          WETH lent against wstETH. Only Lido&rsquo;s LidoLendOwner contract creates markets.{" "}
          <a className={INLINE_LINK} href={m.docs} target="_blank" rel="noreferrer">
            {LIDO_LEND_DOCS.market.label}
          </a>
        </span>
      ),
      figures: s
        ? [
            {
              slot: "sizeIn",
              label: "Supplied",
              value: (
                <Prov
                  {...readReceipt(
                    marketTotalProv("WETH supplied", "totalSupplyAssets", m, s.block, s.supplyAssets.raw),
                    s.supplyAssets.n,
                    shiftDecimal(s.supplyAssets.raw, L.decimals),
                  )}
                >
                  <span data-vital="supplied">
                    {weth(s.supplyAssets.n)} {L.symbol}
                  </span>
                </Prov>
              ),
            },
            {
              slot: "sizeOut",
              label: "Borrowed",
              value: (
                <Prov
                  {...readReceipt(
                    marketTotalProv("WETH borrowed", "totalBorrowAssets", m, s.block, s.borrowAssets.raw),
                    s.borrowAssets.n,
                    shiftDecimal(s.borrowAssets.raw, L.decimals),
                  )}
                >
                  <span data-vital="borrowed">
                    {weth(s.borrowAssets.n)} {L.symbol}
                  </span>
                </Prov>
              ),
            },
            {
              slot: "sizeFree",
              label: "Available",
              tip: "Supplied less borrowed: the WETH a lender could withdraw now.",
              value: (
                <Prov
                  {...readReceipt(
                    marketFromTotalsProv("Available", m, s.block, {
                      supply: s.supplyAssets.raw,
                      borrow: s.borrowAssets.raw,
                    }),
                    s.available.n,
                    shiftDecimal(s.available.raw, L.decimals),
                  )}
                >
                  <span data-vital="available">
                    {weth(s.available.n)} {L.symbol}
                  </span>
                </Prov>
              ),
            },
            ...(hm
              ? ([
                  {
                    slot: "rateIn",
                    label: "Supply APY",
                    tip: "What lenders earn at the head block: the borrow rate times the share lent out, less the fee, compounded over a year.",
                    value: (
                      <Prov
                        {...readReceipt(
                          headRateProv("Supply APY", m, hm.blockNumber, hm.ratePerSecond, hm.utilization, hm.fee),
                          hm.supplyApy,
                          undefined,
                          { percent: true },
                        )}
                      >
                        <span data-vital="supply-rate">{pct(hm.supplyApy)}</span>
                      </Prov>
                    ),
                  },
                  {
                    slot: "rateOut",
                    label: "Borrow APY",
                    tip: `What borrowers pay at the head block, compounded over a year: ${pct(hm.borrowApr)} a year before compounding. The IrmRouter routes the market to the AdaptiveCurveIrm, capped at 4.47% a year.`,
                    value: (
                      <Prov
                        {...readReceipt(
                          headRateProv("Borrow APY", m, hm.blockNumber, hm.ratePerSecond, hm.utilization, hm.fee),
                          hm.borrowApy,
                          undefined,
                          { percent: true },
                        )}
                      >
                        <span data-vital="borrow-rate">{pct(hm.borrowApy)}</span>
                      </Prov>
                    ),
                  },
                  {
                    slot: "price",
                    label: `${m.collateral.symbol} price`,
                    tip: "The market oracle's price at the head block. It follows stETH's share rate, counts one stETH as one ETH and publishes no timestamp: it moves when Lido's oracle reports.",
                    value: (
                      <Prov
                        {...readReceipt(
                          headOraclePriceProv(m, hm.blockNumber, hm.priceRaw),
                          hm.oraclePrice,
                          shiftDecimal(hm.priceRaw, 36 + L.decimals - m.collateral.decimals),
                        )}
                      >
                        <span data-vital="oracle-price">
                          {hm.oraclePrice.toLocaleString("en-US", {
                            minimumFractionDigits: 4,
                            maximumFractionDigits: 4,
                          })}{" "}
                          {L.symbol}
                        </span>
                      </Prov>
                    ),
                  },
                ] as const)
              : []),
            {
              slot: "usage",
              label: "Utilization",
              value:
                s.utilization != null ? (
                  <Prov
                    {...readReceipt(
                      marketFromTotalsProv("Utilization", m, s.block, {
                        supply: s.supplyAssets.raw,
                        borrow: s.borrowAssets.raw,
                      }),
                      s.utilization,
                      undefined,
                      { percent: true },
                    )}
                  >
                    <span data-vital="utilization">{pct(s.utilization)}</span>
                  </Prov>
                ) : (
                  <span data-vital="utilization">—</span>
                ),
            },
          ]
        : [],
      notes: s ? (
        <span>
          Totals at block {n(s.block)}, last accrued {timeWords(s.lastUpdate)}; a fee of{" "}
          <Prov info={marketTotalProv("The fee", "fee", m, s.block, s.feeRaw)}>
            <span className="text-foreground">{pct(s.fee)}</span>
          </Prov>{" "}
          of the interest borrowers pay.
          {hm
            ? ` Rates and the oracle's price at block ${n(hm.blockNumber)}, ${timeWords(hm.timestamp)}.`
            : " The rates and the oracle's price were not read."}
        </span>
      ) : (
        <span>The index holds no totals for this market yet.</span>
      ),
      entries: [{ label: "View all positions in this market", href: LIDO_LEND_BASE_PATH }],
      readAt: null,
      tools: { links: [docLink(LIDO_LEND_DOCS.home, "lido-docs-home")] },
      explainer: {
        label: "market explanation",
        body: (
          <p className="text-sm leading-relaxed">
            Borrowers post wstETH and borrow WETH up to the market&rsquo;s {pct(m.lltv)} {MORPHO_TERMS.lltv}, with the
            collateral valued at the oracle&rsquo;s price, which follows stETH&rsquo;s share rate and counts one stETH
            as one ETH. New collateral counts toward borrowing once it has finished activating. Lenders earn the
            interest borrowers pay, less the fee.
          </p>
        ),
      },
      anatomy: "M3.1",
      bandHooks: { "data-anatomy": "M3.2" },
    },
    sections,
  };

  return (
    <>
      {data.fixtures && <LidoLendFixtureNote />}
      {data.loading && <LidoLendHistoryLoadingNote />}
      <MarketPage
        header={{ protocol, item: true, title: `${m.label} market on Ethereum` }}
        market={{ state: "ok", data: model }}
        what={`the ${m.label} market`}
      />
      <ProvInspectorLayer />
    </>
  );
}
