#!/usr/bin/env node
// run-all — every frontend verifier in scripts/verify/, against ONE dev server.
// ----------------------------------------------------------------------------
// The verifiers were each written beside the change they guard, so they each
// default to whatever port that session happened to be running on (:3011,
// :3457, :3007, :3789, :3021, :3000). Every one of them reads BASE, so the only
// thing standing between them and a suite was somebody passing it. That is what
// this does: one BASE, passed explicitly to all of them.
//
// ⇒ THREE OUTCOMES, NOT TWO. A verifier that throws before it reaches its own
// summary has not said anything about the page — it is not a failure, it is an
// absence of evidence, and the two must not be reported with the same word.
//
//   PASS   — reached its verdict, and the verdict is green.
//   FAIL   — reached its verdict, and the verdict is red. This is a finding.
//   CRASH  — never reached a verdict: an uncaught throw (a stack trace, or the
//            "Node.js v…" line node prints as it dies), a timeout, a kill
//            signal, or the case this repo has actually been bitten by — a
//            script that exits 0 having printed nothing at all. Exiting green
//            having checked nothing is the worst of the three, so it is never
//            allowed to read as a pass.
//   SKIP   — declared not runnable here, with a reason, in SKIPS below; or
//            a verifier that ran, printed an INCOMPLETE line and exited 2,
//            having skipped checks it cannot run here (lib/run-outcome.mjs).
//            A SKIP is not red: the run's exit stays 0 if nothing else is.
//
// The server: if BASE is already serving, it is reused and left running. If it
// is not, this starts `next dev` itself and kills it on every exit path — two
// `next dev` on one checkout corrupt .next, so it never starts a second one.
//
// The RPC proxy: the run starts `rpc-counting-proxy.mjs` (record-and-replay,
// one block pinned per chain for the run) and points the server it starts, and
// every verifier, at it — ALCHEMY_URL, BASE_RPC_URL, ENS_RPC_URL, SEPOLIA_RPC_URL,
// ETHEREUM_LOGS_RPC_URL and BASE_BACKFILL_RPC_URL — so a pass
// replays yesterday's chain reads from disk and the Alchemy key pays only for
// what the cache lacks. The count is printed at the end of the run and goes
// into the known-faults file's pass line (ui-jobs 432). A server this runner
// did not start reads the chain on whatever URLs it was started with; the
// count then covers nothing, and the table says so. RPC_PROXY=0 runs without
// it; RPC_PIN=keep reuses the pins in the cache's pins.json so a rerun costs
// nothing upstream, and only such a run adds a pin to that file. RPC_LIMIT=<n>
// caps the calls the proxy sends upstream; once it is spent, or a verifier
// reports that the run's page views or hostFetch reads are spent (LOAD_LIMIT,
// FETCH_LIMIT), the rows left are not run and read SKIP, and the run says
// INCOMPLETE and exits 2 (1 still, if a row was red). A script that parses .env.local for its own chain URLs reads
// around the proxy and its limit.
//
// The `.ts` verifiers run through `tsx` (`tsx --test` for the node:test ones).
// A script longer than the cap is run in parts (SPLIT below), each under it.
//
// Usage:
//   node scripts/verify/run-all.mjs
//   BASE=http://localhost:3100 node scripts/verify/run-all.mjs
//   TIMEOUT_MS=600000 node scripts/verify/run-all.mjs
//   ONLY=llamalend,prov node scripts/verify/run-all.mjs   (substring filter)
//   JOBS=1 node scripts/verify/run-all.mjs                (default 2 — see below)
//   RPC_PROXY=0 node scripts/verify/run-all.mjs           (no proxy, the key pays whole)
//   RPC_PIN=keep node scripts/verify/run-all.mjs          (the kept pins, nothing upstream)
//   SERVER_MAX_OLD_SPACE_MB=6144 node scripts/verify/run-all.mjs
//        (off unless set: the server this runner starts gets
//         NODE_OPTIONS=--max-old-space-size=6144, so a leak ends in a restart at a
//         known size rather than at the machine's)
//   RESTART_EVERY=40 node scripts/verify/run-all.mjs
//        (off unless set: a planned restart of the server this runner started
//         before every 40th row; the row is marked. Best with JOBS=1: a restart
//         under a pool ends whatever the other worker is running.)
//   PROBE_MS=20000 node scripts/verify/run-all.mjs
//        (default 20000: before each row the server this runner started gets
//         GET /; two misses with a live pid count as a death, and the server is
//         restarted and the row marked "after a server restart")
//
// The scripts run two at a time by default. They are independent of each other
// and share everything behind the page, which is what sets the ceiling; the
// reasoning is at the JOBS constant, and JOBS=1 is the way back to serial when
// a run's failures start moving around between runs.

import { spawn } from "node:child_process";
import { IN_NPM_TEST, SUITE_TOO } from "./lib/in-npm-test.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { checkDevServer } from "./preflight.mjs";
import { classifyRun } from "./lib/run-outcome.mjs";
import { pausedReason, shownChain } from "./lib/shown-chains.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SELF = "run-all.mjs";
const BASE = process.env.BASE ?? "http://localhost:3000";
const RPC_PROXY = process.env.RPC_PROXY !== "0";
const RPC_PROXY_PORT = Number(process.env.RPC_PROXY_PORT ?? 8899);
const RPC_PROXY_URL = `http://127.0.0.1:${RPC_PROXY_PORT}`;

// ⚠️ MEASURED, NOT GUESSED — a cap set too low does not report a slow script,
// it manufactures a CRASH that looks exactly like a real one. Several verifiers
// set their own 180s per-navigation timeouts and a cold dev server compiles
// each route on first hit, so the honest floor is high: verify-wallet-links
// legitimately takes ~300s and verify-flank-echoes ~257s. A 300s cap killed
// wallet-links at the line and reported a hang that was not there.
//
// The same script also varies enormously run to run — wallet-links measured
// 300.0s and then 495.4s on consecutive runs of the same commit — so the cap
// has to clear the SLOW run, not the median. 900s does, and it caught the one
// script that genuinely never finished (verify-prov-receipts before 7edf6d1:
// eleven pages each waiting 120s for a retired selector). No current verifier
// needs the full window; the cap is the backstop for the next rot, not a
// budget any script is expected to spend.
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 900_000);
// LOAD_LIMIT holds one run of the suite to a number of page views
// (lib/browser.mjs), counted in a log of this run's own unless LOAD_LOG names
// one to share.
if (Number(process.env.LOAD_LIMIT) && !process.env.LOAD_LOG) {
  process.env.LOAD_LOG = join(tmpdir(), `verify-page-views-${Date.now()}.jsonl`);
  console.log(`page views are logged in ${process.env.LOAD_LOG}`);
}

