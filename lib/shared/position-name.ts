// One way to name a position across the app (rails-ops ui-jobs 703, settled by
// Miles 17 Nov 2026): "<market> · <Noun> <id>". The tab title, the card
// heading (C5), the listing tag (the id after its "#" icon), the ⋮'s id rows
// and a saved position's default name all read their pieces from here.
//
// Client-safe and import-free, so scripts/test/position-name.test.mjs loads it
// directly.

/** A position's name in its three pieces, and joined. */
export interface PositionName {
  /** The market the family's listing tag shows; absent on a one-market explorer. */
  market?: string;
  /** POSITION_NOUN for the session ("Trove", "Vault", "Account"). */
  noun: string;
  /** The id as shown: "#31245", "165712…6943", "0x3df8…67da". */
  id: string;
  /** "WETH · Trove 165712…6943", or "Position 0x3df8…67da" with no market. */
  text: string;
  /** The whole id, where `id` is a cut of it. */
  full?: string;
  /** What else the listing tags a position by ("LLTV 86%", "Hub V2"): drawn in
   *  the heading and left out of `text`. */
  term?: string;
}

/** The longest id written whole: a decimal of up to ten digits after "#"; a
 *  cut 6…4 is no shorter than that. */
const WHOLE_DIGITS = 10;

const cut = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;

/** A position's id as every surface shows it. A decimal of up to ten digits
 *  reads "#31245"; a longer decimal and any hex id or address keep their first
 *  six and last four characters ("165712…6943", "0x3df8…67da"). Anything else
 *  (an ENS name, an id already cut) passes through. A leading "#" on the input
 *  is dropped first. */
