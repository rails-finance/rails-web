// The guided way in (rails-ops ui-jobs 478): the typed reader of
// `start-tree.json` and the one resolver from a /start path to what it draws.
// The tree is data; the page draws whichever step the URL names.

import raw from "@/lib/start/start-tree.json";
import { assetCategory, type AssetCategory } from "@/lib/shared/asset-categories";
import { isPairKey, PAIRS, type PairKey } from "@/lib/uniswap/pairs";
import type { LiquidatedSpec } from "@/lib/start/liquidated-link";

export type GroupKey = "eth" | "btc" | "stablecoins";
export type ResultsKey = "borrow" | "near-liquidation" | "liquidated";
export type RosterKey = "browse" | "find";

/** Content drawn above a node while it is the current question. */
export type Intro = "learn";

export type Destination =
  | { node: string; intro?: Intro }
  | { results: ResultsKey; group?: GroupKey }
  | { roster: RosterKey }
  | { vaults: GroupKey }
  /** A group's coins, each opening the vaults that hold it (ui-jobs 525). */
  | { coins: GroupKey }
  /** The pairs, each opening the Uniswap pools that take it (ui-jobs 556, door 2). */
  | { pairs: true };

export interface StartOption {
  slug: string;
  label: string;
  /** The breadcrumb's word for this answer; the label when absent. */
  crumb?: string;
  line: string;
  to: Destination;
}

export interface StartNode {
  title: string;
  question: string;
  options: StartOption[];
}

interface Group {
  label: string;
  /** The group's word inside a sentence, where it differs from the label. */
  phrase?: string;
  /** The `/vaults?asset=` keyword for a category group. */
  keyword?: string;
  note: string;
  /** The collateral a Borrowing row filters by: a short list for beginners (Miles, 7 Nov 2026).
   *  Takes the place of `symbols` and `categories` there; /vaults still reads those. */
  borrow?: string[];
  symbols?: string[];
  categories?: AssetCategory[];
  /** The tokens drawn on the group's card, by symbol. */
  icons?: string[];
  /** The group's coins, one level past its card, drawn by how many vaults
   *  hold each, most first. */
  coins?: { question: string; symbols: string[] };
}

/** An explorer's collateral where no code catalog states it: the groups it
 *  answers, the note saying where the answer was read, and either the one
 *  collateral it takes (`only`) or the listing facet (`param`) with the values
 *  it takes per symbol. */
export interface WrittenCollateral {
  groups: GroupKey[];
  note: string;
  only?: string;
  param?: string;
  values?: Record<string, string[]>;
}

interface Tree {
  groups: Record<GroupKey, Group>;
  nodes: Record<string, StartNode>;
  rosters: Record<RosterKey, { question: string; line: string }>;
  results: {
    borrow: { heading: string; line: string };
    "near-liquidation": {
      heading: string;
      line: string;
      sorts: { sortBy: string; sortOrder: "asc" | "desc" }[];
    };
    liquidated: LiquidatedSpec;
  };
  collateral: Record<string, WrittenCollateral>;
  notAnswered: Record<string, string>;
}

export const TREE = raw as unknown as Tree;

export const START_HREF = "/start";

/** Does `symbol` belong to the group? Matched without case. */
export function inGroup(group: GroupKey, symbol: string): boolean {
  const g = TREE.groups[group];
  if (g.borrow) return g.borrow.some((s) => s.toLowerCase() === symbol.toLowerCase());
  if (g.symbols) return g.symbols.some((s) => s.toLowerCase() === symbol.toLowerCase());
  return g.categories?.includes(assetCategory(symbol)) ?? false;
}

/** The group's word inside a sentence ("Explorers whose loans can hold stablecoins"). */
export function groupPhrase(group: GroupKey): string {
  return TREE.groups[group].phrase ?? TREE.groups[group].label;
}

/** The comma list `/vaults?asset=` takes for a group. A category group is one
 *  keyword, which the vault roster expands (lib/shared/asset-categories.ts). */
export function vaultsHref(group: GroupKey): string {
  const g = TREE.groups[group];
  if (g.keyword) return `/vaults?asset=${g.keyword}`;
  return `/vaults?asset=${(g.symbols ?? []).map(encodeURIComponent).join(",")}`;
}

/** One question in the stack: the node, the path it is drawn at, and the
 *  answer given there (absent on the current question). */
export interface Level {
  node: StartNode;
  base: string;
  chosen?: string;
  /** Drawn above the question while it is current (the learn sections under
   *  "New to DeFi?"); left out once the level is answered. */
  intro?: Intro;
}

