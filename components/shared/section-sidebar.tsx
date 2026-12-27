"use client";

// The position card's sidebar carried through a detail page's sections (rails-ops
// TO-DO-position-card 427; anatomy P2.1, P3.1): from md a lozenge the card's
// width (40px), round at both ends, in the protocol's brand hue at the
// section's left, bare (no mark, name or glyph), with the section 8px from it
// as the card's body is (ui-jobs 729); below md the card's 12px lozenge, 6px
// from the section.
// Each section keeps its box (the timeline's is drawn in chain-truth-timeline.tsx)
// and content. Off the explorers (no roster entry for the page) it draws
// nothing and adds no wrapper.
//
// The timeline draws no bar: its frame
// (`data-card-sidebar-frame="timeline"`) sets the brand hue, and where the
// protocol has one, `data-spine-brand`, so the spine runs in the hue
// (spine-line.tsx) and ends on the protocol's disc (event-card.tsx).
//
// ── A product's stretch (anatomy P3.1.1) ────────────────────────────────────
// The subject of a row is the owner of the contract the row's transaction
// entered: its `to`, or where `to` is the position's own account or an account
// kind (a Safe, a DSProxy, the ERC-4337 EntryPoint, an EIP-7702 self-call) the
// first contract that account called (`entry.contract`, read by the server
// from the transaction's input, lib/shared/tx-entry.ts). A card declares it
// with `useTimelineEntry`; where the registry or `bar-owners.ts` names a
// product for that contract (Zerion's router, DeFi Saver's recipe executor,
// CoW's settlement), adjacent rows with that subject join into one stretch,
// and a disc in the product's hue with its mark breaks into the spine above
// the stretch's first row. The disc carries the receipt
// (lib/shared/bar-provenance.ts). Every other row stands on the protocol's
// spine.
//
// Colour: a product has no roster entry, so its hue is the registry's
// `bar.hue` (read off its mark); a product whose mark is monochrome
// (`hue: null`) draws grey. A route's subject without its glyph yet draws the
// `route` glyph.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { usePositionCardIdentity } from "@/components/shared/position-card-edge";
import { BarSubjectMark, barSubjectHue } from "@/components/shared/bar-subject-mark";
import { barSubjectOf, type BarSubject } from "@/lib/shared/known-infrastructure";
import type { TxEntry } from "@/lib/shared/tx-entry";
import { fetchAddressKind, type AddressKind } from "@/lib/api/fetch-address-kind";
import { useHolderFacts } from "@/components/shared/holder-facts";
import type { ChainId } from "@/lib/shared/chains";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { barSubjectProv, type BarAccountKind, type CowTradeEvidence } from "@/lib/shared/bar-provenance";
import { SPINE_DISC, TIMELINE_ROW_GAP } from "@/lib/shared/spine-metrics";
import { usePageFixture } from "@/components/shared/page-fixture";

type Declared = TimelineEntryDeclaration & { wallet: string };

/** What a row declares to the timeline: the address whose owner names its
 *  stretch (`entry.contract ?? entry.to`, or the receipt's `to`), and the
 *  facts the stretch's receipt reads. */
export interface TimelineEntryDeclaration {
  address?: string;
  entry?: TxEntry;
  wallet?: string;
  txHash?: string;
  /** A swap paired on a CoW Trade log (Aave V3 routes cow_permit and cow_adapter, every Aave V4 swap): the row
   *  declares CoW's settlement as its subject, whatever contract the transaction entered, and the receipt names
   *  the Trade log. */
  cowTrade?: CowTradeEvidence;
  /** The row names its stretch's subject itself, where no contract address does: a CoW trade that served an Aave
   *  swap stands in Aave's hue (ui-jobs 988). Wins over the address's owner. */
  subject?: BarSubject;
  /** The receipt on that subject's mark, where `subject` is set. */
  subjectInfo?: Provenance;
}

type DeclareEntry = (eventId: string, d: Declared) => () => void;
const TimelineEntryContext = createContext<DeclareEntry | null>(null);

