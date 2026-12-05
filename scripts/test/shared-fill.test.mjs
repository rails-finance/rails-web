// Concurrent cache misses share one read (lib/sources/chain/shared-fill.ts,
// ui-jobs 971), with `next/server`'s `after` stubbed and the reader stubbed.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// shared-fill.ts imports "./read-scope" without an extension, as the app's
// bundler resolves it, and `after` from next/server, stubbed here to record
// what it was handed.
const hook = `
export async function resolve(spec, ctx, next) {
  if (spec === "./read-scope") return next("./read-scope.ts", ctx);
  if (spec === "next/server") return { url: "stub:next-server", shortCircuit: true };
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url === "stub:next-server")
    return {
      format: "module",
      shortCircuit: true,
      source: "export function after(fn) { (globalThis.__afterCalls ??= []).push(fn); }",
    };
  return next(url, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { sharedFill } = await import("../../lib/sources/chain/shared-fill.ts");
const { withReadDeadline, currentReadSignal } = await import("../../lib/sources/chain/read-scope.ts");

/** A reader that answers when told to, counting its calls. */
function stubReader() {
  const r = { calls: 0, release: () => {}, fail: () => {} };
  r.read = () => {
    r.calls += 1;
    return new Promise((resolve, reject) => {
      r.release = resolve;
      r.fail = reject;
    });
  };
  return r;
}

test("N concurrent misses make one read and all get its answer", async () => {
  const reader = stubReader();
  const waits = Array.from({ length: 8 }, () => sharedFill("dir:8453", reader.read));
  await Promise.resolve();
  reader.release({ rows: 505 });
  const answers = await Promise.all(waits);
  assert.equal(reader.calls, 1);
  assert.ok(answers.every((a) => a.rows === 505));
});

test("the entry clears on success: the next miss reads again", async () => {
  const reader = stubReader();
  const first = sharedFill("dir:1", reader.read);
  await Promise.resolve();
  reader.release("a");
  await first;
  const second = sharedFill("dir:1", reader.read);
  await Promise.resolve();
  reader.release("b");
  assert.equal(await second, "b");
  assert.equal(reader.calls, 2);
});

test("the entry clears on failure, and every waiter sees the failure", async () => {
  const reader = stubReader();
  const a = sharedFill("dir:fail", reader.read);
  const b = sharedFill("dir:fail", reader.read);
  await Promise.resolve();
  reader.fail(new Error("gateway 500"));
  await assert.rejects(a, /gateway 500/);
  await assert.rejects(b, /gateway 500/);
  const again = sharedFill("dir:fail", reader.read);
  await Promise.resolve();
  reader.release("ok");
  assert.equal(await again, "ok");
  assert.equal(reader.calls, 2);
});

test("different keys read separately", async () => {
  const base = stubReader();
  const eth = stubReader();
  const a = sharedFill("dir:base", base.read);
  const b = sharedFill("dir:eth", eth.read);
  await Promise.resolve();
  base.release("base");
  eth.release("eth");
  assert.deepEqual(await Promise.all([a, b]), ["base", "eth"]);
  assert.equal(base.calls + eth.calls, 2);
});

test("the read is handed to after(), and it settles with the fill", async () => {
  globalThis.__afterCalls = [];
  const reader = stubReader();
  const fill = sharedFill("dir:after", reader.read);
  assert.equal(globalThis.__afterCalls.length, 1);
  await Promise.resolve();
  reader.release("kept");
  await fill;
  await globalThis.__afterCalls[0]();
});

test("a fill started inside a render's deadline scope runs outside it", async () => {
  let seen = "unset";
  const answer = await withReadDeadline(
    1000,
    () =>
      sharedFill("dir:scope", async () => {
        seen = currentReadSignal();
        return "read";
      }),
    () => "late",
  );
  assert.equal(answer, "read");
  assert.equal(seen, undefined);
});
