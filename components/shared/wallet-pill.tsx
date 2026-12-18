"use client";

// Shared wallet identity pill — facehash + ENS-or-shortaddr label + copy
// button. Rides `leadingIdentity` on position cards (Aave V4's listing and
// detail cards, the V3/Spark detail cards) so the address presentation is one
// component across surfaces. The `vault` prop is Morpho Base's own slot on
// the same pill: a catalogued MetaMorpho vault names itself instead of
// resolving ENS, and links to its own exposure page instead of a
// wallet-filtered listing.

import { useContext, useState } from "react";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { usePathname, useRouter } from "next/navigation";
import { startNavigationProgress } from "@/components/nav/navigation-progress";
import { Facehash } from "@/components/shared/facehash";
import { Icon } from "@/components/icons/icon";
import { BookmarkMark, BookmarkToggle } from "@/components/shared/bookmark-toggle";
import { RevealTip } from "@/components/shared/reveal-tip";
import { listingHrefForWallet, protocolForPathname, protocolForSession } from "@/lib/shared/protocols";
import { HolderLabelTag } from "@/components/shared/holder-label";
import type { ChainId } from "@/lib/shared/chains";
import { ListingRowContext, PositionCardEdgeContext } from "@/components/shared/position-card-edge";
import { WALLET_HEADING_NAME } from "@/lib/shared/ui-grammar";
import type { SessionProtocol } from "@/lib/shared/sessions";

function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** On the wallet view (`PositionCardEdge`, surface "wallet") a card's pill
 *  draws nothing: the page is the wallet's. */
export function WalletPill(props: Parameters<typeof WalletPillInner>[0]) {
  const edge = useContext(PositionCardEdgeContext);
  if (edge?.surface === "wallet") return null;
  return <WalletPillInner {...props} />;
}

