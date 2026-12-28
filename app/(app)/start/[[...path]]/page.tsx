// /start and every step under it (rails-ops ui-jobs 478). The question stack
// is the layout's (app/(app)/start/layout.tsx); this page names the step's
// title, answers an unknown path with a 404, and at a leaf (results, the
// explorer roster) draws its content under the stack.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/shared/chain-toggle";
import { ExplorerPicker } from "@/components/start/explorer-picker";
import { CHAINS } from "@/lib/shared/chains";
import { withoutLiquidations } from "@/lib/start/liquidation-probe";
import { loadVaultIndex } from "@/lib/vaults/index-read";
import { indexGapLines } from "@/lib/vaults/index-gap-words";
import { shownOnArrival } from "@/lib/vaults/roster-preset";
import type { VaultSummary } from "@/lib/vaults/summary";
import { indexReadAt } from "@/lib/vaults/index-rosters";
import { ReadTimeLine } from "@/components/shared/read-time-line";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { resultRows, type ResultRow } from "@/lib/start/results";
import { readAssetDoor, ASSET_DOOR_POOL } from "@/lib/start/asset-door";
import { AssetDoorCards } from "@/components/start/asset-door";
import { ASSET_DOOR, HEALTH_DISCLAIMER } from "@/lib/vaults/health-words";
import { PairDoorCards } from "@/components/start/pair-door";
import { InFocusSymbol, StartOutOfFocus } from "@/components/start/start-focus";
import { fetchUniswapPair } from "@/lib/api/fetch-uniswap";
import { UnansweredLine } from "@/components/shared/unanswered-line";
import { PAIRS, PAIR_TOKENS, pairCards, type PairKey } from "@/lib/uniswap/pairs";
import { PAIR_DOOR } from "@/lib/uniswap/words";
import {
  TREE,
  builtPaths,
  coinSlug,
  groupPhrase,
  resolveStartPath,
  vaultsHref,
  type GroupKey,
  type Leaf,
  type ResultsKey,
} from "@/lib/start/tree";

// Static, rebuilt every ten minutes: the liquidation probe's cache window.
export const revalidate = 600;

/** The tree's paths, except the coin lists: those are rendered on their first
 *  visit and revalidated from there (lib/start/tree.ts, builtPaths). */
export function generateStaticParams(): { path: string[] }[] {
  return builtPaths().map((path) => ({ path }));
}

type Params = { params: Promise<{ path?: string[] }> };

const QUESTION =
  "mb-2 font-sans font-semibold tracking-tight leading-tight text-foreground text-[clamp(28px,4.5vw,44px)]";

/** A link to another page resting on a card: NAV_BUTTON's blue border on hover
 *  (color-grammar.md §4a). */
/** A row whose listing cannot take the answer's filter or sort: the link opens
 *  the whole list, and the line says why (was "Opens the full list"; Miles,
 *  6 Nov 2026). */
const UNFILTERED: Record<ResultsKey, string> = {
  borrow: "Every position: this list can't filter by collateral",
  "near-liquidation": "Every position: this list can't sort by risk",
  liquidated: "Every position: this list can't filter to liquidations",
};

const PAGE_ROW =
  "flex items-center gap-3 rounded-xl border border-rb-200 bg-raised px-4 py-3 transition-colors duration-150 hover:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-rb-600";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { path = [] } = await params;
  const r = resolveStartPath(path);
  if (!r) return {};
  return {
    // Absolute: the site template would print "Rails | Start here".
    title: { absolute: r.answers.length ? `Start here · ${r.answers.join(" › ")}` : "Start here" },
    description: r.leaf ? leafHeading(r.leaf) : r.levels[r.levels.length - 1].node.question,
    alternates: { canonical: `/start${path.length ? `/${path.join("/")}` : ""}` },
  };
}

function leafHeading(leaf: Leaf): string {
  if (leaf.kind === "asset") return ASSET_DOOR.heading(leaf.symbol);
  if (leaf.kind === "pairs") return PAIR_DOOR.listQuestion;
  if (leaf.kind === "pair") return PAIR_DOOR.heading(PAIRS[leaf.pair].base, PAIRS[leaf.pair].quote);
  if (leaf.kind === "roster") return TREE.rosters[leaf.roster].question;
  if (leaf.kind === "coins") return TREE.groups[leaf.group].coins?.question ?? TREE.groups[leaf.group].label;
  return TREE.results[leaf.results].heading.replace("{group}", leaf.group ? groupPhrase(leaf.group) : "");
}

