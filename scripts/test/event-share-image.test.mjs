// An event's share image waits a set time for its event, then draws the card
// the link's id fills, with no figure and a short cache.
// Run: npm test
import assert from "node:assert/strict";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..") + "/").href;
// The drawing is left out: each image is its card's model, as JSON.
const drawn = "data:text/javascript,export const renderEventCard = async (m) => Response.json(m);";
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(spec, ctx, next) {
  if (spec === "@/lib/share/event-card") return { url: ${JSON.stringify(drawn)}, shortCircuit: true };
  if (!spec.startsWith("@/")) return next(spec, ctx);
  const url = ${JSON.stringify(ROOT)} + spec.slice(2);
  const ext = [".ts", ".tsx", "/index.ts"].find((x) => existsSync(fileURLToPath(url + x)));
  return next(url + (ext ?? ""), ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { eventCardFromId, eventImage } = await import(ROOT + "lib/share/event-image.ts");
const { LABELS } = await import(ROOT + "lib/aave-v3/event-label.ts");

const tx = `0x${"ab".repeat(32)}`;
const pool = `0x${"cd".repeat(20)}`;
const card = { session: "aave-v3", subject: "0x1dff…6d1f" };

test("the id gives the action and the transaction, and no figure", () => {
  assert.deepEqual(eventCardFromId(`repay:${pool}:${tx}:19`, LABELS, card), {
    ...card,
    actionLabel: "Repay",
    flows: [],
    txHash: tx,
  });
  assert.equal(eventCardFromId(`supply:${tx}:711`, LABELS, card).txHash, tx);
  assert.equal(eventCardFromId(`constructor:${tx}:1`, LABELS, card), null);
  assert.equal(eventCardFromId("supply:1", LABELS, card), null);
});

const cache = (res) => res.headers.get("cache-control");

test("a late event draws the id's card, cached briefly; one read in time is kept", async () => {
  const unread = eventCardFromId(`repay:${pool}:${tx}:19`, LABELS, card);
  const found = { ...unread, at: new Date(0), blockNumber: 1 };
  const late = await eventImage({ session: "aave-v3", unread, limitMs: 20, load: () => new Promise(() => {}) });
  assert.equal(late.status, 200);
  assert.match(cache(late), /s-maxage=300/);
  assert.deepEqual(await late.json(), unread);
  const inTime = await eventImage({ session: "aave-v3", unread, load: async () => found });
  assert.match(cache(inTime), /immutable/);
});