// A verifier that walks every family is longer than the cap by design, so it
// runs in PARTS, each a separate row under the cap, through the script's own
// family or fixture filter (ui-jobs 432). The parts are sized from
// measurements: verify-event-share takes about 55 min whole (33 families, so
// five a part is under ten minutes); verify-anatomy-codes opens one position
// per family at two widths and took about 70 min on 9 Oct 2026 under load
// (29 families, four a part); verify-timeline-boundary-card's Maple fixture
// alone can wait out a page load. A part's label carries its filter so the
// table reads which families a red belongs to. `FIXTURES=` from the caller
// overrides the split: the caller chose the part.
const SPLIT = {
  // Its fixture pages apart from its live ones, so a live page slow to answer
  // cannot run the fixtures out of time (the dry pass of 24 Dec 2026).
  "verify-disclosure-grammar.mjs": { env: "PARTS", parts: [["fixtures"], ["live"]] },
  // Two of its four live subjects a part: each part's own time limits come to
  // less than the cap, so the script says what it waited on before the cap stops it.
  "verify-card-tabs.mjs": {
    env: "PARTS",
    parts: [["fixtures"], ["liquity-v2", "ebisu"], ["aave-v3", "spark"]],
  },
  "verify-receipt-inputs.mjs": {
    env: "PAGES",
    parts: [
      ["liquity-v2", "liquity-v2-redeemed", "liquity-v1"],
      ["asymmetry", "ebisu", "aave-v3", "aave-v3-closed", "aave-v3-asset", "aave-v4", "spark"],
      ["morpho", "morpho-supply", "lido-lend", "lido-lend-vault", "lido-lend-closed", "makerdao"],
      ["fluid", "fx", "compound-v3", "compound-v3-closed", "compound-v2"],
      [
        "moonwell",
        "alchemix",
        "frankencoin",
        "frankencoin-closed",
        "dolomite",
        "llamalend",
        "sky",
        "lido",
        "lido-event",
      ],
      ["cow-event", "cow-event-no-fee", "cow-swaps", "cow-swaps-fees", "cow-swaps-no-price"],
      ["ipor-vaults", "ipor-vault", "ipor-vault-remainder", "liquity-v2-redeemer"],
    ],
  },
  "verify-event-share.mjs": {
    env: "FAMILIES",
    parts: [
      ["spark-folders", "aave-v3-folders", "aave-v3", "spark", "liquity-v2"],
      ["compound-v3", "compound-v2", "moonwell", "maple", "makerdao"],
      ["fluid", "frankencoin", "fx", "dolomite", "llamalend"],
      ["dolomite-closed", "llamalend-closed", "pwn", "liquity-v1", "morpho"],
      ["aave-v4", "ebisu", "asymmetry", "basedollar", "aave-v3-base"],
      ["seamless", "compound-v3-base", "moonwell-base", "morpho-base", "polaris"],
      ["aave-vaults", "morpho-base-vaults", "yearn-vaults"],
    ],
  },
  "verify-timeline-boundary-card.mjs": {
    env: "ONLY",
    // The fixtures on Base: a part holding only these is skipped while Base is paused.
    chainOf: Object.fromEntries(
      [
        "aave-v3-base",
        "aave-v3-base-2000",
        "aave-v3-base-liquidated",
        "moonwell-base",
        "moonwell-base-cut",
        "moonwell-base-anchored",
        "moonwell-base-grouped",
        "seamless",
        "aave-v3-base-grouped",
        "seamless-grouped",
        "compound-base",
        "morpho-base",
        "compound-base-grouped",
        "morpho-base-grouped",
        "vault-base",
      ].map((id) => [id, 8453]),
    ),
    parts: [
      // Split in three on 23 Oct 2026: the seven together ran past the cap,
      // and each flat window fixture pages 2,500 rows (3 to 5 min apiece).
      ["aave-v3", "aave-v3-grouped", "spark"],
      ["maple", "compound-v3"],
      ["compound-v2", "morpho"],
      [
        "aave-v3-base",
        "aave-v3-base-2000",
        "aave-v3-base-liquidated",
        "moonwell-base",
        "moonwell-base-cut",
        "moonwell-base-anchored",
      ],
      ["moonwell-base-grouped", "seamless", "aave-v3-base-grouped", "seamless-grouped", "compound-base", "morpho-base"],
      [
        "compound-base-grouped",
        "morpho-base-grouped",
        "vault-eth",
        "vault-eth-mid",
        "vault-base",
        "control-liquity-v2",
        "control-vault",
        "rewind",
      ],
    ],
  },
  // verify-lifetime-price-chart walks 99 fixtures at about 72 s each (the four
  // Spark fixtures took 289 s alone, 5 Nov 2026, ui-jobs 506): about two hours
  // whole, and a part of sixteen ran past the 900 s cap. Its FIXTURES is a
  // regular expression on the fixture id, so each part is one alternation by
  // family. A fixture costs 50 to 110 s, so a part is sized by its measured
  // time, not its count: ebisu, asymmetry, basedollar and frankencoin (nine)
  // reached the cap on 6 Nov 2026 with two fixtures left, and llamalend's ten,
  // alchemix with the vault holders (eight) and liquity-v2's seven reached
  // it too, so those are halved.
  "verify-lifetime-price-chart.mjs": {
    env: "FIXTURES",
    parts: [
      ["^aave-v3"],
      ["^(aave-v4|spark|seamless)"],
      ["^(moonwell|compound-v2)"],
      ["^compound-v3"],
      ["^(makerdao|liquity-v1)"],
      ["^(dolomite|fluid)"],
      ["^(sky-savings|morpho)"],
      ["^(ebisu|asymmetry)"],
      ["^(basedollar|frankencoin)"],
      ["^(polaris|fx|maple|pwn)"],
      ["^llamalend 0x(95f1|1aa5|a32e|d76a)"],
      ["^llamalend 0x(6bda|3722|1109|61db|bbc5)"],
      ["^alchemix"],
      ["^(aave |yearn)"],
      ["^liquity-v2 (rETH|WETH Trove($| \\((one day|redeemed)\\)))"],
      ["^liquity-v2 (wstETH|WETH Trove \\((closed|never redeemed)\\))"],
    ],
  },
  // verify-wallet-links opens up to eight positions per explorer and then the
  // wallet view, which reads the wallet on every chain before its URL moves
  // (67s measured for one morpho owner, 23 Oct 2026); 17 explorers whole hit
  // the cap on 23 Oct, so five or six a part.
  "verify-wallet-links.mjs": {
    env: "FAMILIES",
    parts: [
      ["liquity-v2", "aave-v4", "morpho", "compound", "compound-v2", "spark"],
      ["aave-v3", "dolomite", "fluid", "maple", "makerdao", "moonwell"],
      ["frankencoin", "fx", "llamalend", "liquity-v1", "pwn"],
    ],
  },
  // verify-prov-coverage loads each of its 17 pages twice (a warm-up, then the
  // read), each load capped at 45 s; the worst case for the whole run is past
  // run-all's 900 s cap, so a part holds six pages or fewer. The first daily
  // pass gives the measured time; the two pETH pages took 4 s on a local
  // fixture run with the routes compiled (28 Nov 2026). Each entry is a
  // substring of one page's path.
  "verify-prov-coverage.mjs": {
    env: "ONLY",
    parts: [
      ["liquity-v2", "aave-v3", "compound-v3", "base/morpho", "llamalend", "makerdao"],
      ["fluid", "frankencoin", "pwn", "aave-v4", "sky-savings", "alchemix"],
      ["maple", "/fx/", "usdp", "peth"],
    ],
  },
  "verify-anatomy-codes.mjs": {
    env: "ONLY",
    parts: [
      ["liquity-v2", "compound-v2", "moonwell", "compound-v3"],
      ["liquity-v1", "ebisu", "polaris", "aave-v3"],
      ["spark", "seamless", "morpho", "makerdao"],
      ["llamalend", "fluid", "fx", "frankencoin"],
      ["maple", "pwn", "aave-v4", "alchemix-v3"],
      ["alchemix-v2", "alchemix-transmuter", "sky-savings", "morpho-base-vaults"],
      ["yearn-vaults", "aave-vaults", "dolomite", "asymmetry", "basedollar"],
    ],
  },
  // verify-section-scopes reads 53 pages at about 30 s each: pass 17 (14 Nov
  // 2026) reached the cap 30 pages in, twice, and the hand-run parts took 59 s
  // for two pages and 558 s for eighteen. Four parts in its page order, 13 or
  // 14 pages (about 7 min) apiece. A page added to its list joins a part here.
  "verify-section-scopes.mjs": {
    env: "PAGES",
    parts: [
      [
        "/base/morpho/vaults/0xbeefe94c8ad530842bfe7d8b397938ffc1cb83b2",
        "/ethereum/morpho/vaults/0xbeef01735c132ada46aa9aa4c54623caa92a64cb",
        "/ethereum/aave-v3/vaults/0xe1753f2e00940cc31213dd92013cf019dfe4ca1d",
        "/ethereum/aave-v3/vaults/0xd4fa2d31b7968e448877f69a96de69f5de8cd23e",
        "/ethereum/aave-v3/vaults/0x6bf183243fdd1e306ad2c4450bc7dcf6f0bf8aa6",
        "/ethereum/yearn/vaults/0x310b7ea7475a0b449cfd73be81522f1b88efafaa",
        "/base/morpho/vaults",
        "/ethereum/morpho/vaults",
        "/ethereum/aave-v3/vaults",
        "/ethereum/yearn/vaults",
        "/ethereum/aave-v3/markets",
        "/ethereum/aave-v3/markets?market=core",
        "/base/aave-v3/markets",
        "/arbitrum/aave-v3/markets",
      ],
      [
        "/ethereum/spark/markets",
        "/base/seamless/markets",
        "/ethereum/aave-v3/markets/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        "/base/aave-v3/markets/0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
        "/arbitrum/aave-v3/markets/0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
        "/ethereum/spark/markets/0x6b175474e89094c44da98b954eedeac495271d0f",
        "/ethereum/dolomite/markets",
        "/ethereum/fx/pools",
        "/ethereum/fx/pools/wsteth",
        "/ethereum/compound-v3/markets",
        "/ethereum/compound-v3/markets/usdc",
        "/base/compound-v3/markets",
        "/base/compound-v3/markets/weth",
      ],
      [
        "/arbitrum/compound-v3/markets",
        "/arbitrum/compound-v3/markets/usdc",
        "/ethereum/compound-v2/markets",
        "/ethereum/compound-v2/markets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        "/ethereum/moonwell/markets",
        "/ethereum/moonwell/markets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        "/base/moonwell/markets",
        "/base/moonwell/markets/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
        "/ethereum/maple/pools",
        "/ethereum/maple/pools/syrupusdc",
        "/ethereum/aave-v3/markets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        "/base/morpho/markets/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913/0x9103c3b4e834476c9a62ea009ba2c884ee42e94e6e314a26f04d312434191836",
        "/ethereum/morpho/markets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/0xb323495f7e4148be5643a4ea4a8221eef163e4bccfdedc2a6f4696baacbc86cc",
      ],
      [
        "/arbitrum/morpho/markets/0xaf88d065e77c8cc2239327c5edb3a432268e5831/0x5dd281933e74e576825deda2f28764f1ad3818faa485cbefc808bef0fc1518e5",
        "/ethereum/morpho/markets",
        "/base/morpho/markets",
        "/arbitrum/morpho/markets",
        "/ethereum/morpho/markets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        "/base/morpho/markets/0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf",
        "/arbitrum/morpho/markets/0xaf88d065e77c8cc2239327c5edb3a432268e5831",
        "/ethereum/llamalend/markets",
        "/ethereum/llamalend/markets/0x23f5a668a9590130940ef55964ead9787976f2cc",
        "/ethereum/fluid/vaults",
        "/ethereum/fluid/vaults/11",
        "/ethereum/pendle/markets",
        "/ethereum/pendle/markets/0x34280882267ffa6383b363e278b027be083bbe3b",
      ],
    ],
  },
};

