// capture — writes the live answers scripts/test/liquidation-next-aave.test.mjs
// reads (rails-ops ui-jobs 908, phase B): five loads against rails-server's
// at-block routes, one per family, each kept whole with a `_capture` header
// (the URL and the time it answered). Not run by npm test.
//
//   RAILS_API_URL=… API_BEARER_TOKEN=… V4_BLOCK=<Ethereum block> \
//     node scripts/fixtures/liquidation-next-aave/capture.mjs
//
// The two values come from the caller's environment; this script reads no
// env file. The wallets are the repo's own fixtures' (capture-aave-config-
// changes.mjs, aave-v3-optimism.test.mjs, gate/roster.json, the V4 lifetime
// flows fixture). The five files beside it were captured live on 29 Nov 2026
// (by ops, the token kept off this machine). The Optimism
// file replaces the 11 Nov read the phase B draft reused. A `.shaped.json`
// file is derived from one of them for a case the live answer lacks, and its
// `_capture` names the fields changed.
import { writeFileSync } from "node:fs";

const base = process.env.RAILS_API_URL;
const token = process.env.API_BEARER_TOKEN;
const v4Block = process.env.V4_BLOCK;
if (!base || !token || !v4Block) throw new Error("RAILS_API_URL, API_BEARER_TOKEN and V4_BLOCK must be set");

const LOADS = [
  ["core-0xfb93.json", "/api/at-block/aave-v3/position?market=core&wallet=0xfb9395e0b216823c9a60d5dfcb8c6ef458232a71"],
  [
    "arbitrum-0x2012.json",
    "/api/at-block/aave-v3/position?market=arbitrum&wallet=0x2012395e71a4af2e621d522b175f6c29232398db",
  ],
  ["optimism-0xb32c.json", "/api/at-block/aave-v3-optimism/position?wallet=0xb32cb14f2a5b17d1f1343749e302316be5133321"],
  [
    "v4-ethereum-0x0fc9.json",
    `/api/at-block/aave-v4/spoke-position?spoke=0x94e7a5dcbe816e498b89ab752661904e2f56c485&wallet=0x0fc9b8b7a341da6b41638c2f58cd1509bfa0afd3&block=${v4Block}`,
  ],
  [
    "spark-0x79af.json",
    "/api/at-block/aave-v3/position?market=spark&wallet=0x79afe1676d49833ebe34302ac4a9f399454f17aa",
  ],
];

const dir = new URL(".", import.meta.url).pathname;
for (const [file, path] of LOADS) {
  const res = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const body = await res.json();
  const out = { _capture: { url: path, at: new Date().toISOString(), shaped: false }, ...body };
  writeFileSync(`${dir}${file}`, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${file}  ${path}`);
}
