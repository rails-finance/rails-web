"use client";

// A positions table's columns on a phone, for a protocol whose parts ask for
// them (`phone`, ui-jobs 1290): each row one line of 44px, the size of a press,
// under the table's header row, which moves with them. The holder's face is
// pinned at the left, and the rest, the name first, slides under it. This list
// is the one statement of those columns, their order and their cells.
// A press anywhere on a row opens the position, save on an asset's icon, a clock
// and the dash of a figure not here, which open to their words. What else a cell
// leaves out for room (a status's word) is read by a screen reader.
//
// "None" is a side that holds nothing; a dash is a figure that is not here.

import { ChevronRight, Clock } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { DataTableHeader } from "@/components/shared/data-table/data-table";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { MountedAge } from "@/components/shared/mounted-age";
import { OldPriceLabel } from "@/components/shared/old-price-label";
import {
  count,
  countText,
  PastLiquidations,
  REDEMPTIONS,
  Redemptions,
  shortAddress,
} from "@/components/shared/positions-table-marks";
import type {
  PositionsTableAlone,
  PositionsTableParts,
  PositionsTableSide,
  PositionsTableStatus,
  PositionsTableTag,
  SortedColumn,
} from "@/components/shared/positions-table";
import { HeadingMark } from "@/components/shared/noted-heading";
import { PositionTag } from "@/components/shared/position-tag";
import { QuietTipsContext, RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot } from "@/components/shared/status-dot";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { featureOn } from "@/lib/shared/feature-off";
import { amountText, heldText, readSide, usdText } from "@/lib/shared/positions-table-side";

export interface PhoneRow<T> {
  row: T;
  owner: string | null;
  /** It has a page. */
  opens: boolean;
  status: PositionsTableStatus;
  past: number | boolean;
  at: number | null;
  movedAt: number | null;
  alone: PositionsTableAlone | null;
  recorded: boolean;
}

export interface PhoneColumn<T> {
  id: string;
  label: string;
  /** The heading a screen reader has, where the label leans on the column before it. */
  said?: string;
  tip?: string;
  right?: boolean;
  /** It starts where the column before it ends. */
  flush?: true;
  /** The sort its figure takes, where the listing has it. */
  sorted?: SortedColumn;
  /** The other column of an amount and its dollars, whose sort this one's
   *  heading sets, and shows, where it has none. */
  pair?: SortedColumn;
  /** The dollars of the amount before it, whose heading states their sort. */
  dollars?: true;
  cell: (r: PhoneRow<T>) => ReactNode;
}

/** On a heading aligned right: the arrow before its words, which end where its figures do
 *  and keep the other headings' baseline. */
export const CARET_FIRST =
  "[&_button]:flex-row-reverse [&_button]:items-baseline [&_[data-heading-sort]>svg]:translate-y-0.5";

type HeadingSort = ComponentProps<typeof DataTableHeader>["sort"];

/** A column's heading: a press as tall as its row where it sorts or explains. An amount
 *  and its dollars set one sort, so both show it, and a screen reader has it
 *  from the amount's. */
export function PhoneHeading<T>({
  column: { id, label, said, tip, right, flush, dollars },
  sort: own,
  pairSort,
  last,
}: {
  column: PhoneColumn<T>;
  sort?: HeadingSort;
  pairSort?: HeadingSort;
  last: boolean;
}) {
  const sort = own ?? pairSort;
  const words = (
    <>
      {said && <span className="sr-only">{said}</span>}
      <span aria-hidden={said ? true : undefined}>{label}</span>
    </>
  );
  return (
    <DataTableHeader
      data-phone-col={id}
      align={right ? "right" : "left"}
      className={`${flush ? "pl-0!" : ""} ${last ? "pr-4" : ""} ${right ? CARET_FIRST : ""} [&_[data-reveal-tip]]:h-11 [&_button]:py-3.5`}
      sort={sort}
      ariaSort={dollars && (pairSort ?? own)?.dir ? null : undefined}
      after={sort && tip ? <HeadingMark text={label} tip={tip} /> : undefined}
      label={
        sort || !tip ? (
          words
        ) : (
          <RevealTip focusable tip={tip} label={`${label}: ${tip}`} wrap side="below" align={right ? "end" : "start"}>
            <span className="tip-underline">{label}</span>
          </RevealTip>
        )
      }
    />
  );
}