/** Declares the contract an event row's transaction entered to the timeline's
 *  side bar. A no-op off the timeline (the event page, a page with no
 *  sidebar) and while nothing is known. */
export function useTimelineEntry(eventId: string | undefined, d: TimelineEntryDeclaration): void {
  const declare = useContext(TimelineEntryContext);
  const address = d.address?.toLowerCase();
  const { to, contract, account, from } = d.entry ?? {};
  const wallet = d.wallet?.toLowerCase();
  const txHash = d.txHash;
  const orderUid = d.cowTrade?.orderUid;
  const owner = d.cowTrade?.owner;
  const { subject, subjectInfo } = d;
  useEffect(() => {
    if (!declare || !eventId || !wallet || (!address && !from && !txHash && !subject)) return;
    return declare(eventId, {
      wallet,
      ...(subject ? { subject } : {}),
      ...(subjectInfo ? { subjectInfo } : {}),
      ...(orderUid ? { cowTrade: { orderUid, ...(owner ? { owner } : {}) } } : {}),
      ...(address ? { address } : {}),
      ...(txHash ? { txHash } : {}),
      ...(to
        ? {
            entry: {
              to,
              ...(contract ? { contract } : {}),
              ...(account ? { account } : {}),
              ...(from ? { from } : {}),
            },
          }
        : {}),
    });
  }, [declare, eventId, address, to, contract, account, from, wallet, txHash, orderUid, owner, subject, subjectInfo]);
}

/** The bar subject a row's declaration names on a chain, or undefined (the
 *  protocol's bar). */
export function rowBarSubject(address: string | undefined, chainId: ChainId | undefined): BarSubject | undefined {
  return address && chainId != null ? barSubjectOf(address, chainId) : undefined;
}

/** Two rows this close (twice the timeline's row gap) are adjacent. */
const JOIN_GAP = 2 * TIMELINE_ROW_GAP;

/** The product disc's size, and how far above its stretch's first row its
 *  centre stands: in the gap above the row, before the row's node. */
const DISC = SPINE_DISC;
const DISC_LIFT = 4;

interface Stretch {
  top: number;
  bottom: number;
  subject: BarSubject;
  /** The row at the stretch's head: its receipt sits on the disc. */
  headId: string;
  /** Its head is not drawn, so it takes no disc. */
  cut: boolean;
}

/** The product stretches on the timeline's spine: where a run
 *  of rows went through a product (CoW, Zerion), a disc in the product's hue
 *  with its mark breaks into the line above the run's first row, measured
 *  against the frame. The disc carries the receipt of what the head row's
 *  transaction entered. */
