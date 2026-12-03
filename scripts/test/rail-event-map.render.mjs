// Run by scripts/test/rail-map.test.mjs through tsx: the event pages' rail
// map (ui-jobs 947) for both families, rendered on the server and printed as
// JSON. Liquity V2 from the localhost fixture (SYNTHETIC rows in rails-server
// b791bc5a's shape), answered as the route answers `?tx=`: a WETH Borrow
// transaction, a wstETH Earn one, that Earn one with no summary (a route that
// predates it: no sheet), the route not served, the read failed and a hash
// the answer does not hold. Polaris
// from c513's composed answer: the bootstrap, a Swap router transaction, a
// gap answer and one the model throws on.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { LiquityEventMapTree, PolarisEventMapTree } from "./rail-event-map.tree.tsx";
import { LIQUITY_RAIL_UNSERVED, liquityRailAnswer, liquityRailTxJson } from "../../lib/liquity-v2/rail-map.ts";
import { c513 } from "./polaris-rail-map.ctx.mjs";

const LQ = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const json = JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-rail-map/sample.json", import.meta.url), "utf8"));
const txOf = (route) => json.rows.find((r) => r.routes.some((x) => x.route === route)).tx_hash;
const lq = (answer, tx, branch) => renderToString(h(LiquityEventMapTree, { address: LQ, answer, tx, branch }));
/** The route's `?tx=` answer for `tx`, with its summary or without. */
const one = (tx, summary = "ok") => liquityRailAnswer(liquityRailTxJson(json, tx, summary));
const pol = (answer, tx) => renderToString(h(PolarisEventMapTree, { address: C513, answer, tx }));
const ZAP_TX = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
const UNKNOWN = `0x${"ab".repeat(32)}`;
process.stdout.write(
  JSON.stringify({
    liquity: {
      embedBorrowBranchWeth: lq(one(txOf("borrow:WETH")), txOf("borrow:WETH"), "weth"),
      embedEarnBranchWsteth: lq(one(txOf("earn:wstETH")), txOf("earn:wstETH"), "wsteth"),
      embedEarnBranchWstethNoSummary: lq(one(txOf("earn:wstETH"), "none"), txOf("earn:wstETH"), "wsteth"),
      embedUnserved: lq(LIQUITY_RAIL_UNSERVED, txOf("borrow:WETH"), "weth"),
      embedUnread: lq(null, txOf("borrow:WETH"), "weth"),
      embedUnknown: lq(one(UNKNOWN), UNKNOWN, "weth"),
    },
    polaris: {
      embedBoot: pol(c513, BOOT_TX),
      embedZap: pol(c513, ZAP_TX),
      embedGap: pol({ ...c513, status: "incomplete", rows: null, protocol_rows: [] }, BOOT_TX),
      embedUnread: pol(null, BOOT_TX),
      // An answer the model cannot be built from: the page's try gives the
      // unread line.
      embedThrows: pol(
        Object.defineProperty({ ...c513 }, "rows", {
          get() {
            throw new Error("a malformed answer");
          },
        }),
        BOOT_TX,
      ),
    },
  }),
);