// Not runnable against a plain dev server on this checkout. A reason, not a
// shrug — anything listed here is evidence nobody is collecting.
//
// ⚠️ A file in this directory is not automatically a verifier. `rpc-counting-proxy.mjs`
// is the RPC proxy this runner starts; collected as a script it would sit
// waiting on its port and be reported as a CRASH with a finding nobody can act
// on — and a false red in the table costs the same attention as a real one.
// Anything not named `verify-*` is stated as a skip rather than silently
// dropped, so a verifier that lands here under the wrong name is still visible.
const NOT_A_VERIFIER =
  "not a verifier — a rig or helper kept beside them. run-all runs verify-*.mjs and verify-*.ts; " +
  "rename it if it is meant to be collected.";
// `tsx` is a devDependency; TSX= names another binary (a global or npx cache one).
const TSX = process.env.TSX ?? join(ROOT, "node_modules", ".bin", "tsx");
const SKIPS = {
  "preflight.mjs":
    "not a verifier — the dev-server health gate this runner calls before the " +
    "suite, and a CLI for a single verifier: `npm run verify:preflight -- --warm <path>`.",
  "rpc-counting-proxy.mjs":
    "not a verifier — the record-and-replay RPC proxy this runner starts for the " +
    "server it starts (RPC_PROXY=0 runs without it).",
  "verify-ctrl-waking.mjs":
    "needs a production build (next build && next start): under next dev the bundle is unminified and " +
    "compiled on demand, so B and D read red on main and preview alike. Run it by hand against a local " +
    "production build: against rails.finance on 5 Nov 2026 A–C passed and D read one grey blink on the " +
    "timeline toolbar (over the network; whether that is the network or a real blink is unread).",
  "verify-queued-export.mjs":
    "live only: requests queued exports from the deployed site and the onboarding box " +
    "(BASE=https://rails.finance), spends test readers' daily quota, and with " +
    "RESTART_CMD redeploys the api. Run it by hand.",
  "verify-list-prefetch.mjs":
    "loads a production build started with its api at the script's own proxy; a dev server prefetches nothing",
  "verify-timeline-429.mjs":
    "needs a dev server whose RAILS_API_URL is the api proxy this script starts " +
    "(http://127.0.0.1:3196), so the server's tail read meets the refusals it makes. Run it by hand.",
  "verify-timeline-abuse.mjs":
    "live only: bursts 310 bare /timeline requests at the deployed site to meet the " +
    "Vercel Firewall rate limit (BASE=https://rails.finance BURST=1), which " +
    "denies the runner's IP on every /timeline path for the rest of the window. Run it by hand.",
};

