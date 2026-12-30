"use client";

// Token chip with a single render path over self-hosted sources only:
//   1. Local PNG by symbol — the curated, self-hosted set in
//      public/icons/tokens (e.g. usdc.png, wbtc.png, eth.png).
//   2. Local PNG by address — for assets stored under their token address
//      rather than a symbol (e.g. LINK/USDT/EURC, and every icon fetched once
//      by scripts/audit-token-icons.mjs).
//   3. UnknownTokenSvg placeholder — same visual vocabulary as Etherscan's
//      empty-token glyph; reads as "unknown" rather than a brand mark.
//
// The reader's browser asks no third party for a mark. A token with no local
// icon draws the placeholder; add its PNG with the audit script (--fetch) and
// regenerate the manifest. Sources of the fetched icons: icon-sources.json.
//
// Every source renders through the same <img> at the full `size` envelope —
// no per-source scaling. Earlier code special-cased SVG sprites at 0.88x to
// guess around CDN logo padding; that magic number was right for some logos
// and wrong for others (sprites came out visibly smaller than CDN icons in
// the same cluster). Consolidating onto the curated local PNGs, which are
// uniformly full-bleed, removes the guesswork. See getLocalTokenIcon.
//
// Plain <img> with onError fallback (vs next/image): icons are 16-28px so
// optimization isn't load-bearing.

import { createContext, useContext, useState } from "react";
import { Ticker, tickerWord, useInSentence } from "@/components/shared/in-sentence";
import { UnknownTokenSvg } from "@/components/shared/unknown-token-svg";
import { useChainId } from "@/lib/shared/chain-context";
import { NATIVE, namedToken } from "@/lib/shared/asset-roster";
import { ARBITRUM_CHAIN_ID, BASE_CHAIN_ID, MAINNET_CHAIN_ID, ROBINHOOD_CHAIN_ID } from "@/lib/shared/chains";
import { KindRing, kindRingInner } from "@/components/shared/token-kind-ring";
import { getLocalTokenIcon } from "@/lib/shared/local-token-icons";
import { artworkAddress, polarisRingedToken, type PolarisRingedToken } from "@/lib/polaris/token-rings";
import { isPendlePt } from "@/lib/morpho/pendle-pt";
import { PT_UNDERLYING_BASE, PT_UNDERLYING_MAINNET } from "@/lib/shared/pt-underlying";
import { getTokenAddress } from "@/lib/shared/token-addresses";

const TokenFilterCtx = createContext<((symbol: string) => void) | null>(null);
export function useTokenFilterCtx() {
  return useContext(TokenFilterCtx);
}

// Trust Wallet doesn't host a logo for some assets, but the brand is shared
// with another asset that IS hosted. For those, look up the icon under the
// brand-mark address instead of the canonical token address. The canonical
// address used everywhere else stays correct.
const LOGO_ADDRESS_OVERRIDES: Record<string, string> = {
  // frxUSD/sfrxUSD share the FRAX brand mark (logo.png exists for v1 FRAX).
  frxUSD: "0x853d955aCEf822Db058eb8505911ED77F175b99e",
  sfrxUSD: "0x853d955aCEf822Db058eb8505911ED77F175b99e",
  // Pendle PTs used to sit here as two hand-written keys. They no longer do:
  // a PT's underlying is now read from the PT contract itself and the chip
  // marks the mark as a claim (PT_UNDERLYING below, PtMark at the foot of
  // this file). The two keys were also both dead against real data —
  // "PT-sUSDE" and "PT-USDe-7MAY2026" are undated and mis-dated forms of
  // symbols the chain actually spells "PT-sUSDE-27MAR2025", "PT-sUSDE-7MAY2026"
  // and so on, one per maturity. Two entries could never have covered 149 of
  // them, which is the reason the mechanism changed rather than the list grew.
};

// A wrapper or receipt token that wears its underlying's mark — the way ETH
// wears WETH's below. Seamless's ILM "Reserved" tokens (rWETH, rUSDC …) are
// that Pool's leverage-vault receipts for the named reserve; wcbBTC is
// basedollar's wrapped cbBTC. None has a mark of its own on any source, and a
// letter would say less than the brand does. The label text stays the
// token's own symbol.
const ICON_SYMBOL_ALIASES: Record<string, string> = {
  wcbBTC: "cbBTC",
  // Asymmetry's collateral is the 18-decimal wrapper of each BTC asset, not the
  // 8-decimal asset itself — two distinct contracts, and only the underlying has
  // a mark (WBTC18 0xe065Bc16…, cbBTC18 0x7fD713fe… are on neither CDN).
  WBTC18: "WBTC",
  cbBTC18: "cbBTC",
  // Yearn's staked yBOLD wears yBOLD's own "Yb" mark, the way stkWELL wears
  // WELL's. Before this it drew sDOLA's — see the TOKEN_ADDRESSES entry.
  ysyBOLD: "yBOLD",
  // Moonwell's staked-governance receipt. WELL has a mark on both CDNs under
  // its Base address; stkWELL has one on neither.
  stkWELL: "WELL",
  rWETH: "WETH",
  rUSDC: "USDC",
  rcbBTC: "cbBTC",
  rweETH: "weETH",
  rwstETH: "wstETH",
  // Alchemix's MYT collateral (mixUSDC, mixWETH) used to alias here to
  // USDC/WETH's mark — neither CDN indexes the vault contract, and at the
  // time the underlying's mark said more than a letter would. It now has its
  // own local PNG (public/icons/tokens/mixusdc.png, mixweth.png, Alchemix's
  // published artwork) resolved by symbol like any other local mark, so the
  // alias is gone: a mixUSDC/mixWETH chip draws its own vault mark, not
  // USDC/WETH's.
};