export function shortPositionId(raw: string | number | bigint): string {
  const s = String(raw).trim().replace(/^#/, "");
  if (/^\d+$/.test(s)) return s.length <= WHOLE_DIGITS ? `#${s}` : cut(s);
  if (/^0x[0-9a-fA-F]+$/.test(s) && s.length > WHOLE_DIGITS) return cut(s);
  return s;
}

/** The longest id a position's heading writes whole from 768px. */
const HEADING_WHOLE = 24;

/** The id as a position's heading draws it from 768px: whole up to 24
 *  characters, a longer one its first ten and last eight (Miles, 27 Dec 2026).
 *  Below that width, and on every other surface, `shortPositionId`. */
export function headingPositionId(raw: string): string {
  if (raw.length > HEADING_WHOLE) return `${raw.slice(0, 10)}…${raw.slice(-8)}`;
  return /^\d+$/.test(raw) ? `#${raw}` : raw;
}

/** The id as a listing tag draws it, after the icon that stands for "#". */
export function listingTagId(raw: string | number | bigint): string {
  return shortPositionId(raw).replace(/^#/, "");
}

/** A Morpho market's liquidation LTV as its tag reads: "LLTV 86%", "LLTV 91.5%";
 *  null for a market that lends against nothing. */
export const lltvTag = (lltv: number | null | undefined): string | null =>
  lltv ? `LLTV ${Number((lltv * 100).toFixed(1))}%` : null;

/** A Frankencoin position's hub as its tag reads: "Hub V2". */
export const hubTag = (hub: string): string => `Hub ${hub.toUpperCase()}`;

/** A two-asset market, spaced the same way on every surface: "wstETH / USDC". */
export function marketPair(a: string, b: string): string {
  return `${a} / ${b}`;
}

/** Bring a pair written "A/B", "A·B" or "A / B" to "A / B"; a single symbol
 *  passes through. */
export function spacePair(market: string): string {
  const parts = market.split(/\s*[/·]\s*/);
  return parts.length === 2 && parts[0] && parts[1] ? marketPair(parts[0], parts[1]) : market;
}

/** The name from its pieces. `id` is raw (a trove id, a cdp number, an
 *  address); `market` is dropped when empty. */
export function positionName(parts: {
  market?: string | null;
  noun: string;
  id: string | number | bigint;
  term?: string | null;
}): PositionName {
  const market = parts.market ? spacePair(parts.market) : undefined;
  const id = shortPositionId(parts.id);
  const head = `${parts.noun} ${id}`;
  const whole = String(parts.id).trim().replace(/^#/, "");
  return {
    ...(market ? { market } : {}),
    noun: parts.noun,
    id,
    text: market ? `${market} · ${head}` : head,
    ...(id.includes("…") && !whole.includes("…") ? { full: whole } : {}),
    ...(parts.term ? { term: parts.term } : {}),
  };
}

/** A position's tab title (Miles, 17 Nov 2026, "tab as menu"): the explorer in
 *  words, then the position's name, joined by " · ": "MakerDAO · LRC-A · Vault
 *  #21264", "Aave V3 on Arbitrum · Position 0x2012…98db". The root template
 *  adds "Rails | ". */
export function positionTitle(
  explorer: string,
  parts: { market?: string | null; noun: string; id: string | number | bigint },
): string {
  return `${explorer} · ${positionName(parts).text}`;
}

/** A position's crumb, as the protocol menu's rows read it: the name
 *  without an id that is the wallet's address, which the heading names
 *  ("Core" for an Aave V3 account, its chain with no market), else the
 *  whole name ("ETH-A · Vault #31951"). A Trove drops its noun and keeps the
 *  branch and id ("WETH · #31245"; Miles, 26 Nov 2026, ui-jobs 856). */
export function positionCrumb(name: PositionName, wallet: string, chainName?: string): string {
  return positionSegments(name, wallet, chainName).join(" · ");
}

/** The same pieces, as the position heading reads them:
 *  ["Core"], ["WETH", "#31245"], ["ETH-A", "Vault #31951"]. */
export function positionSegments(name: PositionName, wallet: string, chainName?: string): string[] {
  // A lending account keyed by the wallet with no market (noun "Position")
  // takes its chain's name: "Arbitrum" for Aave V3 there (Miles, 27 Nov
  // 2026, ui-jobs 856). Any other noun stands as itself.
  if (name.id.toLowerCase() === shortPositionId(wallet).toLowerCase())
    return [name.market ?? (name.noun === "Position" ? chainName : undefined) ?? name.noun];
  const head = name.noun === "Trove" ? name.id : `${name.noun} ${name.id}`;
  return name.market ? [name.market, head] : [head];
}

/** What a heading's tag reads: its words, the noun a screen reader hears before
 *  them, the whole ID where the words are a cut of it. */
export interface HeadingTag {
  part: "market" | "id" | "term";
  /** The noun, said and not drawn. */
  said?: string;
  text: string;
  /** From 768px, the longer form of an ID (`headingPositionId`). */
  wide?: string;
  full: string;
}

/** The explorers whose listing tags the ID before the market. */
const ID_FIRST = new Set(["makerdao", "fluid", "fx", "frankencoin"]);
/** What an explorer's listing writes before the ID. */
const idLead = (explorer: string) => (explorer.startsWith("polaris") ? "ID " : "");

/** The position's name as its heading tags it, in the listing's words and order:
 *  the market, the ID without "#" or its noun, and any further term. An ID that
 *  stands alone keeps its noun ("Loan 123"), and so does a deposit, whose IDs are not its explorer's
 *  positions' ("GOLDp", "Deposit 7"). Null where the name is one word no listing
 *  tags: a pool's only account, or a wallet's one Trove. A wallet's stake with
 *  Lido is tagged, as Liquity V1's "Staking" is. */
export function headingTags(name: PositionName, wallet: string, explorer?: string): HeadingTag[] | null {
  const market: HeadingTag[] = name.market ? [{ part: "market", text: name.market, full: name.market }] : [];
  const term: HeadingTag[] = name.term ? [{ part: "term", text: name.term, full: name.term }] : [];
  if (name.id.toLowerCase() === shortPositionId(wallet).toLowerCase())
    return market.length
      ? [...market, ...term]
      : explorer === "lido"
        ? [{ part: "term", text: name.noun, full: name.noun }]
        : null;
  const bare = (s: string) => s.replace(/^#/, "");
  const drawn = (!name.market && !name.term) || name.noun === "Deposit";
  const lead = drawn ? `${name.noun} ` : idLead(explorer ?? "");
  const id: HeadingTag = {
    part: "id",
    ...(drawn ? {} : { said: name.noun }),
    text: lead + bare(name.id),
    ...(name.full ? { wide: lead + bare(headingPositionId(name.full)) } : {}),
    full: name.full ?? bare(name.id),
  };
  return ID_FIRST.has(explorer ?? "") ? [id, ...market, ...term] : [...market, id, ...term];
}

/** A wallet summary row's name for a position (ui-jobs 856): `positionCrumb` from the row's market, its family's noun and the id
 *  its `positionId` holds besides the market. An id that holds the wallet
 *  ("0x…:core", "<market>-0x…", "<comet>:0x…") is the wallet's, and with no
 *  market named the other hex id in it names the market, so a wallet's
 *  Morpho Blue markets or Comets read apart. */
export function summaryPositionCrumb(
  parts: { positionId: string; market?: string; noun: string; chainName?: string },
  wallet: string,
): string {
  const w = wallet.toLowerCase();
  const market = parts.market?.toLowerCase();
  const pieces = parts.positionId.split(":").filter((x) => x.toLowerCase() !== market);
  const raw = pieces.find((x) => x.toLowerCase().includes(w)) ?? pieces[pieces.length - 1] ?? parts.positionId;
  const holdsWallet = raw.toLowerCase().includes(w);
  let label = parts.market;
  // A vault share is named by its share symbol, the row's market (ui-jobs
  // 862); one without a symbol keeps its noun ("Holding").
  if (!label && holdsWallet && parts.noun !== "Holding") {
    const other = parts.positionId
      .toLowerCase()
      .split(/[:-]/)
      .find((x) => x !== w && /^(0x)?[0-9a-f]{8,}$/.test(x));
    if (other) label = shortPositionId(other.startsWith("0x") ? other : `0x${other}`);
  }
  return positionCrumb(
    positionName({ market: label, noun: parts.noun, id: holdsWallet ? w : raw }),
    w,
    parts.chainName,
  );
}
