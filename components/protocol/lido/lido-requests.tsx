"use client";

// A wallet's Lido withdrawal requests (U9; rails-ops ui-jobs 570): one row per
// request the wallet owns (U9.1), the newest first, with its stETH at request,
// when it was made, and whether it waits, is ready to claim (with the ETH it
// pays) or was claimed, each state word explaining itself on hover or press;
// the (i) says what the requests mean for the wallet. Where the api read the
// index, the requests the wallet owned and no longer holds follow (U9.2):
// claimed, with the ETH the claim paid; sent, with the holder; or left since the
// index's checkpoint, the newest three until "Show all" is pressed. None counts
// in the summary. One receipts scope; the read
// stamp's receipt names the ids the queue holds for the wallet.

import { useId, useState } from "react";
import { disclosureProps } from "@/components/shared/disclosure";
import { ExpandChevron } from "@/components/shared/expand-chevron";
import { Prov } from "@/components/shared/provenance";
import { ProvSection, SectionHeading } from "@/components/shared/section-menu";
import { SectionReadStamp, readStampProv } from "@/components/shared/read-stamp";
import { lidoStake } from "@/lib/lido/stake";
import { readContracts, requestProv, requestsFinderProv } from "@/lib/lido/provenance";
import { REQUEST_CAP, type LidoStakeRead } from "@/lib/lido/types";
import { REQUESTS, requestsExplainer } from "@/lib/lido/words";
import { SectionExplainer } from "@/components/shared/section-explainer";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { TitleTip } from "@/components/shared/reveal-tip";
import { TipLabel } from "@/components/shared/tip-label";
import { LinkedAddress } from "@/components/shared/linked-address";
import type { LidoRequestRow } from "@/lib/lido/stake";

const SCOPE = "lido-requests";
const TONE = {
  waiting: "text-rb-500",
  claimable: "text-foreground font-semibold",
  claimed: "text-rb-500",
  sent: "text-rb-500",
  left: "text-rb-500",
} as const;

/** One request's row (U9.1): its id, stETH at request and date, and its state with the request's receipt. */
function RequestRow({ q, r }: { q: LidoRequestRow; r: LidoStakeRead }) {
  const claim = REQUESTS.claim(q);
  const tip = REQUESTS.tip(q);
  return (
    <li
      className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[7rem_minmax(0,1fr)_auto]"
      data-anatomy="U9.1"
      data-lido-request={q.id}
      data-state={q.state}
      {...(q.held ? {} : { "data-held": "false" })}
    >
      <span className="text-xs font-semibold tabular-nums text-rb-500 sm:pt-0.5">#{q.id}</span>
      <p className="min-w-0 text-[13px] leading-snug text-foreground">
        <Prov info={requestProv(q, r, "asked")}>{REQUESTS.row(q)}</Prov>
      </p>
      <p className={`text-[13px] leading-snug ${TONE[q.state]}`}>
        <Prov info={requestProv(q, r, "state")}>
          <TitleTip title={tip}>
            <TipLabel text={claim ?? REQUESTS.state[q.state]} tip={tip} />
          </TitleTip>
        </Prov>
        {q.owner && (
          <>
            {" "}
            <LinkedAddress address={q.owner} holderOf="lido" />
          </>
        )}
      </p>
    </li>
  );
}

const LIST =
  "mt-3 divide-y divide-rb-200 rounded-xl border border-rb-200 px-4 dark:divide-rb-500/30 dark:border-rb-500/30";

/** The past requests shown before "Show all". */
const FORMER_SHOWN = 3;

function FormerRequests({ rows, r }: { rows: LidoRequestRow[]; r: LidoStakeRead }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const more = rows.length > FORMER_SHOWN;
  const toggle = () => setOpen((o) => !o);
  return (
    <div className="mt-5" data-anatomy="U9.2" data-lido-requests-former="">
      <p className="text-sm font-semibold text-foreground">{REQUESTS.formerTitle}</p>
      <ul className={LIST} id={id}>
        {(open || !more ? rows : rows.slice(0, FORMER_SHOWN)).map((q) => (
          <RequestRow key={q.id} q={q} r={r} />
        ))}
      </ul>
      {more && (
        <button
          {...disclosureProps(open, id, toggle)}
          onClick={toggle}
          className="group/requests mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          data-lido-requests-all=""
        >
          {open ? REQUESTS.fewer : REQUESTS.all(rows.length)}
          <ExpandChevron isOpen={open} group="requests" />
        </button>
      )}
    </div>
  );
}

export function LidoRequests({ r }: { r: LidoStakeRead }) {
  const s = lidoStake(r);
  const finder = requestsFinderProv(r);
  const summary = REQUESTS.summary(s);
  return (
    <ProvSection scope={SCOPE} data-anatomy="U9" data-lido-requests={r.wallet.toLowerCase()}>
      <SectionHeading
        title={REQUESTS.title}
        stamp={
          <SectionReadStamp
            chainId={1}
            block={r.head.block}
            blockTime={r.head.time}
            info={(at) => {
              const base = readStampProv({
                chainId: 1,
                block: r.head.block,
                at,
                what: "Every figure in this section",
                contracts: readContracts(r).slice(2),
              });
              return {
                ...base,
                summary: `Requests found — ${finder.summary.split(" — ")[1]} ${base.summary}`,
                inputs: [...(finder.inputs ?? []), ...(base.inputs ?? [])],
              };
            }}
          />
        }
      />
      {s.requests.length === 0 ? (
        <p className="mt-3 text-sm text-ink-body" data-lido-requests-none="">
          {s.formerRequests.length > 0 ? REQUESTS.noneNow : REQUESTS.none}
        </p>
      ) : (
        <>
          {summary && <p className="mt-3 text-sm text-foreground">{summary}</p>}
          <ul className={LIST}>
            {s.requests.map((q) => (
              <RequestRow key={q.id} q={q} r={r} />
            ))}
          </ul>
        </>
      )}
      {s.formerRequests.length > 0 && <FormerRequests rows={s.formerRequests} r={r} />}
      {(s.requests.length > 0 || s.formerRequests.length > 0) && (
        <SectionExplainer
          label={REQUESTS.explainerLabel}
          className="mt-2"
          slot={{
            body: (
              <>
                {requestsExplainer(s).map((g) => (
                  <ExplainGroup key={g.title} title={g.title}>
                    {g.bullets.map((b, i) => (
                      <ExplainBullet key={i}>{b}</ExplainBullet>
                    ))}
                  </ExplainGroup>
                ))}
              </>
            ),
          }}
        />
      )}
      {s.truncated ? (
        <p className="mt-3 text-sm text-ink-body">{REQUESTS.truncated(s.requestCount, REQUEST_CAP)}</p>
      ) : (
        s.everOwned?.truncated && (
          <p className="mt-3 text-sm text-ink-body">
            {REQUESTS.formerTruncated(s.everOwned.count, s.requests.length, s.formerRequests.length)}
          </p>
        )
      )}
    </ProvSection>
  );
}