export interface TokenChipIconProps {
  symbol: string;
  /** Resolve the icon under a different symbol than the one shown/filtered on
   *  — a receipt token (Moonwell's mUSDC, mMAMO …) wearing its underlying's
   *  mark, the way ICON_SYMBOL_ALIASES does for the fixed wrapper set above,
   *  but for a caller who knows the underlying at the call site instead. */
  iconOverride?: string;
  address?: string;
  size?: number;
  onClick?: () => void;
  filterable?: boolean;
  /** No native title on the fallback glyph: the caller wraps the chip in a
   *  RevealTip that names the token. */
  untitled?: boolean;
  /** Drawn in place of the placeholder glyph where the token has no mark
   *  (none resolved, or every source failed): a caller that would rather say
   *  the symbol in words than show a letter. */
  fallback?: React.ReactNode;
}

export function TokenChipIcon({
  symbol,
  iconOverride,
  address: callerAddress,
  size = 16,
  onClick,
  filterable = true,
  untitled = false,
  fallback,
}: TokenChipIconProps) {
  const ctxFilter = useTokenFilterCtx();
  const chainId = useChainId();
  const inSentence = useInSentence();
  const word = inSentence ? tickerWord(symbol, callerAddress) : null;
  if (word) return <Ticker>{word}</Ticker>;
  const handler = onClick ?? (filterable && ctxFilter ? () => ctxFilter(symbol) : undefined);
  const clickable = !!handler;
  const clickProps = clickable
    ? {
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          handler!();
        },
        role: "button" as const,
        title: `Filter by ${symbol}`,
      }
    : {};
  const clickClass = clickable
    ? "cursor-pointer hover:ring-2 hover:ring-rb-400 dark:hover:ring-rb-500 rounded-full transition-shadow"
    : "";

  // Build the ordered source list. Symbol-level address overrides win so
  // brand-shared assets (frxUSD → FRAX) borrow another asset's logo without
  // polluting the canonical TOKEN_ADDRESSES map.
  // The CDNs key by (chain, address). An address the caller handed in, or
  // one the page's chain's own table names, is looked up under that chain;
  // failing both, the Ethereum table — the brand mark is the same on every
  // chain, so a Base page drawing "USDC" by symbol alone still finds it. The
  // overrides are Ethereum addresses by construction.
  // Polaris's fpETH, vpETH and svpETH have no artwork: each draws pETH's
  // mark in its ring at every size (PolarisMark at the foot of this file).
  const ringed = polarisRingedToken(callerAddress, iconOverride ?? symbol, chainId);
  const rawLookup = ringed?.base.symbol ?? iconOverride ?? symbol;
  const address = ringed?.base.address ?? callerAddress;
  // A principal token is a dated claim on another asset, and no CDN
  // hosts a mark for one — every PT address 404s on both tiers. Since every
  // such symbol begins "PT-", the letter glyph made all 149 of them (9,359
  // Morpho positions at the time of writing) draw the same anonymous "P".
  //
  // So the chip resolves the mark of the asset the claim is ON, taken from the
  // PT's own contract (Pendle SY().yieldToken(), Spectra getIBT()) rather than
  // parsed out of its name — the symbol
  // string is not the identity, and "PT-sUSDE-…" names an asset the house
  // table spells "sUSDe". Wearing the underlying's mark unqualified would then
  // say the wrong thing in the other direction, so isPt stamps a badge over it.
  // The two answer different questions: the mark says what the claim is on,
  // the badge says that it is a claim.
  //
  // A PT the generated map has not seen — a market listed since the last run —
  // keeps the letter, and still gets the badge.
  // Arbitrum and Robinhood Chain have no generated map yet;
  // Ethereum's would key the wrong contracts.
  const ptTable =
    chainId === BASE_CHAIN_ID
      ? PT_UNDERLYING_BASE
      : chainId === ARBITRUM_CHAIN_ID || chainId === ROBINHOOD_CHAIN_ID
        ? {}
        : PT_UNDERLYING_MAINNET;
  const ptUnderlying = address ? ptTable[address.toLowerCase()] : undefined;
  const isPt = /^PT-/i.test(rawLookup);
  // A Pendle PT (isPendlePt: "PT-<asset>-<DMMMYYYY>") from 20px wears
  // Pendle's PT ring (PtMark below); the mark shrinks to sit inside it.
  const ring = !!ringed || (size >= 20 && isPendlePt(rawLookup));
  const markSize = ring ? kindRingInner(size) : size;
  // Resolve as though the caller had asked for the underlying — symbol AND
  // address, so the local-PNG tiers get their chance too. The PT's own address
  // must not survive into `onChain`; the ?? order is what drops it.
  const lookupBase = ptUnderlying?.[1] ?? rawLookup;
  const aliased = ICON_SYMBOL_ALIASES[lookupBase];
  const lookup = aliased ?? lookupBase;
  const override = LOGO_ADDRESS_OVERRIDES[lookup];
  // An address is only meaningful paired with the symbol it belongs to. Once an
  // alias fires, the mark being drawn is the UNDERLYING's, so the caller's
  // address — the wrapper's own contract — names the wrong asset and must be
  // dropped the same way the PT's own address is above. Keeping it is not a
  // near miss but a dead end: basedollar's wcbBTC chips carried their own Base
  // contract, both CDNs 404 it, and the alias to cbBTC (whose mark IS local)
  // could never be reached.
  const onChain = ptUnderlying?.[0] ?? (aliased ? undefined : address || undefined) ?? getTokenAddress(lookup, chainId);
  const resolvedAddress = override ?? onChain ?? getTokenAddress(lookup, MAINNET_CHAIN_ID);

  const srcs: string[] = [];
  // 1. Local PNG by symbol (the curated set is mostly symbol-named).
  //    "ETH" resolves to the dark "wrapped" mark (weth.png) — the in-protocol
  //    Ethereum glyph shared with WETH across every explorer. The plain blue
  //    ether icon is reserved for gas, which looks it up under "ether" (see
  //    trove-economics). So an ETH collateral/position reads the same as WETH,
  //    while the label text stays "ETH". Native ETH named by its sentinel
  //    address (0xeeee…eeee, the asset roster's NATIVE), or by the zero
  //    address Uniswap V4 and Lido's events name it by, takes the plain ETH
  //    mark (eth.png): the wrapped mark's dashed ring says WETH (Miles,
  //    20 Nov 2026).
  const native = lookup.toLowerCase() === "eth" && namedToken(lookup, address)?.toLowerCase() === NATIVE;
  const iconSymbol = native ? "eth" : lookup.toLowerCase() === "eth" ? "weth" : lookup;
  const localBySymbol = getLocalTokenIcon(iconSymbol);
  if (localBySymbol) srcs.push(localBySymbol);
  // 2. Local PNG by address (LINK/USDT/EURC etc. are address-named only).
  if (resolvedAddress) {
    const localByAddress = getLocalTokenIcon(artworkAddress(resolvedAddress));
    if (localByAddress && localByAddress !== localBySymbol) srcs.push(localByAddress);
  }

  const chip =
    srcs.length === 0 ? (
      fallback !== undefined ? (
        <>{fallback}</>
      ) : (
        <UnknownTokenSvg
          size={markSize}
          symbol={symbol}
          clickProps={clickProps}
          clickClass={clickClass}
          untitled={untitled}
        />
      )
    ) : (
      <FallbackTokenIcon
        symbol={symbol}
        srcs={srcs}
        size={markSize}
        clickClass={clickClass}
        clickProps={clickProps}
        untitled={untitled}
        fallback={fallback}
      />
    );
  if (ringed)
    return (
      <PolarisMark size={size} ringed={ringed}>
        {chip}
      </PolarisMark>
    );
  if (!isPt) return chip;
  return (
    <PtMark size={size} underlying={ptUnderlying?.[1]} ring={ring}>
      {chip}
    </PtMark>
  );
}

