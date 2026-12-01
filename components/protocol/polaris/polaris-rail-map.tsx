"use client";

// The Polaris rail map (ui-jobs 938): one SVG drawn from the fixed layout
// (lib/polaris/rail-map-layout.ts) and the address's model
// (lib/polaris/rail-map.ts). The overview by default; `?market=<key>` opens
// that market's map, set in the URL so it can be shared. This address's
// routes are thick and coloured, with no heads (they run both ways), and one
// pill per route; protocol flows its activity touched are thin, muted green
// with a head (one way); anything not touched is dotted; a route Rails'
// ledger cannot see is "not counted", in faded dashes. Values sit only in
// pop-ups: a pill, a chip, a station or a flow's label opens one over the
// map, which nothing on the map makes room for. Escape closes it (focus goes
// back to what opened it) after an open receipt has closed. Below the
// frame's width the same map scrolls sideways.
//
// One transaction (ui-jobs 940): on a model built for `?tx=<hash>`, a strip
// above the map names it, its time and "◂ all transactions"; its routes are
// coloured, the flows it touched muted green, a route or flow Rails can't
// see not counted as above, and everything else faded, a thin wash of its
// colour. A route pop-up's transactions each link to their map.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { LinkedValue } from "@/components/shared/linked-value";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";
import { shortAddr } from "@/lib/shared/format-event";
import { formatDate, formatDateShortYear } from "@/lib/date";
import { FlowLine } from "@/components/shared/protocol-map/protocol-map";
import { provInspector } from "@/components/shared/provenance";
import {
  RAIL_KEY_SWATCHES,
  RAIL_MARKET_ROUTES,
  RAIL_MARKETS,
  RAIL_CHIP_STEP,
  RAIL_CHIP_TOP,
  RAIL_VIEW_SIZE,
  railChipPlaces,
  railMarketFromParam,
  railPathD,
  railPillWidth,
  railView,
  type RailColour,
  type RailLane,
  type RailStation,
  type RailTrack,
} from "@/lib/polaris/rail-map-layout";
import {
  RAIL_TX_LANE_NOT_COUNTED,
  RAIL_TX_ZAP_POOLS_LINE,
  railMapQueryHref,
  type RailLaneModel,
  type RailModel,
  type RailRoute,
  type RailRouteState,
  type RailTx,
} from "@/lib/polaris/rail-map";

/** Each colour, light then dark: the artboard's colours in dark mode, a
 *  deeper shade of each on the light canvas. */
const VARS = [
  "[--rail-bootstrap:#8a6646] dark:[--rail-bootstrap:#B08968]",
  "[--rail-mint:#b7860b] dark:[--rail-mint:#F4C152]",
  "[--rail-floor:#4d7c0f] dark:[--rail-floor:#A3E635]",
  "[--rail-split:#0284c7] dark:[--rail-split:#4FC3F7]",
  "[--rail-markets:#c2410c] dark:[--rail-markets:#F08A4B]",
  "[--rail-borrow:#7c3aed] dark:[--rail-borrow:#A78BFA]",
  "[--rail-save:#0d9488] dark:[--rail-save:#2DD4BF]",
  "[--rail-convert:#db2777] dark:[--rail-convert:#F472B6]",
  "[--rail-outside:#64748b] dark:[--rail-outside:#8FA3BF]",
  "[--rail-loop:#4f63d9] dark:[--rail-loop:#7C93F5]",
  "[--rail-lane:#4d6b57] dark:[--rail-lane:#6f8f7a]",
  "[--rail-lane-text:#3f5a48] dark:[--rail-lane-text:#8FA597]",
  "[--rail-lane-bg:#e3ece6] dark:[--rail-lane-bg:#1E2823]",
  "[--rail-idle:#a3abb8] dark:[--rail-idle:#4A525E]",
  "[--rail-idle-station:#c3c9d2] dark:[--rail-idle-station:#3A414C]",
].join(" ");

const colourVar = (c: RailColour) => `var(--rail-${c})`;
const FG = "var(--foreground)";
const MUTED = "var(--color-rb-500)";
const SURFACE = "var(--surface-raised)";

type Popup =
  | { kind: "route"; id: string }
  | { kind: "station"; id: string }
  | { kind: "lane"; id: string }
  | { kind: "holder"; id: "holder" };

interface Open {
  popup: Popup;
  x: number;
  y: number;
  trigger: Element | null;
}

/** A name mid-sentence: a common noun lower-cased ("mint & burn"), a
 *  proper name or an acronym kept ("Floor Loan", "DEX swaps"). */
const POPUP_ID = "rail-popup";
const FOCUSABLE = 'a[href], button, [tabindex]:not([tabindex="-1"])';

const lowerFirst = (s: string) => {
  const [first, ...rest] = s.split(" ");
  const proper = /[A-Z]/.test(first.slice(1)) || rest.some((w) => /^[A-Z][a-z]/.test(w));
  return proper ? s : s.charAt(0).toLowerCase() + s.slice(1);
};