/** The class of a phone's cell: every tip in it takes a press as tall as the row. */
export const PHONE_CELL = "whitespace-nowrap tabular-nums [&_[data-reveal-tip]]:-my-0.5 [&_[data-reveal-tip]]:h-11";

/** A mark whose words a screen reader has; a press on it is the row's. */
const Said = ({ words, children }: { words: string; children: ReactNode }) => (
  <span className="inline-flex items-center">
    <span aria-hidden className="inline-flex items-center">
      {children}
    </span>
    <span className="sr-only">{words}</span>
  </span>
);

/** Icons, a clock or a dash, which open to their words. */
function Pressed({ words, says, children }: { words?: string; says: ReactNode; children: ReactNode }) {
  return (
    <RevealTip
      focusable
      wrap
      label={words ?? (typeof says === "string" ? says : undefined)}
      tip={says}
      className="focus-ring -mx-1.5 min-w-6 rounded-sm px-1.5"
    >
      {children}
    </RevealTip>
  );
}

/** A figure not read or not priced, which opens to why. */
const Dash = ({ why, name }: { why: string; name: string }) => (
  <Pressed words={`${name}: ${why}`} says={why}>
    <span className="text-rb-500">—</span>
  </Pressed>
);

const readFor = <T,>(side: PositionsTableSide<T>, first: boolean, r: PhoneRow<T>) => {
  const lone = first ? r.alone : null;
  return { lone, ...readSide(side, r.row, { status: r.status, lone, recorded: r.recorded }) };
};

/** The icons drawn of a side of several assets; "+10" counts the rest. */
const ICONS = 3;

/** What an amount is where its column's heading does not say: a peak, or what a
 *  row holds alone. */
const AmountIs = ({ word, says }: { word: string; says: string }) => (
  <Said words={says}>
    <span className="text-rb-500">{word}</span>
  </Said>
);

const sentence = (words: string) => `${words[0].toUpperCase()}${words.slice(1)}`;

/** A clock that opens to when a figure is from, or what it leaves out. */
const ClockMark = ({ says, ...mark }: { says: string } & Record<`data-${string}`, string>) => (
  <Pressed says={says}>
    <Clock size={13} aria-hidden className="text-rb-500" {...mark} />
  </Pressed>
);

/** One asset's icon, which opens to its name, and amount; several assets'
 *  icons, which open to the amounts. A side with no dollars has no column for "Peak", so it stands here. */
function amountCell<T>(side: PositionsTableSide<T>, first: boolean, r: PhoneRow<T>): ReactNode {
  const { held, lone, label, peakTitle, noFigure, short } = readFor(side, first, r);
  const is = lone ? (
    <AmountIs word={lone.short} says={lone.words} />
  ) : (
    (r.status.ended && !featureOn(side.value) && <AmountIs word="Peak" says={`${label}. ${peakTitle}`} />) ||
    (short && <ClockMark says={sentence(short)} data-amount-as-of="" />)
  );
  if (held.length === 0)
    return noFigure ? <Dash why={noFigure} name={label} /> : <span className="text-rb-500">None</span>;
  const icons = <InlineAssetCluster assets={held.slice(0, ICONS)} size={20} overlap={7} />;
  if (held.length > 1) {
    const amounts = held.map(heldText);
    return (
      <span className="flex items-center gap-1.5">
        <Pressed
          words={`${label}, ${held.length} assets: ${amounts.join(", ")}`}
          says={amounts.map((a, i) => (
            <span key={held[i].address ?? i} className="block">
              {a}
            </span>
          ))}
        >
          {icons}
          {held.length > ICONS && <span className="ml-1 text-rb-500">{`+${held.length - ICONS}`}</span>}
        </Pressed>
        {is}
      </span>
    );
  }
  const [{ amount, note }] = held;
  const said = note ? `${heldText(held[0])}. ${note}` : heldText(held[0]);
  return (
    <span className={`flex items-center gap-1.5 ${r.status.ended ? "text-rb-500" : ""}`}>
      <Pressed words={`${label}: ${said}`} says={said}>
        {icons}
      </Pressed>
      <span aria-hidden>{amountText(amount)}</span>
      {is}
    </span>
  );
}

