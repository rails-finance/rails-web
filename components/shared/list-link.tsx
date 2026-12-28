// The link a list draws once a row, card or mark, and the one the footers and
// menus draw on every page: it never prefetches. Next's default sends a request
// for each link that comes near the screen, and the firewall refuses an address
// its 301st request in a minute for the pages under an explorer (rails-ops
// playbooks/deployment.md, "Vercel Firewall rules"), so scrolling a long list
// could spend a reader's minute and answer their next click with a bare 429. A
// click costs no extra request: a position page has no `loading.tsx`, so a
// prefetch brings its outline and no content.

import type { ComponentProps } from "react";
import Link from "next/link";

export function ListLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  return <Link {...props} prefetch={false} />;
}
