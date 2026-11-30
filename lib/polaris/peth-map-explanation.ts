// The Polaris map's explanation drawer (ui-jobs 873.5): what this address did
// across Polaris, built from the map's fill alone, in the shared drawer's
// groups (lib/shared/protocol-map/types.ts, MapExplanation). The words keep
// zone Z1's limits (rails-ops standards/prose-limits-and-zones.md §2.1), and
// scripts/test/polaris-peth-map-explanation.test.mjs checks them on both
// fixtures. Pure, and imports nothing through `@/`.
//
// Two tabs. EXPLANATION: the story and Now, eight bullets at most (Z1's pane).
// THE STORY ("Its steps", then an untitled group): one step per filled edge (the
// amounts the map's boxes give each way), in the order of each edge's first
// row, ties in the map's order. Two pairs
// read as one step: ETH into the zap router with what the router gave back
// (the zap buy), and the bonding curve's fee after it, which carries no
// time. Each dated bullet states one time or span and one amount. Past
// the bullets Now leaves, the middle steps give way to a line linking the
// timeline filtered to their edges. NOW: what each mechanism holds now, two
// figures to a bullet; the address's balances are on the map's box (Miles,
// 28 Nov 2026), and with none in a mechanism there is no Now. With the
// edges unknown and nothing in a mechanism, the map's note says why and the
// Explanation tab is not drawn. PARTS: each part this address used, in the
// box's term, and the dashed boxes, eight bullets at most: past that the
// CDPs, Earn Pools and Floor Loans share a bullet, and then the dashed boxes'
// line goes.
//
// Every figure is a fill amount with the receipt the map shows it with. A zap
// from ETH to vpETH or svpETH is in no ETH figure (ui-jobs 865). Its ETH is on
// the zap router's box, "from this address" (Miles, 29 Nov 2026), so the zap
// buy names the token beside pETH and fpETH. The svpETH vault's edges carry
// its shares (svpETH) separately from what was staked or unstaked. Zaps between ETH and USDp,
// GOLDp or POLAR get no step: no edge of the map carries them, and on the
// older shape their box is gone (ui-jobs 881). Their ETH is in no box: the
// map counts an uncounted ETH leg only where its zap token is vpETH or svpETH
// (lib/polaris/peth-map-fill.ts, THE SHAPE GATE). A time links to its event
// on the timeline (`?at=`), or to the event's page where its row was read
// after the page's first read and the timeline may not hold it.

import { formatDate } from "../date";
import type {
  MapAmount,
  MapBullet,
  MapEdgeEnd,
  MapEdgeFill,
  MapExplanation,
  MapExplanationGroup,
  MapFill,
  MapLine,
  MapReceipt,
  MapTextPart,
  MapWhenEnd,
} from "../shared/protocol-map/types";
import { MAP_HOLDER, mapUnusedWords, usedNodes } from "../shared/protocol-map/types";
import { PM, POLARIS_LOAN_NAME, POLARIS_MAP_LAYOUT, POLARIS_POOL_NAME, pmEdge } from "./peth-map-layout";

/** What the drawer links to, from the page. */
export interface PethMapExplainContext {
  /** One event: on the address's timeline, or on its page where its row
   *  was read after the first read (`later`). */
  eventHref: (eventId: string, later: boolean) => string;
  /** The address's timeline filtered to these edges. */
  edgesHref: (edgeIds: string[]) => string;
  /** The markets' stablecoin symbols, in the deployment's order. */
  marketOrder: string[];
}

/** One pool by the constant's name ("Earn Pool"), several as it stands. */
const POOL_ONE = POLARIS_POOL_NAME.replace(/s$/, "");

/** A story bullet's time, before its text is set: the ends, and whether a
 *  bullet holds it. */
type Span = { first: MapEdgeEnd; last: MapEdgeEnd };

