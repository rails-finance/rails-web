import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";

import { Providers } from "./providers";
import {
  LAUNCHED_PROTOCOL_VERSIONS,
  LAUNCHED_PRODUCTION_PROTOCOL_VERSION_COUNT,
  launchedProductionChainNames,
  launchedProductionChains,
} from "@/lib/shared/protocols";
import { IconSymbols } from "@/components/icons/iconSymbols";
import { SiteHeader } from "@/components/nav/site-header";
import { TrialSwitch } from "@/components/shared/trial-switch";
import { TRIAL_LOOK_SCRIPT } from "@/lib/shared/trial-look-script";
import { WalletPanel } from "@/components/nav/wallet-panel";
import { NavigationProgress } from "@/components/nav/navigation-progress";
import { WalletContextProvider } from "@/components/nav/wallet-context";
import { BetaProvider } from "@/lib/shared/beta-context";
import { betaNotes } from "@/lib/shared/coverage";
import { ThemeScript } from "@/components/ThemeScript";
import { ASSET_SCOPE_SCRIPT } from "@/lib/shared/asset-preference";
import { FeedbackButton } from "@/components/shared/feedback-button";
import { WorkInProgressStrip } from "@/components/shared/work-in-progress-strip";
import { SITE_URL, TWITTER_HANDLE } from "@/lib/shared/page-metadata";
import { SITE_LEAD, SITE_METHOD } from "@/lib/shared/site-copy";
import { Analytics } from "@vercel/analytics/next";

const dmSans = DM_Sans({
  variable: "--font-sans-face",
  subsets: ["latin"],
  // `optional` skips the FOUT swap — first paint either has the webfont (if it
  // arrived inside the 100ms block window) or the metric-adjusted fallback.
  display: "optional",
});

export const viewport: Viewport = {
  themeColor: [
    // The canvas (--background) in each theme: mobile browser chrome sits
    // directly against the page, so any other colour reads as a seam.
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#171b24" },
  ],
  width: "device-width",
  initialScale: 1,
};

// The share card's coverage claim, in prose. Both are stated off the roster
// rather than written out: the previous copy named "Liquity V2 and Aave V4" as
// what was live, which was true when there were two explorers and untrue for
// the thirteen that followed. The count is protocol VERSIONS, not roster
// rows — a version on two chains (Aave V3 on Ethereum and Base) is one
// protocol, and Aave V3/Aave V4 are two (Miles, 2026-09-28) — and the
// keywords are the same deduplicated set's labels, so onboarding an explorer
// updates them.
//
// Every explorer counted here is reachable from this origin — Rails is one
// site now, the chain being a path segment rather than a hostname (rails-ops
// `decisions/0016`) — which is the property that makes the number safe to
// advertise.
//
// Note what is claimed and what isn't: the foundation below (every position,
// read from the chain, receipts) IS identical across every
// explorer. Depth is not — it varies per explorer, and the per-chain coverage
// pages (/coverage/<chain>, off lib/shared/coverage.ts) are the one place that
// states it, so the share copy points there rather than flattening the
// difference into a blanket claim.
// The card itself: `scripts/generate-og.mjs` → public/og/home.png.
//
// LAUNCHED protocol versions only, and launched chains only. This copy is the
// site's own coverage claim: a count that included an explorer nothing links,
// or a coverage page a reader cannot get to, would advertise a door that is
// not open. Both come back on their own when the flags come off.
const PROTOCOL_COUNT = LAUNCHED_PRODUCTION_PROTOCOL_VERSION_COUNT;
/** The launched production chains in a list ("Ethereum, Base, …") — see `launchedProductionChainNames`. Polaris is named
 *  separately, in words, where the sentence has room for it: it is one
 *  explorer on Sepolia, outside the production chains. */
const PRODUCTION_CHAIN_NAMES = launchedProductionChainNames();
/** "/coverage/ethereum" — the coverage doors this description points a reader
 *  at, named off the roster rather than written out, so the sentence cannot
 *  cite a page the sitemap has dropped. Production chains only: the sentence
 *  is about how deep Rails goes on real money, and a testnet's coverage page
 *  is not the door it means. */
const COVERAGE_PATHS = launchedProductionChains()
  .map((c) => `/coverage/${c.slug}`)
  .join(" and ");

