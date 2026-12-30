// Prints the read stamp's receipt for read-stamp-words.test.mjs.
import "./market-loaders.mjs";

const { readStampProv } = await import("@/components/shared/read-stamp");

const info = readStampProv({
  chainId: 1,
  block: 5,
  at: 5,
  what: "Every figure",
  contracts: [{ name: "A", address: "0x0000000000000000000000000000000000000001", reads: "a()" }],
});
console.log(JSON.stringify(info));
