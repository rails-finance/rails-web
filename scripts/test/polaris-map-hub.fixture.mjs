// The Polaris map page's test answer for 0xc513…acc2 (ui-jobs 931): the
// shape-2 answer (map-c513.shape2-synthetic.json) with the move groups
// rails-server's code builds over its rows (moves-server-1ba3b480.json; the
// generator gives the same groups at f7280c4e) and the map page's fields
// that code builds over the server's wallet fixture
// (hub-server-f7280c4e.json, `gen-moves-server.mjs --hub`): the protocol
// rows, and each ledger row's zap_curve_*, zap_psm and zap_conversions.
// `tokens`: USDp, GOLDp and POLAR balances at the head, SYNTHETIC (no fixture
// read them), so the address's box draws them.

/**
 * The answer, composed. `name` is the fixtures' key ("map-c513").
 * @param {any} answer
 * @param {any} moves
 * @param {any} hub
 * @param {string} name
 * @param {{ usdp: string; goldp: string; polar: string } | null} [tokens]
 */
export function composeHubAnswer(answer, moves, hub, name, tokens = null) {
  const h = hub[name] ?? { protocol_rows: [], rows: {} };
  const rows = (answer.rows ?? []).map((r) => ({ ...r, ...(h.rows[r.tx_hash] ?? {}) }));
  const out = {
    ...answer,
    rows,
    moves: moves[name],
    protocol_rows: h.protocol_rows,
  };
  if (tokens) {
    const stamp = { block: answer.head?.block ?? null, source: answer.head?.source ?? null };
    out.rollup = {
      ...answer.rollup,
      wallet_tokens: {
        usdp: { token: "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6", raw: tokens.usdp, ...stamp },
        goldp: { token: "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99", raw: tokens.goldp, ...stamp },
        polar: { token: "0x5543ca71ed8c88daf217488b1808994e080d925b", raw: tokens.polar, ...stamp },
      },
    };
  }
  return out;
}

/** The synthetic head balances the tests give c513. */
export const C513_TOKENS = {
  usdp: "18253556104813665056993",
  goldp: "3946341956775913294",
  polar: "7757532577271558962114",
};

/**
 * 0x38d7's answer (map-38d7.shape2-synthetic.json), SYNTHETIC in one place: an
 * Earn Pool deposit added to its rollup beside its two CDPs and its Floor
 * Loan, so the map has one of each.
 * @param {any} d38
 */
export function withDeposit(d38) {
  return {
    ...d38,
    rollup: {
      ...d38.rollup,
      sp_peth: {
        ...d38.rollup.sp_peth,
        raw: "1500000000000000000",
        items: [
          {
            market: "usdp",
            token_id: "7",
            peth_raw: "1500000000000000000",
            deposit_raw: "100000000000000000000",
            as_of_block: "11514790",
            as_of_tx: "0x" + "7".repeat(64),
          },
        ],
      },
    },
  };
}
