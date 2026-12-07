// Where proxy.ts sends every URL of a chain off the site for now (lib/shared/chains.ts
// `CHAINS_OFF_SITE`; rails-ops ui-jobs 994): the chain's explorers, its /coverage and its
// /status pages. The page beside this file answers 404 and its not-found.tsx draws nothing,
// so the words are drawn here, where the chain's slug is in hand. As with every 404 a page
// throws, the HTML carries the status and the title, and the words arrive in the flight
// payload (components/shared/route-not-found.tsx). The metadata stands when the page calls
// notFound().

import type { Metadata } from "next";
import Link from "next/link";
import { CHAINS, isChainOffSite } from "@/lib/shared/chains";
import { launchedProductionChainNames } from "@/lib/shared/protocols";

type Params = Promise<{ chain: string }>;

/** The chain a slug names, while it is off the site; null otherwise. */
const offSite = (slug: string) => {
  const chain = Object.values(CHAINS).find((c) => c.slug === slug);
  return chain && isChainOffSite(chain.id) ? chain : null;
};

const heading = (slug: string) => {
  const chain = offSite(slug);
  return chain ? `${chain.name} isn't covered on Rails for now` : "Page not found";
};

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { chain } = await params;
  return { title: heading(chain), robots: { index: false, follow: false } };
}

const LINK = "text-sm text-rb-700 underline underline-offset-4 dark:text-rb-300";

export default async function OffSiteLayout({ children, params }: { children: React.ReactNode; params: Params }) {
  const { chain } = await params;
  return (
    <div className="mx-auto max-w-3xl px-4 pt-32 pb-24 text-center text-rb-500" data-off-site={chain}>
      <h1 className="mb-2 text-lg font-medium text-rb-900 dark:text-rb-100">{heading(chain)}</h1>
      <p className="mx-auto mb-6 max-w-md text-sm">
        {offSite(chain) ? `Rails covers ${launchedProductionChainNames()}.` : "There is no page at this address."}
      </p>
      <p className="flex justify-center gap-6">
        <Link href="/" className={LINK}>
          Go to the home page
        </Link>
        <Link href="/protocols" className={LINK}>
          See every protocol on Rails
        </Link>
      </p>
      {children}
    </div>
  );
}
