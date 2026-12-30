// Run by scripts/test/figure-text.test.mjs through tsx: the letter drawn where a
// token has no icon, in a card and as a control.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnknownTokenSvg } from "@/components/shared/unknown-token-svg";

globalThis.React = React;
const letter = (clickProps) =>
  renderToStaticMarkup(React.createElement(UnknownTokenSvg, { symbol: "WETH", clickProps }));
console.log(JSON.stringify({ still: letter(), pressable: letter({ role: "button" }) }));
