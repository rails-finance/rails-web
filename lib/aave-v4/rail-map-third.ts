// Aave V4's third party on its rail map (decision 0075; ui-jobs 963): an
// account acting for the position through a position manager, drawn as the
// Aave V3 map's credit delegate is, in its own words. The rail answer (GET
// /api/aave-v4/rail/<address>) lists one footpath per spoke, reserve, caller
// and action, with the manager it names (`manager`: giver, taker, config, or
// null for a caller the address book does not list), and on each collateral
// mark the switches another account made (`acting`). Per manager and per
// action the server rules which calls act for the position: a Giver's supply
// and repay, a Taker's withdraw and borrow, a Config's collateral switch. A
// call through the native-token or signature gateway is the owner's route.
//
// One footpath per reserve: a section per action, its amounts summed over
// the whole history; on one transaction's map, the count alone where that
// transaction is one of them. It hangs from the debt where an action
// reached the debt (a borrow or repayment), else from the supply.
//
// Pure, and imports nothing through `@/`.

import type { MapReceipt } from "../shared/protocol-map/types";
import type { RailFlow, RailFootpathModel, RailSection } from "../shared/rail-map/types";
import { formatCompact } from "../shared/format-compact";
import { aaveShort, type AaveRailAnswer, type AaveRailContext } from "../aave-v3/rail-map";
import type { AaveRailThird } from "../aave-v3/rail-map-layout";
import { aaveV4ManagerKind } from "./position-managers";

const ZERO = BigInt(0);
const big = (raw: string): bigint => (/^\d+$/.test(raw) ? BigInt(raw) : ZERO);

/** A manager's name, as content/aave-v4/event-prose.yaml's `manager_*` words
 *  name it after "the". */
const MANAGER_NAME: Record<string, string> = {
  giver: "Giver position manager",
  taker: "Taker position manager",
  config: "Config position manager",
};

/** The manager a footpath names: the answer's, else the caller's in the
 *  address book. */
const managerOf = (f: { manager?: string | null; delegate: string }): string | null =>
  f.manager ?? aaveV4ManagerKind(f.delegate);

/** The party's name: its manager's, or the caller's address short. */
export const aaveV4PartyName = (f: { manager?: string | null; delegate: string }): string => {
  const m = managerOf(f);
  return m && MANAGER_NAME[m] ? MANAGER_NAME[m] : aaveShort(f.delegate);
};

/** "through the Taker position manager", or "by 0x12…ab". */
const byWords = (f: { manager?: string | null; delegate: string }): string => {
  const m = managerOf(f);
  return m && MANAGER_NAME[m] ? `through the ${MANAGER_NAME[m]}` : `by ${aaveShort(f.delegate)}`;
};

/** The line on what the answer does not count about a manager. */
export const AAVE_V4_APPROVALS_NOT_COUNTED =
  "Rails does not store position manager approvals, so the map does not say what a manager may still do for this position.";

/** Each action's section: its head's verb, its way and its flows' words. */
const ACTIONS: Record<string, { verb: string; kind: RailSection["kind"]; flows: string[] }> = {
  supply: { verb: "Supplied", kind: "to", flows: ["added to the supply"] },
  repay: { verb: "Repaid", kind: "to", flows: ["debt repaid"] },
  withdraw: { verb: "Withdrawn", kind: "from", flows: ["taken from the supply"] },
  borrow: { verb: "Borrowed", kind: "from", flows: ["debt added"] },
};

/** Where a Taker's value went, as a flow's words. */
const wentTo = (to: string | null | undefined): string | null =>
  to == null
    ? null
    : to === "manager_caller"
      ? "sent to the account that called the manager"
      : /^0x[0-9a-f]{40}$/.test(to)
        ? `sent to ${aaveShort(to)}`
        : null;

/** Whether a footpath's acts reach the debt. */
const onDebt = (action: string | undefined) => action === "borrow" || action === "repay";

/** Each reserve's parties by name, by "<market>:<reserve>": its footpaths'
 *  and its collateral switches' callers. */
export function aaveV4Parties(a: AaveRailAnswer): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (k: string, name: string) => {
    const list = (out[k] ??= []);
    if (!list.includes(name)) list.push(name);
  };
  for (const f of a.footpaths) add(`${f.market}:${f.reserve}`, aaveV4PartyName(f));
  for (const c of a.marks?.collateral ?? [])
    for (const x of c.acting ?? []) add(`${c.market}:${c.reserve}`, aaveV4PartyName(x));
  return out;
}