/** What marks a principal token's chip as a claim — the underlying's mark
 *  says what the claim is on, this says it is a claim, not the asset. That
 *  distinction is load-bearing where both appear together, which on a Morpho
 *  market is the normal case: PT-sUSDE-27MAR2025 collateral against a USDe
 *  loan, beside a plain sUSDe market on the same listing.
 *
 *  A Pendle PT wears Pendle's PT ring (KindRing), the green Aave draws round
 *  PT collateral and the Pendle explorer's spine draws round a PT, the mark
 *  shrunk inside it. Any other PT keeps a neutral "PT" stamp: a Spectra PT
 *  (a unix-timestamp or slashed-date maturity), an undated symbol, another
 *  protocol's. The green is Pendle's. The stamp takes the top-right because
 *  the bottom-right holds the spine's corner badges.
 *
 *  Below 20px neither is drawn. Every chip that small in this codebase (the
 *  tower's 12s and 14s, the event flows' 16s) renders with the token's
 *  symbol beside it — text that already begins "PT-" and carries the maturity
 *  besides. The sizes that DO get the mark are the ones that need it: the
 *  28px headline chip in <AssetAmount>, and <InlineAssetCluster>, which draws
 *  icons alone with no label anywhere near them. */
function PtMark({
  size,
  underlying,
  ring,
  children,
}: {
  size: number;
  underlying?: string;
  ring: boolean;
  children: React.ReactNode;
}) {
  if (size < 20) return <>{children}</>;
  const title = underlying
    ? `Principal token \u2014 a dated claim on ${underlying}`
    : "Principal token \u2014 a dated claim";
  if (ring)
    return (
      <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} title={title}>
        <KindRing ring="pt" size={size}>
          {children}
        </KindRing>
      </span>
    );
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} title={title}>
      {children}
      <span
        className="absolute -top-px -right-px inline-flex items-center justify-center rounded-[3px] bg-background font-semibold leading-none text-rb-600 ring-1 ring-rb-300 dark:text-rb-300 dark:ring-rb-600"
        style={{
          height: Math.round(size * 0.44),
          paddingInline: Math.max(1, Math.round(size * 0.07)),
          fontSize: Math.round(size * 0.3),
        }}
      >
        PT
      </span>
    </span>
  );
}