export default async function StartPage({ params }: Params) {
  const { path = [] } = await params;
  const r = resolveStartPath(path);
  if (!r) notFound();
  // The stack is the layout's; the page draws the leaf under it, if any.
  return r.leaf ? <LeafContent leaf={r.leaf} base={`/start/${path.join("/")}`} /> : null;
}

function LeafContent({ leaf, base }: { leaf: Leaf; base: string }) {
  if (leaf.kind === "results") return <Results results={leaf.results} group={leaf.group} />;
  if (leaf.kind === "coins") return <Coins group={leaf.group} base={base} />;
  if (leaf.kind === "asset")
    return <AssetStep group={leaf.group} symbol={leaf.symbol} groupBase={base.slice(0, base.lastIndexOf("/"))} />;
  if (leaf.kind === "pairs") return <Pairs base={base} />;
  if (leaf.kind === "pair") return <PairStep pair={leaf.pair} pairsBase={base.slice(0, base.lastIndexOf("/"))} />;
  return (
    <>
      <h2 className={QUESTION}>{TREE.rosters[leaf.roster].question}</h2>
      <p className="mb-8 max-w-2xl text-lg text-rb-500">{TREE.rosters[leaf.roster].line}</p>
      <ExplorerPicker mode={leaf.roster} />
    </>
  );
}

async function Results({ results, group }: { results: ResultsKey; group?: GroupKey }) {
  let rows = resultRows(results, group);
  if (results === "liquidated") {
    // A row that opens on "0 Troves" is left off (ui-jobs 488).
    const empty = await withoutLiquidations(rows.map((r) => r.entry.id));
    rows = rows.filter((r) => !empty.has(r.entry.id));
  }
  return (
    <div data-anatomy="G5" data-start-results={results}>
      <h2 className={QUESTION}>{leafHeading({ kind: "results", results, group })}</h2>
      <p className="mb-8 max-w-2xl text-lg text-rb-500">{TREE.results[results].line}</p>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.entry.id}>
            <Link
              href={row.href}
              data-start-result={row.entry.id}
              data-start-applied={row.applied ? "" : undefined}
              className={PAGE_ROW}
            >
              <ProtocolIcon id={row.entry.id} className="h-6 w-6 shrink-0" />
              {/* Columns from sm (Miles, 6 Nov 2026): the name, the chain named
                  in words for a newcomer, then what the row matched (the
                  collateral as tokens) or why the list opens whole. Below sm
                  the line sits under the name and the chain at the right. */}
              <span className="flex min-w-0 flex-1 flex-col sm:w-48 sm:flex-none">
                <span className="truncate text-base font-medium text-foreground">{row.entry.label}</span>
                <span className="sm:hidden">
                  <ResultLine row={row} results={results} />
                </span>
              </span>
              <span
                className="inline-flex shrink-0 items-center gap-1.5 text-sm text-rb-500 sm:w-28"
                data-start-chain=""
              >
                <ChainGlyph chainId={row.entry.chainId} className="h-3.5 w-3.5" />
                {CHAINS[row.entry.chainId].name}
              </span>
              <span className="hidden min-w-0 flex-1 sm:block">
                <ResultLine row={row} results={results} />
              </span>
              <ArrowRight
                className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A result row's line: the collateral it matched, as tokens ("ETH only" where
 *  the explorer takes one), or the sort's label; and, where its listing cannot
 *  take the answer, why it opens whole. */
function ResultLine({ row, results }: { row: ResultRow; results: ResultsKey }) {
  const whole = row.applied ? null : UNFILTERED[results];
  if (row.symbols && row.symbols.length > 0)
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-rb-500">
        {row.symbols.map((sym) => (
          <span key={sym} className="inline-flex items-center gap-1">
            <TokenChipIcon symbol={sym} size={14} filterable={false} untitled />
            {row.only ? `${sym} only` : sym}
          </span>
        ))}
        {whole && <span className="basis-full">{whole}</span>}
      </span>
    );
  const text = [row.detail, whole].filter(Boolean).join(" · ");
  return text ? <span className="block text-sm text-rb-500">{text}</span> : null;
}

/** A group's coins with the vaults that hold each, most first: the count is
 *  the rows the family rosters open on under the link's `?asset=`
 *  (shownOnArrival), summed across them; the /vaults overview's cards count
 *  every vault over the coin, funded or not. A coin with none is left off.
 *  With a roster or a holders census unread a count would be wrong and an
 *  absent coin may be held: every coin is listed, in the tree's order, with no
 *  count. */