// The verifiers whose every page or read is on one chain. While a chain is in PAUSED_CHAINS
// (lib/shared/chains.ts) its pages serve the paused page, so these are skipped with that reason
// and come back when the chain does. A verifier mixing chains drops its paused fixtures, and an
// offline one, which opens no page and reads no chain, never skips for a pause.
const BASE_CHAIN = 8453;
const CHAIN_OF = {
  "verify-at-block-prices-aave-base.mjs": BASE_CHAIN,
  "verify-at-block-prices-moonwell-base.mjs": BASE_CHAIN,
  "verify-base-vault-directory.mjs": BASE_CHAIN,
  "verify-base-vault-position-page.mjs": BASE_CHAIN,
  "verify-base-vault-positions.mjs": BASE_CHAIN,
  "verify-capacity-share-floor.mjs": BASE_CHAIN,
  "verify-moonwell-base-folders.mjs": BASE_CHAIN,
  "verify-moonwell-cap-sentinel.mjs": BASE_CHAIN,
  "verify-morpho-base-vault-allocation-timeline.mjs": BASE_CHAIN,
  "verify-morpho-base-vault-exposure.mjs": BASE_CHAIN,
  "verify-morpho-base-vault-names.mjs": BASE_CHAIN,
  "verify-morpho-base-vault-timeline.mjs": BASE_CHAIN,
  "verify-morpho-base-wallet-vault-note.mjs": BASE_CHAIN,
  "verify-pinned-beyond-cap.mjs": BASE_CHAIN,
  "verify-timeline-head-and-cut.mjs": BASE_CHAIN,
  "verify-timeline-fill-well.mjs": BASE_CHAIN,
  // api or chain reads only, every one on Base
  "verify-aave-family-base-heavy-timeline.mjs": BASE_CHAIN,
  "verify-compound-v3-base-heavy-timeline.mjs": BASE_CHAIN,
  "verify-moonwell-base-asset-facets.mjs": BASE_CHAIN,
  "verify-moonwell-base-heavy-timeline.mjs": BASE_CHAIN,
  "verify-morpho-base-heavy-timeline.mjs": BASE_CHAIN,
  "verify-morpho-base-holder-basename.mjs": BASE_CHAIN,
};
for (const [file, chain] of Object.entries(CHAIN_OF))
  if (!shownChain(chain) && !SKIPS[file]) SKIPS[file] = pausedReason(`every page and read is on chain ${chain}`);

// The sample pages are served by a dev server and by preview (railFixturesAllowed,
// lib/shared/rail-map/fixture.ts), never by production.
const NO_SAMPLES = /^https:\/\/(www\.)?rails\.finance(\/|$)/.test(BASE)
  ? "reads sample pages alone (?fixture=), which production does not serve"
  : null;
if (NO_SAMPLES) SKIPS["verify-cards-in-place.mjs"] = NO_SAMPLES;

// The checks with no server, browser or network run on every change (lib/in-npm-test.mjs).
for (const file of IN_NPM_TEST)
  if (!SUITE_TOO.includes(file)) SKIPS[file] = "runs in `npm test` (scripts/test/replays.test.mjs)";

// What a finished child's exit code and output say about it: the verdict
// vocabulary, the crash tells and the order they are read in are in
// lib/run-outcome.mjs, a pure function so it can be tested without a server.

/** A `.ts` verifier under node:test runs as `tsx --test`; the two that are
 *  plain scripts run as `tsx <file>`. One that mocks a module gets node's flag
 *  for it and mocks `server-only` itself; the rest get the server-only hook
 *  (lib/server-only-hook.mjs), which a module mock does not tolerate.
 *  Declared before the roster below, which calls tsCommand for the SKIP line
 *  when tsx is missing (a checkout that has not run `pnpm install` since tsx
 *  entered the lockfile crashed here on 2026-10-23 instead of skipping). */
