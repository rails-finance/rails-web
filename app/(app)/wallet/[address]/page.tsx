// One wallet's positions across the protocols and chains Rails reads —
// /wallet/<address> (rails-ops decisions/0050-one-wallet-across-protocols-and-chains.md,
// step 3: one read, the read behind /api/chain/wallet/<address>,
// lib/wallet/read-wallet.ts). It spans chains, so it sits under no chain and
// no explorer rail.
// `[address]` is a 0x address or an ENS name; a name, or an address in mixed
// case, redirects to the lower-cased address, and a name that resolves to no
// address draws a page saying so. `?from=<path>` is the explorer
// page the reader came from (the wallet menu adds it): the empty state links
// back to that explorer's listing.
// The page draws one protocol (Miles, 27 Dec 2026). `?protocol=<slug>` names it;
// a link without one opens the first in the heading's panel, chosen by the same
// read, and the view puts it in the address bar. `?kind=` is the
// Kind pill's selection, `?status=` the Status pill's. `?vault=` with
// `?protocol=vaults` keeps one vault protocol's shares (ui-jobs 856).
// `?ens=` is the name the reader searched, which the redirect from a name
// adds; it shows only where it resolves to this address (ui-jobs 892,
// lib/wallet/searched-name.ts), and streams in after the page (ui-jobs 904).

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { WalletUnresolved, WalletView } from "@/components/wallet/wallet-view";
import { readWallet, walletUnreadExplorers } from "@/lib/wallet/read-wallet";
import { POLARIS_LISTED } from "@/lib/polaris/deployments";
import {
  isWalletEnsName,
  parseKinds,
  parseStatus,
  WALLET_ADDRESS as ADDRESS,
  walletProtocol,
  walletProtocolHref,
} from "@/lib/wallet/wallet-filters";
import { toURLSearchParams, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { explorerName, protocolForPathname } from "@/lib/shared/protocols";
import { holderListingMetadata } from "@/lib/shared/page-metadata";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import { lookUpEnsAddress, resolveEnsAddress, resolveEnsNames } from "@/lib/ens/resolve-ens";
import { readCowWallet } from "@/lib/sources/api/cow";
import { readPendleHeld } from "@/lib/sources/api/pendle";
import { pageReadsPendle } from "@/lib/wallet/elsewhere";
import { readWalletPageFixture, walletPageFixturePath } from "@/lib/wallet/wallet-page-fixture";
import { readWalletLiquidity } from "@/lib/wallet/liquidity/read-liquidity";
import { isVaultRoot, VAULT_SHARES_FAMILY } from "@/lib/wallet/summary-counts";
import { SEARCHED_NAME_PARAM, withSearchedName } from "@/lib/wallet/searched-name";
import { normalizedEnsName, readWalletEns } from "@/lib/wallet/searched-name-server";

export const dynamic = "force-dynamic";
// The read's budget (8 s) sits under it.
export const maxDuration = 30;

interface Props {
  params: Promise<{ address: string }>;
  searchParams: Promise<RawSearchParams>;
}

// Preview-only until the charter amendment is ruled (decision 0050, open point 1).
const NO_INDEX = { index: false, follow: false };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { address } = await params;
  const subject = decodeURIComponent(address);
  // Liquity V2 chosen: the holder's card its listing search unfurled as before
  // the search moved here (/api/share/liquity-v2-wallet).
  if (
    ADDRESS.test(subject) &&
    walletProtocol(toURLSearchParams(await searchParams).get("protocol"))?.slug === "liquity-v2"
  ) {
    const q = encodeURIComponent(subject.toLowerCase());
    return {
      ...holderListingMetadata({
        session: "liquity-v2",
        subject,
        canonicalPath: walletProtocolHref(subject, "liquity-v2"),
        imagePath: `/api/share/liquity-v2-wallet?q=${q}`,
      }),
      robots: NO_INDEX,
    };
  }
  return {
    title: `Wallet ${ADDRESS.test(subject) ? `${subject.slice(0, 6)}…${subject.slice(-4)}` : subject}`,
    robots: NO_INDEX,
  };
}