/** The side's stored dollars; an ended position's peak has none. */
function usdCell<T>(side: PositionsTableSide<T>, first: boolean, r: PhoneRow<T>): ReactNode {
  const { held, lone, label, peakTitle, valued, usd, usdTitle, old } = readFor(side, first, r);
  if (held.length === 0) return null;
  if (r.status.ended) return <AmountIs word="Peak" says={`${label}. ${peakTitle}`} />;
  if (lone || !valued) return null;
  const mark = { [valued.keptPrice ? "data-kept-price-usd" : "data-stored-usd"]: usd ?? "none" };
  if (usd == null)
    return (
      <span {...mark}>
        <Dash
          name={`${side.label}, in USD`}
          why={
            // A side of several assets has no total where one of them has no price.
            usd === null && held.length > 1
              ? "At least one of these assets had no price when this listing last refreshed."
              : (usdTitle ?? "Not loaded.")
          }
        />
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 text-rb-500">
      <span title={usdTitle} {...mark}>
        {usdText(usd)}
      </span>
      {old && <OldPriceLabel note={{ word: "Old price", lines: [old] }} />}
    </span>
  );
}

/** The holder's name, or the address, on the address's width, then the arrow
 *  that says the row opens; a row with no holder has its first tag. The pinned face before it holds the row's link. */
function PhoneName({
  owner,
  tag,
  opens,
}: {
  owner: string | null;
  tag?: PositionsTableTag | null | false;
  opens: boolean;
}) {
  const name = useEnsName(owner);
  const word = name ?? (owner ? null : typeof tag === "object" && tag ? tag.word : tag || null);
  return (
    <span aria-hidden className="flex items-center gap-0.5">
      <span className="block w-22 truncate" title={name ? `${name} · ${owner}` : (owner ?? undefined)}>
        {word ?? <span className="font-mono text-[13px]">{owner && shortAddress(owner)}</span>}
      </span>
      {opens && <ChevronRight size={14} strokeWidth={2.25} className="shrink-0 text-rb-500/70" data-row-opens="" />}
    </span>
  );
}

/** A circle while the position holds something, a square once it has ended, in
 *  the status's tone. */
function statusCell<T>({ status, past }: PhoneRow<T>): ReactNode {
  return (
    <span className="flex items-center gap-1.5" data-card-status-dot={status.tone}>
      <Said words={status.tip ? `${status.word}. ${status.tip}` : status.word}>
        <StatusDot tone={status.tone} size="size-2.5" square={status.ended} />
      </Said>
      <QuietTipsContext.Provider value={true}>
        <PastLiquidations n={past} />
      </QuietTipsContext.Provider>
    </span>
  );
}

function ChangedMark({ words, block }: { words: string; block: number }) {
  const says = `${sentence(words)}, at block ${count(block)}. The amounts are from before that.`;
  return <ClockMark says={says} data-row-changed-mark="" />;
}

/** A tag under its column's heading, which says the word it starts with. */
function PhoneTag({ tag, heading }: { tag: PositionsTableTag; heading: string }) {
  const { word, tip } = typeof tag === "string" ? { word: tag, tip: null } : tag;
  const drawn = <PositionTag>{word.startsWith(`${heading} `) ? word.slice(heading.length + 1) : word}</PositionTag>;
  return tip ? <Said words={`${word}: ${tip}`}>{drawn}</Said> : drawn;
}

/** A column for each kind of tag; the last also has what a few rows add to it
 *  ("Passed on"). */