/** Keyboard and pointer activation for an SVG control. */
function press(open: (el: Element) => void) {
  return {
    role: "button",
    tabIndex: 0,
    style: { cursor: "pointer" },
    onClick: (e: React.MouseEvent<SVGGElement>) => {
      e.stopPropagation();
      open(e.currentTarget);
    },
    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open(e.currentTarget);
      }
    },
  } as const;
}

const hourMinute = (sec: number) => {
  const d = new Date(sec * 1000);
  return [d.getUTCHours(), d.getUTCMinutes()].map((x) => String(x).padStart(2, "0")).join(":");
};

/** A block time: "7 Feb 2026, 14:02 UTC"; `short`, as the timeline's rows
 *  write it, "7 Feb '26 14:02". */
export function railTxTime(sec: number, short = false): string {
  return short ? `${formatDateShortYear(sec)} ${hourMinute(sec)}` : `${formatDate(sec)}, ${hourMinute(sec)} UTC`;
}

/** The faded state's opacity: a route or flow one transaction did not use. */
const FADED = 0.2;

/** A line's stroke for a route's state. */
function trackStroke(state: RailRouteState, colour: RailColour) {
  if (state === "used") return { stroke: colourVar(colour), strokeWidth: 7, strokeLinecap: "round" as const };
  if (state === "faded")
    return { stroke: colourVar(colour), strokeOpacity: FADED, strokeWidth: 5, strokeLinecap: "round" as const };
  if (state === "not-counted")
    return {
      stroke: colourVar(colour),
      strokeOpacity: 0.45,
      strokeWidth: 6,
      strokeDasharray: "10 7",
      strokeLinecap: "butt" as const,
    };
  return { stroke: "var(--rail-idle)", strokeWidth: 4, strokeDasharray: "0.1 8", strokeLinecap: "round" as const };
}

/** A flow's stroke: touched, not touched, or not counted (`touched` null:
 *  its rule names a route Rails can't see and nothing counted touched it,
 *  or the ledger is not served). */
function laneStroke(touched: boolean | null, faded: boolean) {
  if (faded) return { stroke: "var(--rail-lane)", strokeOpacity: FADED, strokeWidth: 2 };
  if (touched === true) return { stroke: "var(--rail-lane)", strokeWidth: 2.5 };
  if (touched === null)
    return { stroke: "var(--rail-lane)", strokeOpacity: 0.45, strokeWidth: 2, strokeDasharray: "6 5" };
  return { stroke: "var(--rail-idle)", strokeWidth: 2, strokeDasharray: "0.1 5" };
}

/** The better of several states: used, then not counted, then untouched,
 *  then faded. */
const bestState = (xs: RailRouteState[]): RailRouteState =>
  xs.includes("used")
    ? "used"
    : xs.includes("not-counted")
      ? "not-counted"
      : xs.includes("untouched")
        ? "untouched"
        : "faded";

