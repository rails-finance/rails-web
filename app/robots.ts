import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/shared/page-metadata";
import {
  CLOSED_PATHS,
  PREVIEW_AGENTS,
  PREVIEW_CLOSED_PATHS,
  USER_FETCH_AGENTS,
  USER_FETCH_CLOSED_PATHS,
} from "@/lib/shared/crawl-rules";

// Who may read the site (rails-ops ui-jobs 513; Miles, 6 Nov 2026): everyone,
// named. The search and user-fetch agents put pages in AI answers; the
// training crawlers are allowed too. What they may read (ui-jobs 970; Miles,
// 6 Dec 2026): the protocol, market, vault and explainer pages, and none of
// the pages keyed by one wallet or position (lib/shared/crawl-rules.ts). Each
// group carries the whole list, because a crawler that matches a named group
// ignores the `*` group. The link-preview fetchers' group closes only the
// wallet page, exports, the api and router payloads, so a shared position
// link draws its card. The user fetchers' group (ui-jobs 1030; Miles, 14 Dec
// 2026) opens the wallet and position pages to an agent reading one page on a
// person's request. No group says `Allow: /`: a crawler that takes the
// first matching line would read it before any Disallow.
const SEARCH_AGENTS = ["Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "Applebot"];
const TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: SEARCH_AGENTS, disallow: CLOSED_PATHS },
      { userAgent: TRAINING_CRAWLERS, disallow: CLOSED_PATHS },
      { userAgent: PREVIEW_AGENTS, disallow: PREVIEW_CLOSED_PATHS },
      { userAgent: USER_FETCH_AGENTS, disallow: USER_FETCH_CLOSED_PATHS },
      { userAgent: "*", disallow: CLOSED_PATHS },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
