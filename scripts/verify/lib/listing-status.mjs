// What a listing or the wallet page says of each row's status, read as it is
// drawn. A table's row holds its status twice, once in the phone's columns and
// once in the wide ones, and the stylesheet shows one of them
// (components/shared/positions-table.tsx); a card holds it once.

/** Every status word a row can draw, upper-cased: the tables'
 *  (lib/shared/positions-table-words.ts), the wallet page's
 *  (components/wallet/tables/parts.ts) and the cards'. */
export const STATUS_WORDS = [
  "OPEN",
  "DORMANT",
  "CLOSED",
  "LIQUIDATED",
  "REDEEMED",
  // A Frankencoin position the hub refused.
  "DENIED",
  // An f(x) position whose settlement was not read.
  "UNSETTLED",
  // An account not yet read from the chain: no state is recorded for it, and it
  // is never "closed" (rails-ops decision 0018).
  "NOT LOADED",
  // PWN's.
  "DEFAULTED · UNCLAIMED",
  "REPAID",
  "DEFAULTED",
  // An open position's caution words, in place of OPEN (maple- and
  // llamalend-position-card.tsx).
  "IN WITHDRAWAL QUEUE",
  "IN SOFT-LIQUIDATION",
  // The wallet page's.
  "PASSED ON",
  "AT RISK",
  "SHUT DOWN, AT RISK",
  "SHUT DOWN",
];

/** The status word of every row `rowSel` finds, in order, from the mark that is
 *  drawn at the page's width; null for a row that draws none, as every table's
 *  does between a phone and 1024px, where the word closes its first line. The words are the
 *  mark's first text, then its title. A table's title gives a tip in place of
 *  the word where the status has one, and a count of past liquidations can
 *  follow the word in the mark. */
export async function readPills(page, rowSel) {
  return page.evaluate(
    ([sel, words]) => {
      const longest = [...words].sort((a, b) => b.length - a.length);
      const wordOf = (text) => {
        const said = (text ?? "").replace(/\s+/g, " ").trim().toUpperCase();
        return longest.find((w) => said.startsWith(w) && !/^[A-Z]/.test(said.slice(w.length))) ?? null;
      };
      const firstText = (el) => {
        const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) if (texts.currentNode.data.trim()) return texts.currentNode.data;
        return null;
      };
      return [...document.querySelectorAll(sel)].map((row) => {
        const mark = [...row.querySelectorAll("[data-card-status-dot]")].find((e) => e.checkVisibility());
        return mark ? (wordOf(firstText(mark)) ?? wordOf(mark.getAttribute("title"))) : null;
      });
    },
    [rowSel, STATUS_WORDS],
  );
}

/** Where a wallet search landed: the path, the protocol its address names, the
 *  one the page's heading names, and the protocols its position rows are of.
 *  The wallet page shows one protocol at a time. */
export async function readWalletView(page) {
  return page.evaluate(() => ({
    path: window.location.pathname,
    protocol: new URLSearchParams(window.location.search).get("protocol"),
    heading: document.querySelector("[data-wallet-trail-protocol]")?.textContent?.trim() ?? null,
    rowsOf: [
      ...new Set([...document.querySelectorAll("[data-wallet-position]")].map((e) => e.getAttribute("data-family"))),
    ],
  }));
}