function WalletPillInner({
  wallet,
  ensName,
  filterProtocol,
  bookmark = false,
  vault,
  href: hrefOverride,
  hrefLabel,
  heading = false,
  bare = false,
  chainId: chainIdProp,
}: {
  wallet: string;
  ensName: string | null;
  /** When set, the address label becomes a clickable link to that protocol's
   *  wallet-filtered listing (the URL is derived from one place via
   *  `listingHrefForWallet`, so a new explorer can't ship a dead pill). Rendered
   *  as a <button> (not <a>) with router.push so it works even when the listing
   *  card wraps the whole row in a Next <Link> — a nested anchor would be invalid
   *  HTML. Both the listing card and the detail card pass it. */
  filterProtocol?: SessionProtocol;
  /** A bookmark toggle after the copy button. The bookmark is the wallet's
   *  address, so the address pill is its one home; the card's top-right meta
   *  cluster never carries it. */
  bookmark?: boolean;
  /** Set when this address is a catalogued MetaMorpho vault (Morpho Base
   *  only): its name at census (a label, not an identity claim — see
   *  lib/morpho-base/vault-catalog.ts) and its own exposure page. This wins
   *  over `ensName` and over `filterProtocol`'s link: the address is a pool,
   *  not a person, so the label names the vault and the click goes to the
   *  vault's own page rather than a wallet-filtered listing. The hex stays
   *  reachable — the tooltip states it, and the copy button still copies it. */
  vault?: { name: string; href: string; kind?: string } | null;
  /** Where the label goes in place of the wallet-filtered listing, with the
   *  words its accessible name states (PWN: the same loan read from this
   *  party's side). A vault's href still wins. */
  href?: string;
  hrefLabel?: string;
  /** The label as the page's h1 (the wallet heading, H13): heading type, no
   *  facehash. */
  heading?: boolean;
  /** The position heading's address (ui-jobs 1066): small, with no
   *  facehash (the group's stands beside it). */
  bare?: boolean;
  /** The chain the holder label (C7.1) matches on. Defaults to
   *  `filterProtocol`'s chain, then the chain of the explorer whose route
   *  holds the page; with none of the three the label is not drawn. */
  chainId?: ChainId;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const chainId =
    chainIdProp ??
    (filterProtocol ? protocolForSession(filterProtocol)?.chainId : undefined) ??
    protocolForPathname(pathname)?.chainId;
  const [copied, setCopied] = useState(false);
  const listingRow = useContext(ListingRowContext);
  const href = vault
    ? vault.href
    : (hrefOverride ?? (filterProtocol ? listingHrefForWallet(filterProtocol, wallet) : null));
  // A name is the primary label for an EOA wherever one exists. Nearly every
  // call site passes `ensName={null}` — only Aave V4's listing carries a
  // backend-supplied name — so the pill resolves its own rather than leaving
  // every other explorer showing hex. A passed name still wins: it arrives
  // with the server render, so preferring it avoids a hydration-time swap.
  //
  // Lookups are batched per tick and cached for the session, so a listing of
  // ~20 pills costs one round trip. Reverse resolution goes through the
  // mainnet Universal Resolver, which round-trips the name back to the address
  // — a rendered name is chain-verified to belong to that address, which is
  // why this is safe in a way a guessed label would not be. A vault's address
  // skips the lookup entirely: the catalog already names it, and a contract
  // resolving an unrelated ENS name would only confuse the two.
  const resolved = useEnsName(ensName || vault ? null : wallet);
  const name = vault ? vault.name : (ensName ?? resolved);
  const label = name ?? shortAddr(wallet);
  // Mono is for HEX — it exists so an address can be scanned character by
  // character, and every `shortAddr` is exactly 11 of them, which is what makes
  // a column of addresses read as a column. A name is a word: setting it in the
  // same face gives a 21-character `…-bot.eth` roughly twice the width of its
  // neighbours and visibly breaks that column. So a name drops to the UI face
  // (matching `ExternalActorChip`, which never set a name in mono) and is capped
  // near the hex width, keeping the right edge stable however long the name is.
  // The alternative — suppressing sparse names for uniformity — would hide a
  // chain-verified fact because it is rare, and would make the same wallet
  // render differently depending on who else is on the page.
  const labelClass = heading
    ? name
      ? "inline-block max-w-[24ch] truncate align-bottom"
      : "font-mono"
    : name
      ? "inline-block max-w-[15ch] truncate align-bottom text-rb-500"
      : "font-mono text-rb-500";
  const copy = () => {
    navigator.clipboard.writeText(wallet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  // A name is a convenience layer OVER the address, never a replacement: the
  // hex stays one tap away here, on the copy button's clipboard payload, and in
  // the receipt. The name joins it in the tip because the label may be
  // truncated, and a clipped name with no way to read it in full would be worse
  // than the hex it replaced.
  const labelTip = vault
    ? `${vault.name}, ${vault.kind ?? "a MetaMorpho vault"} · ${wallet}`
    : href && hrefOverride && hrefLabel
      ? `${hrefLabel} · ${name ?? wallet}`
      : name
        ? `${name} · ${wallet}`
        : undefined;
  const labelEl = href ? (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        // A tip around the label stops the click's propagation itself.
        if (!labelTip) e.stopPropagation();
        startNavigationProgress(href);
        router.push(href);
      }}
      aria-label={
        vault
          ? `Open vault ${label}`
          : hrefOverride && hrefLabel
            ? hrefLabel
            : // A link to the wallet page (ui-jobs 738): the Liquity V2 family's pills.
              href?.startsWith("/wallet/")
              ? `Open wallet ${label}`
              : `Filter positions by wallet ${label}`
      }
      // Structural hook for the identity itself, so a check can find the
      // label and ask whether it resolved without keying on the typeface
      // — `verify-ens-pills.mjs` selected on `.font-mono` and therefore
      // stopped counting the named pills the moment names left mono.
      data-wallet-label={vault ? "vault" : name ? "name" : "address"}
      // The vault's own href, restated as data so a check can read where
      // this pill points without navigating — the click itself (via
      // router.push above) is what a viewer actually triggers.
      data-vault-href={vault ? vault.href : undefined}
      className={`${labelClass} hover:text-blue-600 dark:hover:text-[var(--text-link)] transition-colors cursor-pointer`}
    >
      {label}
    </button>
  ) : (
    <span className={labelClass} data-wallet-label={name ? "name" : "address"}>
      {label}
    </span>
  );
  const tipped = labelTip ? (
    <RevealTip tip={labelTip} wrap>
      {labelEl}
    </RevealTip>
  ) : (
    labelEl
  );
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap" data-anatomy="C7">
      {!heading && !bare && <Facehash address={wallet} size={16} />}
      <span className={`inline-flex min-w-0 items-center text-rb-500 ${heading ? "gap-2.5" : "gap-1 text-xs"}`}>
        {heading ? (
          <>
            <h1 className={`${WALLET_HEADING_NAME} min-w-0`}>{tipped}</h1>
          </>
        ) : (
          tipped
        )}
        {listingRow ? null : (
          <RevealTip tip={copied ? "Copied!" : "Copy"}>
            <button
              type="button"
              onClick={(e) => {
                // Stop the parent link/click handler from firing when the copy
                // button is the actual target — this lets the pill live inside a
                // listing-card <Link> without navigating on every copy. The RevealTip
                // around it stops the click's propagation.
                e.preventDefault();
                copy();
              }}
              aria-label={copied ? "Copied address" : "Copy address"}
              className="text-rb-500 hover:text-foreground cursor-pointer"
            >
              <Icon name={copied ? "check" : "copy"} size={heading ? 14 : 12} />
            </button>
          </RevealTip>
        )}
        {bookmark &&
          (listingRow ? (
            <BookmarkMark wallet={wallet} size={12} />
          ) : (
            <BookmarkToggle wallet={wallet} ensName={name} size={heading ? 14 : 12} />
          ))}
      </span>
      {/* The position heading draws it beside the address kind. */}
      {!heading && !bare && <HolderLabelTag wallet={wallet} chainId={chainId} inCard />}
    </span>
  );
}