// No chain is named in the title. Rails spans chains, and marking one would
// either date the copy or under-claim the rest; the per-chain coverage pages
// are where that distinction is drawn.
// The home page is the front door, one search (decision 0051), so the title and
// the share card say the door; the brand leads.
const SITE_TITLE = "Rails - Look up a wallet";
const OG_DESCRIPTION = `Look up a wallet by address or ENS name and see its DeFi positions. Rails explores ${PROTOCOL_COUNT} DeFi protocols on ${PRODUCTION_CHAIN_NAMES}, plus Polaris on Sepolia. Every position is read from the chain, with a receipt on every number.`;
// Opens on /about's first two sentences (`lib/shared/site-copy.ts`, ui-jobs
// 475), so a search summary built from it says what /about says.
const SITE_DESCRIPTION = `${SITE_LEAD} ${SITE_METHOD} Look up any wallet by address or ENS name, or browse every open position. How deep each explorer goes is stated per protocol at ${COVERAGE_PATHS}.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: "Rails | %s",
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "DeFi",
    "Protocol Explorer",
    "Lending Protocol",
    "CDP",
    "Stablecoin",
    "Position History",
    "Transaction Analysis",
    "On-chain Provenance",
    // The production chains a reader can reach from the nav, and the launched
    // protocol versions on them (one label per version, not one per chain row
    // — see LAUNCHED_PROTOCOL_VERSIONS). A testnet is not a keyword anyone
    // searches Rails for.
    ...launchedProductionChains().map((c) => c.name),
    ...LAUNCHED_PROTOCOL_VERSIONS.map((p) => p.label),
  ],
  authors: [{ name: "Rails", url: SITE_URL }],
  creator: "Rails",
  publisher: "Rails",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    title: SITE_TITLE,
    description: OG_DESCRIPTION,
    siteName: "Rails",
    images: [
      {
        // Content-hashed: Discord/X/Telegram/Slack cache a link preview by
        // image URL, so a regenerated card needs a new URL to be fetched
        // fresh rather than served stale from their cache. Bump the hash
        // (`shasum -a 256 public/og/home.png | cut -c1-8`) whenever
        // `pnpm og` changes this file's bytes.
        url: "/og/home-0c877b6c.png",
        width: 1200,
        height: 630,
        alt: `Look up a wallet on Rails: ${PROTOCOL_COUNT} DeFi protocols on ${PRODUCTION_CHAIN_NAMES}, plus Polaris on Sepolia`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: OG_DESCRIPTION,
    images: ["/og/home-0c877b6c.png"],
    creator: TWITTER_HANDLE,
    site: TWITTER_HANDLE,
  },
  // Indexable is the default, so no page states it: a 404 then carries the
  // one robots meta Next writes for it, `noindex` (ui-jobs 513). A route that
  // must stay out sets its own `noindex` (the wallet view).
  robots: {
    googleBot: {
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  // No root `alternates.canonical`: a root canonical is inherited verbatim by
  // every one of the ~60 routes, so search engines collapse them all to the
  // homepage and no per-page title would surface. Each listing/position route
  // emits its OWN relative canonical via lib/shared/page-metadata.ts instead.
};

/** The heading trial draws on localhost and on a Vercel branch build, never on
 *  production. */
const TRIAL_ON = process.env.VERCEL_ENV !== "production";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#171b24" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        {/* The heading trial's look and dark ground (ui-jobs 1193), ahead of
            ThemeScript so a first visit opens dark. Never on production. */}
        {TRIAL_ON && <script dangerouslySetInnerHTML={{ __html: TRIAL_LOOK_SCRIPT }} />}
        <ThemeScript />
        {/* "Already-seen" animation flags — flipped before first paint so CSS
            in globals.css can disable the entrance animations on subsequent
            visits without a hydration flicker. Both flags persist in
            localStorage: each animation plays once per browser. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var d=document.documentElement.dataset;if(localStorage.getItem('rails-hero-seen'))d.heroSeen='1';if(localStorage.getItem('rails-tracks-seen'))d.tracksSeen='1'}catch(e){}})()",
          }}
        />
        {/* The asset preference (ui-jobs 557): marks <html data-asset-scope>
            before first paint, so a filtered list waits for its filter
            rather than drawing whole first (globals.css). */}
        <script dangerouslySetInnerHTML={{ __html: ASSET_SCOPE_SCRIPT }} />
      </head>
      <body
        className={`${dmSans.className} ${dmSans.variable} antialiased relative bg-background text-foreground min-h-screen flex flex-col overflow-x-hidden min-w-[320px]`}
      >
        <IconSymbols />
        <Providers>
          <WalletContextProvider>
            {/* Each explorer's beta note (ui-jobs 1036), worked out here so the
                chooser and the home directory carry the notes without DEPTH. */}
            <BetaProvider notes={betaNotes()}>
              <NavigationProgress />
              <SiteHeader />
              {/* The wallet panel (search and bookmarks): one instance, opened
                from the site header's glyph and `/`. */}
              <WalletPanel />
              {/* Renders only on a route inside an unlaunched explorer, or on an
                unlaunched chain's coverage page — nothing at all elsewhere.
                Mounted here so no such route can be missed. */}
              <WorkInProgressStrip />
              {children}
              {/* The floating feedback button, on every page (ui-jobs 769). */}
              <FeedbackButton />
              {TRIAL_ON && <TrialSwitch />}
            </BetaProvider>
          </WalletContextProvider>
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
