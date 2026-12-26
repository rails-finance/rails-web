// The address a saved page fixture is opened at, from the file itself.
import { readFileSync } from "node:fs";
import path from "node:path";

/** A fixture file's contents, over those of the file its `like` names.
 *  @param {string} file
 *  @returns {Record<string, any>} */
export function readFixture(file) {
  const own = JSON.parse(readFileSync(file, "utf8"));
  return own.like ? { ...readFixture(path.join(path.dirname(file), `${own.like}.json`)), ...own } : own;
}

/** The parts of a fixture's address, in order; throws where the file, and any it is like, has none.
 *  @param {string} file
 *  @param {string | string[]} keys */
export function fixtureAddress(file, keys) {
  const j = readFixture(file);
  return [keys].flat().map((k) => {
    if (j[k] == null || j[k] === "") {
      const like = j.like ? `, nor has the file it is like (${j.like}.json)` : "";
      throw new Error(
        `${path.basename(path.dirname(file))}/${path.basename(file)} has no "${k}"${like}: its page has no address`,
      );
    }
    return String(j[k]);
  });
}

/** The list as given; throws on a page whose address or query was made from a missing value.
 *  @template {{ url: string }} P
 *  @param {P[]} pages
 *  @returns {P[]} */
export function wholeAddresses(pages) {
  const bad = pages.filter((p) => /[/=-](undefined|null|NaN)(?=[/?&-]|$)/.test(p.url));
  if (bad.length) throw new Error(`a fixture page's address has a part missing: ${bad.map((p) => p.url).join(", ")}`);
  return pages;
}