function SubjectDiscs({
  frameRef,
  subjects,
  entries,
  chainId,
  accountKind,
  onReach,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  subjects: Map<string, BarSubject>;
  entries: ReadonlyMap<string, Declared>;
  chainId: ChainId | undefined;
  accountKind: BarAccountKind | undefined;
  /** The reader points at, focuses or presses a disc that carries a receipt. */
  onReach: () => void;
}) {
  const registry = useReceiptRegistry();
  const [measured, setStretches] = useState<Stretch[]>([]);
  const [x, setX] = useState<number | null>(null);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || subjects.size === 0) {
      setStretches((prev) => (prev.length ? [] : prev));
      return;
    }
    const measure = () => {
      const box = frame.getBoundingClientRect();
      const origin = box.top;
      // The spine's x: the centre of a drawn stretch of the line.
      const line = frame.querySelector<HTMLElement>("[data-spine-stretch]")?.getBoundingClientRect();
      const lineX = line ? line.left + line.width / 2 - box.left : null;
      setX((cur) => (cur === lineX ? cur : lineX));
      const rows: Stretch[] = [];
      for (const el of frame.querySelectorAll<HTMLElement>("[data-event-id]")) {
        const id = el.dataset.eventId ?? "";
        const subject = subjects.get(id);
        if (!subject) continue;
        const r = el.getBoundingClientRect();
        if (r.height === 0) continue;
        // The row over it is not drawn (near-rows.tsx): the stretch may begin
        // further up.
        const cut = el.previousElementSibling?.hasAttribute("data-row-stand") === true;
        rows.push({ top: r.top - origin, bottom: r.bottom - origin, subject, headId: id, cut });
      }
      rows.sort((a, b) => a.top - b.top);
      const joined: Stretch[] = [];
      for (const row of rows) {
        const last = joined[joined.length - 1];
        if (last && last.subject.name === row.subject.name && row.top - last.bottom <= JOIN_GAP)
          last.bottom = Math.max(last.bottom, row.bottom);
        else joined.push({ ...row });
      }
      setStretches((prev) =>
        prev.length === joined.length &&
        prev.every(
          (p, i) =>
            p.top === joined[i].top &&
            p.bottom === joined[i].bottom &&
            p.subject === joined[i].subject &&
            p.headId === joined[i].headId &&
            p.cut === joined[i].cut,
        )
          ? prev
          : joined,
      );
    };
    measure();
    let frameId = 0;
    const soon = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    };
    // A row opening or closing resizes the frame; the paging window and a
    // group's members add and remove rows.
    const resize = new ResizeObserver(soon);
    resize.observe(frame);
    const mutate = new MutationObserver(soon);
    mutate.observe(frame, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frameId);
      resize.disconnect();
      mutate.disconnect();
    };
  }, [frameRef, subjects]);
  if (measured.length === 0 || x == null) return null;
  return (
    <>
      {measured.map((s) => {
        if (s.cut) return null;
        const d = entries.get(s.headId);
        const info =
          d?.subjectInfo ??
          (d?.address && chainId != null
            ? barSubjectProv({
                address: d.address,
                entry: d.entry,
                wallet: d.wallet,
                txHash: d.txHash,
                chainId,
                accountKind,
                cowTrade: d.cowTrade,
              })
            : null);
        const disc = (
          <span
            className="spine-disc absolute z-30"
            style={{
              left: x - DISC / 2,
              top: s.top - DISC_LIFT - DISC / 2,
              width: DISC,
              height: DISC,
              ...barSubjectHue(s.subject),
            }}
            data-anatomy="P3.1.1"
            data-bar-subject={s.subject.name}
          >
            {info ? (
              // The disc carries its receipt, picked while the inspector is
              // armed.
              <Prov info={info} value={s.subject.name} className="flex h-full w-full items-center justify-center">
                <BarSubjectMark subject={s.subject} className="!h-3.5 !w-3.5 !text-white" />
                <span className="sr-only">{s.subject.name}</span>
              </Prov>
            ) : (
              <BarSubjectMark subject={s.subject} className="!h-3.5 !w-3.5 !text-white" />
            )}
          </span>
        );
        return info ? (
          <ProvReceiptsScope key={`r:${s.headId}`} registry={registry} bounds={false}>
            <span
              data-bar-receipt={s.subject.name}
              onPointerEnter={onReach}
              onPointerDown={onReach}
              onFocusCapture={onReach}
            >
              {disc}
            </span>
          </ProvReceiptsScope>
        ) : (
          <span key={`r:${s.headId}`}>{disc}</span>
        );
      })}
    </>
  );
}

export type SectionSidebarKind = "flows" | "timeline" | "challenges" | "map";

const ANATOMY = { flows: "P2.1", timeline: "P3.1", challenges: "P2.1", map: "P2.1" } as const;

