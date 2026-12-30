// check:inspector-routes finds the layer under any name a page draws it by
// (scripts/check-inspector-routes.mjs), over a small app of its own.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const SCRIPT = resolve("scripts/check-inspector-routes.mjs");
const page = (imports, tag) => `${imports}\nexport default function Page() {\n  return <${tag} />;\n}\n`;
const FILES = {
  "ui/layer.tsx": "export function ProvInspectorLayer() { return null; }\nexport function Other() { return null; }\n",
  "ui/index.ts": 'export * as Ns from "./layer";\nexport { ProvInspectorLayer as Renamed } from "./layer";\n',
  "app/plain/page.tsx": page('import { ProvInspectorLayer } from "@/ui/layer";', "ProvInspectorLayer"),
  "app/alias/page.tsx": page('import { ProvInspectorLayer as L } from "@/ui/layer";', "L"),
  "app/renamed/page.tsx": page('import { Renamed } from "@/ui";', "Renamed"),
  "app/namespace/page.tsx": page('import * as X from "@/ui/layer";', "X.ProvInspectorLayer"),
  "app/star-as/page.tsx": page('import { Ns } from "@/ui";', "Ns.ProvInspectorLayer"),
  "app/template/template.tsx": page('import { ProvInspectorLayer } from "@/ui/layer";', "ProvInspectorLayer"),
  "app/template/page.tsx": "export default function Page() { return null; }\n",
  "ui/factory.tsx":
    'import { ProvInspectorLayer } from "@/ui/layer";\nexport function pageOf() {\n  function Page() {\n    return <ProvInspectorLayer />;\n  }\n  return { title: "x", Page };\n}\n',
  "app/destructured/page.tsx":
    'import { pageOf } from "@/ui/factory";\nconst { title, Page } = pageOf();\nexport { title };\nexport default Page;\n',
  "app/destructured-as/page.tsx":
    'import { pageOf } from "@/ui/factory";\nconst { Page: Own } = pageOf();\nexport { Own as default };\n',
  "app/other/page.tsx": page('import * as X from "@/ui/layer";', "X.Other"),
};

test("every way a page can draw the layer is found, and a sibling of the layer is not", () => {
  const root = mkdtempSync(join(tmpdir(), "inspector-routes-"));
  try {
    for (const [name, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    const { stdout } = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", SCRIPT], {
      cwd: root,
      encoding: "utf8",
    });
    const found = [...stdout.matchAll(/✗ (\S+) draws the inspector/g)].map((m) => m[1]).sort();
    assert.deepEqual(found, [
      "/alias",
      "/destructured",
      "/destructured-as",
      "/namespace",
      "/plain",
      "/renamed",
      "/star-as",
      "/template",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
