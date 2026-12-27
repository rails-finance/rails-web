// Each protocol's tables on the wallet page: its listing's columns, the figure
// the rows are sorted by and the dollars the wallet read gives, over the page's
// `protocols` sample. The markup comes from scripts/test/wallet-tables.render.mjs,
// run through tsx. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/wallet-tables.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  ),
);
const words = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
const attr = (html, name) => new RegExp(`${name}="([^"]*)"`).exec(html)?.[1];
const cell = (row, col) => new RegExp(`<td[^>]*data-col="${col}".*?</td>`, "s").exec(row)?.[0] ?? "";
/** A cell's figure: what stands after the phone's repeat of its label. */
const figure = (html) => words(/<span(?: title="[^"]*")?>([^<]*)<\/span><\/td>/.exec(html)?.[0] ?? html);

/** A page's tables: each one's rows as [first side's dollars, second side's, the
 *  sorted figure, status], with "" for a cell or a column that is not drawn. */
const tables = (html) =>
  html
    .split(/(?=<section[^>]*data-wallet-table=)/)
    .slice(1)
    .map((t) => ({
      kind: attr(t, "data-wallet-table"),
      sort: /data-wallet-sorted[\s\S]*?<span>(Riskiest|Largest debt) first/.exec(t)?.[1] ?? null,
      rows: t
        .split(/(?=<tr[^>]*data-wallet-position=)/)
        .slice(1)
        .map((r) => [
          words(cell(r, "supplied-value")),
          words(cell(r, "debt-value")),
          figure(cell(r, "risk")),
          attr(cell(r, "status"), "title"),
        ]),
    }));
const table = (kind, sort, ...rows) => ({ kind, sort, rows });

const EXPECTED = {
  // The first row is past its liquidation line; the second holds USDC
  // that backs nothing, which its dollars count and the total does not.
  "aave-v3": [
    table(
      "aave-v3",
      "Riskiest",
      ["≈ $162K", "≈ $140K", "0.98", "At risk"],
      ["≈ $421K", "≈ $241K", "1.36", "Open"],
      ["Peak supplied", "Peak debt", "—", "Closed"],
    ),
  ],
  // A supply alone has no LTV, and a row whose read failed says why.
  morpho: [
    table(
      "morpho",
      "Riskiest",
      ["", "", "87.7%", "At risk"],
      ["", "", "62.0%", "Open"],
      ["Supplied", "", "—", "Open"],
      ["", "", "—", "Open"],
      ["Peak collateral", "Peak debt", "—", "Liquidated"],
    ),
  ],
  "aave-v4": [
    table(
      "aave-v4",
      "Riskiest",
      ["≈ $147K", "≈ $101K", "1.09", "Open"],
      ["≈ $247K", "≈ $92K", "2.14", "Open"],
      ["", "", "—", "Closed"],
    ),
  ],
  // The second account lends: its dollars are the loan's, and it is no dust.
  "compound-v3": [
    table(
      "compound-v3",
      "Riskiest",
      ["≈ $319K", "≈ $182K", "1.44", "Open"],
      ["≈ $46.9K", "", "—", "Open"],
      ["Peak supplied", "Peak debt", "—", "Closed"],
    ),
  ],
  "compound-v2": [table("compound-v2", null, ["≈ $102K", "≈ $40.1K", "", "Open"])],
  spark: [table("spark", null, ["≈ $398K", "≈ $187K", "1.69", "Open"])],
  fluid: [
    table(
      "fluid",
      "Riskiest",
      ["", "", "87.1%", "Open"],
      ["", "", "50.4%", "Open"],
      ["Peak collateral", "Peak debt", "—", "Closed"],
    ),
  ],
  makerdao: [
    table(
      "makerdao",
      "Riskiest",
      ["≈ $223K", "≈ $149K", "150.4%", "Open"],
      ["≈ $1.35M", "≈ $502K", "269.5%", "Open"],
      ["—", "<$1", "—", "Open"],
      ["Peak collateral", "Peak debt", "—", "Closed"],
    ),
  ],
  dolomite: [table("dolomite", "Largest debt", ["≈ $75.7K", "≈ $28.8K", "", "Open"], ["≈ $24.4K", "", "", "Open"])],
  moonwell: [table("moonwell", null, ["≈ $35.4K", "≈ $11.2K", "", "Open"])],
  "liquity-v1": [
    table(
      "liquity-v1",
      null,
      ["≈ $693K", "≈ $305K", "227.2%", "Open"],
      ["Peak collateral", "Peak debt", "—", "Closed"],
    ),
    table("liquity-v1-deposit", null, ["≈ $80.4K", "≈ $1.72K", "", "Open"]),
    table("liquity-v1-stake", null, ["", "≈ $267", "", "Open"]),
  ],
  // Every Ebisu branch was shut down and its pool emptied: no dollars, no ratio.
  ebisu: [
    table(
      "ebisu",
      null,
      ["—", "≈ $61K", "", "Shut down"],
      ["—", "≈ $41K", "", "Shut down"],
      ["Peak collateral", "Peak debt", "", "Closed"],
    ),
    table("fork-deposit", null, ["", "", "", "Shut down"], ["Deposited", "Collateral paid in", "", "Closed"]),
  ],
  asymmetry: [
    table(
      "asymmetry",
      "Riskiest",
      ["≈ $31.8K", "≈ $27.4K", "86.2%", "Open"],
      ["≈ $98.1K", "≈ $71K", "72.4%", "Open"],
      ["≈ $205K", "≈ $120K", "58.6%", "Open"],
      ["Peak collateral", "Peak debt", "—", "Closed"],
    ),
    table("fork-deposit", null, ["", "", "", "Open"], ["Deposited", "Collateral paid in", "", "Closed"]),
  ],
  // The first loan's dollars count what the AMM has converted.
  llamalend: [
    table(
      "llamalend",
      "Riskiest",
      ["≈ $52.8K", "≈ $48.9K", "2.1%", "In soft-liquidation"],
      ["≈ $122K", "≈ $71K", "41.2%", "Open"],
      ["—", "—", "—", "Open"],
      ["", "", "—", "Closed"],
    ),
  ],
  fx: [
    table(
      "fx",
      "Largest debt",
      ["≈ $81.8K", "", "", "Open"],
      ["≈ $60.8K", "", "", "Open"],
      ["—", "", "", "Not loaded."],
      ["", "", "", "Closed"],
    ),
  ],
  frankencoin: [
    table(
      "frankencoin",
      "Largest debt",
      ["", "", "", "Open"],
      ["", "", "", "Open"],
      ["Peak collateral", "", "", "Denied"],
    ),
  ],
};

test("each protocol's page draws its tables, with no card left over", () => {
  assert.deepEqual(Object.keys(got.pages), Object.keys(EXPECTED));
  for (const [slug, want] of Object.entries(EXPECTED)) {
    assert.deepEqual(tables(got.pages[slug]), want, slug);
    assert.doesNotMatch(got.pages[slug], /<div[^>]*data-wallet-position=/, slug);
  }
});

test("a supply that backs nothing is named in the tip on the dollars", () => {
  assert.match(got.pages["aave-v3"], /title="[^"]*\$25,000\.00 of it backs no borrowing\."/);
});

test("a position the later read found empty reads Closed, and says when", () => {
  const [t] = tables(got.emptied);
  assert.deepEqual(t.rows, [["", "", "", "It held nothing at block 26,723,900."]]);
});

test("a Base row keeps its card", () => {
  assert.deepEqual(tables(got.base), []);
  assert.match(got.base, /data-wallet-position=/);
});

test("a vault owing dust reads as owing it", () => {
  const row = got.pages.makerdao.split(/(?=<tr[^>]*data-wallet-position=)/).find((r) => r.includes('"29077"'));
  assert.match(words(cell(row, "debt")), /<0\.0+1 DAI/);
});

test("an ended position whose highest amounts are not recorded says so on its dash", () => {
  for (const slug of ["fx", "llamalend"]) {
    const row = got.pages[slug].split(/(?=<tr[^>]*data-wallet-position=)/).at(-1);
    for (const col of ["supplied", "debt"])
      assert.match(
        cell(row, col).replace(/&#x27;/g, "'"),
        /title="An ended position's highest amounts are not recorded here\."/,
        `${slug} ${col}`,
      );
  }
});

test("an ended position's dash tells a recorded zero from an amount not recorded", () => {
  const tip = (html, col) =>
    cell(html, col)
      .replace(/&#x27;/g, "'")
      .match(/title="([^"]*)"/)?.[1];
  const row = (html) => html.split(/(?=<tr[^>]*data-wallet-position=)/).at(-1);
  assert.equal(tip(row(got.noDebt), "debt"), "There was none.");
  assert.equal(tip(row(got.debtUnread), "debt"), "Not recorded here.");
  for (const col of ["supplied", "debt"])
    assert.equal(tip(row(got.noPeaks), col), "An ended position's highest amounts are not recorded here.");
  for (const col of ["supplied", "debt"])
    assert.equal(tip(row(got.passedOn), col), "Not shown: the highest amounts include its later holder's.");
});

test("a position with no page is a row with no link", () => {
  assert.equal(tables(got.noPage)[0].rows.length, 1);
  const row = got.noPage
    .split(/(?=<tr[^>]*data-wallet-position=)/)
    .at(-1)
    .split("</tr>")[0];
  assert.doesNotMatch(row, /data-row-link|data-row-cover|href="#"/);
});