const SERVER_ONLY_HOOK = join(HERE, "lib", "server-only-hook.mjs");
function tsFlags(file) {
  const src = readFileSync(join(HERE, file), "utf8");
  return [
    ...(/mock\.module\(/.test(src) ? ["--experimental-test-module-mocks"] : ["--import", SERVER_ONLY_HOOK]),
    ...(/from "node:test"/.test(src) ? ["--test"] : []),
  ];
}
function tsCommand(file) {
  return `npx tsx ${tsFlags(file).join(" ").replace(SERVER_ONLY_HOOK, "scripts/verify/lib/server-only-hook.mjs")} scripts/verify/${file}`;
}

const scripts = readdirSync(HERE)
  .filter((f) => (f.endsWith(".mjs") || f.endsWith(".ts")) && f !== SELF)
  .map((f) => {
    if (!f.startsWith("verify-") && !SKIPS[f]) SKIPS[f] = NOT_A_VERIFIER;
    else if (f.endsWith(".ts") && !existsSync(TSX))
      SKIPS[f] = `needs tsx, which this checkout has not installed (pnpm install): ${tsCommand(f)}`;
    return f;
  })
  .filter((f) => !process.env.ONLY || process.env.ONLY.split(",").some((s) => f.includes(s.trim())))
  .sort();

/** The rows of the table: a script, or one part of a split script. A caller's
 *  `FIXTURES=` is its own part, so a split script then runs once with it. */
function jobsFor(file) {
  const split = SPLIT[file];
  if (!split || process.env.FIXTURES) return [{ file, label: file, env: {} }];
  return split.parts.map((part) => {
    const chains = part.map((name) => split.chainOf?.[name]);
    const paused = chains.every((c) => c != null && !shownChain(c));
    return {
      file,
      label: `${file} [${part.join(",")}]`,
      env: { [split.env]: part.join(",") },
      ...(paused ? { skip: pausedReason(`every fixture in this part is on chain ${chains[0]}`) } : {}),
      ...(NO_SAMPLES && split.env === "PARTS" && part.join() === "fixtures" ? { skip: NO_SAMPLES } : {}),
    };
  });
}

// ── the dev server ──────────────────────────────────────────────────────────

async function isServing(url, timeoutMs = 3000) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

// ⚠️⚠️ ASK PATIENTLY BEFORE CONCLUDING THE PORT IS FREE. A single 3s probe is a
// liveness test, not an occupancy test: a dev server that is up but busy — a
// verifier already driving it, a cold route compiling — fails it, and the
// caller then starts a SECOND `next dev` on the same port and the same
// checkout, which is precisely the state this file's header says corrupts
// `.next`. Observed 2026-08-30 while a long verifier was mid-run. Three tries
// with a real timeout, and the answer only counts as "free" if all three agree.
async function portIsFree(url) {
  for (let i = 0; i < 3; i++) {
    if (await isServing(url, 15000)) return false;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return true;
}

let server = null;
let proxy = null;
let proxyLanes = [];

// ── the RPC proxy ───────────────────────────────────────────────────────────

async function proxyStatus() {
  try {
    const res = await fetch(`${RPC_PROXY_URL}/__count`, { signal: AbortSignal.timeout(3000) });
    const json = await res.json();
    return json?.proxy === "rpc-counting-proxy" ? json : null;
  } catch {
    return null;
  }
}

/** Start the proxy, or adopt one already on the port (started by hand, for a
 *  server started by hand). Returns false when there is nothing to forward to. */
async function startProxy() {
  const running = await proxyStatus();
  if (running) {
    proxyLanes = running.lanes;
    console.log(`· an RPC proxy is already on ${RPC_PROXY_URL} — using it (lanes ${proxyLanes.join(", ")})`);
    return true;
  }
  proxy = spawn(process.execPath, [join(HERE, "rpc-counting-proxy.mjs")], {
    cwd: ROOT,
    env: { ...process.env, ...envLocal(), PORT: String(RPC_PROXY_PORT), RPC_QUIET: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let said = "";
  proxy.stdout.on("data", (d) => (said += d));
  proxy.stderr.on("data", (d) => (said += d));
  for (let i = 0; i < 20; i++) {
    if (proxy.exitCode !== null) {
      console.log(`· no RPC proxy: ${said.trim().split("\n").at(-1) ?? `exited ${proxy.exitCode}`}`);
      proxy = null;
      return false;
    }
    const status = await proxyStatus();
    if (status) {
      proxyLanes = status.lanes;
      console.log(`· RPC proxy on ${RPC_PROXY_URL} — lanes ${proxyLanes.join(", ")}; cache ${status.cacheDir}`);
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log("· the RPC proxy did not come up within 10s; running without it");
  stopProxy();
  return false;
}

/** The server this runner starts reads its keys from `.env.local` itself, so
 *  the proxy needs the same values to forward to. Read here for the proxy
 *  only; never printed. */
function envLocal() {
  const out = {};
  try {
    for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !(m[1] in process.env)) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  } catch {
    /* no .env.local: the environment is all there is */
  }
  return out;
}

/** The variables the dev server and the verifiers read their chain URLs from,
 *  pointed at the proxy's lanes — only the lanes the proxy has an upstream
 *  for, so a chain with no key keeps the app's own "not set" error. */
function proxiedEnv() {
  const lane = (name) => (proxyLanes.includes(name) ? `${RPC_PROXY_URL}/${name}` : undefined);
  const env = {
    ALCHEMY_URL: lane("ethereum"),
    BASE_RPC_URL: lane("base"),
    ENS_RPC_URL: lane("ens"),
    SEPOLIA_RPC_URL: lane("sepolia"),
    ETHEREUM_LOGS_RPC_URL: lane("ethereum-logs"),
    BASE_BACKFILL_RPC_URL: lane("base-logs"),
  };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  return env;
}

function stopProxy() {
  if (!proxy) return;
  const p = proxy;
  proxy = null;
  try {
    p.kill("SIGTERM");
  } catch {
    /* already gone */
  }
}

async function rpcCountLines() {
  const status = await proxyStatus();
  if (!status) return ["RPC count: the proxy did not answer"];
  const t = status.totals;
  const lines = [
    `RPC through the proxy: ${t.calls} calls — ${t.replayed} replayed from cache, ${t.pinned} from the pin, ` +
      `${t.upstream} sent upstream (${t.cached} cached for next time), ${t.errors} upstream errors`,
  ];
  for (const [name, c] of Object.entries(status.lanesCount ?? {})) {
    const top = Object.entries(c.byMethod)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([m, n]) => `${m} ${n}`)
      .join(", ");
    // A lane with errors says what the upstream answered and from which host
    // (the host only: the URL carries the key).
    const outcomes = Object.entries(c.outcomes ?? {})
      .sort((x, y) => y[1] - x[1])
      .map(([k, n]) => `${k} ×${n}`);
    const errs =
      c.errors > 0 || outcomes.length
        ? `, ${c.errors} errors [${status.hosts?.[name] ?? "?"}]${outcomes.length ? ` (${outcomes.join("; ")})` : ""}`
        : "";
    lines.push(`  ${name}: ${c.calls} calls, ${c.upstream} upstream${top ? ` (${top})` : ""}${errs}`);
  }
  const pins = Object.entries(status.pins ?? {}).map(([c, h]) => `${c} ${parseInt(h, 16)}`);
  if (pins.length) lines.push(`  pinned: ${pins.join(", ")}`);
  if (t.calls === 0 && reusing)
    lines.push("  (no call reached the proxy: a server this runner did not start reads the chain on its own URLs)");
  return lines;
}

// `next dev` runs its actual server in a CHILD of the process we spawn, so
// signalling the pid alone leaves that child holding the port — a stray server
// is exactly the state that corrupts .next when the next run starts a second
// one. Spawned detached, the negative pid signals the whole process group.
function signalGroup(pid, sig) {
  try {
    process.kill(-pid, sig);
  } catch {
    /* already gone */
  }
}

// Synchronous, for the exit/signal handlers: no time to be polite there, and a
// SIGKILL to the group is the one signal nothing can decline.
function stopServer() {
  if (!server) return;
  const pid = server.pid;
  server = null;
  signalGroup(pid, "SIGKILL");
}

// The normal path: ask first, then insist, then prove the port actually let go.
async function stopServerGracefully() {
  if (!server) return;
  const pid = server.pid;
  server = null;
  signalGroup(pid, "SIGTERM");
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (!(await isServing(BASE))) {
      console.log("· dev server stopped");
      return;
    }
  }
  signalGroup(pid, "SIGKILL");
  await new Promise((r) => setTimeout(r, 1000));
  console.log(
    (await isServing(BASE))
      ? "⚠ dev server STILL serving after SIGKILL — kill it by hand"
      : "· dev server stopped (forced)",
  );
}

// The server's last lines, kept so that a death has a cause on record. On
// 2026-10-23 the server this runner started died 123 scripts into a pass
// (ERR_EMPTY_RESPONSE on a Base vault page, then refused connections) and the
// remaining 60 rows were a table of 0.3 s CRASHes that said nothing; its
// output had been discarded, so nothing said why.
const SERVER_TAIL = 30;
let serverTail = [];
let serverDeaths = [];
let serverRestarting = null;
const MAX_OLD_SPACE_MB = Number(process.env.SERVER_MAX_OLD_SPACE_MB ?? 0);
const RESTART_EVERY = Number(process.env.RESTART_EVERY ?? 0);
const PROBE_MS = Number(process.env.PROBE_MS ?? 20000);
let rowsSinceStart = 0;

function keepTail(chunk) {
  for (const line of String(chunk).split("\n")) {
    if (!line.trim()) continue;
    serverTail.push(line.trimEnd());
    if (serverTail.length > SERVER_TAIL) serverTail.shift();
  }
}

async function startServer() {
  const port = new URL(BASE).port || "3000";
  console.log(`· ${BASE} is not serving — starting next dev on :${port}`);
  const env = { ...process.env, ...proxiedEnv() };
  if (MAX_OLD_SPACE_MB > 0)
    env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --max-old-space-size=${MAX_OLD_SPACE_MB}`.trim();
  rowsSinceStart = 0;
  const child = spawn("npx", ["next", "dev", "--port", port], {
    cwd: ROOT,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server = child;
  serverTail = [];
  child.stdout.on("data", keepTail);
  child.stderr.on("data", keepTail);
  child.on("exit", (code, signal) => {
    // Stopped by this runner: `server` was cleared first. Anything else is a death.
    if (server !== child) return;
    serverDeaths.push({ code, signal, at: new Date().toISOString(), tail: serverTail.slice() });
  });

  for (let i = 0; i < 120; i++) {
    if (server === null) throw new Error("server was stopped before it came up");
    if (server.exitCode !== null) throw new Error(`next dev exited early (code ${server.exitCode})`);
    if (await isServing(BASE)) {
      console.log(`· dev server ready after ~${i}s\n`);
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("next dev did not become ready within 120s");
}

/** True when the server this runner started is no longer running. A server
 *  this runner did not start is nobody's to restart, so this is always false
 *  for it. */
function serverDied() {
  // A process a signal ended has a null exitCode and a signalCode instead.
  return server !== null && (server.exitCode !== null || server.signalCode !== null);
}

/** True when a server this runner started has a live pid and does not answer
 *  GET / twice in a row (PROBE_MS each). `next dev` restarts its own server
 *  process on its memory threshold without the wrapper pid exiting, and the new
 *  one can fail to come up (24 Oct 2026: rows 64-138 each timed out at 900 s). */
async function serverHung() {
  if (server === null || serverDied()) return false;
  for (let i = 0; i < 2; i++) {
    if (await isServing(BASE, PROBE_MS)) return false;
    if (i === 0) await new Promise((r) => setTimeout(r, 2000));
  }
  return true;
}

/** Called before each verifier: a dead or hung server is restarted, with the
 *  death and its last lines printed, so the rows after it are read against a
 *  server rather than against a refused connection. Returns the reason when the
 *  row about to run follows a restart (so the row is marked), else null. One
 *  restart at a time under a pool: workers that arrive during it wait for the
 *  same promise. */
async function ensureServer(before) {
  let reason = null;
  if (!serverRestarting) {
    let how = null;
    if (serverDied()) {
      const death = serverDeaths.at(-1);
      how = `died (${death?.signal ? `killed by ${death.signal}` : `exit code ${death?.code ?? server.exitCode}`})`;
    } else if (await serverHung()) {
      how = `hung (no answer to GET / within ${PROBE_MS} ms, twice, pid ${server.pid} alive)`;
      serverDeaths.push({ code: null, signal: null, at: new Date().toISOString(), tail: serverTail.slice() });
    } else if (server !== null && RESTART_EVERY > 0 && rowsSinceStart >= RESTART_EVERY) {
      how = `restarted on plan (every ${RESTART_EVERY} rows)`;
    }
    if (how && !serverRestarting) {
      const planned = how.startsWith("restarted on plan");
      serverRestarting = (async () => {
        console.log(`\n⚠ dev server ${how} before ${before} — its last lines:`);
        console.log(serverTail.join("\n").replace(/^/gm, "       │ "));
        if (server !== null && !serverDied()) {
          const old = server;
          server = null;
          signalGroup(old.pid, "SIGKILL");
          await new Promise((r) => setTimeout(r, 1000));
        }
        server = null;
        await startServer();
        const unhealthy = await checkDevServer(BASE);
        if (unhealthy) throw new Error(`restarted dev server is not healthy:\n${unhealthy}`);
        console.log(
          `· dev server restarted (${serverDeaths.length} death(s) this run${planned ? ", this one planned" : ""})\n`,
        );
        restartNote = `after a server restart (${how.split(" (")[0]})`;
      })().finally(() => {
        serverRestarting = null;
      });
    }
  }
  if (serverRestarting) {
    await serverRestarting;
    reason = restartNote;
  }
  if (server !== null) rowsSinceStart++;
  return reason;
}
let restartNote = null;

for (const sig of ["exit", "SIGINT", "SIGTERM", "uncaughtException"]) {
  process.on(sig, (arg) => {
    // The handler exits before node would print the error, so print it here:
    // a server that never came up left "exit 1" and nothing else (23 Oct 2026).
    if (sig === "uncaughtException") console.error(`\n✗ run-all: ${arg?.stack ?? arg}`);
    stopServer();
    stopProxy();
    if (sig !== "exit") process.exit(1);
  });
}

// ── running one verifier ────────────────────────────────────────────────────

function runOne(job) {
  const { file, label } = job;
  return new Promise((resolve) => {
    const started = Date.now();
    // ⚠️ `ONLY` IS THIS RUNNER'S OWN SELECTOR AND MUST NOT REACH A CHILD.
    // A verifier that reads `ONLY` itself to pick FIXTURES (timeline-boundary-card)
    // would get a fixture filter matching none of its fixtures, run nothing,
    // print "0/0 checks passed" and be reported as a PASS. A verifier's own
    // fixture filter now travels as `FIXTURES=`, which is handed on under the
    // name that verifier reads — the SPLIT table's `env` (`FAMILIES` for
    // event-share and wallet-links), `ONLY` for the rest; this runner's
    // selector stops here. Until 24 Oct 2026 it went as `ONLY` to every
    // script, so `FIXTURES=` on event-share or wallet-links ran the whole
    // family list and timed out at the cap with no verdict.
    //
    // ⚠️ DO NOT PICK A CHEAP SCRIPT BY ITS LINE COUNT. Measured 2026-09-12: a 66-line script ran in 2.4s, and
    // `verify-unscoped-prov.mjs` — FOUR LINES SHORTER — takes 125.7s, because a
    // short file can hold a loop over twenty routes. What a verifier costs is
    // how many pages it opens, and the only way to know is the seconds column
    // this runner already prints. Read it before choosing.
    const { ONLY: _runnerSelector, FIXTURES, ...inherited } = process.env;
    const [cmd, ...args] = file.endsWith(".ts")
      ? [TSX, ...tsFlags(file), join(HERE, file)]
      : [process.execPath, join(HERE, file)];
    // The proxied URLs go to the verifier too: a script that builds its own
    // viem client from the environment then reads through the cache like the
    // server does. One that parses .env.local itself is outside it.
    const child = spawn(cmd, args, {
      cwd: ROOT,
      env: {
        ...inherited,
        ...(proxied ? proxiedEnv() : {}),
        BASE,
        ...(FIXTURES ? { [SPLIT[file]?.env ?? "ONLY"]: FIXTURES } : {}),
        ...job.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }, TIMEOUT_MS);

    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ file: label, outcome: "CRASH", secs: (Date.now() - started) / 1000, detail: err.message, out });
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const secs = (Date.now() - started) / 1000;
      const { outcome, detail } = classifyRun({ code, signal, timedOut, out, timeoutMs: TIMEOUT_MS });
      resolve({ file: label, outcome, secs, detail, out });
    });
  });
}

// ── the run ─────────────────────────────────────────────────────────────────

console.log(`verify/run-all — ${scripts.length} script(s) against BASE=${BASE}\n`);

const reusing = !(await portIsFree(BASE));
const proxied = RPC_PROXY && (await startProxy());
if (reusing) {
  console.log(`· ${BASE} already serving — reusing it, and leaving it running`);
  if (proxied) console.log("  (its chain reads pass through the proxy only if it was started pointed at it)");
  console.log();
} else await startServer();

// ⚠️ A SERVING PORT IS NOT A WORKING SERVER. `isServing` above resolves on any
// response, 500 included, so a dev server with a corrupted `.next` passes it and
// the whole suite then runs against a box that answers nothing but errors. The
// result is a table of CRASHes with real-looking stack traces and not one fact
// about the page. That is an absence of evidence, so it is refused here rather
// than reported — see preflight.mjs for the two states and the remedy.
const unhealthy = await checkDevServer(BASE);
if (unhealthy) {
  console.error(`\n✗ NOT RUNNING THE SUITE.\n${unhealthy}\n`);
  await stopServerGracefully();
  process.exit(1);
}

/** One finished verifier's line, plus the evidence when it is not a PASS.
 *  Printed on completion rather than on start: under concurrency a "file … "
 *  written before the run would be separated from its outcome by whatever
 *  else finished in between, and the two halves would pair up wrongly. */
function report(r) {
  console.log(
    `${r.outcome.padEnd(6)} ${r.file} (${r.secs.toFixed(1)}s)${r.afterRestart ? `  [${r.afterRestart}]` : ""}`,
  );
  if (r.outcome === "PASS") return;
  if (r.outcome === "SKIP") {
    // A SKIPS entry's reason is printed by the caller; a verifier that ran and
    // skipped part of itself has its INCOMPLETE line here.
    if (r.out != null) console.log(`       ${r.detail}`);
    return;
  }
  // A table row alone cannot be acted on, so print the evidence — but print
  // the RIGHT evidence. A verifier with sixteen failures prints them as it
  // goes and its summary last, so a blind tail shows twenty-five passing
  // lines and the count, and none of what actually broke. For a FAIL the
  // evidence is the failing lines; for a CRASH it is the end of the output,
  // where the stack trace is.
  const lines = r.out.split("\n").map((l) => l.trimEnd());
  // A red line is "FAIL …" in most scripts, "✗ …" or "❌ …" in the rest
  // (verify-operator-denominator, verify-polish-batch).
  const failing = r.outcome === "FAIL" ? lines.filter((l) => /\bFAIL(ED|URE|:)?\b|[✗❌]/i.test(l)) : [];
  const shown = failing.length ? failing.slice(0, 20) : lines.filter(Boolean).slice(-25);
  console.log(shown.join("\n").replace(/^/gm, "       │ "));
  if (failing.length > 20) console.log(`       │ … and ${failing.length - 20} more failing line(s)`);
}

// ⚠️ THE POOL IS BUILT AND THE DEFAULT IS ONE, BECAUSE THE SUITE WAS MEASURED
// AND IT IS NOT READY FOR IT. The scripts are independent of each other — each
// drives its own browser — so the wall clock is waiting and a pool should halve
// it. What they are not independent of is everything behind the page: one dev
// server compiling cold routes, one backend, one Alchemy key whose 429s arrive
// as a page that renders short rather than as an error.
//
// Measured on one commit, 2026-09-12, with three of the timeline verifiers: on
// an idle machine they passed; with tsc and knip beside them, or under JOBS=2,
// one of them went red on an empty toolbar and another crashed on a control
// that had moved. None of that was the page being wrong. It was the scripts'
// waits being tight: fixed post-hydration sleeps, and waits on an element being
// VISIBLE while the shell is still animating it in. Under contention those
// windows close. A red that moves between runs costs more than the concurrency
// saves, and it teaches a reader to re-run a failure instead of believing it.
//
// `JOBS=2` (or more) is one env var away, for a selection of light scripts or a
// machine with room. The bar for moving the default is that the waits get
// fixed, meaning a wait on a control RESPONDING rather than on a timer.
const JOBS = Math.max(1, Number(process.env.JOBS ?? 1));

// Scripts that must never share a machine, whatever JOBS says — the ones whose
// reds have actually been watched moving. Membership is a MEASURED claim and
// each entry says what was seen, so raising JOBS on a selection stays safe for
// whatever is in here. They run after the pool drains, one at a time.
//
// ⚠️ AN ENTRY IS ONLY AS GOOD AS ITS MEASUREMENT, AND A FIX CAN RETIRE ONE.
// `verify-timeline-view-link.mjs` was in this map for an afternoon on the
// strength of a JOBS=2 run in which its copy-link control "resolved to hidden"
// 242 times in 120s. That was not contention: it was the stale toolbar selector
// this repo moved in `8cd7330c`, and it is fixed. Re-measured the same day with
// MEASURE=1 JOBS=2 — ALL PASS in 43.5s.
// So it is NOT quarantined, and the way back in is another measurement.
//
// `MEASURE=1` EMPTIES THIS MAP. That is the only way to take a measurement of a
// membership claim, because a quarantined script never shares a machine and so
// can never produce the evidence that would release it. It is not a speed knob:
// setting it puts every script here back into the pool and hands you the flaky
// configuration each entry below was written to avoid, with no warning at the
// point of use — the run just starts moving around. Reach for it to re-test an
// entry, read the entry first, and write down what came back.
const RUN_ALONE = process.env.MEASURE
  ? {}
  : {
      "verify-folder-reductions.mjs":
        "799 s solo on 5 Nov 2026 (ui-jobs 506), within a minute and a half of the 900 s cap: two arms of " +
        "grouped and flat reads and pages over thousands of events; shared, it runs past the cap.",
    };

/** Why the rows left are not run: a limit shared by the whole pass is spent. */
let spent = null;
const SPENT_RE = /^INCOMPLETE — the run's .* are spent/m;
async function checkSpent(r) {
  if (spent) return;
  const line = r.out?.match(SPENT_RE)?.[0];
  if (line) spent = line.replace(/^INCOMPLETE — /, "").replace(/;.*$/, "");
  else if (proxied && process.env.RPC_LIMIT) {
    const status = await proxyStatus();
    if (status?.limited) spent = `the run's ${status.limit} upstream RPC calls are spent (RPC_LIMIT)`;
  }
  if (spent) console.log(`·      ${spent}: the rows left are not run`);
}
const notRun = (job) => ({ file: job.label, outcome: "SKIP", secs: 0, detail: `not run: ${spent}` });

const results = [];
const queue = scripts.filter((f) => !RUN_ALONE[f]).flatMap(jobsFor);
const alone = scripts.filter((f) => RUN_ALONE[f]).flatMap(jobsFor);
async function worker() {
  for (;;) {
    const job = queue.shift();
    if (!job) return;
    if (spent) {
      const r = notRun(job);
      results.push(r);
      report(r);
      continue;
    }
    const skip = job.skip ?? SKIPS[job.file];
    if (skip) {
      const r = { file: job.label, outcome: "SKIP", secs: 0, detail: skip };
      results.push(r);
      report(r);
      console.log(`       ${skip}`);
      continue;
    }
    const afterRestart = await ensureServer(job.label);
    const r = await runOne(job);
    if (afterRestart) ((r.afterRestart = afterRestart), (r.detail = `${afterRestart} — ${r.detail}`));
    if (serverDied()) {
      // The server went down under this script. Whatever it reported was read
      // against a dying server, so the row says that instead of a verdict.
      r.outcome = "CRASH";
      r.detail = `the dev server died during this script — ${r.detail}`;
    }
    results.push(r);
    report(r);
    await checkSpent(r);
  }
}
console.log(
  `· ${queue.length + alone.length} row(s), ${JOBS} at a time${alone.length ? `, then ${alone.length} on their own` : ""}\n`,
);
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
// The pool has drained; these get the machine to themselves.
for (const job of alone) {
  if (spent) {
    const r = notRun(job);
    results.push(r);
    report(r);
    continue;
  }
  console.log(`·      ${job.label} — alone: ${RUN_ALONE[job.file]}`);
  if (job.skip ?? SKIPS[job.file]) {
    const r = { file: job.label, outcome: "SKIP", secs: 0, detail: job.skip ?? SKIPS[job.file] };
    results.push(r);
    report(r);
    continue;
  }
  const afterRestart = await ensureServer(job.label);
  const r = await runOne(job);
  if (afterRestart) ((r.afterRestart = afterRestart), (r.detail = `${afterRestart} — ${r.detail}`));
  if (serverDied()) {
    r.outcome = "CRASH";
    r.detail = `the dev server died during this script — ${r.detail}`;
  }
  results.push(r);
  report(r);
  await checkSpent(r);
}
// Completion order is whatever finished first; the table below is the record,
// so it reads in the order the suite is listed in rather than the order the
// machine happened to get through it.
results.sort((a, b) => a.file.localeCompare(b.file));

if (!reusing) await stopServerGracefully();
const rpcLines = proxied
  ? await rpcCountLines()
  : ["RPC count: no proxy (RPC_PROXY=0 or no upstream), the key paid whole"];
stopProxy();

// ── the table ───────────────────────────────────────────────────────────────

const w = Math.max(...results.map((r) => r.file.length), 6);
console.log(`\n${"─".repeat(w + 26)}`);
console.log(`${"script".padEnd(w)}  ${"outcome".padEnd(6)}  ${"secs".padStart(6)}  detail`);
console.log("─".repeat(w + 26));
for (const r of results) {
  const detail = r.detail.replace(/\s+/g, " ").slice(0, 90);
  console.log(`${r.file.padEnd(w)}  ${r.outcome.padEnd(6)}  ${r.secs.toFixed(1).padStart(6)}  ${detail}`);
}
console.log("─".repeat(w + 26));

const tally = (o) => results.filter((r) => r.outcome === o).length;
console.log(`\nPASS ${tally("PASS")}   FAIL ${tally("FAIL")}   CRASH ${tally("CRASH")}   SKIP ${tally("SKIP")}`);
if (serverDeaths.length) {
  // On the pass line with the RPC count: a row read against a restarted
  // server is a row to re-run alone before it is classed.
  console.log(
    `\n⚠ dev server died ${serverDeaths.length} time(s) and was restarted — at ${serverDeaths.map((d) => d.at).join(", ")}`,
  );
}
console.log(`\n${rpcLines.join("\n")}`);
if (spent) console.log(`\nINCOMPLETE — ${spent}; ${tally("SKIP")} row(s) read SKIP`);

// A spent limit is not a pass: exit 2, as a verifier that stops on one does.
const red = tally("FAIL") + tally("CRASH");
process.exit(red ? 1 : spent ? 2 : 0);
