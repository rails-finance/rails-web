// Run by scripts/test/event-row-map-item.test.mjs through tsx (the menu is
// .tsx and imports through `@/`): the ⋮'s Show on the map row (ui-jobs 887),
// unchecked and checked, printed as JSON with the toggle count after a choose.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EventRowMapItem } from "@/components/shared/event-card-menu";

const calls = { close: 0, toggle: 0 };
const map = (checked) => ({ kind: "Zap buy", checked, toggle: () => calls.toggle++ });
const close = () => calls.close++;
const off = EventRowMapItem({ map: map(false), close });
off.props.onClick();
process.stdout.write(
  JSON.stringify({
    off: renderToStaticMarkup(h(EventRowMapItem, { map: map(false), close })),
    on: renderToStaticMarkup(h(EventRowMapItem, { map: map(true), close })),
    calls,
  }),
);