export function SectionSidebar({
  section,
  hidden,
  children,
}: {
  /** `flows` wraps Lifetime flows, `challenges` Frankencoin's challenge
   *  history and `map` the position map strip (ui-jobs 987), each a box; `timeline` wraps the timeline, whose bar carries the
   *  subject stretches. */
  section: SectionSidebarKind;
  hidden?: boolean;
  children: ReactNode;
}) {
  const identity = usePositionCardIdentity();
  const frameRef = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<ReadonlyMap<string, Declared>>(() => new Map());
  const declare = useCallback<DeclareEntry>((eventId, d) => {
    setEntries((prev) => {
      const next = new Map(prev);
      next.set(eventId, d);
      return next;
    });
    return () =>
      setEntries((prev) => {
        if (prev.get(eventId) !== d) return prev;
        const next = new Map(prev);
        next.delete(eventId);
        return next;
      });
  }, []);
  const chainId = identity?.chain.id;
  const { subjects, resolved } = useMemo(() => {
    const subjects = new Map<string, BarSubject>();
    const resolved = new Map<string, Declared>();
    // A row that declares only its transaction (an e-mode switch's log) takes
    // the entry another row of that transaction declares.
    const byTx = new Map<string, Declared>();
    for (const d of entries.values()) if (d.address && d.txHash) byTx.set(d.txHash.toLowerCase(), d);
    for (const [eventId, d] of entries) {
      const r = d.address || d.subject ? d : d.txHash ? byTx.get(d.txHash.toLowerCase()) : undefined;
      if (!r) continue;
      resolved.set(eventId, r);
      const subject = r.subject ?? rowBarSubject(r.address, chainId);
      if (subject) subjects.set(eventId, subject);
    }
    return { subjects, resolved };
  }, [entries, chainId]);
  // The account's kind, which a stretch's receipt names a Safe by: the one
  // the page came with, or read when the reader reaches for a receipt.
  const wallet = entries.values().next().value?.wallet;
  const [owners, setOwners] = useState<{ wallet: string; kind: AddressKind["kind"] } | null>(null);
  const fixture = usePageFixture() != null;
  const given = useHolderFacts(wallet, chainId);
  const known = given?.kind?.kind;
  const [reached, setReached] = useState(false);
  const reach = useCallback(() => setReached(true), []);
  useEffect(() => {
    if (!wallet || chainId == null || known || (given && !reached)) return;
    let live = true;
    fetchAddressKind(wallet, chainId, fixture).then((k) => {
      if (!live || !k) return;
      setOwners({ wallet, kind: k.kind });
    });
    return () => {
      live = false;
    };
  }, [wallet, chainId, fixture, given, known, reached]);
  const kind = known ?? (owners?.wallet === wallet ? owners?.kind : undefined);
  const accountKind = kind && (kind === "safe" ? "safe" : "account");
  if (!identity) return <>{children}</>;
  const style = {
    "--brand-hue": identity.hue ?? 0,
    ...(identity.hue == null ? { "--brand-strength": 0 } : {}),
  } as CSSProperties;
  const boxed = section !== "timeline";
  // Lifetime flows draws no bar either (Miles): its frame
  // keeps the hue, its left edge lines up with the timeline's.
  if (section === "flows")
    return (
      <div className="relative" style={style} data-card-sidebar-frame={section} hidden={hidden}>
        {children}
      </div>
    );
  return (
    <div
      ref={frameRef}
      className={boxed ? "relative pl-[18px] md:pl-12" : "relative"}
      style={style}
      data-card-sidebar-frame={section}
      // The timeline draws no bar: its spine takes the brand hue, where the
      // protocol has one.
      {...(!boxed ? { "data-anatomy": ANATOMY.timeline } : {})}
      {...(!boxed && identity.hue != null ? { "data-spine-brand": "" } : {})}
      hidden={hidden}
    >
      {boxed ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-3 rounded-full bg-brand-zone md:w-10"
            data-anatomy={ANATOMY[section]}
            data-card-sidebar={section}
          />
          {children}
        </>
      ) : (
        <>
          <SubjectDiscs
            frameRef={frameRef}
            subjects={subjects}
            entries={resolved}
            chainId={chainId}
            accountKind={accountKind}
            onReach={reach}
          />
          <TimelineEntryContext.Provider value={declare}>{children}</TimelineEntryContext.Provider>
        </>
      )}
    </div>
  );
}
