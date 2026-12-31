// The warning legs a drawn timeline row (an event card inside `InTimeline`,
// spine-flank-caption.providers.tsx) stands on each side, top to
// bottom, what the row names itself on a phone, and who its spine says acted. Used by liquity-small-debt.render.mjs and small-debt-sheets.render.mjs.
export function timelineRow(html) {
  const text = (id) =>
    (html.match(new RegExp(`<span id="${id}" hidden="">(.*?)</span>`))?.[1] ?? `[no ${id}]`).replace(/<[^>]+>/g, "");
  const button = html.match(/<button[^>]*data-spine-toggle=""[^>]*>/)?.[0] ?? "";
  const ids = button.match(/aria-labelledby="([^"]*)"/)?.[1].split(" ") ?? [];
  const on = (side) =>
    html
      .split('data-spine-leg="')
      .slice(1)
      .filter((leg) => leg.startsWith(`${side}"`))
      .map((leg) => leg.match(/data-spine-leg-value="">([^<]*)</)?.[1] ?? null);
  return {
    left: on("left"),
    right: on("right"),
    phoneName: ids.map(text).join(""),
    actor: html.match(/data-spine-badge="([^"]*)"/)?.[1] ?? null,
    person: html.includes("data-spine-actor-badge"),
    line: html.match(/data-spine-dotted="([^"]*)"/)?.[1] ?? null,
  };
}
