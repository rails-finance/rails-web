// Aave V4's third party on its rail map (decision 0075; ui-jobs 963): an
// account acting for the position through a position manager, drawn as the
// Aave V3 map's credit delegate is, in its own words. The rail answer (GET
// /api/aave-v4/rail/<address>) lists one footpath per spoke, reserve, caller
// and action, with the manager it names (`manager`: giver, taker, config, or
// null for a caller the address book does not list), and on each collateral
// mark the switches another account made (`acting`). Per manager and per
// action the server rules which calls act for the position: a Giver's supply
// and repay, a Taker's withdraw and borrow, a Config's collateral switch. A
// call through the native-token or signature gateway is the owner's route,
// and so is a Giver's or Taker's call paired (by transaction and wallet) to
// the wallet's own position swap (aave_v4_position_swaps; Miles, 6 Dec 2026):
// the answer carries it as an owner's event, with no footpath.
//
// A footpath per reserve and side: a section per action, its amounts summed
// over the whole history; on one transaction's map, the count alone where
// that transaction is one of them. Each hangs from the station its action
// touched: a borrow or repayment from the debt, a supply or withdrawal from
// the supply, a collateral switch from the supply's collateral mark. A
// Taker's withdrawal or borrow names where the funds went.
//
// Pure, and imports nothing through `@/`.

import type { MapReceipt } from "../shared/protocol-map/types";
import type { RailFlow, RailFootpathModel, RailSection } from "../shared/rail-map/types";
import { formatCompact } from "../shared/format-compact";
import { aaveShort, type AaveRailAnswer, type AaveRailContext } from "../aave-v3/rail-map";
import type { AaveRailThird } from "../aave-v3/rail-map-layout";
import { aaveV4ManagerKind } from "./position-managers";
import { printCount } from "../shared/plural.ts";

const ZERO = BigInt(0);
const big = (raw: string): bigint => (/^\d+$/.test(raw) ? BigInt(raw) : ZERO);

/** A manager's name, as content/aave-v4/event-prose.yaml's `manager_*` words
 *  name it after "the". */
