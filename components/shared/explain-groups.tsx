// The Explanation pane's grouped bullets (rails-ops
// standards/explanation-copy-charter.md, "Brief bullets"): a two-or-three-word
// heading over short bullets, one fact each, figures first.

import type { ReactNode } from "react";
import { INK } from "@/lib/shared/ui-grammar";

/** A headed group after another in the same pane draws a hairline above its
 *  heading, 12px either side: the first group has none. */
export const EXPLAIN_GROUP_RULE =
  "explain-group [.explain-group~&]:border-t [.explain-group~&]:border-[var(--explain-rule,var(--color-rb-300))] [.explain-group~&]:pt-3 dark:[.explain-group~&]:border-[var(--explain-rule,var(--color-rb-700))]";

export function ExplainGroup({
  title,
  children,
  ...rest
}: { title: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <section className={`mt-3 first:mt-0 ${EXPLAIN_GROUP_RULE}`} {...rest}>
      <ExplainHeading>{title}</ExplainHeading>
      <ul className={`mt-1 space-y-1 text-sm leading-snug ${INK.body}`}>{children}</ul>
    </section>
  );
}

/** A group's heading: the Lifetime flows pane's, and an event explanation's
 *  where its bullets are grouped (lib/shared/explainer-prose.tsx). */
export function ExplainHeading({ children }: { children: ReactNode }) {
  return <h4 className={`text-sm font-semibold ${INK.heading}`}>{children}</h4>;
}

export function ExplainBullet({
  children,
  sub,
  subOf,
  ...rest
}: { children: ReactNode; sub?: ReactNode; subOf?: string } & Record<`data-${string}`, string>) {
  return (
    <li className="flex items-start gap-2" {...rest}>
      <span aria-hidden className="select-none">
        •
      </span>
      <span className="min-w-0">
        {children}
        {sub != null && sub !== false && (
          <ul className="mt-1 space-y-1" data-explain-sub={subOf}>
            {sub}
          </ul>
        )}
      </span>
    </li>
  );
}

/** A bullet under another: a figure the band draws under a figure, or a clause
 *  that continues the bullet above. It reads in the muted tone, one step in. */
export function ExplainSub({ children, ...rest }: { children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <li className="flex items-start gap-2" {...rest}>
      <span aria-hidden className="select-none">
        ◦
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** A figure in a bullet: the body tone unless the card's chrome shows the same
 *  value (the highlight rule, explanation-copy-charter §3). */
export function Fig({ children, bold = false }: { children: ReactNode; bold?: boolean }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${bold ? "font-semibold text-foreground" : "font-medium"}`}>
      {children}
    </span>
  );
}