async function coinCounts(group: GroupKey): Promise<{
  gapLines: string[];
  coins: { label: string; symbol: string; count: number | null }[];
  /** When the oldest roster counted was read; null where no count is stated. */
  readAt: number | null;
}> {
  const g = TREE.groups[group];
  const { vaults, gaps, rosters } = await loadVaultIndex();
  const gapLines = indexGapLines(gaps, "counts");
  if (gaps.rosters.length > 0 || gaps.holders)
    return {
      gapLines,
      readAt: null,
      coins: (g.coins?.symbols ?? []).map((s) => ({ label: s, symbol: s, count: null })),
    };
  // Counted as the roster counts the rows the link opens on: funded vaults,
  // under its preset unless that leaves none (lib/vaults/roster-preset.ts).
  const bySymbol = new Map<string, VaultSummary[]>();
  for (const v of vaults) {
    if (!v.asset.named) continue;
    const key = v.asset.symbol.toLowerCase();
    bySymbol.set(key, [...(bySymbol.get(key) ?? []), v]);
  }
  const held = new Map<string, { symbol: string; count: number }>();
  for (const [key, list] of bySymbol) {
    const count = shownOnArrival(list).length;
    if (count > 0) held.set(key, { symbol: list[0].asset.symbol, count });
  }
  const coins = (g.coins?.symbols ?? [])
    .flatMap((s) => {
      const h = held.get(s.toLowerCase());
      return h ? [{ label: s, ...h }] : [];
    })
    .sort((x, y) => y.count - x.count);
  return { gapLines, coins, readAt: indexReadAt(rosters) };
}

/** A group's coins (G8; ui-jobs 525): "All <group>" first, then a row per
 *  coin opening its asset step (G9; ui-jobs 553), most held first; above the
 *  rows, what the index is missing. */
