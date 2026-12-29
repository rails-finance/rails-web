// Copy for LLM on one event (ui-jobs 1244), on the pages whose cards' own
// words it reads (`explanationWords`, lib/shared/sentence-words.ts): the
// sentences are the ones the open card draws, with the event's figures. The
// other families' are in their *-export.test.mjs, and that every page gives
// its events a copy is check:event-copy's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { copies, section } from "./export-page.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { unpackEvents, vaultHolderData } = await import("../../lib/vaults/holder-data.ts");
const { PAGES: POLARIS } = await import("./polaris-holder-reads.mjs");

const load = (file) => JSON.parse(readFileSync(new URL(`../fixtures/${file}.json`, import.meta.url), "utf8"));
const vault = (name) => {
  const f = load(`vault-holder/${name}`);
  const events = unpackEvents(f.events);
  const daily = f.daily.map(([day, raw, block]) => ({ day, raw, block }));
  return vaultHolderData(f.facts, { ...f.timeline, events }, events, daily);
};

const SAVED = {
  uniswap: () => load("uniswap-position-page/sample"),
  balancer: () => load("balancer-position-page/sample"),
  lido: () => load("lido-history/sample"),
  vault: () => vault("yearn"),
  deposit: () => load("liquity-v1-pool-pages/deposit-open"),
  stake: () => load("liquity-v1-pool-pages/stake-open"),
  "v2-deposit": () => load("liquity-v2-sp-page/sample"),
  "alchemix-v2": () => load("alchemix-v2-position-page/sample").position,
  transmuter: () => load("transmuter-position-page/sample"),
  "polaris-deposit": () => POLARIS.deposit.initial,
  "polaris-loan": () => POLARIS.loan.initial,
  "polaris-peth": () => POLARIS.peth.initial,
};

const family = await copies("event-copy-pages.dom.tsx", "page");
test.after(family.close);

const plain = (s) => s.replace(/\s+/g, "");
for (const [kind, saved] of Object.entries(SAVED))
  test(`${kind}: an event's copy says what its card does`, family.opts, async () => {
    for (const { md, drawn } of await family.eventCopies(kind, { kind, saved: saved() })) {
      const said = [...section(md, "What happened").matchAll(/^- (.+)$/gm)].map((m) => m[1]);
      assert.ok(said.length > 0, md);
      assert.deepEqual(
        said.filter((s) => !plain(drawn).includes(plain(s))),
        [],
      );
    }
  });