export default async function WalletPage({ params, searchParams }: Props) {
  const pageStart = Date.now();
  const { address: raw } = await params;
  const query = await searchParams;
  const sp = toURLSearchParams(query);
  const fromParam = sp.get("from");
  const from = fromParam?.startsWith("/") ? fromParam : undefined;
  // A redirect keeps the query as it came.
  const keep = sp.size ? `?${sp.toString()}` : "";
  const typed = decodeURIComponent(raw).trim();
  // Only an explorer's own listing is linked back to.
  const entry = protocolForPathname(from?.split("?")[0] ?? null);
  const back = entry ? { href: entry.href, name: explorerName(entry) } : null;
  if (isWalletEnsName(typed)) {
    const resolved = await resolveEnsAddress(typed.toLowerCase());
    if (!resolved || !ADDRESS.test(resolved)) return <WalletUnresolved name={typed.toLowerCase()} back={back} />;
    redirect(withSearchedName(`/wallet/${resolved.toLowerCase()}${keep}`, normalizedEnsName(typed)));
  }
  if (!ADDRESS.test(typed)) notFound();
  const address = typed.toLowerCase();
  if (address !== typed) redirect(`/wallet/${address}${keep}`);

  // A fixture made for another wallet is a 404: a fixture page never falls
  // through to live reads.
  const fixtureFile = walletPageFixturePath(sp.get("fixture"), process.env, process.cwd());
  const fixture = fixtureFile
    ? await readWalletPageFixture(fixtureFile, address, walletProtocol(sp.get("protocol"))?.slug)
    : null;
  const askedVault = sp.get("vault");
  if (fixtureFile && !fixture) notFound();
  if (fixture)
    return (
      <PageFixtureProvider
        value={{
          name: sp.get("fixture") ?? "",
          elsewhere: { ...fixture.elsewhere, notRead: walletUnreadExplorers(address) },
          pendle: fixture.pendle,
        }}
      >
        <WalletView
          address={address}
          ensName={fixture.ensName}
          read={fixture.read}
          cow={
            fixture.read.protocol ? null : Promise.resolve({ entry: fixture.cow, failed: fixture.cowFailed ?? false })
          }
          pendle={pageReadsPendle(fixture.read) ? Promise.resolve(fixture.pendle ?? { open: 0, failed: false }) : null}
          liquidity={fixture.liquidity && Promise.resolve(fixture.liquidity)}
          notRead={fixture.read.protocol ? [] : walletUnreadExplorers(address)}
          back={back}
          kinds={parseKinds(sp.get("kind") ?? undefined)}
          status={parseStatus(sp.get("status") ?? undefined)}
          vault={fixture.read.protocol === VAULT_SHARES_FAMILY && isVaultRoot(askedVault) ? askedVault : undefined}
          linked={sp.get("protocol")}
        />
      </PageFixtureProvider>
    );

  const ip = await readerIpFromHeaders();
  const named = walletProtocol(sp.get("protocol"))?.slug;
  // The page reads one Polaris testnet; the other's name chooses nothing.
  const protocol = named?.startsWith("polaris") && named !== POLARIS_LISTED.session ? undefined : named;
  const vault = protocol === VAULT_SHARES_FAMILY && isVaultRoot(askedVault) ? askedVault : undefined;

  // With no protocol named, the read chooses the panel's first.
  const wallet = readWallet(address, ip, protocol ? { protocol } : { first: true });
  // The reverse record names the h1, so the page waits on it; the searched
  // name's check does not hold the page, and its tag streams in (ui-jobs 904).
  const ens = readWalletEns(address, sp.get(SEARCHED_NAME_PARAM), resolveEnsNames, async (name) => {
    const { address: to, failed } = await lookUpEnsAddress(name);
    if (failed) throw new Error("the ENS lookup did not answer");
    return to;
  });
  const [read, names] = await Promise.all([wallet, ens.names]);
  // A wallet with no protocol to draw: the page is its CoW trades (W7) and its
  // liquidity (W9), and says where it holds Pendle positions. Each streams in.
  // For any other wallet the panel reads Pendle, as it opens.
  const cow = read.protocol ? null : readCowWallet(address, ip);
  const pendle = pageReadsPendle(read) ? readPendleHeld(address, ip) : null;
  const liquidity = read.protocol ? null : readWalletLiquidity(address, ip, pageStart);
  return (
    <WalletView
      address={address}
      ensName={names[address] ?? null}
      searchedName={ens.searched}
      read={read}
      cow={cow}
      pendle={pendle}
      liquidity={liquidity}
      notRead={read.protocol ? [] : walletUnreadExplorers(address)}
      back={back}
      kinds={parseKinds(sp.get("kind") ?? undefined)}
      status={parseStatus(sp.get("status") ?? undefined)}
      vault={vault}
      linked={sp.get("protocol")}
    />
  );
}
