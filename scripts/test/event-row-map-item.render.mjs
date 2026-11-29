// Run by scripts/test/event-row-map-item.test.mjs through tsx (the menu is
// .tsx and imports through `@/`): the ⋮'s Show on the map row (ui-jobs 887),
// unchecked and checked, with the toggle count after a choose, and the ⋮'s
// rows without and with a map provider, printed as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EventCardMenuRows, EventRowMapContext, EventRowMapItem } from "@/components/shared/event-card-menu";

const calls = { close: 0, toggle: 0 };
const map = (checked) => ({ kind: "Zap buy", checked, toggle: () => calls.toggle++ });
const close = () => calls.close++;
const off = EventRowMapItem({ map: map(false), close });
off.props.onClick();
const rows = h(EventCardMenuRows, {
  shareHref: "/sepolia/polaris/peth/0xabc/event/e1",
  txHash: "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060",
  close: () => {},
  closeToTrigger: () => {},
});
process.stdout.write(
  JSON.stringify({
    off: renderToStaticMarkup(h(EventRowMapItem, { map: map(false), close })),
    on: renderToStaticMarkup(h(EventRowMapItem, { map: map(true), close })),
    calls,
    bare: renderToStaticMarkup(rows),
    mapped: renderToStaticMarkup(h(EventRowMapContext.Provider, { value: map(true) }, rows)),
  }),
);