/** A Polaris split token's icon: pETH's mark inside the token's kind ring,
 *  1px wide below 20px, with a tooltip naming the token at every size, since
 *  the mark alone would read as pETH. Below 20px the icon may narrow under
 *  `sm`, as a bare chip's img does, so a tight row at 390px stays inside the
 *  viewport; the ring keeps its circle. */
function PolarisMark({
  size,
  ringed,
  children,
}: {
  size: number;
  ringed: PolarisRingedToken;
  children: React.ReactNode;
}) {
  const fluid = size < 20;
  return (
    <span
      className={`relative inline-flex ${fluid ? "min-w-0 shrink items-center sm:shrink-0" : "shrink-0"}`}
      style={{ width: size, height: size }}
      title={ringed.tip}
      data-polaris-icon={ringed.ring}
    >
      <KindRing ring={ringed.ring} size={size} fluid={fluid}>
        {children}
      </KindRing>
    </span>
  );
}

/** Renders the first source that loads, advancing through the ordered list on
 *  each onError and ending at UnknownTokenSvg once every source has 404'd.
 *  State is per-instance so one failed icon doesn't disturb its siblings. */
function FallbackTokenIcon({
  symbol,
  srcs,
  size,
  clickClass,
  clickProps,
  untitled,
  fallback,
}: {
  untitled: boolean;
  fallback?: React.ReactNode;
  symbol: string;
  srcs: string[];
  size: number;
  clickClass: string;
  clickProps: Record<string, unknown>;
}) {
  const [idx, setIdx] = useState(0);
  const advance = () => setIdx((i) => i + 1);
  if (idx >= srcs.length) {
    if (fallback !== undefined) return <>{fallback}</>;
    return (
      <UnknownTokenSvg
        size={size}
        symbol={symbol}
        clickProps={clickProps}
        clickClass={clickClass}
        untitled={untitled}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={idx}
      // Every position page renders on the server, so the browser starts this
      // request from the server's HTML and can finish it — including 404ing —
      // before React hydrates and attaches onError. The error event is not
      // replayed, so a chip whose FIRST source is missing sits on a broken
      // <img> forever: it never advances to the next CDN and never reaches the
      // letter glyph either, which is how a Morpho market's PT collateral drew
      // ten blank squares on a page the icon census scored as fully resolved.
      // A mounted image that reports `complete` with no intrinsic width has
      // already failed, and this is the only moment we can learn that.
      ref={(el) => {
        if (el && el.complete && el.naturalWidth === 0) advance();
      }}
      src={srcs[idx]}
      alt={symbol}
      width={size}
      height={size}
      // shrink-0 from sm up only: a headline figure's flex row (number + this
      // icon, no wrap) has room at every width check-in tests target, but a
      // long exact figure at 390px can leave less than the icon's own width —
      // shrinking the icon a few px there keeps the row inside the viewport
      // instead of running past it. Aspect ratio holds (the width/height
      // attributes above set it), so the mark stays round, just smaller.
      // The square holds while a mark that failed still stands: its symbol
      // would wrap to two lines and make the row taller until the glyph comes.
      className={`block aspect-square min-h-0 shrink sm:shrink-0 rounded-full ${clickClass}`}
      onError={advance}
      {...(clickProps as React.HTMLAttributes<HTMLImageElement>)}
    />
  );
}
