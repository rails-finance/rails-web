"use client";

// The timeline's spine line, drawn once per list (ui-jobs 304): a 1px line on
// the rows container from the top of the drawn spine to its last node. The top
// is the head slot's pulsing dot where one is drawn, else the first node; the bottom
// is the last node's centre. Every node (`data-spine-node`) and the dot
// (`data-spine-tip`) take part wherever they are drawn, and the nodes' halo
// keeps the line clear of the glyphs. Below a node marked `data-spine-dotted`
// (an event, or a group of them, the owner did not action) the stretch down to
// the next node is dotted in the row's tone (mobile decision 18).
// The last node of the list (`data-spine-end`, a row's `isLast`) ends the
// line; a list drawn in part runs it on past its last drawn node.
// A timeline in a protocol's brand hue draws the line as its band
// (`--spine-band`, `--spine-band-w`, app/globals.css; ui-jobs 1061): solid in
// the hue, a dotted stretch as dashes the band's width, in the row's tone or
// the hue.
// The list's pill column takes its widest pill (`--spine-pill-w`, ui-jobs
// 1061), so every row's right flank starts at one x.

import { useLayoutEffect, useRef, useState } from "react";
import { SPINE_COLORS, SPINE_INK, type SpineInk } from "@/components/shared/spine-column";

/** How far the line runs out of the foot of a list drawn in part: the reach
 *  of the line into a next row's node (the list's 8px gap, the row's padding
 *  and its column's 16px top padding). */
const TAIL = 28;

/** The bare gap between the tip's pulsing dot and the line below it. */
const TIP_GAP = 6;

interface Stretch {
  top: number;
  height: number;
  /** Dotted in this tone, else solid neutral ink. */
  dotted: SpineInk | null;
  /** Where the dashes start, so the first one meets the node's foot. */
  phase: number;
}

const same = (a: Stretch[], b: Stretch[]) =>
  a.length === b.length &&
  a.every(
    (s, i) => s.top === b[i].top && s.height === b[i].height && s.dotted === b[i].dotted && s.phase === b[i].phase,
  );