async function Coins({ group, base }: { group: GroupKey; base: string }) {
  const g = TREE.groups[group];
  const { gapLines, coins: rows, readAt } = await coinCounts(group);
  return (
    <div data-anatomy="G8" data-start-coins={group}>
      <h2 className={QUESTION}>{g.coins?.question ?? g.label}</h2>
      <p className="mb-8 max-w-2xl text-lg text-rb-500">Each opens the vaults that take it.</p>
      <Link href={vaultsHref(group)} className={PAGE_ROW} data-start-coin="all">
        <span className="flex -space-x-1.5" aria-hidden="true">
          {(g.icons ?? []).map((sym) => (
            <span key={sym} className="rounded-full ring-2 ring-[var(--surface-raised)]">
              <TokenChipIcon symbol={sym} size={24} filterable={false} untitled />
            </span>
          ))}
        </span>
        <span className="text-base font-medium text-foreground">All {groupPhrase(group)}</span>
        <ArrowRight
          className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
          aria-hidden="true"
        />
      </Link>
      {gapLines.map((line) => (
        <p key={line} className="mt-4 text-sm text-rb-500" data-index-gap="">
          {line}
        </p>
      ))}
      <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((c) => (
          <li key={c.symbol}>
            <Link href={`${base}/${coinSlug(c.label)}`} className={PAGE_ROW} data-start-coin={c.symbol}>
              <TokenChipIcon symbol={c.label} size={24} filterable={false} untitled />
              <span className="text-base font-medium text-foreground">{c.label}</span>
              {c.count != null && (
                <span className="text-sm text-rb-500">
                  {c.count.toLocaleString("en-US")} {c.count === 1 ? "vault" : "vaults"}
                </span>
              )}
              <ArrowRight
                className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
      <ReadTimeLine at={readAt} verb="Counted" className="mt-4" />
    </div>
  );
}

/** One coin's vaults (G9; ui-jobs 553, door 2): the group's coins as chips,
 *  the coin chosen; the heading; the one line on what the figures are; then
 *  the cards (components/start/asset-door.tsx). Owns no page beyond the step. */
async function AssetStep({ group, symbol, groupBase }: { group: GroupKey; symbol: string; groupBase: string }) {
  const [{ coins }, door] = await Promise.all([coinCounts(group), readAssetDoor(symbol)]);
  return (
    <div data-anatomy="G9" data-start-asset={symbol}>
      <ul className="mb-6 flex flex-wrap gap-2" aria-label={TREE.groups[group].coins?.question}>
        {coins.map((c) => {
          const chosen = c.label === symbol;
          return (
            <InFocusSymbol key={c.label} symbols={[c.label]}>
              <li>
                <Link
                  href={`${groupBase}/${coinSlug(c.label)}`}
                  scroll={false}
                  aria-current={chosen ? "page" : undefined}
                  data-start-asset-chip={c.label}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:focus-visible:ring-teal-400 ${
                    chosen
                      ? "border-teal-600 font-medium text-foreground dark:border-teal-400"
                      : "border-rb-200 text-rb-500 hover:border-teal-600 dark:border-rb-600 dark:hover:border-teal-400"
                  }`}
                >
                  <TokenChipIcon symbol={c.label} size={16} filterable={false} untitled />
                  {c.label}
                </Link>
              </li>
            </InFocusSymbol>
          );
        })}
      </ul>
      <h2 className={QUESTION}>{ASSET_DOOR.heading(door.symbol)}</h2>
      <p className="mb-6 max-w-2xl text-rb-500" data-start-disclaimer="">
        {HEALTH_DISCLAIMER}
      </p>
      <InFocusSymbol symbols={[door.symbol]} fallback={<StartOutOfFocus what={door.symbol} />}>
        <AssetDoorCards
          symbol={door.symbol}
          cards={door.cards}
          hiddenCount={door.hiddenCount}
          gapLines={door.gapLines}
          partial={door.partial}
          pool={ASSET_DOOR_POOL}
        />
        {door.cards.length > 0 && <ReadTimeLine at={door.readAt} className="mt-4" />}
      </InFocusSymbol>
    </div>
  );
}

/** The pairs (G10; ui-jobs 556, door 2), each opening its step. */
function Pairs({ base }: { base: string }) {
  return (
    <div data-anatomy="G10" data-start-pairs="">
      <h2 className={QUESTION}>{PAIR_DOOR.listQuestion}</h2>
      <p className="mb-8 max-w-2xl text-lg text-rb-500">{PAIR_DOOR.listLine}</p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(PAIRS) as PairKey[]).map((k) => (
          <InFocusSymbol key={k} symbols={[PAIRS[k].base, PAIRS[k].quote]}>
            <li>
              <Link href={`${base}/${k}`} className={PAGE_ROW} data-start-pair={k}>
                <span className="flex -space-x-1.5" aria-hidden="true">
                  {[PAIRS[k].base, PAIRS[k].quote].map((sym) => (
                    <span key={sym} className="rounded-full ring-2 ring-[var(--surface-raised)]">
                      <TokenChipIcon symbol={sym} size={24} filterable={false} untitled />
                    </span>
                  ))}
                </span>
                <span className="text-base font-medium text-foreground">
                  {PAIR_DOOR.chip(PAIRS[k].base, PAIRS[k].quote)}
                </span>
                <ArrowRight
                  className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
                  aria-hidden="true"
                />
              </Link>
            </li>
          </InFocusSymbol>
        ))}
      </ul>
    </div>
  );
}

/** One pair's pools (G10.1; ui-jobs 556, door 2): the pairs as chips, the pair
 *  chosen; the heading; then the cards (components/start/pair-door.tsx). Owns
 *  no page beyond the step. */
async function PairStep({ pair, pairsBase }: { pair: PairKey; pairsBase: string }) {
  const { base, quote } = PAIRS[pair];
  const answer = await fetchUniswapPair(PAIR_TOKENS[base].param, PAIR_TOKENS[quote].param);
  return (
    <div data-anatomy="G10.1" data-start-pair-step={pair}>
      <ul className="mb-6 flex flex-wrap gap-2" aria-label={PAIR_DOOR.listQuestion}>
        {(Object.keys(PAIRS) as PairKey[]).map((k) => {
          const chosen = k === pair;
          return (
            <InFocusSymbol key={k} symbols={[PAIRS[k].base, PAIRS[k].quote]}>
              <li>
                <Link
                  href={`${pairsBase}/${k}`}
                  scroll={false}
                  aria-current={chosen ? "page" : undefined}
                  data-start-pair-chip={k}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:focus-visible:ring-teal-400 ${
                    chosen
                      ? "border-teal-600 font-medium text-foreground dark:border-teal-400"
                      : "border-rb-200 text-rb-500 hover:border-teal-600 dark:border-rb-600 dark:hover:border-teal-400"
                  }`}
                >
                  {PAIR_DOOR.chip(PAIRS[k].base, PAIRS[k].quote)}
                </Link>
              </li>
            </InFocusSymbol>
          );
        })}
      </ul>
      <h2 className={QUESTION}>{PAIR_DOOR.heading(base, quote)}</h2>
      {answer.kind === "ok" ? (
        <InFocusSymbol symbols={[base, quote]} fallback={<StartOutOfFocus what={PAIR_DOOR.chip(base, quote)} />}>
          <PairDoorCards base={base} quote={quote} cards={pairCards(answer.data, pair)} />
          <ReadTimeLine at={answer.data.reads[0]?.time} className="mt-4" />
        </InFocusSymbol>
      ) : (
        <UnansweredLine ceiling={answer.kind === "ceiling"}>{PAIR_DOOR.unanswered}</UnansweredLine>
      )}
    </div>
  );
}
