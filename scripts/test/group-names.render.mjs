// Run by group-names.test.mjs through tsx: prints the names as JSON.
import { NAMES } from "./group-names.tree.tsx";

process.stdout.write(JSON.stringify(NAMES));