export function SpineLine() {
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState<number | null>(null);
  const [stretches, setStretches] = useState<Stretch[] | null>(null);
  useLayoutEffect(() => {
    const list = ref.current?.parentElement;
    if (!list) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const base = list.getBoundingClientRect();
      // The list's scale on screen: a transformed ancestor (the home page's
      // live example draws the timeline at 0.65) scales every rect read here,
      // and the line is drawn in the list's own pixels.
      const k = list.offsetWidth > 0 ? base.width / list.offsetWidth : 1;
      let pillW = 0;
      for (const el of list.querySelectorAll<HTMLElement>("[data-spine-pill]"))
        if (el.getClientRects().length > 0) pillW = Math.max(pillW, el.offsetWidth);
      const pillVar = pillW > 0 ? `${pillW}px` : "";
      if (list.style.getPropertyValue("--spine-pill-w") !== pillVar) list.style.setProperty("--spine-pill-w", pillVar);
      let tipBottom: number | null = null;
      let nodeX: number | null = null;
      const nodes: {
        cy: number;
        foot: number;
        marker: boolean;
        end: boolean;
        undrawn: SpineInk | null;
        origin?: number;
      }[] = [];
      for (const el of list.querySelectorAll<HTMLElement>("[data-spine-node], [data-spine-tip]")) {
        // A node under a hidden width's markup has no box.
        if (el.getClientRects().length === 0) continue;
        const r = el.getBoundingClientRect();
        if (el.hasAttribute("data-spine-tip")) {
          // A row's dot draws its own lead-in above its node; the head
          // slot's dot leads the line down to the markers.
          if (el.closest("[data-spine-node]")) continue;
          tipBottom = Math.min(tipBottom ?? Infinity, (r.bottom - base.top) / k + TIP_GAP);
          continue;
        }
        // The x is the glyph's centre: a glyph node's grid runs on past it
        // into its right flank (app/globals.css, `.spine-grid` from 640px);
        // a pill's node is its 1px anchor.
        if (nodeX == null) {
          const g = el.querySelector<HTMLElement>(".spine-grid > :nth-child(3)")?.getBoundingClientRect() ?? r;
          nodeX = (g.left + g.width / 2 - base.left) / k;
        }
        nodes.push({
          cy: (r.top + r.height / 2 - base.top) / k,
          foot: (r.bottom - base.top) / k,
          marker: el.getAttribute("data-spine-node") === "marker",
          end: el.hasAttribute("data-spine-end"),
          undrawn: (el.getAttribute("data-spine-dotted") as SpineInk | null) ?? null,
        });
      }
      nodes.sort((a, b) => a.cy - b.cy);
      // A market-note marker in a dotted stretch keeps it dotted, its dashes
      // in step with the group's.
      let origin = 0;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.marker && i > 0) {
          n.undrawn = nodes[i - 1].undrawn;
        } else if (n.undrawn) origin = n.foot;
        n.origin = origin;
      }
      const next: Stretch[] = [];
      const push = (top: number, bottom: number, dotted: SpineInk | null, phase = 0) => {
        if (!(bottom > top)) return;
        const last = next[next.length - 1];
        if (!dotted && last && !last.dotted && Math.abs(last.top + last.height - top) < 0.5) {
          last.height = bottom - last.top;
          return;
        }
        next.push({ top, height: bottom - top, dotted, phase });
      };
      if (nodes.length > 0 && tipBottom != null && tipBottom < nodes[0].cy) push(tipBottom, nodes[0].cy, null);
      for (let i = 0; i + 1 < nodes.length; i++) {
        const a = nodes[i];
        const phase = a.undrawn ? ((((a.origin ?? a.foot) - a.cy) % 6) + 6) % 6 : 0;
        push(a.cy, nodes[i + 1].cy, a.undrawn, phase);
      }
      // A list drawn in part (more rows to load) runs on past its last
      // drawn node, out of the list's foot.
      const tail = nodes[nodes.length - 1];
      if (tail && !tail.end) {
        const phase = tail.undrawn ? ((((tail.origin ?? tail.foot) - tail.cy) % 6) + 6) % 6 : 0;
        push(tail.cy, base.height / k + TAIL, tail.undrawn, phase);
      }
      setX((cur) => (cur === nodeX ? cur : nodeX));
      setStretches((cur) => (cur && same(cur, next) ? cur : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const resize = new ResizeObserver(schedule);
    resize.observe(list);
    const mutation = new MutationObserver(schedule);
    mutation.observe(list, { childList: true, subtree: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  // The neutral ink, solid or dotted, is the line's own (`--spine-ink`), or
  // the protocol's band.
  const ink = `var(--spine-band, ${SPINE_INK})`;
  const dottedInk = (d: SpineInk) => (d === "default" ? ink : SPINE_COLORS[d]);
  return (
    <div ref={ref} aria-hidden data-spine-list-line="" className="contents">
      {stretches == null ? (
        // Until it is measured (the server's paint), the line runs from the
        // first row's node to near the list's foot, on the spine's x.
        <div
          className="pointer-events-none absolute left-[calc(50%_+_14px_-_var(--spine-pill-w,28px)/2)] -translate-x-1/2 sm:left-[calc(var(--card-pad)+var(--spine-node-x))]"
          style={{ top: 36, bottom: 24, width: "var(--spine-band-w, 1px)", backgroundColor: ink }}
        />
      ) : (
        x != null &&
        stretches.map((s, i) => (
          <div
            key={i}
            data-spine-stretch={s.dotted ? "dotted" : "solid"}
            className="pointer-events-none absolute -translate-x-1/2"
            style={{
              left: x,
              top: s.top,
              height: s.height,
              width: "var(--spine-band-w, 1px)",
              ...(s.dotted
                ? {
                    backgroundImage: `linear-gradient(to bottom, ${dottedInk(s.dotted)} 50%, transparent 50%)`,
                    backgroundSize: "100% 6px",
                    backgroundPositionY: s.phase,
                  }
                : { backgroundColor: ink }),
            }}
          />
        ))
      )}
    </div>
  );
}
