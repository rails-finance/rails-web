// The paused page: what a paused chain's routes render (PAUSED_CHAINS, chains.ts). proxy.ts
// rewrites `/base/…`, `/coverage/base` and the rest to `/paused/<the original path>`, so the
// address bar keeps the address the reader asked for. Roster reads only, no api and no chain.

// focus: a notice that a chain is paused; no asset or chain to filter.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CHAIN_KEYED_PAGES, pausedChainOfPath } from "@/lib/shared/chain-pause";
import { CHAINS, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { PROTOCOLS, explorerSections, protocolForPathname } from "@/lib/shared/protocols";

type Props = { params: Promise<{ path: string[] }> };

const pathOf = (segments: string[]) => `/${segments.map(decodeURIComponent).join("/")}`;

/** The page on Ethereum the paused page links to, with its label: the same explorer version
 *  and section where Ethereum has one, the chain-keyed page's Ethereum view, else the
 *  protocols index. */
function counterpart(pathname: string): { href: string; label: string } {
  const [, first] = pathname.split("/");
  const ethereum = CHAINS[MAINNET_CHAIN_ID];
  if (CHAIN_KEYED_PAGES.includes(first))
    return {
      href: `/${first}/${ethereum.slug}`,
      label: `${first === "coverage" ? "Coverage" : "Status"} on ${ethereum.name}`,
    };
  const entry = protocolForPathname(pathname);
  const key = entry && (entry.protocolKey ?? entry.id);
  const there = PROTOCOLS.find(
    (p) => p.chainId === MAINNET_CHAIN_ID && !p.unlaunched && (p.protocolKey ?? p.id) === key,
  );
  if (!entry || !there) return { href: "/protocols", label: `Protocols on ${ethereum.name}` };
  // The section the reader asked for: the longest section href the path starts with.
  const at = explorerSections(entry)
    .filter((s) => pathname === s.href || pathname.startsWith(`${s.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const sections = explorerSections(there);
  const same = at && sections.find((s) => s.kind === at.kind && s.sub?.segment === at.sub?.segment);
  return { href: (same ?? sections[0]).href, label: `${there.label} on ${ethereum.name}` };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const chain = pausedChainOfPath(pathOf((await params).path));
  return {
    title: chain ? `${chain.name} paused` : "Page not found",
    robots: { index: false, follow: false },
  };
}

export default async function PausedPage({ params }: Props) {
  const path = pathOf((await params).path);
  const chain = pausedChainOfPath(path);
  if (!chain) notFound();
  const to = counterpart(path);
  return (
    <div className="mx-auto max-w-3xl px-4 pt-32 pb-24 text-center text-rb-500" data-anatomy="H28">
      <h1 className="mb-6 text-lg font-medium text-rb-900 dark:text-rb-100">
        Rails has paused its {chain.name} explorers.
      </h1>
      <Link href={to.href} className="text-sm text-rb-700 underline underline-offset-4 dark:text-rb-300">
        {to.label}
      </Link>
    </div>
  );
}