const MANAGER_NAME: Record<string, string> = {
  giver: "Giver position manager",
  taker: "Taker position manager",
  config: "Config position manager",
  native_gateway: "native-token gateway",
  signature_gateway: "signature gateway",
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

/** How the party took part, after a verb: "through the Taker position
 *  manager", or "by 0x12…ab". */
const byWords = (f: { manager?: string | null; delegate: string }): string => {
  const m = managerOf(f);
  return m && MANAGER_NAME[m] ? `through the ${MANAGER_NAME[m]}` : `by ${aaveShort(f.delegate)}`;
};

/** The line on what the answer does not count about a manager. */
export const AAVE_V4_APPROVALS_NOT_COUNTED =
  "Rails stores no position manager approvals, so what a manager may still do for this position is not counted.";

/** Each action's section: its head's verb, its way and its flows' words. */
const ACTIONS: Record<string, { verb: string; kind: RailSection["kind"]; flows: string[] }> = {
  supply: { verb: "Supplied", kind: "to", flows: ["added to the supply"] },
  repay: { verb: "Repaid", kind: "to", flows: ["debt repaid"] },
  withdraw: { verb: "Withdrawn", kind: "from", flows: ["taken from the supply"] },
  borrow: { verb: "Borrowed", kind: "from", flows: ["debt added"] },
};

/** Where a Taker's value went: the address the answer names, else the
 *  caller of the manager, which the answer does not name (on a CoW swap,
 *  the owner's own clone contract). */
const wentTo = (f: { valueTo?: string | null; manager?: string | null; delegate: string }): string | null => {
  if (f.valueTo == null) return null;
  if (/^0x[0-9a-f]{40}$/.test(f.valueTo)) return aaveShort(f.valueTo);
  if (f.valueTo !== "manager_caller") return null;
  return `the contract or account that used the ${managerOf(f) === "taker" ? "Taker" : "manager"}`;
};

/** The station an action hangs from: borrows and repayments the debt;
 *  supplies, withdrawals and collateral switches the supply. */
const sideOf = (action: string | undefined): "debt" | "supply" =>
  action === "borrow" || action === "repay" ? "debt" : "supply";

/** Each reserve's parties by name on each side, by "<market>:<reserve>",
 *  and whether a collateral switch hangs its line from the collateral mark. */
export function aaveV4Parties(
  a: AaveRailAnswer,
): Record<string, { debt: string[]; supply: string[]; atMark: boolean }> {
  const out: Record<string, { debt: string[]; supply: string[]; atMark: boolean }> = {};
  const add = (k: string, side: "debt" | "supply", name: string) => {
    const e = (out[k] ??= { debt: [], supply: [], atMark: false });
    if (!e[side].includes(name)) e[side].push(name);
  };
  for (const f of a.footpaths) add(`${f.market}:${f.reserve}`, sideOf(f.action), aaveV4PartyName(f));
  for (const c of a.marks?.collateral ?? [])
    for (const x of c.acting ?? []) {
      add(`${c.market}:${c.reserve}`, "supply", aaveV4PartyName(x));
      out[`${c.market}:${c.reserve}`].atMark = true;
    }
  return out;
}

/** The footpaths, one per reserve and side another account acted on: the
 *  debt's (`delegate:<reserve>`) and the supply's (`delegate-supply:<reserve>`). */
function aaveV4Footpaths(a: AaveRailAnswer, ctx: AaveRailContext, tx: string | null): RailFootpathModel[] {
  const via = ctx.deployment?.via ?? "GET /api/aave-v4/rail/<address>";
  const out: RailFootpathModel[] = [];
  for (const r of ctx.reserves) {
    const mine = a.footpaths.filter(
      (f) => f.market === r.market && f.reserve === r.address && (!tx || f.txs.includes(tx)),
    );
    // A switch carries no transaction, so one transaction's map draws none.
    const allSwitches = tx
      ? []
      : (a.marks?.collateral.find((c) => c.market === r.market && c.reserve === r.address)?.acting ?? []);
    const token = ctx.tokens[r.address];
    for (const side of ["debt", "supply"] as const) {
      const fs = mine.filter((f) => sideOf(f.action) === side);
      const switches = side === "supply" ? allSwitches : [];
      if (fs.length === 0 && switches.length === 0) continue;
      const sections: RailSection[] = [];
      for (const f of fs) {
        // The adapter names every footpath's action (a borrow where the
        // answer names none); one the map has no words for is left out.
        const act = ACTIONS[f.action ?? ""];
        if (!act) continue;
        const n = tx ? 1 : (f.events ?? f.borrows);
        const raw = tx ? ZERO : big(f.raw);
        const receipt: MapReceipt = {
          summary: `${act.verb} for the position — the ${r.symbol} ${movedWords(f)}, summed over ${printCount(n)} ${n === 1 ? "action" : "actions"}.`,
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
                  ...(token.address ? { address: token.address } : {}),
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
        const to = wentTo(f);
        const flows: RailFlow[] = amounts.length ? act.flows.map((words) => ({ words, amounts })) : [];
        const head = `${act.verb} ${byWords(f)}${to ? `; the funds went to ${to}` : ""}`;
        sections.push({ kind: act.kind, n, head, flows });
      }
      for (const x of switches)
        sections.push({ kind: "dot", n: x.switches, head: `Collateral switched ${byWords(x)}`, flows: [] });
      const names = [...new Set([...fs, ...switches].map(aaveV4PartyName))];
      // Each caller the words name by its short address, linked.
      const links = [
        ...new Map(
          [...fs, ...switches].flatMap((f) => {
            const out: [string, string][] = [];
            if (aaveV4PartyName(f) === aaveShort(f.delegate)) out.push([aaveShort(f.delegate), f.delegate]);
            const v = "valueTo" in f ? f.valueTo : null;
            if (v && /^0x[0-9a-f]{40}$/.test(v)) out.push([aaveShort(v), v]);
            return out;
          }),
        ).entries(),
      ].map(([text, address]) => ({ text, address }));
      out.push({
        id: `${side === "debt" ? "delegate" : "delegate-supply"}:${r.key}`,
        market: r.key,
        station: `${side}:${r.key}`,
        third: side === "debt" ? "delegate" : "delegate-supply",
        name: AAVE_V4_THIRD.name(names),
        words: `${listWords(names)} acted for this position on its ${r.symbol} ${side}.`,
        sections,
        notCounted: AAVE_V4_APPROVALS_NOT_COUNTED,
        ...(links.length ? { links } : {}),
      });
    }
  }
  return out;
}

/** The receipt's words for how the reserve moved: "moved through the Taker
 *  position manager", or "moved by 0x12…ab". */
const movedWords = (f: { manager?: string | null; delegate: string }): string => {
  const m = managerOf(f);
  return m && MANAGER_NAME[m] ? `moved through the ${MANAGER_NAME[m]}` : `moved by ${aaveShort(f.delegate)}`;
};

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
  blurb: (symbol) =>
    `Another account acts for this position on its ${symbol}, through a position manager (a contract the owner approved) or with the owner’s approval.`,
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