export function PolarisRailMap({ model }: { model: RailModel }) {
  // Null outside the app router (a server render in a test): the overview.
  const params = useSearchParams();
  const pathname = usePathname() ?? "";
  const market = railMarketFromParam(params?.get("market"));
  const view = useMemo(() => railView(market), [market]);
  const size = RAIL_VIEW_SIZE[market ? "market" : "overview"];
  const outer = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  // The pointer over the map, for Escape.
  const pointerIn = useRef(false);

  const txHash = model.tx?.hash ?? null;
  const go = useCallback(
    (m: string | null) => {
      setOpen(null);
      window.history.pushState(null, "", railMapQueryHref(pathname, m, txHash));
    },
    [pathname, txHash],
  );
  // A route or flow nothing drew: faded on one transaction's map.
  const idle: RailRouteState = model.tx ? "faded" : "untouched";

  const show = useCallback((popup: Popup, el: Element) => {
    const o = outer.current;
    if (!o) return;
    const base = o.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const w = Math.min(320, base.width - 16);
    const x = Math.max(8, Math.min(r.left - base.left, base.width - w - 8));
    setOpen((cur) =>
      cur && cur.popup.kind === popup.kind && cur.popup.id === popup.id
        ? null
        : { popup, x, y: r.bottom - base.top + 6, trigger: el },
    );
  }, []);
  const close = useCallback((refocus: boolean) => {
    setOpen((cur) => {
      if (cur && refocus && cur.trigger instanceof HTMLElement)
        queueMicrotask(() => (cur.trigger as HTMLElement).focus());
      else if (cur && refocus && cur.trigger instanceof SVGElement)
        queueMicrotask(() => (cur.trigger as SVGElement).focus());
      return null;
    });
  }, []);

  const openKey = open ? `${open.popup.kind}:${open.popup.id}` : null;
  useEffect(() => {
    if (openKey) card.current?.focus();
  }, [openKey]);
  useEffect(() => {
    // In the capture phase, so the map hears Escape before the provenance
    // inspector's listener; an open receipt is the inspector's to close.
    // It acts only with focus or the pointer in the map.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin() || !open) return;
      if (!outer.current?.contains(document.activeElement) && !pointerIn.current) return;
      close(true);
      e.preventDefault();
    };
    // A press outside the map closes the pop-up; a press in a receipt the
    // pop-up opened does not.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!open || !t || outer.current?.contains(t) || t.closest?.("[data-prov-chrome]")) return;
      close(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, close]);

  const routeOf = (id: string): RailRoute | undefined => model.routes[id];
  const stateOf = (trackRoute: string): RailRouteState => {
    if (trackRoute.startsWith("markets:")) {
      const m = trackRoute.slice(8);
      return bestState(RAIL_MARKET_ROUTES.map((k) => routeOf(`${k}:${m}`)?.state ?? idle));
    }
    if (trackRoute === "svpeth:zap")
      return model.gap ? "not-counted" : (routeOf("svpeth")?.zap ?? 0) > 0 ? "used" : idle;
    const r = routeOf(trackRoute);
    if (!r) return idle;
    if (trackRoute === "svpeth" && r.state === "used" && r.direct === 0) return idle;
    return r.state;
  };
  const colourOf = (trackRoute: string): RailColour =>
    trackRoute.startsWith("markets:") ? "markets" : (routeOf(trackRoute.split(":zap")[0])?.colour ?? "outside");
  const laneOf = (id: string): RailLaneModel | undefined => model.lanes[market ? `${id}:${market}` : id];
  const stationUsed = (id: string) =>
    Object.entries(view.routeStations).some(([r, ss]) => ss.includes(id) && routeOf(r)?.state === "used");

  // The key under the map says what each line means; the subtitle gives
  // the count, and gives way to the transaction's strip.
  const subtitle =
    market || model.tx
      ? null
      : `${
          model.gap != null
            ? ""
            : model.total === 1
              ? "1 transaction. "
              : `${model.total.toLocaleString("en-US")} transactions; one can travel several routes. `
        }Open a market for its full map.`;
  const marketMeta = market ? RAIL_MARKETS.find((m) => m.key === market) : undefined;

  /** A control that opens a pop-up: pointer and keyboard, and its state. */
  const isOpen = (p: Popup) => open != null && open.popup.kind === p.kind && open.popup.id === p.id;
  const trigger = (p: Popup) => ({
    ...press((el) => show(p, el)),
    "aria-haspopup": "dialog" as const,
    "aria-expanded": isOpen(p),
    "aria-controls": isOpen(p) ? POPUP_ID : undefined,
  });

  /** The route whose pill a track carries, if it carries one now: the
   *  svpETH route's sits on the Zap router's stretch where every one of its
   *  transactions came through the Zap router, else on the direct track. */
  const pillRoute = (t: RailTrack): RailRoute | undefined => {
    if (!t.pill) return undefined;
    const r = routeOf(t.route === "svpeth:zap" ? "svpeth" : t.route);
    if (!r) return undefined;
    const zapOnly = r.id === "svpeth" && r.state === "used" && r.direct === 0;
    if (t.route === "svpeth:zap" ? !zapOnly : zapOnly) return undefined;
    return r;
  };
  const pillText = (r: RailRoute) => r.pill ?? (r.state === "not-counted" ? "not counted" : null);
  /** Whether a route shows a pill or a chip in this view. */
  const routeHasPill = (id: string) =>
    view.cards.some((c) => id.endsWith(`:${c.market}`)) ||
    view.tracks.some((t) => {
      const r = pillRoute(t);
      return r?.id === id && pillText(r) != null;
    });

  // ── The drawing's pieces ──
  const laneEl = (l: RailLane) => {
    const lm = laneOf(l.id);
    const touched = lm ? lm.touched : false;
    const faded = lm ? lm.faded : model.tx != null;
    const on = touched === true;
    const marker = on ? "url(#rail-head-lane)" : faded ? "url(#rail-head-faded)" : "url(#rail-head-idle)";
    const said = model.tx
      ? on
        ? ", touched in this transaction"
        : touched === null
          ? `, ${RAIL_TX_LANE_NOT_COUNTED}`
          : ", not in this transaction"
      : on
        ? ", touched"
        : touched === null
          ? ", not counted"
          : "";
    return (
      <g
        key={`lane-${l.id}`}
        data-rail-lane={l.id}
        data-rail-touched={on ? "" : undefined}
        data-rail-faded={faded ? "" : undefined}
      >
        <path
          d={railPathD(l.points, 10)}
          fill="none"
          {...laneStroke(touched, faded)}
          strokeLinecap="round"
          markerEnd={l.way === "one" ? marker : undefined}
        />
        <g
          {...trigger({ kind: "lane", id: l.id })}
          aria-label={`open ${l.label}${said}`}
          aria-haspopup="dialog"
          data-rail-lane-label={l.id}
        >
          <text
            x={l.labelAt[0]}
            y={l.labelAt[1]}
            textAnchor={l.anchor ?? "start"}
            fontSize={12}
            fill={on ? "var(--rail-lane-text)" : MUTED}
          >
            {l.label}
          </text>
        </g>
      </g>
    );
  };

  const trackEl = (t: RailTrack, i: number) => {
    const state = stateOf(t.route);
    const colour = colourOf(t.route);
    const routeId = t.route.startsWith("markets:") ? null : t.route === "svpeth:zap" ? "svpeth" : t.route;
    const r = routeId ? routeOf(routeId) : undefined;
    const d = railPathD(t.points, 14);
    // A route with no pill in this view takes the keyboard on its first
    // stretch; elsewhere the stretch answers the pointer only.
    const keyed = r != null && !routeHasPill(r.id) && view.tracks.find((x) => x.route === r.id) === t;
    const open = (el: Element) => r && show({ kind: "route", id: r.id }, el);
    return (
      <g key={`track-${t.route}-${i}`} data-rail-route={t.route} data-rail-state={state}>
        <path d={d} fill="none" {...trackStroke(state, colour)} />
        {r && (
          <path
            d={d}
            fill="none"
            stroke="transparent"
            strokeWidth={16}
            {...(keyed
              ? {
                  ...trigger({ kind: "route", id: r.id }),
                  "aria-label": `open ${lowerFirst(r.name)}${marketMeta ? `, ${marketMeta.stable} market` : ""}: ${r.status}`,
                  "aria-haspopup": "dialog" as const,
                  "data-rail-track-control": r.id,
                }
              : {
                  "aria-hidden": true,
                  style: { cursor: "pointer" },
                  onClick: (e: React.MouseEvent<SVGPathElement>) => {
                    e.stopPropagation();
                    open(e.currentTarget);
                  },
                })}
          />
        )}
      </g>
    );
  };

  const pillEl = (t: RailTrack) => {
    const r = pillRoute(t);
    if (!r || !t.pill) return null;
    const text = pillText(r);
    if (!text) return null;
    const w = railPillWidth(text);
    const [x, y] = t.pill;
    const counted = r.pill != null;
    return (
      <g
        key={`pill-${t.route}`}
        data-rail-pill-on={t.route}
        {...trigger({ kind: "route", id: r.id })}
        aria-label={`open ${lowerFirst(r.name)}${marketMeta ? `, ${marketMeta.stable} market` : ""}: ${model.tx ? r.status : text}`}
        aria-haspopup="dialog"
        data-rail-pill={r.id}
        data-anatomy="O13.1"
      >
        <rect
          x={x - w / 2}
          y={y - 11}
          width={w}
          height={22}
          rx={11}
          fill={SURFACE}
          stroke={colourVar(r.colour)}
          strokeWidth={2}
          strokeOpacity={counted ? 1 : 0.5}
          strokeDasharray={counted ? undefined : "5 4"}
        />
        <text
          x={x}
          y={y + 4}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={600}
          fill={counted ? colourVar(r.colour) : MUTED}
        >
          {text}
        </text>
      </g>
    );
  };

  const stationEl = (s: RailStation) => {
    const used = stationUsed(s.id);
    const [x, y] = s.at;
    const anchor = s.anchor ?? "start";
    const label = (
      <>
        {s.shape === "dot" && s.labelAt && (
          <text
            x={s.labelAt[0]}
            y={s.labelAt[1]}
            textAnchor={anchor}
            fontSize={13}
            fontWeight={used ? 500 : 400}
            fill={used ? FG : MUTED}
          >
            {s.label}
            {s.aside && (
              <tspan fontSize={12} fill={MUTED}>
                {" "}
                {s.aside}
              </tspan>
            )}
          </text>
        )}
      </>
    );
    const w = s.w ?? 100;
    return (
      <g key={`station-${s.id}`}>
        <g
          {...trigger({ kind: "station", id: s.id })}
          aria-label={`open ${lowerFirst(s.label)}`}
          aria-haspopup="dialog"
          data-rail-station={s.id}
          data-rail-used={used ? "" : undefined}
        >
          {s.shape === "dot" ? (
            <circle
              cx={x}
              cy={y}
              r={9}
              fill={SURFACE}
              stroke={used ? FG : "var(--rail-idle-station)"}
              strokeWidth={3}
            />
          ) : (
            <>
              <rect
                x={x - w / 2}
                y={y - 14}
                width={w}
                height={28}
                rx={14}
                fill={s.router ? "var(--rail-lane-bg)" : SURFACE}
                stroke={s.router ? "var(--rail-lane)" : used ? FG : "var(--rail-idle-station)"}
                strokeWidth={s.router ? 2 : 3}
              />
              <text
                x={x}
                y={y + 4}
                textAnchor="middle"
                fontSize={12}
                fontWeight={700}
                fill={s.router ? "var(--rail-lane-text)" : used ? FG : MUTED}
              >
                {s.label}
              </text>
            </>
          )}
          {label}
        </g>
        {s.note && s.noteAt && (
          <text
            x={s.noteAt[0]}
            y={s.noteAt[1]}
            textAnchor={s.noteAnchor ?? "middle"}
            fontSize={11.5}
            fill={MUTED}
            data-rail-note={s.id}
          >
            {s.note.map((line, i) => (
              <tspan key={i} x={s.noteAt![0]} dy={i === 0 ? 0 : 14}>
                {line}
              </tspan>
            ))}
          </text>
        )}
      </g>
    );
  };
  const cardEl = (c: (typeof view.cards)[number]) => {
    const m = RAIL_MARKETS.find((x) => x.key === c.market)!;
    const routes = RAIL_MARKET_ROUTES.map((k) => routeOf(`${k}:${c.market}`)).filter((r): r is RailRoute => !!r);
    const any = bestState(routes.map((r) => r.state));
    const texts = routes.map((r) => (r.pill ? `${r.name} · ${r.pill}` : r.name));
    const places = railChipPlaces(texts, c.w);
    return (
      <g key={`card-${c.market}`} data-rail-market-card={c.market} data-anatomy="O13.3">
        <rect
          x={c.x}
          y={c.y}
          width={c.w}
          height={c.h}
          rx={12}
          fill={SURFACE}
          stroke={any === "used" || any === "faded" ? colourVar("markets") : "var(--rail-idle)"}
          strokeOpacity={any === "faded" ? FADED : undefined}
          strokeWidth={2}
        />
        <text x={c.x + 16} y={c.y + 23} fontSize={14} fontWeight={700} fill={FG}>
          {m.stable} market
        </text>
        <a
          href={`${pathname}?market=${m.key}`}
          onClick={(e) => {
            e.preventDefault();
            go(m.key);
          }}
          aria-label={`open the ${m.stable} market’s map`}
          data-rail-open-market={m.key}
        >
          <text
            x={c.x + 16 + m.stable.length * 9 + 62}
            y={c.y + 23}
            fontSize={12}
            className="fill-blue-600 dark:fill-[var(--text-link)]"
          >
            open map ▸
          </text>
        </a>
        {routes.map((r, i) => {
          const text = texts[i];
          const { w, row } = places[i];
          const x = c.x + places[i].x;
          const top = c.y + RAIL_CHIP_TOP + row * RAIL_CHIP_STEP;
          const used = r.state === "used";
          const nc = r.state === "not-counted";
          const faded = r.state === "faded";
          return (
            <g
              key={r.id}
              {...trigger({ kind: "route", id: r.id })}
              aria-label={`open ${lowerFirst(r.name)}, ${m.stable} market: ${r.status}`}
              aria-haspopup="dialog"
              data-rail-chip={r.id}
              data-rail-state={r.state}
            >
              <rect
                x={x}
                y={top}
                width={w}
                height={20}
                rx={10}
                fill={SURFACE}
                stroke={used || nc || faded ? colourVar(r.colour) : "var(--rail-idle)"}
                strokeOpacity={nc ? 0.5 : faded ? FADED : 1}
                strokeWidth={2}
                strokeDasharray={used || faded ? undefined : nc ? "5 4" : "0.1 4"}
                strokeLinecap="round"
              />
              <text
                x={x + w / 2}
                y={top + 14}
                textAnchor="middle"
                fontSize={11}
                fontWeight={used ? 600 : 400}
                fill={used ? colourVar(r.colour) : MUTED}
                fillOpacity={faded ? 0.6 : undefined}
              >
                {text}
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  const junctions = view.tracks.filter((t) => t.junction);

  return (
    <div className={`${VARS} space-y-3`} data-rail-map="" data-rail-view={market ?? "overview"} data-anatomy="O13">
      {marketMeta && (
        <div className="space-y-1">
          <a
            href={pathname}
            onClick={(e) => {
              e.preventDefault();
              go(null);
            }}
            className={`text-sm ${INLINE_LINK}`}
            data-rail-back=""
          >
            ◂ back to overview
          </a>
          <h3 className="text-lg font-semibold text-foreground">{marketMeta.stable} market</h3>
        </div>
      )}
      {model.tx && <TxStrip tx={model.tx} clearHref={railMapQueryHref(pathname, market, null)} />}
      {model.txNotice && (
        <p className="text-sm leading-relaxed text-rb-500" data-rail-tx-notice="">
          {model.txNotice}
        </p>
      )}
      {subtitle && (
        <p className="text-sm leading-relaxed text-rb-500" data-rail-subtitle="">
          {subtitle}
        </p>
      )}
      {model.partial && !model.tx && (
        <p className="text-sm leading-relaxed text-rb-500" data-rail-partial="">
          The counts cover the newest {model.partial.read.toLocaleString("en-US")} of this address’s{" "}
          {model.partial.total.toLocaleString("en-US")} ledger transactions.
        </p>
      )}
      <div
        className="relative"
        ref={outer}
        onPointerEnter={() => (pointerIn.current = true)}
        onPointerLeave={() => (pointerIn.current = false)}
      >
        <div className="overflow-x-auto" onScroll={() => open && close(false)} data-rail-scroll="">
          <svg
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="block w-full select-none"
            style={{ minWidth: size.w * 0.9, fontFamily: "inherit" }}
            role="group"
            aria-label={market ? `${marketMeta?.stable} market map` : "Polaris rail map"}
            onClick={() => open && close(false)}
            data-rail-svg=""
          >
            <defs>
              {(["lane", "idle", "faded"] as const).map((k) => (
                <marker
                  key={k}
                  id={`rail-head-${k}`}
                  viewBox="0 0 10 10"
                  refX={8}
                  refY={5}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 0 L10 5 L0 10 Z"
                    fill={k === "idle" ? "var(--rail-idle)" : "var(--rail-lane)"}
                    fillOpacity={k === "faded" ? FADED : undefined}
                  />
                </marker>
              ))}
            </defs>
            {view.zones.map((z) => (
              <g key={z.id} data-rail-zone={z.id}>
                {z.box && (
                  <rect
                    x={z.box.x}
                    y={z.box.y}
                    width={z.box.w}
                    height={z.box.h}
                    rx={12}
                    fill="var(--surface-band)"
                    stroke="var(--edge-raised)"
                  />
                )}
                <text
                  x={z.labelAt[0]}
                  y={z.labelAt[1]}
                  textAnchor={z.anchor ?? "start"}
                  fontSize={11}
                  fontWeight={700}
                  letterSpacing="0.08em"
                  fill={MUTED}
                >
                  {z.label.toUpperCase()}
                </text>
              </g>
            ))}
            {view.lanes.map(laneEl)}
            {view.tracks.map(trackEl)}
            <circle
              cx={view.loop.c[0]}
              cy={view.loop.c[1]}
              r={view.loop.r}
              fill="none"
              stroke="var(--rail-loop)"
              strokeWidth={7}
              data-rail-loop=""
            />
            {junctions.map((t, i) => {
              const state = stateOf(t.route);
              return (
                <circle
                  key={`j-${i}`}
                  cx={t.junction![0]}
                  cy={t.junction![1]}
                  r={6}
                  fill={SURFACE}
                  stroke={state === "used" ? "var(--rail-loop)" : "var(--rail-idle)"}
                  strokeWidth={3}
                  data-rail-junction={t.route}
                />
              );
            })}
            <g
              {...trigger({ kind: "holder", id: "holder" })}
              aria-label="open this address: what it holds now and the curve’s price"
              aria-haspopup="dialog"
              data-rail-holder=""
            >
              {view.loop.dot && (
                <circle cx={view.loop.dot.at[0]} cy={view.loop.dot.at[1]} r={view.loop.dot.r} fill="var(--rail-loop)" />
              )}
              <text
                x={view.loop.label.at[0]}
                y={view.loop.label.at[1]}
                textAnchor={view.loop.label.anchor ?? "middle"}
                fontSize={14}
                fontWeight={700}
                fill="var(--rail-loop)"
              >
                {view.loop.label.text.map((line, i) => (
                  <tspan key={i} x={view.loop.label.at[0]} dy={i === 0 ? 0 : 17}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
            {view.tracks.map((t) =>
              t.name ? (
                <text
                  key={`name-${t.route}`}
                  x={t.name.at[0]}
                  y={t.name.at[1]}
                  fontSize={13}
                  fontWeight={600}
                  fill={stateOf(t.route) === "used" ? colourVar(colourOf(t.route)) : MUTED}
                >
                  {t.name.text}
                </text>
              ) : null,
            )}
            {view.tracks.map((t, i) =>
              t.caption ? (
                <text key={`caption-${i}`} x={t.caption.at[0]} y={t.caption.at[1]} fontSize={12} fill={MUTED}>
                  {t.caption.text}
                </text>
              ) : null,
            )}
            {view.stations.map(stationEl)}
            {view.cards.map(cardEl)}
            {view.tracks.map(pillEl)}
            {view.tags.map((t) => (
              <a
                key={t.id}
                href={pathname}
                onClick={(e) => {
                  e.preventDefault();
                  go(null);
                }}
                aria-label={`${t.text.replace(/[◂▸]/g, "").trim()}, on the overview`}
                data-rail-tag={t.id}
              >
                <rect
                  x={t.at[0]}
                  y={t.at[1]}
                  width={t.w}
                  height={22}
                  rx={6}
                  fill="var(--rail-lane-bg)"
                  stroke="var(--rail-lane)"
                />
                <text
                  x={t.at[0] + t.w / 2}
                  y={t.at[1] + 15}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--rail-lane-text)"
                >
                  {t.text}
                </text>
              </a>
            ))}
          </svg>
        </div>
        {open && (
          <div
            ref={card}
            id={POPUP_ID}
            tabIndex={-1}
            role="dialog"
            onKeyDown={(e) => {
              // Tab cycles inside the pop-up while it is open.
              if (e.key !== "Tab" || !card.current) return;
              const els = [...card.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
                (el) => !el.hasAttribute("disabled"),
              );
              if (els.length === 0) {
                e.preventDefault();
                return;
              }
              const first = els[0];
              const last = els[els.length - 1];
              const at = document.activeElement;
              if (e.shiftKey && (at === first || at === card.current)) {
                e.preventDefault();
                last.focus();
              } else if (!e.shiftKey && at === last) {
                e.preventDefault();
                first.focus();
              }
            }}
            aria-label={popupTitle(open.popup, model, market)}
            className="absolute z-20 w-[min(320px,calc(100%-16px))] space-y-2 rounded-xl border border-edge-raised bg-raised p-3 text-sm shadow-lg outline-none"
            style={{ left: open.x, top: open.y }}
            data-rail-popup={`${open.popup.kind}:${open.popup.id}`}
            data-anatomy="O13.2"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-semibold text-foreground">{popupTitle(open.popup, model, market)}</h4>
              <button
                type="button"
                onClick={() => close(true)}
                className="-mr-1 -mt-1 rounded px-1.5 text-rb-500 hover:text-foreground"
                aria-label="close"
              >
                ✕
              </button>
            </div>
            <PopupBody popup={open.popup} model={model} market={market} pathname={pathname} />
          </div>
        )}
      </div>
      <RailKey market={market} tx={model.tx != null} />
    </div>
  );
}

/** One transaction's strip above the map: its hash on the explorer, its
 *  time, its event page and "◂ all transactions", which clears `?tx` and
 *  keeps the market. */
function TxStrip({ tx, clearHref }: { tx: RailTx; clearHref: string }) {
  return (
    <div className="space-y-1 text-sm" data-rail-tx={tx.hash} data-anatomy="O13.5">
      <Link href={clearHref} prefetch={false} className={INLINE_LINK} data-rail-tx-clear="">
        ◂ all transactions
      </Link>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-rb-500">
        <span>
          Transaction{" "}
          <LinkedValue
            explorer={{ chainId: SEPOLIA_CHAIN_ID, kind: "tx", value: tx.hash }}
            context={`Transaction ${shortAddr(tx.hash)}`}
            label={tx.hash}
            className="font-mono text-foreground"
            dataAttrs={{ "data-rail-tx-hash": tx.hash, "data-prov-exempt": "" }}
          >
            {shortAddr(tx.hash)}
          </LinkedValue>
        </span>
        {tx.time != null && <span data-rail-tx-time="">{railTxTime(tx.time)}</span>}
        {tx.eventHref && (
          <Link href={tx.eventHref} prefetch={false} className={INLINE_LINK} data-rail-tx-event="">
            event page →
          </Link>
        )}
      </p>
      {tx.zap && (
        <p className="text-xs leading-5 text-rb-500" data-rail-tx-zap="">
          {RAIL_TX_ZAP_POOLS_LINE}
        </p>
      )}
    </div>
  );
}

function popupTitle(p: Popup, model: RailModel, market: string | null): string {
  const m = market ? RAIL_MARKETS.find((x) => x.key === market) : undefined;
  if (p.kind === "holder") return "This address";
  if (p.kind === "route") {
    const r = model.routes[p.id];
    const rm = r?.market ? RAIL_MARKETS.find((x) => x.key === r.market) : undefined;
    return r ? `${r.name}${rm ? ` · ${rm.stable} market` : ""}` : p.id;
  }
  if (p.kind === "station") return model.stations[m ? `${p.id}:${m.key}` : p.id]?.name ?? p.id;
  const view = railView(market);
  return view.lanes.find((l) => l.id === p.id)?.label ?? p.id;
}

function PopupBody({
  popup,
  model,
  market,
  pathname,
}: {
  popup: Popup;
  model: RailModel;
  market: string | null;
  pathname: string;
}): ReactNode {
  if (popup.kind === "holder")
    return model.holder.length > 0 ? (
      <>
        {model.holder.map((f) => (
          <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap />
        ))}
      </>
    ) : (
      <p className="text-xs leading-5 text-rb-500">
        Rails could not read what this address holds or the curve’s price.
      </p>
    );
  if (popup.kind === "route") {
    const r = model.routes[popup.id];
    if (!r) return null;
    return (
      <>
        {r.state === "used" && (
          <p className="text-rb-500" data-rail-popup-count="">
            {r.pill}
          </p>
        )}
        {r.flows.map((f) => (
          <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap />
        ))}
        {r.notes.map((n) => (
          <p key={n} className="text-xs leading-5 text-rb-500" data-rail-popup-note="">
            {n}
          </p>
        ))}
        {r.places.length > 0 && (
          <p className="flex flex-wrap gap-x-3 text-xs">
            {r.places.map((p) => (
              <a
                key={p.href}
                href={p.href}
                className={INLINE_LINK}
                {...(p.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {p.label}
                {p.external ? " ↗" : " →"}
              </a>
            ))}
          </p>
        )}
        {r.timelineHref && (
          <a href={r.timelineHref} className={`block text-xs ${INLINE_LINK}`} data-rail-popup-timeline="">
            {r.txs.length.toLocaleString("en-US")} tx in the timeline →
          </a>
        )}
        {!model.tx && r.txs.length > 0 && (
          <ul
            className="max-h-40 space-y-0.5 overflow-y-auto text-xs"
            aria-label={`${lowerFirst(r.name)}’s transactions`}
            data-rail-popup-txs=""
          >
            {r.txs.map((tx) => {
              const t = model.times[tx];
              return (
                <li key={tx} className="flex flex-wrap items-baseline gap-x-2" data-rail-popup-tx={tx}>
                  <span className="font-mono text-foreground">{shortAddr(tx)}</span>
                  {t != null && <span className="text-rb-500">{railTxTime(t, true)}</span>}
                  <Link
                    href={railMapQueryHref(pathname, market, tx)}
                    prefetch={false}
                    className={INLINE_LINK}
                    aria-label={`show ${shortAddr(tx)} on the map`}
                    data-rail-tx-link={tx}
                  >
                    show on the map
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }
  if (popup.kind === "station") {
    const s = model.stations[market ? `${popup.id}:${market}` : popup.id];
    const view = railView(market);
    const routes = Object.entries(view.routeStations)
      .filter(([, ss]) => ss.includes(popup.id))
      .map(([id]) => model.routes[id])
      .filter((r): r is RailRoute => !!r);
    return (
      <>
        {s && <p className="text-xs leading-5 text-rb-500">{s.blurb}</p>}
        {routes.map((r) => (
          <p key={r.id} className="text-xs" data-rail-popup-route={r.id}>
            <span className="text-foreground">{r.name}</span> <span className="text-rb-500">{r.status}</span>
          </p>
        ))}
        {s?.link && (
          <a href={s.link.href} target="_blank" rel="noopener noreferrer" className={`block text-xs ${INLINE_LINK}`}>
            {s.link.label} ↗
          </a>
        )}
      </>
    );
  }
  const l = model.lanes[market ? `${popup.id}:${market}` : popup.id];
  if (!l) return null;
  return (
    <>
      <p className="text-xs leading-5 text-rb-500">{l.note}</p>
      {l.part && <p className="text-xs leading-5 text-foreground">{l.part}</p>}
      {l.amounts.map((f) => (
        <FlowLine key={f.words} words={f.words} amounts={f.amounts} cap />
      ))}
    </>
  );
}

/** One key entry's line sample. */
function Sample({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" width={26} height={12} viewBox="0 0 26 12" className="shrink-0 overflow-visible">
      {children}
    </svg>
  );
}

function RailKey({ market, tx }: { market: string | null; tx: boolean }) {
  const sw = RAIL_KEY_SWATCHES[market ? "market" : "overview"];
  const item = "flex items-center gap-2";
  return (
    <ul
      className="flex flex-wrap gap-x-5 gap-y-2 border-t border-edge-raised pt-3 text-xs text-rb-500"
      aria-label="map key"
      data-rail-key=""
      data-anatomy="O13.4"
    >
      {sw.map((s) => (
        <li key={s.name} className={item}>
          <Sample>
            <path d="M1 6 H25" stroke={colourVar(s.colour)} strokeWidth={6} strokeLinecap="round" />
          </Sample>
          {s.name}
        </li>
      ))}
      <li className={item}>
        <Sample>
          <path d="M1 6 H25" stroke="var(--rail-lane)" strokeWidth={2.5} />
        </Sample>
        {tx ? "Protocol flow, touched in this transaction" : "Protocol flow, touched"}
      </li>
      {tx && (
        <li className={item} data-rail-key-faded="">
          <Sample>
            <path
              d="M1 6 H25"
              stroke="var(--rail-outside)"
              strokeOpacity={FADED}
              strokeWidth={5}
              strokeLinecap="round"
            />
          </Sample>
          Not in this transaction
        </li>
      )}
      {!tx && (
        <li className={item}>
          <Sample>
            <path
              d="M2 6 H24"
              stroke="var(--rail-idle)"
              strokeWidth={4}
              strokeDasharray="0.1 6"
              strokeLinecap="round"
            />
          </Sample>
          Not touched
        </li>
      )}
      <li className={item} data-rail-key-not-counted="">
        <Sample>
          <path d="M1 6 H25" stroke="var(--rail-outside)" strokeOpacity={0.45} strokeWidth={6} strokeDasharray="10 7" />
        </Sample>
        Not counted: Rails can’t see this route
      </li>
      <li className={item} data-rail-key-flow-not-counted="">
        <Sample>
          <path d="M1 6 H25" stroke="var(--rail-lane)" strokeOpacity={0.45} strokeWidth={2} strokeDasharray="6 5" />
        </Sample>
        {tx
          ? "Flow not counted: Rails can’t see whether this transaction touched it"
          : "Flow not counted: Rails can’t see whether this address touched it"}
      </li>
      <li className={item}>
        <Sample>
          <path d="M1 6 H17" stroke="var(--rail-lane)" strokeWidth={2.5} />
          <path d="M16 2 L24 6 L16 10 Z" fill="var(--rail-lane)" />
        </Sample>
        One way
      </li>
      <li className={item}>
        <Sample>
          <path d="M5 6 H21" stroke="var(--rail-lane)" strokeWidth={2.5} />
          <circle cx={3.5} cy={6} r={3} fill="none" stroke={FG} strokeWidth={1.5} />
          <circle cx={22.5} cy={6} r={3} fill="none" stroke={FG} strokeWidth={1.5} />
        </Sample>
        Both ways, an exchange
      </li>
      <li className={item}>
        <Sample>
          <circle cx={13} cy={6} r={5} fill="none" stroke={FG} strokeWidth={2.5} />
        </Sample>
        Station
      </li>
      {market && (
        <li className={item}>
          <Sample>
            <rect x={1} y={1} width={24} height={10} rx={5} fill="none" stroke={FG} strokeWidth={2} />
          </Sample>
          Shared pool (all positions)
        </li>
      )}
      <li className={item}>
        <Sample>
          <circle cx={13} cy={6} r={4} fill="none" stroke="var(--rail-loop)" strokeWidth={2.5} />
        </Sample>
        Junction
      </li>
      {!market && (
        <li className={item}>
          <Sample>
            <rect x={1} y={0} width={24} height={12} rx={3} fill="none" stroke={colourVar("markets")} strokeWidth={2} />
          </Sample>
          Market: opens its map
        </li>
      )}
    </ul>
  );
}