/** What sits under the last answered level when the path ends on a leaf. */
export type Leaf =
  | { kind: "roster"; roster: RosterKey }
  | { kind: "results"; results: ResultsKey; group?: GroupKey }
  | { kind: "coins"; group: GroupKey }
  /** One coin of a group's list: the vaults that take it (G9; ui-jobs 553). */
  | { kind: "asset"; group: GroupKey; symbol: string }
  /** The pairs (ui-jobs 556, door 2). */
  | { kind: "pairs" }
  /** One pair: the hookless Uniswap pools that take it. */
  | { kind: "pair"; pair: PairKey };

export interface Resolved {
  /** Every level from the top of the tree down; with no leaf, the last one is
   *  the current question. */
  levels: Level[];
  leaf: Leaf | null;
  /** The answers given, oldest first: the page title. */
  answers: string[];
}

/** The tokens an option's card draws: its group's, where it opens one. */
export function optionIcons(option: StartOption): string[] {
  const to = option.to;
  const group = "coins" in to ? to.coins : "vaults" in to ? to.vaults : "results" in to ? to.group : undefined;
  return group ? (TREE.groups[group].icons ?? []) : [];
}

/** A coin's segment under its group's list: the symbol, lowercased. */
export const coinSlug = (symbol: string): string => symbol.toLowerCase();

/** The coin a segment names in a group's list, in the list's spelling; null for none. */
export function coinOf(group: GroupKey, slug: string): string | null {
  return TREE.groups[group].coins?.symbols.find((s) => coinSlug(s) === slug) ?? null;
}

/** Does pressing this option leave /start? */
export function leavesStart(option: StartOption): boolean {
  return "vaults" in option.to;
}

/** Where an option leads when pressed, from the level it is drawn on. */
export function optionHref(basePath: string, option: StartOption): string {
  if ("vaults" in option.to) return vaultsHref(option.to.vaults);
  return `${basePath}/${option.slug}`;
}

/** Walk a /start path (the segments after `/start`) through the tree. Null for
 *  a path the tree does not hold, which the page answers with a 404. */
export function resolveStartPath(segments: string[]): Resolved | null {
  const levels: Level[] = [{ node: TREE.nodes.start, base: START_HREF }];
  const answers: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const level = levels[levels.length - 1];
    const option = level.node.options.find((o) => o.slug === segments[i]);
    if (!option || leavesStart(option)) return null;
    level.chosen = option.slug;
    answers.push(option.crumb ?? option.label);
    const href = `${level.base}/${option.slug}`;
    const last = i === segments.length - 1;
    const to = option.to;
    if ("node" in to) {
      const next = TREE.nodes[to.node];
      if (!next) return null;
      levels.push({ node: next, base: href, intro: to.intro });
      continue;
    }
    // A group's coin list takes one more segment: the coin (G9).
    if ("coins" in to && i === segments.length - 2) {
      const symbol = coinOf(to.coins, segments[i + 1]);
      if (!symbol) return null;
      answers.push(symbol);
      return { levels, leaf: { kind: "asset", group: to.coins, symbol }, answers };
    }
    // The pairs take one more segment: the pair (ui-jobs 556).
    if ("pairs" in to && i === segments.length - 2) {
      const pair = segments[i + 1];
      if (!isPairKey(pair)) return null;
      answers.push(`${PAIRS[pair].base} and ${PAIRS[pair].quote}`);
      return { levels, leaf: { kind: "pair", pair }, answers };
    }
    if (!last) return null;
    if ("pairs" in to) return { levels, leaf: { kind: "pairs" }, answers };
    if ("roster" in to) return { levels, leaf: { kind: "roster", roster: to.roster }, answers };
    if ("results" in to) return { levels, leaf: { kind: "results", results: to.results, group: to.group }, answers };
    if ("coins" in to) return { levels, leaf: { kind: "coins", group: to.coins }, answers };
    return null;
  }
  return { levels, leaf: null, answers };
}

/** The paths `next build` renders ahead, `[]` for /start: every one the tree
 *  holds but the coin lists. A coin list reads the vault index
 *  (lib/vaults/index-read.ts), about fourteen rounds of chain reads, and a
 *  round the api answers late fails the build. */
export function builtPaths(): string[][] {
  const out: string[][] = [[]];
  const walk = (node: string, prefix: string[]) => {
    for (const o of TREE.nodes[node].options) {
      if (leavesStart(o)) continue;
      const path = [...prefix, o.slug];
      if (!("coins" in o.to)) out.push(path);
      if ("node" in o.to) walk(o.to.node, path);
    }
  };
  walk("start", []);
  return out;
}
