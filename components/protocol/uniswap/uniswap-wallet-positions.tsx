// A wallet's Uniswap-family positions (U3; rails-ops ui-jobs 556, 568, 573,
// 575), at `<route>/<wallet>` under each explorer: the version's positions
// that hold liquidity, newest first, each opening its page; the other
// version's count links its list where the chain has both. PancakeSwap lists
// the positions the wallet staked in its farm too, marked staked. Ids and
// pairs only: each position's page carries the figures and their receipts.
// On Base an answer may leave its V4 unread (`v4NotRead`, ui-jobs 1011): both
// versions' pages say so where the V4 rows or their count would stand.
//
// SERVER-ONLY: the read uses the bearer token.

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { ListLink } from "@/components/shared/list-link";
import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { HistoryTitleRow } from "@/components/shared/history-tag";
import { UnansweredLine } from "@/components/shared/unanswered-line";
import { fetchUniswapPositions } from "@/lib/api/fetch-uniswap";
import { asksV4, v4NotRead } from "@/lib/uniswap/at-block-paths";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { uniExplorer, type UniChainId, type UniProtocol } from "@/lib/uniswap/deployments";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { isUnlaunchedPath } from "@/lib/shared/protocols";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { poolTokenKeys } from "@/components/protocol/uniswap/pool-focus-keys";
import { PoolWalletList, UniswapOtherCount } from "@/components/protocol/uniswap/pool-wallet-list";
import type { UniswapVersion } from "@/lib/uniswap/types";
import { FRONT_DOOR } from "@/lib/uniswap/words";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
export const isWallet = (w: string): boolean => ADDRESS.test(w);

export const ROW =
  "flex items-center gap-3 rounded-xl border border-rb-200 bg-raised px-4 py-3 transition-colors duration-150 hover:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-rb-600";

export async function UniswapWalletPositions({
  version,
  wallet: raw,
  protocol = "uniswap",
  chainId = 1,
  focusRow,
}: {
  version: UniswapVersion;
  wallet: string;
  protocol?: UniProtocol;
  chainId?: UniChainId;
  /** Wraps each row for Focus mode (the route page's gate); rows are drawn bare without it. */
  focusRow?: (tokens: string[], row: ReactNode) => ReactNode;
}) {
  if (!isWallet(raw)) notFound();
  const wallet = raw.toLowerCase();
  const x = uniExplorer(protocol, chainId, version);
  const session = x.id as SessionProtocol;
  const other: UniswapVersion = version === "v3" ? "v4" : "v3";
  const home = x.route;
  const answer = await fetchUniswapPositions(wallet, protocol, chainId);
  const all = answer.kind === "ok" ? answer.data.positions : [];
  const mine = all.filter((p) => p.version === version);
  const others = all.filter((p) => p.version === other);
  const v4Unread = answer.kind === "ok" && v4NotRead(asksV4(protocol, chainId), answer.data);
  // A launched explorer never links into an unlaunched one (lib/ipor-fusion/label-href.ts): while
  // the other version's explorer is unlaunched, its count stands as plain text.
  const otherRoute = `${uniExplorer(protocol, chainId, other).route}/${wallet}`;
  const otherHref = isUnlaunchedPath(otherRoute) ? null : otherRoute;
  const unreadNote = (className: string) => (
    <p className={className} data-uniswap-v4-unread="">
      {FRONT_DOOR.v4Unread(protocol)}
    </p>
  );
  // Focus (ui-jobs 557): on Ethereum the list keeps the positions with a side
  // of their pair in focus and counts what it kept; the Base and Arbitrum
  // routes pass `focusRow` and gate each row themselves (uniswap-focus.tsx).
  const counted = !focusRow;
  return (
    <div className="py-8" data-anatomy="U3" data-uniswap-wallet={wallet}>
      <header className="mb-5">
        <DetailTopRow
          walletPage
          // Base and Arbitrum keep the wallet group.
          held={
            chainId === 1
              ? {
                  positions:
                    answer.kind === "ok" && !answer.data.truncated && !(version === "v4" && v4Unread)
                      ? mine.map(() => ({ status: "open" }))
                      : null,
                  path: `${home}/${wallet}`,
                }
              : undefined
          }
          session={session}
          fallbackHref={home}
          showStamp={false}
          priceReason={ORACLE_USD_REASON[session]}
          owner={{ wallet, filterProtocol: null, ...(chainId === 1 ? {} : { chain: chainId }) }}
          tools={false}
        />
        <HistoryTitleRow id={session}>
          <h2 className="text-lg font-semibold text-foreground">{FRONT_DOOR.heading(version, protocol)}</h2>
        </HistoryTitleRow>
      </header>
      {answer.kind !== "ok" ? (
        <UnansweredLine ceiling={answer.kind === "ceiling"} className="text-sm text-rb-500">
          {FRONT_DOOR.unanswered}
        </UnansweredLine>
      ) : version === "v4" && v4Unread ? (
        unreadNote("text-sm text-rb-500")
      ) : mine.length === 0 ? (
        <p className="text-sm text-rb-500" data-uniswap-none="">
          {FRONT_DOOR.none(version, protocol)}
        </p>
      ) : counted ? (
        <PoolWalletList
          rows={mine.map((p) => ({
            key: p.id,
            href: `${home}/position/${p.id}`,
            label: FRONT_DOOR.row(p, version),
            keys: poolTokenKeys(chainId, [p.token0, p.token1]),
            chain: chainId,
            attrs: { "data-uniswap-position-row": p.id },
          }))}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {mine.map((p) => {
            const row = (
              <li key={p.id}>
                <ListLink href={`${home}/position/${p.id}`} className={ROW} data-uniswap-position-row={p.id}>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                    {FRONT_DOOR.row(p, version)}
                  </span>
                  {p.staked && (
                    <span
                      className="shrink-0 rounded-full border border-rb-300 px-1.5 py-px text-[11px] text-rb-500 dark:border-rb-500"
                      data-uniswap-staked=""
                    >
                      {FRONT_DOOR.staked}
                    </span>
                  )}
                  <ArrowRight
                    className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
                    aria-hidden="true"
                  />
                </ListLink>
              </li>
            );
            return focusRow ? (
              <Fragment key={p.id}>{focusRow([p.token0.address, p.token1.address], row)}</Fragment>
            ) : (
              row
            );
          })}
        </ul>
      )}
      {answer.kind === "ok" && answer.data.truncated && (
        <p className="mt-3 text-sm text-rb-500">{FRONT_DOOR.truncated}</p>
      )}
      {version === "v3" && v4Unread && unreadNote("mt-4 text-sm text-rb-500")}
      {others.length > 0 && counted && (
        <UniswapOtherCount
          others={others.map((p) => poolTokenKeys(chainId, [p.token0, p.token1]))}
          version={other}
          chain={chainId}
          protocol={protocol}
          href={`${uniExplorer(protocol, chainId, other).route}/${wallet}`}
        />
      )}
      {others.length > 0 && !counted && (
        <p className="mt-4 text-sm" data-uniswap-other={other}>
          {otherHref ? (
            <Link href={otherHref} className={INLINE_LINK}>
              {FRONT_DOOR.other(other, others.length, protocol)}
            </Link>
          ) : (
            FRONT_DOOR.other(other, others.length, protocol)
          )}
        </p>
      )}
    </div>
  );
}
