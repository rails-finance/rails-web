"use client";

// A positions table's columns on a phone, for a protocol whose parts ask for
// them (`phone`, ui-jobs 1290): each row one line of 44px, the size of a press,
// under a heading that docks (data-table/phone-scroll.tsx). The holder's face is
// pinned at the left, and the rest, the name first, slides under it. This list
// is the one statement of those columns, their order and their cells.
// What a cell leaves out for room (a ticker, a status's word, why a figure is
// missing) opens on a press and is read by a screen reader.
//
// "None" is a side that holds nothing; a dash is a figure that is not here.

import { Clock } from "lucide-react";
import type { ReactNode } from "react";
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
} from "@/components/shared/positions-table";
import { PositionTag } from "@/components/shared/position-tag";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot } from "@/components/shared/status-dot";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { featureOn } from "@/lib/shared/feature-off";
import { amountText, heldText, readSide, usdText } from "@/lib/shared/positions-table-side";

export interface PhoneRow<T> {
  row: T;
  owner: string | null;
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
  cell: (r: PhoneRow<T>) => ReactNode;
}

/** The class of a phone's cell: every tip in it takes a press as tall as the row. */
export const PHONE_CELL = "whitespace-nowrap tabular-nums [&_[data-reveal-tip]]:-my-0.5 [&_[data-reveal-tip]]:h-11";

/** A mark or a dash that opens to its words. */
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

/** One asset's icon and amount; several assets' icons, which open to the amounts. */
function amountCell<T>(side: PositionsTableSide<T>, first: boolean, r: PhoneRow<T>): ReactNode {
  const { held, label, noFigure } = readFor(side, first, r);
  if (held.length === 0)
    return noFigure ? <Dash why={noFigure} name={label} /> : <span className="text-rb-500">None</span>;
  const icons = <InlineAssetCluster assets={held.slice(0, ICONS)} size={20} overlap={7} />;
  if (held.length > 1) {
    const amounts = held.map(heldText);
    return (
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
    );
  }
  const [{ amount, symbol, note }] = held;
  return (
    <span
      className={`flex items-center gap-1.5 ${r.status.ended ? "text-rb-500" : ""}`}
      title={note ? `${heldText(held[0])}. ${note}` : heldText(held[0])}
    >
      {icons}
      {amountText(amount)}
      <span className="sr-only">{` ${symbol}`}</span>
    </span>
  );
}

/** The side's stored dollars; an ended position's peak has none. */
function usdCell<T>(side: PositionsTableSide<T>, first: boolean, r: PhoneRow<T>): ReactNode {
  const { held, lone, label, peakTitle, valued, usd, usdTitle, old } = readFor(side, first, r);
  if (held.length === 0) return null;
  if (r.status.ended)
    return (
      <Pressed words={`${label}. ${peakTitle}`} says={`${label}. ${peakTitle}`}>
        <span className="tip-underline text-rb-500">Peak</span>
      </Pressed>
    );
  if (lone) return <Dash why={lone.words} name={label} />;
  if (!valued) return null;
  const mark = { [valued.keptPrice ? "data-kept-price-usd" : "data-stored-usd"]: usd ?? "none" };
  if (usd == null)
    return (
      <span {...mark}>
        <Dash
          name={`${side.label}, USD`}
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

/** The holder's name, or the address, on the address's width; a row with no
 *  holder has its first tag. The pinned face before it holds the row's link. */
function PhoneName({ owner, tag }: { owner: string | null; tag?: PositionsTableTag | null | false }) {
  const name = useEnsName(owner);
  const word = name ?? (owner ? null : typeof tag === "object" && tag ? tag.word : tag || null);
  return (
    <span aria-hidden className="block w-22 truncate" title={name ? `${name} · ${owner}` : (owner ?? undefined)}>
      {word ?? <span className="font-mono text-[13px]">{owner && shortAddress(owner)}</span>}
    </span>
  );
}

/** A circle while the position holds something, a square once it has ended, in
 *  the status's tone. */
function statusCell<T>({ status, past }: PhoneRow<T>): ReactNode {
  return (
    <span className="flex items-center gap-1.5" data-card-status-dot={status.tone}>
      <Pressed words={status.tip ? `${status.word}. ${status.tip}` : status.word} says={status.tip ?? status.word}>
        <StatusDot tone={status.tone} size="size-2.5" square={status.ended} />
      </Pressed>
      <PastLiquidations n={past} />
    </span>
  );
}

function ChangedMark({ words, block }: { words: string; block: number }) {
  const said = `${words[0].toUpperCase()}${words.slice(1)}, at block ${count(block)}. The amounts are from before that.`;
  return (
    <Pressed says={said}>
      <Clock size={13} aria-hidden className="text-rb-500" data-row-changed-mark="" />
    </Pressed>
  );
}

/** The columns after the position's, in their order. */
export function phoneColumns<T>(parts: PositionsTableParts<T>, phone: { tags: string }): PhoneColumn<T>[] {
  const tagsOf = featureOn(parts.tags);
  const measure = featureOn(parts.measure);
  const transactions = featureOn(parts.transactions);
  const redemptionsOf = featureOn(parts.redemptions);
  const activityOf = featureOn(parts.lastActivity);
  const changed = featureOn(parts.changedSince);
  const figure = (id: string, f: NonNullable<typeof parts.risk>): PhoneColumn<T> => ({
    id,
    label: f.label,
    cell: ({ row }) => {
      const read = f.of(row);
      return <span title={read?.title}>{read?.text ?? "—"}</span>;
    },
  });
  const columns: (PhoneColumn<T> | false | undefined)[] = [
    {
      id: "name",
      label: "Position",
      said: "Address",
      flush: true,
      cell: ({ row, owner }) => <PhoneName owner={owner} tag={tagsOf?.(row)[0]} />,
    },
    { id: "status", label: "Status", cell: statusCell },
    ...parts.sides.flatMap((side, i): PhoneColumn<T>[] => [
      { id: i ? "debt" : "supplied", label: side.label, cell: (r) => amountCell(side, i === 0, r) },
      {
        id: i ? "debt-usd" : "supplied-usd",
        label: "USD",
        said: `${side.label}, USD`,
        cell: (r) => usdCell(side, i === 0, r),
      },
    ]),
    parts.risk && figure("risk", parts.risk),
    measure && figure("measure", measure),
    tagsOf && {
      id: "tags",
      label: phone.tags,
      cell: ({ row }) => (
        <span className="flex items-center gap-1.5">
          {tagsOf(row).flatMap((t) => {
            if (!t) return [];
            const { word, tip } = typeof t === "string" ? { word: t, tip: t } : t;
            return (
              <PositionTag key={word} title={tip}>
                {word}
              </PositionTag>
            );
          })}
        </span>
      ),
    },
    transactions && {
      id: "transactions",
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