interface Step {
  /** The edges the step reads from. */
  edges: string[];
  span: Span | null;
  /** Below the address on the map. */
  mechanism: boolean;
  /** The layout index of the step's first edge: the tie-break. */
  order: number;
  /** The dated bullet's words after its time: ", it paid …". */
  tail: MapTextPart[];
  /** Bullets drawn from the same rows, with no time ("The bonding curve charged …"). */
  more: MapBullet[];
}

const EDGE_INDEX = new Map(POLARIS_MAP_LAYOUT.edges.map((e, i) => [e.id, i]));
const MECHANISMS = POLARIS_MAP_LAYOUT.nodes.filter((n) => n.band === "mechanism").map((n) => n.id);
const BAND = new Map(POLARIS_MAP_LAYOUT.nodes.map((n) => [n.id, n.band]));

const fig = (a: MapAmount, receipt: MapReceipt | undefined): MapTextPart => ({
  figure: a,
  ...((a.receipt ?? receipt) ? { receipt: a.receipt ?? receipt } : {}),
});

/** An edge's amount for its bullet: pETH where it moved, else the first. */
function lead(e: MapEdgeFill): { a: MapAmount | null; others: string[] } {
  const a = e.amounts.find((x) => x.asset === "pETH") ?? e.amounts[0] ?? null;
  return { a, others: e.amounts.filter((x) => x !== a).map((x) => x.asset) };
}

/** One figure and the other assets named: "9.57 pETH with fpETH and vpETH". */
function figureWith(amounts: MapAmount[], receipt: MapReceipt | undefined): MapTextPart[] {
  const a = amounts.find((x) => x.asset === "pETH") ?? amounts[0];
  const others = amounts.filter((x) => x !== a).map((x) => x.asset);
  return others.length > 0 ? [fig(a, receipt), " with ", { list: others }] : [fig(a, receipt)];
}

/** An edge's amount for its bullet, or "tokens" where the edge states no
 *  amount (a partial read). */
