// Run by scripts/test/lido-claimable.test.mjs through tsx: the overview's and the requests' text, by case.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClaimableTree } from "./lido-claimable.tree.tsx";

const text = (pays) =>
  renderToStaticMarkup(h(ClaimableTree, { pays }))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
process.stdout.write(JSON.stringify({ read: text([3, 2]), part: text([3, null]), none: text([null, null]) }));
