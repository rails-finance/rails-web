// Run by scripts/test/event-row-map-item.test.mjs through tsx (the menu is
// .tsx and imports through `@/`): the ⋮'s Show on the map row (ui-jobs 887),
// unchecked and checked, with the toggle count after a choose, and the ⋮'s
// rows without and with a map provider, and with the Polaris map page's
// link (ui-jobs 940), printed as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EventCardMenuRows,
  EventRowLinkContext,
  EventRowMapContext,
  EventRowMapItem,
} from "@/components/shared/event-card-menu";
import { RAIL_MAP_ROW_LINK } from "@/lib/polaris/rail-map";
import { polarisMapTxHref } from "@/lib/polaris/routes";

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
    linked: renderToStaticMarkup(
      h(
        EventRowMapContext.Provider,
        { value: map(false) },
        h(
          EventRowLinkContext.Provider,
          {
            value: {
              ...RAIL_MAP_ROW_LINK,
              href: polarisMapTxHref(
                "0xC513fb4b979f1cefc43682ca7ab4a19cee1cacc2",
                "0x5C504ED432CB51138BCF09AA5E8A410DD4A1E204EF84BFED1BE16DFBA1B22060",
              ),
            },
          },
          rows,
        ),
      ),
    ),
  }),
);