function tagColumns<T>(
  tagsOf: (row: T) => (PositionsTableTag | null | undefined | false)[],
  headings: readonly (string | null)[],
): PhoneColumn<T>[] {
  return headings.flatMap((label, i) => {
    if (label === null) return [];
    const cell = ({ row }: PhoneRow<T>) => {
      const tags = tagsOf(row)
        .slice(i, i === headings.length - 1 ? undefined : i + 1)
        .flatMap((t) => t || []);
      if (tags.length === 0) return <span className="text-rb-500">—</span>;
      return (
        <span className="flex items-center gap-1.5">
          {tags.map((t) => (
            <PhoneTag key={typeof t === "string" ? t : t.word} tag={t} heading={label} />
          ))}
        </span>
      );
    };
    return { id: i ? `tags-${i + 1}` : "tags", label, cell };
  });
}

/** The columns after the position's, in their order. */
export function phoneColumns<T>(
  parts: PositionsTableParts<T>,
  phone: NonNullable<PositionsTableParts<T>["phone"]>,
): PhoneColumn<T>[] {
  const tagsOf = featureOn(parts.tags);
  const measure = featureOn(parts.measure);
  const transactions = featureOn(parts.transactions);
  const redemptionsOf = featureOn(parts.redemptions);
  const activityOf = featureOn(parts.lastActivity);
  const changed = featureOn(parts.changedSince);
  const figure = (id: string, f: NonNullable<typeof parts.risk> & { short?: string }): PhoneColumn<T> => ({
    id,
    label: f.short ?? f.label,
    said: f.label,
    cell: ({ row }) => {
      const read = f.of(row);
      return (
        <span className={read ? undefined : "text-rb-500"} title={read?.title}>
          {read?.text ?? "—"}
        </span>
      );
    },
  });
  const tags = tagsOf ? tagColumns(tagsOf, phone.tags) : [];
  const columns: (PhoneColumn<T> | false | undefined)[] = [
    {
      id: "name",
      label: "Position",
      said: "Address",
      flush: true,
      cell: ({ row, owner, opens }) => <PhoneName owner={owner} tag={tagsOf?.(row)[0]} opens={opens} />,
    },
    { id: "status", label: "Status", cell: statusCell },
    ...parts.sides.flatMap((side, i): (PhoneColumn<T> | false)[] => [
      {
        id: i ? "debt" : "supplied",
        sorted: i ? "debt" : "supplied",
        pair: i ? "debt-usd" : "supplied-usd",
        label: side.label,
        cell: (r) => amountCell(side, i === 0, r),
      },
      featureOn(side.value) !== undefined && {
        id: i ? "debt-usd" : "supplied-usd",
        sorted: i ? "debt-usd" : "supplied-usd",
        pair: i ? "debt" : "supplied",
        dollars: true,
        label: "USD",
        said: `${side.label}, in USD`,
        cell: (r) => usdCell(side, i === 0, r),
      },
    ]),
    parts.risk && figure("risk", parts.risk),
    measure && !measure.isCount && { ...figure("measure", measure), sorted: "measure" },
    ...tags,
    measure?.isCount && { ...figure("measure", measure), sorted: "measure", right: true },
    transactions && {
      id: "transactions",
      sorted: "transactions",
      label: transactions.label,
      tip: transactions.tip,
      right: true,
      cell: ({ row }) => countText(transactions.of(row)),
    },
    redemptionsOf && {
      id: "redemptions",
      label: REDEMPTIONS,
      right: true,
      cell: ({ row }) => <Redemptions n={redemptionsOf(row)} />,
    },
    activityOf && {
      id: "last-activity",
      sorted: "last-activity",
      label: "Last activity",
      right: true,
      cell: ({ at, movedAt }) => (
        <span className="flex items-center justify-end gap-1.5 text-rb-500">
          {changed && movedAt != null && <ChangedMark words={changed.words} block={movedAt} />}
          {at == null ? "—" : <MountedAge from={at} short />}
        </span>
      ),
    },
  ];
  return columns.filter((c) => c !== undefined && c !== false);
}