/** The footpaths, one per reserve another account acted on. */
function aaveV4Footpaths(a: AaveRailAnswer, ctx: AaveRailContext, tx: string | null): RailFootpathModel[] {
  const via = ctx.deployment?.via ?? "GET /api/aave-v4/rail/<address>";
  const out: RailFootpathModel[] = [];
  for (const r of ctx.reserves) {
    const fs = a.footpaths.filter(
      (f) => f.market === r.market && f.reserve === r.address && (!tx || f.txs.includes(tx)),
    );
    // A switch carries no transaction, so one transaction's map draws none.
    const switches = tx
      ? []
      : (a.marks?.collateral.find((c) => c.market === r.market && c.reserve === r.address)?.acting ?? []);
    if (fs.length === 0 && switches.length === 0) continue;
    const token = ctx.tokens[r.address];
    const sections: RailSection[] = [];
    for (const f of fs) {
      const act = ACTIONS[f.action ?? "borrow"] ?? ACTIONS.borrow;
      const n = tx ? 1 : (f.events ?? f.borrows);
      const raw = tx ? ZERO : big(f.raw);
      const receipt: MapReceipt = {
        summary: `${act.verb} for the position — the ${r.symbol} ${byWords(f).replace(/^through/, "moved through")}, summed over ${n} ${n === 1 ? "action" : "actions"}.`,
        kind: "chain-derived",
        pclass: "indexed",
        via: `${via} · footpaths.amount_raw`,
        formula: "Σ footpaths.amount_raw over the account's actions",
        rows: n,
      };
      const amounts =
        token && raw > ZERO
          ? [
              {
                asset: token.symbol,
                address: token.address ?? r.address,
                raw: raw.toString(),
                decimals: token.decimals,
                text: formatCompact(
                  Number(raw / BigInt(10) ** BigInt(token.decimals)) +
                    Number(raw % BigInt(10) ** BigInt(token.decimals)) / 10 ** token.decimals,
                ),
                receipt,
              },
            ]
          : [];
      const to = wentTo(f.valueTo);
      const flows: RailFlow[] = amounts.length
        ? [...act.flows, ...(to ? [to] : [])].map((words) => ({ words, amounts }))
        : [];
      sections.push({ kind: act.kind, n, head: `${act.verb} ${byWords(f)}`, flows });
    }
    for (const x of switches)
      sections.push({ kind: "dot", n: x.switches, head: `Collateral switched ${byWords(x)}`, flows: [] });
    const names = [...new Set([...fs, ...switches].map(aaveV4PartyName))];
    const debt = fs.some((f) => onDebt(f.action));
    // What went to the manager's caller: "borrowed", "withdrew or borrowed".
    const took = [
      ...new Set(fs.filter((f) => f.valueTo != null).map((f) => (f.action === "withdraw" ? "withdrew" : "borrowed"))),
    ];
    out.push({
      id: `delegate:${r.key}`,
      market: r.key,
      station: debt ? `debt:${r.key}` : `supply:${r.key}`,
      third: "delegate",
      name: AAVE_V4_THIRD.name(names),
      words: `${listWords(names)} acted for this position on its ${r.symbol} ${debt ? "debt" : "supply"}.${
        took.length ? ` What it ${took.sort().reverse().join(" or ")} went to the account that called the manager.` : ""
      }`,
      sections,
      notCounted: AAVE_V4_APPROVALS_NOT_COUNTED,
    });
  }
  return out;
}

const listWords = (names: string[]): string => {
  const the = names.map((n) => (MANAGER_NAME_SET.has(n) ? `The ${n}` : n));
  if (the.length === 1) return the[0];
  return `${the.slice(0, -1).join(", ")} and ${the[the.length - 1].replace(/^The /, "the ")}`;
};
const MANAGER_NAME_SET = new Set(Object.values(MANAGER_NAME));

/** Aave V4's third party in the map's words. */
export const AAVE_V4_THIRD: AaveRailThird = {
  name: (who) =>
    who.length === 1 ? `${who[0]}, acting for the position` : `${who.length} accounts acting for the position`,
  blurb: (symbol) => `Acts for this position on its ${symbol}, through a position manager or with the owner’s leave.`,
  lane: (symbols) => `Another account acting for the position moved ${symbols} on its debt.`,
  key: {
    badge: "Person badge: another account acted for this position",
    where: "its line is on the reserve map",
  },
  mark: {
    name: "Acting for the position",
    unit: { one: "action by another account", many: "actions by another account" },
    head: "Acted for the position",
    note: AAVE_V4_APPROVALS_NOT_COUNTED,
  },
  footpaths: aaveV4Footpaths,
};