function amountParts(e: MapEdgeFill, none = "tokens"): MapTextPart[] {
  return e.amounts.length > 0 ? figureWith(e.amounts, e.receipt) : [none];
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (at: number) => formatDate(at);
const timeOf = (at: number) => {
  const d = new Date(at * 1000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};

/** The names the notes of a box give its places ("USDp CDP #36"). */
const noteNames = (lines: MapLine[], re: RegExp): string[] =>
  lines.filter((l) => l.label === "note" && l.text != null && re.test(l.text)).map((l) => l.text!);

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function pethMapExplanation(fill: MapFill, ctx: PethMapExplainContext): MapExplanation {
  const E = fill.edges;
  const lines = (id: string): MapLine[] => fill.nodes[id]?.lines ?? [];
  const unknown = fill.edgesUnknown === true;
  // Under server totals every edge is the whole history's, read in part or not.
  const partial = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";

  // Each place's words, from the box's notes.
  const marketRank = (s: string) => {
    const i = ctx.marketOrder.findIndex((m) => s.startsWith(`${m} `));
    return i < 0 ? ctx.marketOrder.length : i;
  };
  const cdpNames = noteNames(lines(PM.cdp), /CDP #/).sort((a, b) => marketRank(a) - marketRank(b));
  // "Floor Loan #28": the docs' term, capitalised mid-sentence too.
  const loanNames = noteNames(lines(PM.loan), /#/);
  const spMarkets = [...new Set(noteNames(lines(PM.sp), /deposit #/).map((t) => t.split(" ")[0]))].sort(
    (a, b) => ctx.marketOrder.indexOf(a) - ctx.marketOrder.indexOf(b),
  );
  const twoOr = (names: string[], all: string): MapTextPart =>
    names.length > 0 && names.length <= 2 ? { list: names } : all;
  const placeName: Record<string, MapTextPart> = {
    [PM.cdp]: twoOr(cdpNames, "its CDPs"),
    [PM.sp]: spMarkets.length === 1 ? `the ${spMarkets[0]} ${POOL_ONE}` : `the ${POLARIS_POOL_NAME}`,
    [PM.loan]: twoOr(loanNames, `its ${POLARIS_LOAN_NAME}`),
    [PM.splitter]: "the Splitter",
    [PM.pools]: "the liquidity pools",
    [PM.svpeth]: "the svpETH vault",
    [PM.morpho]: "Morpho Blue",
  };

  const story: MapExplanationGroup[] = [];
  const nowGroups: MapExplanationGroup[] = [];
  const parts: MapExplanationGroup[] = [];

  // ── Now ──
  {
    const now = (id: string): MapLine | undefined => lines(id).find((l) => l.label === "now" && l.amounts.length > 0);
    const clauses: MapTextPart[][] = [];
    // One figure a clause; a line of several assets names the others.
    const nowFig = (l: MapLine): MapTextPart[] => figureWith(l.amounts, l.receipt);
    const cdp = now(PM.cdp);
    if (cdp)
      clauses.push(
        cdpNames.length === 1
          ? ["its CDP held ", ...nowFig(cdp), " at its last touch"]
          : ["its CDPs held ", ...nowFig(cdp), " at their last touch"],
      );
    const sp = now(PM.sp);
    if (sp) {
      const n = noteNames(lines(PM.sp), /deposit #/).length;
      // sp_peth: the pETH gains the deposits left unclaimed at their last touch.
      clauses.push(
        n === 1
          ? [`its ${POOL_ONE} deposit held `, ...nowFig(sp), " unclaimed at its last touch"]
          : [`its ${POOL_ONE} deposits held `, ...nowFig(sp), " unclaimed at their last touch"],
      );
    }
    const loan = now(PM.loan);
    if (loan)
      clauses.push(
        loanNames.length === 1
          ? [`${loanNames[0]} holds `, ...nowFig(loan)]
          : [`its ${POLARIS_LOAN_NAME} hold `, ...nowFig(loan)],
      );
    const pools = now(PM.pools);
    if (pools) clauses.push(["its share of the liquidity pools' pETH is ", ...nowFig(pools)]);
    const conv = lines(PM.svpeth).find((l) => l.label === "note" && l.text === "Converts to" && l.amounts.length > 0);
    if (conv) clauses.push(["its svpETH converts to ", ...nowFig(conv)]);

    const bullets: MapBullet[] = [];
    for (let i = 0; i < clauses.length; i += 2) {
      const [a, b] = [clauses[i], clauses[i + 1]];
      const first = [upperFirst(String(a[0])), ...a.slice(1)];
      bullets.push({ parts: b ? [...first, ", and ", ...b, "."] : [...first, "."] });
    }
    for (let i = 0; i < bullets.length; i += 4)
      nowGroups.push({
        id: i === 0 ? "now" : `now-${i / 4}`,
        ...(i === 0 ? { heading: "Now" } : {}),
        bullets: bullets.slice(i, i + 4),
      });
  }

  // The Explanation tab keeps Z1's eight bullets: the story has what Now leaves.
  const nowCount = nowGroups.reduce((n, g) => n + g.bullets.length, 0);
  const budget = Math.max(0, PANE_BULLETS - nowCount);

  // ── The story ──
  if (!unknown) {
    const steps: Step[] = [];
    const used = new Set<string>();
    const spanOf = (ids: string[]): Span | null => {
      let first: MapEdgeEnd | undefined;
      let last: MapEdgeEnd | undefined;
      for (const id of ids) {
        const e = E[id];
        if (e?.first && (!first || e.first.at < first.at)) first = e.first;
        if (e?.last && (!last || e.last.at > last.at)) last = e.last;
      }
      return first && last ? { first, last } : null;
    };
    const step = (edges: string[], tail: MapTextPart[], more: MapBullet[] = [], span = spanOf(edges.slice(0, 1))) => {
      edges.forEach((id) => used.add(id));
      const main = POLARIS_MAP_LAYOUT.edges.find((e) => e.id === edges[0])!;
      steps.push({
        edges,
        span,
        mechanism: BAND.get(main.from) === "mechanism" || BAND.get(main.to) === "mechanism",
        order: EDGE_INDEX.get(edges[0]) ?? 0,
        tail,
        more,
      });
    };
    const ethZap = pmEdge(PM.eth, PM.zap);
    const zapEth = pmEdge(PM.zap, PM.eth);
    const zapHolder = pmEdge(PM.zap, MAP_HOLDER);
    const holderZap = pmEdge(MAP_HOLDER, PM.zap);
    const curveFee = pmEdge(PM.curve, PM.fee);
    const zapCurve = pmEdge(PM.zap, PM.curve);
    const ethTokens = new Set(["pETH", "fpETH"]);

    // The bonding curve's fee, once, after the first step its rows share.
    const fee = E[curveFee];
    const feeBullet = (): MapBullet[] => {
      const a = fee ? lead(fee).a : null;
      if (!fee || !a || used.has(curveFee)) return [];
      used.add(curveFee);
      return [{ parts: ["The bonding curve charged ", fig(a, fee.receipt), " in fees."] }];
    };

    // The rows, or under server totals the groups, each with its edges' assets.
    const unvalued = ["vpETH", "svpETH"];
    const zapRows: { edgeIds: string[]; assets?: Record<string, string[]> }[] =
      fill.totals === "ledger" ? (fill.groups ?? []) : fill.rows;
    const backOf = (r: (typeof zapRows)[number]) => r.assets?.[zapHolder] ?? [];

    // The zap buy: ETH in, and what the router gave back for it: the pETH and
    // fpETH on its edge back, and the vpETH or svpETH of rows that paid ETH
    // (Miles, 29 Nov 2026: the map draws those zaps' ETH).
    if (E[ethZap]) {
      const e = E[ethZap];
      const paidEth = zapRows.filter((r) => r.edgeIds.includes(ethZap));
      // A partial read's edge back states no amount: its rows say which.
      const back = E[zapHolder]?.amounts ?? [];
      const valued =
        back.length > 0
          ? back.map((a) => a.asset).filter((s) => ethTokens.has(s))
          : [...ethTokens].filter((t) => paidEth.some((r) => backOf(r).includes(t)));
      const bought = [...valued, ...unvalued.filter((t) => paidEth.some((r) => backOf(r).includes(t)))];
      const [first, ...rest] = e.amounts;
      const feeMore = feeBullet();
      step(
        [ethZap, zapHolder, zapCurve, ...(feeMore.length > 0 ? [curveFee] : [])].filter((id) => E[id]),
        [
          ", it paid ",
          ...(first ? [fig(first, e.receipt)] : ["ETH"]),
          " through the zap router",
          ...(bought.length > 0 ? [" for ", { list: bought }] : []),
          ".",
        ],
        [...rest.map((a) => ({ parts: ["It also paid ", fig(a, e.receipt), " through the zap router."] })), ...feeMore],
      );
    }
    if (E[zapEth]) step([zapEth], [", it received ", ...amountParts(E[zapEth], "ETH"), " from the zap router."]);
    // A sale into the zap router names what came back ("… for svpETH.") where
    // every row on the edge into the router got only vpETH or svpETH back and
    // used no zap → ETH edge; only then does the back edge join this step.
    // A sale for ETH, or one whose back edge also carries pETH or fpETH,
    // names nothing after "through the zap router".
    const sales = zapRows.filter((r) => r.edgeIds.includes(holderZap));
    const forUnvalued =
      sales.length > 0 &&
      sales.every(
        (r) => !r.edgeIds.includes(zapEth) && backOf(r).length > 0 && backOf(r).every((x) => unvalued.includes(x)),
      );
    const soldFor = forUnvalued ? unvalued.filter((t) => sales.some((r) => backOf(r).includes(t))) : [];
    if (E[holderZap])
      step(
        [holderZap, ...(soldFor.length > 0 && E[zapHolder] ? [zapHolder] : [])],
        [
          ", it sold ",
          ...amountParts(E[holderZap]),
          " through the zap router",
          ...(soldFor.length > 0 ? [" for ", { list: soldFor }] : []),
          ".",
        ],
      );

    // Zaps to vpETH or svpETH with no ETH or token going in on the map (a row
    // whose ETH the answer does not state): named, with no figure. Read from
    // each row's assets, or under server totals each group's. A zap paid in
    // ETH is the zap buy above.
    const zapsToVp = (r: { edgeIds: string[]; assets?: Record<string, string[]> }) =>
      unvalued.some((t) => r.assets?.[zapHolder]?.includes(t) === true) &&
      !r.edgeIds.some((id) => id === ethZap || id === holderZap);
    const vpRows: { edgeIds: string[]; assets?: Record<string, string[]> }[] =
      fill.totals === "ledger" ? (fill.groups ?? []).filter(zapsToVp) : fill.rows.filter(zapsToVp);
    const vpEnds: MapEdgeEnd[] =
      fill.totals === "ledger"
        ? (fill.groups ?? []).filter(zapsToVp).flatMap((g) => [g.first, g.last].filter((x) => x != null))
        : fill.rows
            .filter(zapsToVp)
            .flatMap((r) =>
              r.at == null ? [] : [{ at: r.at, id: r.id, ...(r.later ? { later: true as const } : {}) }],
            );
    const vpTokens = unvalued.filter((t) => vpRows.some((r) => r.assets?.[zapHolder]?.includes(t) === true));
    if (vpTokens.length > 0) {
      let first: MapEdgeEnd | undefined;
      let last: MapEdgeEnd | undefined;
      for (const end of vpEnds) {
        if (!first || end.at <= first.at) first = end;
        if (!last || end.at > last.at) last = end;
      }
      step(
        [zapHolder],
        [", it bought ", { list: vpTokens }, " through the zap router."],
        [],
        first && last ? { first, last } : null,
      );
    }

    // The bonding curve without the zap router.
    const holderCurve = pmEdge(MAP_HOLDER, PM.curve);
    const curveHolder = pmEdge(PM.curve, MAP_HOLDER);
    if (E[holderCurve])
      step([holderCurve], [", it paid ", ...amountParts(E[holderCurve]), " into the bonding curve."], feeBullet());
    if (E[curveHolder])
      step([curveHolder], [", it received ", ...amountParts(E[curveHolder]), " from the bonding curve."], feeBullet());
    if (fee && !used.has(curveFee) && lead(fee).a)
      step([curveFee], [", the bonding curve charged ", fig(lead(fee).a!, fee.receipt), " in fees."]);

    const outsideIn = pmEdge(PM.outside, MAP_HOLDER);
    const outsideOut = pmEdge(MAP_HOLDER, PM.outside);
    if (E[outsideIn]) step([outsideIn], [", it received ", ...amountParts(E[outsideIn]), " from other addresses."]);
    if (E[outsideOut]) step([outsideOut], [", it sent ", ...amountParts(E[outsideOut]), " to other addresses."]);

    // The svpETH vault's edges carry its shares beside what was staked or
    // unstaked: shares redeemed on the edge in (burned at the vault), minted
    // on the edge back. An edge's svpETH is stated separately from its other
    // tokens; where the edge states no amount (a partial read), its rows'
    // assets say which. `share` words the shares alone, `also` after the other
    // tokens.
    const svpParts = (
      id: string,
      rest: (x: MapTextPart[]) => MapTextPart[],
      share: (x: MapTextPart[]) => MapTextPart[],
      also: (x: MapTextPart[]) => MapTextPart[],
    ): MapTextPart[] => {
      const e = E[id];
      const isShare = (asset: string) => asset === "svpETH";
      const shares = e.amounts.filter((a) => isShare(a.asset));
      const others = e.amounts.filter((a) => !isShare(a.asset));
      const named = new Set(fill.rows.flatMap((r) => r.assets?.[id] ?? []));
      const hasShares = e.amounts.length > 0 ? shares.length > 0 : named.has("svpETH");
      const hasOthers = e.amounts.length > 0 ? others.length > 0 : !hasShares || [...named].some((x) => !isShare(x));
      const r = rest(others.length > 0 ? figureWith(others, e.receipt) : ["tokens"]);
      const sh = shares.length > 0 ? figureWith(shares, e.receipt) : ["svpETH"];
      if (hasOthers && hasShares) return [", it ", ...r, " and ", ...also(sh), "."];
      return [", it ", ...(hasShares ? share(sh) : r), "."];
    };
    const svpInto = pmEdge(MAP_HOLDER, PM.svpeth);
    const svpBack = pmEdge(PM.svpeth, MAP_HOLDER);

    // Into and out of each mechanism.
    for (const m of MECHANISMS) {
      const into = pmEdge(MAP_HOLDER, m);
      const back = pmEdge(m, MAP_HOLDER);
      const name = placeName[m];
      if (m === PM.svpeth) {
        const vault = placeName[PM.svpeth];
        if (E[svpInto])
          step(
            [svpInto],
            svpParts(
              svpInto,
              (x) => ["staked ", ...x, " in ", vault],
              (x) => ["redeemed ", ...x, " at ", vault],
              (x) => ["redeemed ", ...x, " there"],
            ),
          );
        if (E[svpBack])
          step(
            [svpBack],
            svpParts(
              svpBack,
              (x) => ["took ", ...x, " out of ", vault],
              (x) => ["received ", ...x, " from ", vault],
              (x) => ["received ", ...x, " from it"],
            ),
          );
        continue;
      }
      if (E[into]) {
        const amt = amountParts(E[into]);
        const tail: MapTextPart[] =
          m === PM.sp
            ? [", it deposited ", ...amt, " into ", name, "."]
            : m === PM.loan
              ? [", it put ", ...amt, " into ", name, " as collateral."]
              : m === PM.morpho
                ? [", it moved ", ...amt, " into ", name, "."]
                : [", it put ", ...amt, " into ", name, "."];
        step([into], tail);
      }
      if (E[back]) step([back], [", it took ", ...amountParts(E[back]), " out of ", name, "."]);
    }

    steps.sort((a, b) => (a.span?.first.at ?? Infinity) - (b.span?.first.at ?? Infinity) || a.order - b.order);

    // The groups: the steps before the first mechanism, then the rest, four
    // bullets each. Past the budget, the earliest steps and the latest, and
    // a line to the ones between.
    const size = (xs: Step[]) => xs.reduce((n, s) => n + 1 + s.more.length, 0);
    const take = (xs: Step[], max: number, fromEnd = false): Step[] => {
      const out: Step[] = [];
      const seq = fromEnd ? [...xs].reverse() : xs;
      for (const s of seq) {
        if (size([...out, s]) > max) break;
        out.push(s);
      }
      return fromEnd ? out.reverse() : out;
    };
    // Each group holds four bullets at most (`take`).
    let did: Step[] = [];
    let then: Step[] = [];
    let skipped: Step[] = [];
    if (size(steps) <= budget) {
      const firstMech = steps.findIndex((s) => s.mechanism);
      did = take(steps.slice(0, firstMech < 0 ? steps.length : firstMech), 4);
      then = steps.slice(did.length);
      if (size(then) > 4) {
        did = take(steps, 4);
        then = steps.slice(did.length);
      }
    }
    if (size(steps) > budget || size(then) > 4) {
      did = take(steps, Math.min(4, Math.ceil(budget / 2)));
      then = take(steps.slice(did.length), Math.min(4, budget - size(did)), true);
      skipped = steps.slice(did.length, steps.length - then.length);
    }

    // Each time's words: the first in the drawer with its date, a later one
    // on the same day by its time alone.
    let day: string | null = null;
    const stamp = (end: MapEdgeEnd, sameDayAs?: string): MapWhenEnd => {
      const d = dayOf(end.at);
      const ref = sameDayAs ?? day;
      day = d;
      return {
        text: d === ref ? timeOf(end.at) : `${d}, ${timeOf(end.at)}`,
        id: end.id,
        href: ctx.eventHref(end.id, end.later === true),
        ...(end.later ? { later: true as const } : {}),
      };
    };
    // The steps the drawer writes.
    const stated = [...did, ...then];
    // "Most recently" only on a step whose last row is the latest of all
    // steps, skipped ones included: the steps run in the order of their first
    // rows, so the last of them may have ended before another.
    const latest = Math.max(...steps.map((s) => s.span?.last.at ?? -Infinity));
    const lastStep = stated[stated.length - 1];
    const mostRecent = lastStep?.span != null && lastStep.span.last.at === latest ? lastStep : null;
    const bulletsOf = (xs: Step[], startsThen: boolean): MapBullet[] =>
      xs.flatMap((s, i) => {
        const opener =
          stated.length < 2
            ? ""
            : s === mostRecent
              ? "Most recently, "
              : s === stated[0]
                ? "First, "
                : startsThen && i === 0
                  ? "Then, "
                  : "";
        let when: MapTextPart[] = [];
        if (s.span) {
          const one =
            s.span.first.id === s.span.last.id ||
            (dayOf(s.span.first.at) === dayOf(s.span.last.at) && timeOf(s.span.first.at) === timeOf(s.span.last.at));
          const from = stamp(s.span.first);
          const to = one ? undefined : stamp(s.span.last, dayOf(s.span.first.at));
          when = [{ when: { from, ...(to ? { to } : {}), ...(opener ? {} : { cap: true }) } }];
        }
        const head: MapTextPart[] = when.length > 0 ? [opener, ...when] : [opener ? opener.replace(/, $/, "") : ""];
        const tail = [...s.tail];
        // With no time and no opener, the tail's leading ", it …" starts the sentence.
        if (when.length === 0 && !opener) tail[0] = upperFirst(String(tail[0]).replace(/^, /, ""));
        return [{ parts: [...head, ...tail].filter((p) => p !== "") }, ...s.more];
      });

    if (steps.length > 0) {
      story.push({
        id: "did",
        heading: "Its steps",
        ...(partial
          ? {
              lead: [
                `These steps cover the newest ${fill.counted.rows.toLocaleString("en-US")} ${fill.counted.rows === 1 ? "transaction" : "transactions"}.`,
              ],
            }
          : {}),
        bullets: bulletsOf(did, false),
      });
      if (skipped.length > 0) {
        // The skipped steps' edges: an edge a step the drawer writes also
        // reads (the zap router's edge back, say) would bring that step's
        // rows too.
        const statedEdges = new Set(stated.flatMap((s) => s.edges));
        const ids = [
          ...new Set(
            skipped.flatMap((s) => {
              const own = s.edges.filter((id) => E[id] && !statedEdges.has(id));
              return own.length > 0 ? own : s.edges.slice(0, 1);
            }),
          ),
        ];
        story.push({
          id: "more",
          lead: [
            "… and ",
            {
              link: `${skipped.length.toLocaleString("en-US")} more ${skipped.length === 1 ? "step" : "steps"}`,
              href: ctx.edgesHref(ids),
              edges: ids,
            },
            " in the timeline.",
          ],
          bullets: [],
        });
      }
      if (then.length > 0) story.push({ id: "then", bullets: bulletsOf(then, true) });
    }
  }

  // ── What each part does ──
  {
    const used = usedNodes(POLARIS_MAP_LAYOUT, fill);
    const holds = (id: string) => lines(id).some((l) => l.amounts.length > 0);
    const touched = PART_ORDER.filter((id) => (unknown ? holds(id) : used.has(id)));
    const idle = unknown ? [] : MECHANISMS.filter((id) => !used.has(id)).map((id) => UNUSED_NAME[id]);
    // Eight bullets at most: past that the borrowing and deposit parts share
    // one bullet, and past that again the dashed boxes' line goes.
    const shared = touched.filter((id) => SHARED_CLAUSE[id] != null);
    const merge = touched.length + (idle.length > 0 ? 1 : 0) > PANE_BULLETS && shared.length > 1;
    const bullets: MapBullet[] = [];
    for (const id of touched) {
      if (merge && SHARED_CLAUSE[id] != null) {
        if (id !== shared[0]) continue;
        bullets.push({
          parts: [`${shared.map((x) => SHARED_CLAUSE[x]).join("; ")}.`],
          ...(shared.includes(PM.cdp) ? { learnMore: PART_MODAL[PM.cdp] } : {}),
        });
        continue;
      }
      bullets.push({ parts: [PART_WORDS[id]], ...(PART_MODAL[id] ? { learnMore: PART_MODAL[id] } : {}) });
    }
    for (let i = 0; i < bullets.length; i += 4)
      parts.push({ id: i === 0 ? "parts" : `parts-${i / 4}`, bullets: bullets.slice(i, i + 4) });
    // ── The boxes the map dashes ──
    if (idle.length > 0 && bullets.length < PANE_BULLETS)
      parts.push({ id: "unused", bullets: [{ parts: [`${mapUnusedWords(fill)}: `, { list: idle }, "."] }] });
  }

  return {
    tabs: [
      { key: "explanation", label: "Explanation", groups: [...story, ...nowGroups] },
      { key: "parts", label: "Parts", groups: parts },
    ].filter((t) => t.groups.length > 0),
  };
}

/** Bullets in the Explanation tab at most: zone Z1's per pane (closed). */
const PANE_BULLETS = 8;

/** The parts the second section explains, in the map's order. */
const PART_ORDER = [PM.zap, PM.curve, PM.cdp, PM.sp, PM.loan, PM.splitter, PM.pools, PM.svpeth, PM.morpho];

/** What each part does, in the box's term. Polaris's docs name the zap router
 *  and the svpETH vault nowhere, so those are the map's coined names (rails-ops
 *  reference/official-docs/polaris.md, Terms). */
const PART_WORDS: Record<string, string> = {
  [PM.zap]: "Zap router: one-click trades between ETH and Polaris tokens.",
  [PM.curve]: "Bonding curve: mints pETH against ETH and burns pETH to release ETH; its fees go to the fee router.",
  [PM.cdp]: "CDPs: lock pETH as collateral to mint USDp or GOLDp.",
  [PM.sp]: `${POLARIS_POOL_NAME}: hold USDp or GOLDp deposits that repay liquidated debt and receive the pETH collateral.`,
  [PM.loan]: `${POLARIS_LOAN_NAME}: borrow ETH from the bonding curve reserve against fpETH collateral.`,
  [PM.splitter]: "Splitter: splits pETH into fpETH and vpETH, and merges them back.",
  [PM.pools]: "Liquidity pools: hold pETH paired with other tokens for trading.",
  [PM.svpeth]: "svpETH vault: stakes vpETH and supplies it to Morpho Blue.",
  [PM.morpho]: "Morpho Blue: lends vpETH against ETH collateral.",
};

/** The three parts' short clauses, for the bullet they share when the Parts
 *  tab would pass eight bullets. */
const SHARED_CLAUSE: Record<string, string> = {
  [PM.cdp]: "CDPs mint USDp or GOLDp against pETH",
  [PM.sp]: `${POLARIS_POOL_NAME} repay liquidated debt`,
  [PM.loan]: `${POLARIS_LOAN_NAME} lend reserve ETH against fpETH`,
};

/** The Polaris "?" modal a part's bullet opens, where one explains it. */
const PART_MODAL: Record<string, string> = { [PM.cdp]: "market" };

/** Each dashed box as the untouched line names it. */
const UNUSED_NAME: Record<string, string> = {
  [PM.cdp]: "CDPs",
  [PM.sp]: `the ${POLARIS_POOL_NAME}`,
  [PM.loan]: POLARIS_LOAN_NAME,
  [PM.splitter]: "the Splitter",
  // No article, as CDPs: the line keeps Z1's twenty words with every box in it.
  [PM.pools]: "liquidity pools",
  [PM.svpeth]: "the svpETH vault",
  [PM.morpho]: "Morpho Blue",
};
