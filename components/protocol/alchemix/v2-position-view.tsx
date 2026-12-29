"use client";

// An Alchemix V2 account, on the shared position page: the account and its
// events as the server read them, handed to the overview and the page's parts
// (v2-first-view.tsx, v2-position-page.tsx).
//
// Three things this page keeps (rails-ops reference/alchemix-v2-frozen-record.md):
// its figures are the Alchemist's read at the frozen block; a V3 position is a
// link, with no V3 figure drawn; and the collateral moved to the DAO's Safe is
// a sentence, in no figure.

import { useEffect, useMemo, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { DetailMenu } from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { useWalletContext } from "@/components/nav/wallet-context";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { AlchemixV2FirstView } from "@/components/protocol/alchemix/v2-first-view";
import { AlchemixV2PositionPage } from "@/components/protocol/alchemix/v2-position-page";
import { alchemixV2ExportEvents, tellAlchemixV2Event } from "@/lib/alchemix/export-events";
import { v2PositionPath, v3PositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { ALCHEMIX_V2_DOCS, V2_WORDS } from "@/lib/alchemix/transmuter-words";
import { computeAlchemixV2Economics, v2WorthLine } from "@/lib/alchemix/v2-economics";
import type { TowerLine } from "@/lib/shared/chain-truth-economics";
import { ALCHEMIX_V2_FIRST_VIEW as W } from "@/lib/alchemix/v2-first-view-words";
import type { AlchemixV2Event } from "@/lib/alchemix/v2-lines";
import { v2SharesProv, type AlchemixV2Coords } from "@/lib/alchemix/v2-provenance";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { alchemixMoved } from "@/lib/alchemix/moved";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { isAlchemixV2Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatUnitsExact, numberText } from "@/lib/utils/format";
import type { AlchemixV2PositionData } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT =
  "the note draws inside the overview's FirstViewWithReceipts (v2-first-view.tsx), which holds the receipts scope its figures draw in";

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener" className="link-muted">
    {children}
  </a>
);

const Worth = ({ line }: { line: TowerLine }) => (
  <>
    {W.worth}
    <Prov info={line.prov} value={line.exact} symbol={line.symbol}>
      {formatCompact(line.amount)} {line.symbol}
    </Prov>
  </>
);

/** The smallest amount `formatCompact` states; under it a figure is "<0.000001". */
const SMALLEST = 0.000001;

/** The summary's More: the vault shares, why the totals do not add up to the
 *  debt, and where the collateral went. */
function Note({ p, coords }: { p: AlchemixV2PositionData<BaseActivityEvent>; coords: AlchemixV2Coords }) {
  const shares = p.collateral.filter((c) => !c.readStale && c.shares.raw !== "0");
  // Several vaults over one token: the headline adds them up, so each says its worth.
  const under = shares.flatMap((c) => (c.underlying ? [c.underlying.address] : []));
  const added = new Set(under).size < under.length;
  const sharesOf = (c: (typeof shares)[number]) => Number(c.shares.raw) / 10 ** c.yieldToken.decimals;
  const dust =
    shares.length > 1 &&
    shares.every(
      (c) => sharesOf(c) < SMALLEST && Number(c.underlying?.raw ?? 0) / 10 ** (c.underlying?.decimals ?? 0) < SMALLEST,
    );
  const { sweptTo, sweepTxHash } = p.closure;
  return (
    <div className="space-y-1 text-sm text-ink-body" data-alchemix-v2-note="">
      {shares.length > 0 && (
        <p>
          {fillNodes(
            dust ? W.heldAsDust : W.heldAs,
            {
              ...(dust ? { smallest: numberText(SMALLEST, { maximumFractionDigits: 6 }) } : {}),
              [dust ? "vaults" : "shares"]: shares.map((c, i) => (
                <span key={c.yieldToken.address}>
                  {i > 0 && (i === shares.length - 1 ? " and " : ", ")}
                  <Prov
                    info={v2SharesProv(
                      c.yieldToken.symbol,
                      c.yieldToken.address,
                      c.shares.raw,
                      c.yieldToken.decimals,
                      p.frozenAtBlock,
                      coords,
                    )}
                    value={formatUnitsExact(c.shares.raw, c.yieldToken.decimals)}
                    symbol={c.yieldToken.symbol}
                  >
                    {dust ? c.yieldToken.symbol : `${formatCompact(sharesOf(c))} ${c.yieldToken.symbol} shares`}
                  </Prov>
                  {added && !dust && c.underlying && <Worth line={v2WorthLine(c, c.underlying, p, coords)} />}
                </span>
              )),
            },
            "the Alchemix V2 note",
          )}
        </p>
      )}
      {p.events.length > 0 && (
        <p>
          {fillNodes(
            W.yieldPaid,
            { docs: <Out href={`${ALCHEMIX_V2_DOCS}/alchemix-ecosystem/alchemist`}>{W.v2Docs}</Out> },
            "the Alchemix V2 note",
          )}
        </p>
      )}
      <p>
        {fillNodes(
          W.swept.replace("{how}", sweepTxHash ? W.sweptHow : ""),
          {
            safe: <Out href={explorerUrl(coords.chainId, "address", sweptTo)}>{V2_WORDS.safe}</Out>,
            ...(sweepTxHash ? { tx: <Out href={explorerUrl(coords.chainId, "tx", sweepTxHash)}>{W.tx}</Out> } : {}),
            docs: <Out href={ALCHEMIX_V2_DOCS}>{W.docs}</Out>,
          },
          "the Alchemix V2 note",
        )}
      </p>
    </div>
  );
}

/** The note behind "More", at the end of the summary: this page draws no
 *  Lifetime flows, whose Explanation stands there on the others. */
function NoteBehindMore(props: Parameters<typeof Note>[0]) {
  const pane = useEventPane();
  const moreAt = useEventPaneState((s) => s.slots.more);
  if (!pane) return <Note {...props} />;
  return moreAt && <ProvenanceInfoTabs explanation={<Note {...props} />} label="about this position" moreAt={moreAt} />;
}

export function AlchemixV2PositionView({
  deployment,
  position: p,
}: {
  deployment: AlchemixDeployment;
  position: AlchemixV2PositionData<BaseActivityEvent>;
}) {
  const { setWallets } = useWalletContext();
  useEffect(() => {
    setWallets([p.account.toLowerCase()], {});
  }, [p.account, setWallets]);

  const coords: AlchemixV2Coords = useMemo(
    () => ({ chainId: deployment.chainId as ChainId, lineKey: p.lineKey, account: p.account }),
    [deployment.chainId, p.lineKey, p.account],
  );
  const events = useMemo(() => p.events.filter(isAlchemixV2Event) as AlchemixV2Event[], [p.events]);
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `alchemix-v2-${p.lineKey}-${p.account}`,
    protocolKey: "alchemix-v2",
    olderCount: p.eventsTruncated ? Math.max(0, p.eventCount - events.length) : 0,
  });
  const economics = useMemo(
    () => (p.eventsTruncated ? null : computeAlchemixV2Economics(p, events, coords)),
    [p, events, coords],
  );

  const noun = POSITION_NOUN.alchemix;
  const named = { noun, id: p.account, market: alchemixMarketWord(p.syntheticSymbol, "v2") };
  const identityText = () => positionTitle("Alchemix", named);
  const name = positionName(named).text;

  return (
    <AlchemixV2PositionPage
      copies={{ tell: tellAlchemixV2Event, position: identityText }}
      deployment={deployment}
      position={p}
      events={events}
      tl={tl}
      heading={
        <DetailTopRow
          closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
          session={deployment.session}
          wallet={p.account}
          owner={{ wallet: p.account, chain: deployment.chainId, position: { market: named.market } }}
          closed
          tools={false}
          showPrices={false}
          showStamp={false}
        />
      }
      overview={
        <AlchemixV2FirstView
          p={p}
          events={events}
          economics={economics}
          hrefFor={(lineKey, tokenId) => v3PositionPath(deployment, lineKey, tokenId)}
          note={<NoteBehindMore p={p} coords={coords} />}
          menu={
            <DetailMenu
              pill={{ noun }}
              menu={{
                leading: () => (
                  <FirstViewMenuRows
                    noun={noun}
                    status={{ key: "migrated", word: V2_WORDS.status, tone: "muted" }}
                    wallet={p.account}
                    id={null}
                    pagePath={v2PositionPath(deployment, p.lineKey, p.account)}
                    identityText={identityText}
                    name={name}
                  >
                    {p.accountUrl ? (
                      <ToolsMenuItem
                        icon={<ExternalLink size={16} />}
                        title="The account on the explorer"
                        subtitle="Open it"
                        opensPage
                        onClick={() => window.open(p.accountUrl!, "_blank", "noopener")}
                      />
                    ) : null}
                  </FirstViewMenuRows>
                ),
                exports: positionExports({
                  title: identityText(),
                  status: V2_WORDS.status,
                  wallet: p.account,
                  tl,
                  csvFilename: `alchemix-v2-${p.lineKey}-${p.account}.csv`,
                  moved: alchemixMoved,
                  // Base's page keeps the copy without them.
                  ...(deployment.chainId === MAINNET_CHAIN_ID
                    ? { told: () => alchemixV2ExportEvents(tl.sortedEvents, tl.eventNumberOf) }
                    : {}),
                }),
              }}
              identityText={identityText}
              name={name}
            />
          }
        />
      }
    />
  );
}
