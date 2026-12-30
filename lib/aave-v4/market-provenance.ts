// Aave V4 markets provenance (ui-jobs 548): the receipts for the markets
// roster, a spoke's page, a spoke reserve's page and the Hubs page.
// ----------------------------------------------------------------------------
// Two sources, named in every via line:
// - STORED: `GET /api/aave-v4/hubs` (Ethereum) and `GET /api/aave-v4-base/reserves`
//   (Base), the hub's lines per spoke as rails-server's Aave V4 refresher read them
//   from the hub contracts each cycle (getSpokeConfig, getSpokeAddedAssets,
//   getSpokeTotalOwed) and stored at its block: class `indexed`. A dollar figure
//   prices the amount at an on-chain read (`oracle`), named with its block.
// - HEAD: `GET /api/at-block/aave-v4/reserve`, one Multicall3 of the spoke, its
//   oracle and the hub at the head block, kept 30 s by rails-server: class `state`,
//   and a figure valued at the spoke oracle's price is `oracle`.
// Aave calls the hub's supply "added assets"; the page says Supplied and the
// receipt names the call. Contract names and explorer links live here, never on
// the page.

import { V4_MARKET_NOTES, V4_PARAM_NOTES, V4_POSITION_NOTES } from "@/lib/aave-v4/receipt-notes";
import { amountText } from "@/lib/shared/shown-usd";
import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import type { PricedSum, V4Price, V4ReserveFigures } from "@/lib/aave-v4/markets";
import { aaveV4UsdReceipt, type AaveV4UsdRow } from "@/lib/aave-v4/usd-receipt";
import { aaveV4NoPriceLine } from "@/lib/aave-v4/price-notes";
import { APY_FORMULA, COMPOUNDED, rateFraction } from "@/lib/aave-v4/rates";

const STORED_ETH = "GET /api/aave-v4/hubs";
const STORED_BASE = "GET /api/aave-v4-base/reserves";
const HEAD = "GET /api/at-block/aave-v4/reserve";
const HOLDERS = "GET /api/aave-v4/reserve-holders";
const HISTORY = "GET /api/aave-v4/hub-asset-history";

const n = (v: number) => v.toLocaleString("en-US");

export interface StoredCoords {
  chainId: 1 | 8453;
  block: number | null;
}

const storedLane = (c: StoredCoords) => (c.chainId === 8453 ? STORED_BASE : STORED_ETH);
const atStored = (c: StoredCoords) => (c.block != null ? ` at block ${n(c.block)}` : "");

/** The read stamp over a stored payload. */
export function storedStampProv(c: StoredCoords, what: string, at: number | null): Provenance {
  const time = at == null ? "" : ` (${new Date(at * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC)`;
  return {
    kind: "chain",
    pclass: "indexed",
    source: { block: c.block ?? undefined },
    summary: `${what} comes from rails-server's store of the hub contracts, read${atStored(c)}${time} by its Aave V4 refresher. The stamp shows the time of that read.`,
    via: `${storedLane(c)} · hub getSpokeConfig, getSpokeAddedAssets, getSpokeTotalOwed per spoke, stored each cycle`,
  };
}

// ── Stored figures (roster, Hubs) ────────────────────────────────────────────

/** A count of a spoke's reserves. */
export const reserveCountProv = (spoke: string, count: number, c: StoredCoords): Provenance => ({
  kind: "chain",
  words: V4_MARKET_NOTES.assetCount,
  pclass: "indexed",
  source: { block: c.block ?? undefined },
  summary: `${spoke} reserves. ${count} in all, one per token and hub the spoke draws that token from, each a line the hub keeps for the spoke${atStored(c)}.`,
  via: `${storedLane(c)} · one line per (hub, asset, spoke) · counted`,
});

/** A count of a hub's assets. */
export const hubAssetCountProv = (hub: string, count: number, c: StoredCoords): Provenance => ({
  kind: "chain",
  words: V4_MARKET_NOTES.hubAssetCount,
  pclass: "indexed",
  source: { block: c.block ?? undefined },
  summary: `${hub} hub assets. ${count} in all, each an asset the hub holds for at least one spoke's credit line${atStored(c)}.`,
  via: `${storedLane(c)} · distinct assets over the hub's lines · counted`,
});

/** A spoke's open positions. */
export const positionsProv = (spoke: string, c: StoredCoords): Provenance => ({
  kind: "derived",
  words: V4_MARKET_NOTES.positions,
  pclass: "indexed",
  summary: `Open positions on ${spoke}. The wallets with a balance on the spoke in rails-server's position table, each read from the spoke at the block of its last refresh.`,
  via: `${storedLane(c)} · ${c.chainId === 8453 ? "aave_v4_base_position_chain" : "aave_v4_spoke_position_chain"} · counted per spoke`,
});

/** A hub's open positions: those on the spokes whose collateral sits in it. */
export const hubPositionsProv = (hub: string, c: StoredCoords): Provenance => ({
  kind: "derived",
  words: V4_MARKET_NOTES.hubPositions,
  pclass: "indexed",
  summary: `Open positions on the ${hub} hub. The wallets on the spokes whose collateral sits in it, from rails-server's position table, each read from its spoke at the block of its last refresh.`,
  via: `${storedLane(c)} · position table · counted per home hub`,
});

/** The read a price comes from, as a via line names it. */
const priceRead = (source: V4Price["source"]): string =>
  source === "chainlink"
    ? "Chainlink X/USD"
    : source === "chainlink-eth-derived"
      ? "Chainlink X/ETH × ETH/USD"
      : source === "pendle-twap"
        ? "Pendle PT TWAP"
        : "spoke oracle getReservePrice";
/** The reads a sum's prices come from, each named once. */
const priceReads = (sum: PricedSum): string => {
  const reads = [...new Set(sum.rows.map((r) => priceRead(r.price.source)))];
  return reads.length > 0 ? reads.join(", ") : "spoke oracle getReservePrice";
};

/** A sum's rows as the receipt reads them: one per asset, its tokens and its on-chain price. */
const sumRows = (sum: PricedSum, amountNote: string): AaveV4UsdRow[] =>
  sum.rows.map((r) => ({
    symbol: r.symbol,
    address: r.underlying,
    amount: r.tokens,
    amountNote,
    price: { usd: r.price.usd, source: r.price.source, block: r.price.block, oracle: r.price.oracle },
    exact: { amount: r.digits, price: r.price.digits },
  }));

/** A USD total's receipt: the scope's words, then each asset's tokens × its
 *  on-chain price, summed (lib/aave-v4/usd-receipt.ts);
 *  where an asset has no on-chain price, no figure and the asset named. Long
 *  sums list every asset by value, those under a cent behind the dust control. */
function sumReceipt(
  words: ReceiptNote,
  base: Pick<Provenance, "summary" | "via" | "source" | "contract">,
  sum: PricedSum,
  amountNote: string,
  /** The block the amounts stand at, named beside the prices' where they differ. */
  balanceBlock?: number | null,
): Provenance {
  if (sum.usd == null)
    return { kind: "derived", ...base, summary: `${base.summary} ${capital(aaveV4NoPriceLine(sum.unpriced))}.` };
  const r = aaveV4UsdReceipt({
    what: "",
    words,
    rows: sumRows(sum, amountNote),
    face: "compact",
    via: base.via ?? "",
    byValue: sum.rows.length > 3,
    balanceBlock,
  });
  if (!r || r.prov == null) return { kind: "derived", words, ...base };
  const tail = r.prov.summary.replace(/^: /, "");
  // The scope's words, then what the rows add.
  const summary = [base.summary, capital(tail)].join(" ");
  return {
    kind: "chain-derived",
    pclass: "oracle",
    words,
    ...base,
    summary,
    formula: r.prov.formula,
    inputs: r.prov.inputs,
  };
}
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A total of stored amounts valued in USD: a spoke's or a hub's supplied or borrowed. */
export function storedValueProv(
  side: "supplied" | "borrowed",
  scope: string,
  c: StoredCoords,
  sum: PricedSum,
): Provenance {
  const getter = side === "supplied" ? "getSpokeAddedAssets" : "getSpokeTotalOwed";
  const words =
    side === "supplied"
      ? "What suppliers have added (Aave's added assets)"
      : "What borrowers owe, drawn and premium, with interest";
  return sumReceipt(
    side === "supplied" ? V4_MARKET_NOTES.suppliedAll : V4_MARKET_NOTES.borrowedAll,
    {
      source: { block: c.block ?? undefined },
      summary: `${scope} ${side}. ${words}, from the hub's line for each spoke and asset${atStored(c)}, each asset's amount valued at its on-chain price, then added up.`,
      via: `${storedLane(c)} · hub ${getter}(assetId, spoke) per line · × ${priceReads(sum)} · summed`,
    },
    sum,
    `the hub's ${getter}, stored, over its lines`,
    c.block,
  );
}

/** A token amount's receipt, revalued in USD at its on-chain price: the
 *  amount × the price as shown, to the cent (lib/aave-v4/usd-receipt.ts). */
/** `c`, where the amount is a stored line's. */
export function pricedAmountProv(
  amount: Provenance,
  symbol: string,
  p: V4Price | null,
  c: StoredCoords | undefined,
  tokens: number,
): Provenance {
  if (!p) return amount;
  const [head, ...rest] = amount.summary.split(". ");
  const body = rest.join(". ");
  const r = aaveV4UsdReceipt({
    what: "",
    words: amount.words ?? V4_POSITION_NOTES.worth,
    rows: [
      {
        symbol,
        amount: tokens,
        amountNote: amount.via ?? "",
        price: { usd: p.usd, source: p.source, block: p.block, oracle: p.oracle },
      },
    ],
    face: "compact",
    via: "",
  });
  const inputs = r?.prov
    ? r.prov.inputs?.map((i) => (i.label.endsWith(" amount") && c ? { ...i, pclass: "indexed" as const } : i))
    : undefined;
  return {
    ...amount,
    kind: "chain-derived",
    pclass: "oracle",
    summary: `${head}, in USD. ${body} Valued at its on-chain price, to the cent.`,
    via: `${amount.via} · × ${priceRead(p.source)}`,
    formula: r?.prov?.formula ?? "amount × price",
    ...(inputs ? { inputs } : {}),
  };
}

const STORED_NOTES = {
  supplied: V4_MARKET_NOTES.supplied,
  borrowed: V4_MARKET_NOTES.borrowed,
  liquidity: V4_MARKET_NOTES.liquidity,
  "add cap": V4_MARKET_NOTES.capSupply,
  "draw cap": V4_MARKET_NOTES.capBorrow,
};

/** One stored token amount of a hub asset or a credit line. */
export function storedAmountProv(
  what: "supplied" | "borrowed" | "liquidity" | "add cap" | "draw cap",
  scope: string,
  c: StoredCoords,
): Provenance {
  const via: Record<typeof what, string> = {
    supplied: "hub getSpokeAddedAssets(assetId, spoke)",
    borrowed: "hub getSpokeTotalOwed(assetId, spoke)",
    liquidity: "Σ getSpokeAddedAssets − Σ getSpokeTotalOwed",
    "add cap": "hub getSpokeConfig(assetId, spoke).addCap",
    "draw cap": "hub getSpokeConfig(assetId, spoke).drawCap",
  };
  const words: Record<typeof what, string> = {
    supplied: "the tokens suppliers have added (Aave's added assets)",
    borrowed: "the tokens borrowers owe, drawn and premium, with interest",
    liquidity: "supplied less borrowed: the tokens the hub holds undrawn",
    "add cap": "the most the hub takes in from this spoke, in whole tokens: the hub's add cap",
    "draw cap": "the most this spoke can draw from the hub, in whole tokens: the hub's draw cap",
  };
  const label: Record<typeof what, string> = {
    supplied: "supplied",
    borrowed: "borrowed",
    liquidity: "liquidity",
    "add cap": "supply cap",
    "draw cap": "borrow cap",
  };
  return {
    kind: what === "liquidity" ? "chain-derived" : "chain",
    words: STORED_NOTES[what],
    pclass: "indexed",
    source: { block: c.block ?? undefined },
    summary: `${scope}, ${label[what]}. ${words[what][0].toUpperCase()}${words[what].slice(1)}${atStored(c)}.${what === "liquidity" ? ` ${ESTIMATE}` : ""}`,
    via: `${storedLane(c)} · ${via[what]}`,
  };
}

/** The stored hub figures that stand in for a head read. */
const ESTIMATE = "An estimate from stored totals; each spoke's reserve page reads the exact figure at the head.";

/** A stored ratio: utilization, or credit used. */
export function storedRatioProv(
  what: "utilization" | "credit used",
  scope: string,
  c: StoredCoords,
  of: { borrowed: number | null; most: number | null; symbol: string },
): Provenance {
  const row = (label: string, v: number | null, note: string): ProvInput => ({
    label,
    value: v == null ? "not read" : `${amountText(v)} ${of.symbol}`,
    kind: "chain",
    pclass: "indexed",
    note,
  });
  return {
    kind: "chain-derived",
    words: what === "utilization" ? V4_MARKET_NOTES.utilizationStored : V4_MARKET_NOTES.creditUsed,
    pclass: "indexed",
    source: { block: c.block ?? undefined },
    summary:
      what === "utilization"
        ? `${scope}, utilization. Borrowed ÷ supplied over the hub's spokes${atStored(c)}.`
        : `${scope}, credit used. What the spoke owes the hub ÷ the borrow cap the hub set for it (the hub's draw cap)${atStored(c)}.`,
    via: `${storedLane(c)} · ${what === "utilization" ? "Σ getSpokeTotalOwed ÷ Σ getSpokeAddedAssets" : "getSpokeTotalOwed ÷ getSpokeConfig.drawCap"}`,
    ...(what === "utilization"
      ? {
          formula: "borrowed ÷ supplied",
          inputs: [
            row("borrowed", of.borrowed, "getSpokeTotalOwed, over the hub's spokes"),
            row("supplied", of.most, "getSpokeAddedAssets, over the hub's spokes"),
          ],
        }
      : {
          formula: "owed ÷ draw cap",
          inputs: [
            row("owed", of.borrowed, "getSpokeTotalOwed"),
            row("draw cap", of.most, "getSpokeConfig.drawCap, whole tokens"),
          ],
        }),
  };
}

/** A stored hub rate: the borrow APY (from the drawn rate), the supply APY,
 *  the liquidity fee. `apr` is the stored rate a year the APY derives from. */
export function storedRateProv(
  what: "borrow APY" | "supply APY" | "liquidity fee",
  scope: string,
  c: StoredCoords,
  apr?: number | null,
): Provenance {
  if (what === "borrow APY")
    return {
      kind: "chain-derived",
      words: V4_MARKET_NOTES.borrowRate,
      pclass: "indexed",
      summary: `${scope}, borrow APY. The drawn rate the hub set for the asset when it last accrued interest, the same for every spoke drawing it, ${COMPOUNDED}. Borrowers pay it plus a premium set by their collateral's risk.`,
      via: `${storedLane(c)} · hub UpdateAsset log · drawnRate ÷ 10^27, compounded`,
      formula: APY_FORMULA,
      inputs: [
        {
          label: "drawn rate",
          ...(apr != null ? { value: rateFraction(apr) } : {}),
          kind: "chain",
          pclass: "indexed",
          note: "the hub's drawnRate ÷ 10^27, a year",
        },
        { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
      ],
    };
  if (what === "liquidity fee")
    return {
      kind: "chain",
      words: V4_MARKET_NOTES.fee,
      pclass: "indexed",
      summary: `${scope}, liquidity fee. The share of borrowers' interest the hub keeps; suppliers get the rest.`,
      via: `${storedLane(c)} · hub getAssetConfig(assetId).liquidityFee, in basis points`,
    };
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.supplyRateStored,
    pclass: "indexed",
    source: { block: c.block ?? undefined },
    summary: `${scope}, supply APY. The drawn rate × borrowed ÷ supplied × (1 − liquidity fee), ${COMPOUNDED}. Borrowed carries the premium, so the rate includes what borrowers pay above the drawn rate. ${ESTIMATE}`,
    via: `${storedLane(c)} · drawnRate × (Σ owed ÷ Σ added) × (1 − liquidityFee), compounded`,
    formula: `${APY_FORMULA}, rate = drawn rate × utilization × (1 − liquidity fee)`,
    ...(apr != null
      ? {
          inputs: [
            {
              label: "rate",
              value: rateFraction(apr),
              kind: "chain-derived" as const,
              pclass: "indexed",
              note: "drawn rate × utilization × (1 − liquidity fee), a year",
            },
          ],
        }
      : {}),
  };
}

/** A stored spoke term: the collateral factor, active or halted. */
export function storedTermProv(
  what: "collateral factor" | "status",
  scope: string,
  c: StoredCoords,
  block?: number,
): Provenance {
  if (what === "collateral factor")
    return {
      kind: "chain",
      words: V4_MARKET_NOTES.factor,
      pclass: block != null ? "state" : "indexed",
      source: { block: block ?? c.block ?? undefined },
      summary: `${scope}, collateral factor. The share of the asset's value the spoke counts toward a borrow, at the reserve's current config key${block != null ? `, read at block ${n(block)}` : ""}. A position keeps the factor it last took.`,
      via: `${storedLane(c)} · spoke getDynamicReserveConfig(reserveId, key).collateralFactor`,
    };
  return {
    kind: "chain",
    words: V4_MARKET_NOTES.line,
    pclass: "indexed",
    source: { block: c.block ?? undefined },
    summary: `${scope}, line status. Whether the hub lets the spoke add and draw (active) or has halted the line${atStored(c)}.`,
    via: `${storedLane(c)} · hub getSpokeConfig(assetId, spoke).active, .halted`,
  };
}

// ── Head figures (spoke page, reserve page) ──────────────────────────────────

const atHead = (f: V4ReserveFigures) => ` at block ${n(f.block)}`;
const hubContract = (f: V4ReserveFigures, hub: string) => ({ name: `${hub} hub`, address: f.hubAddress });
const spokeContract = (f: V4ReserveFigures, spoke: string) => ({ name: `${spoke} spoke`, address: f.spokeAddress });

const CONFIG_LOG = "GET /api/aave-v4/reserve-config-log";
/** Aave's V4 source at the commit read for the change log's words. */
const V4_SRC = "https://github.com/aave/aave-v4/blob/a3ef63ea6415d25237a9775bf66e76e9993561c2/src";
const sourceLine = (label: string, path: string, note: string) => ({
  label,
  kind: "offchain" as const,
  pclass: "offchain" as const,
  note,
  verify: { kind: "link" as const, href: `${V4_SRC}/${path}`, text: label },
});
/** The source lines a kind's words rest on. */
const KIND_SOURCES: Record<string, ProvInput[]> = {
  "dynamic-added": [
    sourceLine(
      "Spoke.sol: a position's terms follow its key",
      "spoke/Spoke.sol#L728-L733",
      "a position's collateral factor is read under the key it last took; the key moves to the reserve's latest only when the spoke refreshes it",
    ),
    sourceLine(
      "Spoke.sol: what refreshes the key",
      "spoke/Spoke.sol#L244-L300",
      "borrow, and withdraw while the asset is collateral, refresh every collateral's key; setUsingAsCollateral (L391-L413) refreshes it on switching collateral on or off; updateUserDynamicConfig (L424) refreshes on request",
    ),
  ],
  "dynamic-updated": [
    sourceLine(
      "Spoke.sol: an update rewrites a key in place",
      "spoke/Spoke.sol#L206-L215",
      "every position on that key reads the new terms at once",
    ),
  ],
  "reserve-config": [
    sourceLine(
      "ISpoke.sol: receiveSharesEnabled",
      "spoke/interfaces/ISpoke.sol#L60",
      "true if the liquidator can receive collateral shares during liquidation",
    ),
    sourceLine(
      "LiquidationLogic.sol: taking shares",
      "spoke/libraries/LiquidationLogic.sol#L552-L557",
      "a liquidator asking for shares needs the collateral reserve unfrozen and receiveSharesEnabled",
    ),
  ],
};

/** The contract by role, as a receipt names it. */
export const v4ContractName = (role: "spoke" | "hub" | "strategy", o: { spoke: string; hub: string }) =>
  role === "spoke" ? `${o.spoke} spoke` : role === "hub" ? `${o.hub} hub` : `${o.hub} hub's rate strategy`;

/** One configuration change: the event, the contract that emitted it, and
 *  its block, transaction and log, each linked to the explorer. */
export function v4ConfigChangeProv(
  c: {
    row: { kind: string; block: number; txHash: string; logIndex: number; [k: string]: unknown };
    words: string;
    contract: { role: "spoke" | "hub" | "strategy"; address: string };
    event: string;
  },
  o: { spoke: string; hub: string },
  explorer: { block: string; tx: string; name: string },
): Provenance {
  const r = c.row;
  const name = v4ContractName(c.contract.role, o);
  const scope =
    r.kind === "liquidation-config"
      ? " It holds for every reserve on the spoke."
      : r.kind === "credit-line"
        ? ` It is the ${o.spoke} spoke's line on the hub for this asset.`
        : r.kind === "price-source"
          ? ` The new source is ${String(r.source)}.`
          : r.kind === "dynamic-added" || r.kind === "dynamic-updated"
            ? ` Dynamic Risk Configuration key ${String(r.key)}.`
            : "";
  return {
    kind: "chain",
    words: r.kind === "liquidation-config" ? V4_MARKET_NOTES.configAll : V4_MARKET_NOTES.config,
    pclass: "emitted",
    source: { block: r.block, txHash: r.txHash },
    summary: `${c.words}. The ${name}'s ${c.event} event at block ${n(r.block)}, log ${r.logIndex} of transaction ${r.txHash}.${scope}`,
    contract: { name, address: c.contract.address },
    via: `${CONFIG_LOG} · ${c.event}`,
    verify: { kind: "etherscan", href: explorer.tx, text: `The transaction on ${explorer.name}` },
    inputs: [
      // Labelled apart from the spine's "block" chip, which draws unlinked.
      {
        label: "in block",
        value: n(r.block),
        kind: "chain",
        pclass: "emitted",
        verify: { kind: "etherscan", href: explorer.block, text: `Block ${n(r.block)} on ${explorer.name}` },
      },
      {
        label: "log",
        value: `${r.logIndex}`,
        kind: "chain",
        pclass: "emitted",
        note: `${c.event}, log ${r.logIndex} of the transaction`,
        verify: {
          kind: "etherscan",
          href: `${explorer.tx}#eventlog`,
          text: `The transaction's logs on ${explorer.name}`,
        },
      },
      ...(KIND_SOURCES[r.kind] ?? []),
    ],
  };
}

/** A token amount from the head read, valued at the spoke oracle's price. */
export function headValueProv(
  f: V4ReserveFigures,
  side: "spoke" | "hub",
  what: "supplied" | "borrowed",
  o: { symbol: string; spoke: string; hub: string },
): Provenance {
  const call =
    side === "spoke"
      ? what === "supplied"
        ? "getSpokeAddedAssets(assetId, spoke)"
        : "getSpokeTotalOwed(assetId, spoke)"
      : what === "supplied"
        ? "getAddedAssets(assetId)"
        : "getAssetTotalOwed(assetId)";
  const scope = side === "spoke" ? `on ${o.spoke}` : `on the ${o.hub} hub, every spoke together`;
  const words = what === "supplied" ? "added (Aave's added assets)" : "owed, drawn and premium, with interest";
  const priced = f.price != null;
  return {
    kind: "chain-derived",
    words:
      side === "spoke"
        ? what === "supplied"
          ? V4_MARKET_NOTES.supplied
          : V4_MARKET_NOTES.borrowed
        : what === "supplied"
          ? V4_MARKET_NOTES.suppliedHub
          : V4_MARKET_NOTES.borrowedHub,
    pclass: priced ? "oracle" : "state",
    source: { block: f.block },
    summary: `${o.symbol} ${what} ${scope}. The tokens ${words}, read from the hub${atHead(f)}${priced ? ", valued at the spoke oracle's price at the same block" : ""}.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · hub ${call}${priced ? " · × oracle getReservePrice" : ""}`,
    ...(priced
      ? headRows(
          f,
          o.symbol,
          side === "spoke"
            ? what === "supplied"
              ? "spokeSupplied"
              : "spokeBorrowed"
            : what === "supplied"
              ? "hubSupplied"
              : "hubBorrowed",
          `hub ${call}`,
        )
      : {}),
  };
}

/** A head amount's rows: the tokens × the spoke oracle's price at the same
 *  block (lib/aave-v4/usd-receipt.ts). */
function headRows(
  f: V4ReserveFigures,
  symbol: string,
  amount: "spokeSupplied" | "spokeBorrowed" | "hubSupplied" | "hubBorrowed" | "available",
  amountNote: string,
): Pick<Provenance, "formula" | "inputs"> {
  const tokens = f[amount];
  if (tokens == null) return {};
  const r = aaveV4UsdReceipt({
    what: "",
    words: V4_POSITION_NOTES.worth,
    rows: [
      {
        symbol,
        amount: tokens,
        amountNote,
        price: { usd: f.price as number, source: "reserve", block: f.block, oracle: f.oracle },
        exact: { amount: f.exact?.[amount], price: f.exact?.price },
      },
    ],
    face: "compact",
    via: "",
  });
  return r?.prov ? { formula: r.prov.formula, inputs: r.prov.inputs } : {};
}

/** A sum of head amounts over a spoke's reserves. */
export function spokeValueProv(
  spoke: string,
  what: "supplied" | "borrowed",
  block: number,
  count: number,
  sum: PricedSum,
): Provenance {
  const call = what === "supplied" ? "getSpokeAddedAssets" : "getSpokeTotalOwed";
  return sumReceipt(
    what === "supplied" ? V4_MARKET_NOTES.suppliedAll : V4_MARKET_NOTES.borrowedAll,
    {
      source: { block },
      summary: `${spoke} ${what}. Each of its ${count} reserves' ${what === "supplied" ? "added assets" : "owed, drawn and premium,"} on the hub it draws from, read near block ${n(block)} and valued at its on-chain price, then added up.`,
      via: `${HEAD} per reserve · hub ${call}(assetId, spoke) × ${priceReads(sum)} · summed`,
    },
    sum,
    `the hub's ${call}(assetId, spoke), read near block ${n(block)}`,
    block,
  );
}

/** Available: what the spoke can still draw, valued at the spoke oracle's
 *  price where it answered. */
export function availableProv(f: V4ReserveFigures, o: { symbol: string; spoke: string; hub: string }): Provenance {
  const priced = f.price != null;
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.available,
    pclass: priced ? "oracle" : "state",
    source: { block: f.block },
    summary: `${o.symbol} available to ${o.spoke}. The hub's liquidity, capped by the borrow cap (the hub's draw cap) less what the spoke owes${atHead(f)}${priced ? ", valued at the spoke oracle's price at the same block" : ""}.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · min(hub getAssetLiquidity, getSpokeConfig.drawCap − getSpokeTotalOwed)${priced ? " · × oracle getReservePrice" : ""}`,
    formula: priced ? "min(liquidity, draw cap − owed) × price" : "min(liquidity, draw cap − owed)",
    inputs: [
      {
        label: "liquidity",
        value: f.liquidity == null ? "not read" : n(Math.round(f.liquidity)),
        kind: "chain",
        pclass: "state",
        note: "hub getAssetLiquidity",
      },
      {
        label: "draw cap",
        value: f.drawCap == null ? "none" : n(f.drawCap),
        kind: "chain",
        pclass: "state",
        note: "hub getSpokeConfig(assetId, spoke).drawCap, whole tokens",
      },
      {
        label: "owed",
        value: f.spokeBorrowed == null ? "not read" : n(Math.round(f.spokeBorrowed)),
        kind: "chain",
        pclass: "state",
        note: "hub getSpokeTotalOwed",
      },
      ...(priced ? (headRows(f, o.symbol, "available", "min(liquidity, draw cap − owed)").inputs ?? []) : []),
    ],
  };
}

/** A token amount of the head read, as a receipt's row. */
const headAmountRow = (label: string, v: number | null, symbol: string, note: string): ProvInput => ({
  label,
  value: v == null ? "not read" : `${amountText(v)} ${symbol}`,
  kind: "chain",
  pclass: "state",
  note,
});

/** The hub's utilization. */
export function utilizationProv(f: V4ReserveFigures, o: { symbol: string; hub: string }): Provenance {
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.utilization,
    pclass: "state",
    source: { block: f.block },
    summary: `${o.symbol} utilization on the ${o.hub} hub. Drawn ÷ (drawn + liquidity), the usage its rate strategy reads${atHead(f)}.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · hub getAssetOwed drawn ÷ (drawn + getAssetLiquidity)`,
    formula: "drawn ÷ (drawn + liquidity)",
    inputs: [
      headAmountRow("drawn", f.hubDrawn, o.symbol, "hub getAssetOwed, the drawn part"),
      headAmountRow("liquidity", f.liquidity, o.symbol, "hub getAssetLiquidity"),
    ],
  };
}

/** The borrow APY: the hub's drawn rate compounded, what borrowers pay
 *  before the premium. */
export function drawnRateProv(f: V4ReserveFigures, o: { symbol: string; hub: string }): Provenance {
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.borrowRate,
    pclass: "state",
    source: { block: f.block },
    summary: `${o.symbol} borrow APY on the ${o.hub} hub. The hub's drawn rate${atHead(f)}, ${COMPOUNDED}. Each borrower pays it plus a premium set by the collateral risk of what it posts.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · hub getAssetDrawnRate(assetId) ÷ 10^27, compounded`,
    formula: APY_FORMULA,
    inputs: [
      {
        label: "drawn rate",
        ...(f.drawnApr != null ? { value: rateFraction(f.drawnApr) } : {}),
        kind: "chain",
        pclass: "state",
        note: f.raw.hub.drawnRateRay
          ? `getAssetDrawnRate ${f.raw.hub.drawnRateRay} ÷ 10^27, a year`
          : "getAssetDrawnRate ÷ 10^27, a year",
      },
      { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
    ],
  };
}

/** The supply APY, the premium included. */
export function supplyRateProv(f: V4ReserveFigures, o: { symbol: string; hub: string }): Provenance {
  const pct = (x: number | null) => (x == null ? "unknown" : `${(x * 100).toFixed(2)}%`);
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.supplyRate,
    pclass: "state",
    source: { block: f.block },
    summary: `${o.symbol} supply APY on the ${o.hub} hub. The drawn rate × utilization × (1 + premium ÷ drawn) × (1 − liquidity fee)${atHead(f)}, a rate a year, ${COMPOUNDED}. Suppliers earn the premium borrowers pay as well as the drawn rate, less the hub's fee.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · getAssetDrawnRate × usage × (1 + premium ÷ drawn, from getAssetOwed) × (1 − getAssetConfig.liquidityFee), compounded`,
    formula: `${APY_FORMULA}, rate = drawn rate × utilization × (1 + premium ÷ drawn) × (1 − liquidity fee)`,
    inputs: [
      {
        label: "drawn rate",
        ...(f.drawnApr != null ? { value: rateFraction(f.drawnApr) } : {}),
        kind: "chain",
        pclass: "state",
        note: "hub getAssetDrawnRate ÷ 10^27, a year",
      },
      {
        label: "utilization",
        value: pct(f.utilisation),
        kind: "chain-derived",
        pclass: "state",
        note: "drawn ÷ (drawn + liquidity)",
      },
      {
        label: "premium ÷ drawn",
        value: pct(f.premiumRatio),
        kind: "chain-derived",
        pclass: "state",
        note: "hub getAssetOwed: premium owed over drawn owed",
      },
      {
        label: "liquidity fee",
        value: pct(f.liquidityFee),
        kind: "chain",
        pclass: "state",
        note: "hub getAssetConfig.liquidityFee",
      },
    ],
  };
}

/** Credit used: what the spoke owes ÷ its draw cap. */
export function creditUsedProv(f: V4ReserveFigures, o: { symbol: string; spoke: string; hub: string }): Provenance {
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.creditUsed,
    pclass: "state",
    source: { block: f.block },
    summary: `${o.symbol} credit used by ${o.spoke} on the ${o.hub} hub. What the spoke owes ÷ the borrow cap the hub set for it (the hub's draw cap)${atHead(f)}.`,
    contract: hubContract(f, o.hub),
    via: `${HEAD} · hub getSpokeTotalOwed ÷ getSpokeConfig.drawCap`,
    formula: "owed ÷ draw cap",
    inputs: [
      headAmountRow("owed", f.spokeBorrowed, o.symbol, "hub getSpokeTotalOwed"),
      headAmountRow("draw cap", f.drawCap, o.symbol, "hub getSpokeConfig(assetId, spoke).drawCap, whole tokens"),
    ],
  };
}

/** A setting's words: "paused" is also a row that says whether it is. */
const headParamNote = (f: V4ReserveFigures, param: string) =>
  param === "paused" && !f.paused ? V4_MARKET_NOTES.pausedWhether : V4_PARAM_NOTES[param];

/** One spoke or hub parameter from the head read. `what` is the symbol, then the setting. */
export function headParamProv(
  f: V4ReserveFigures,
  side: "spoke" | "hub" | "oracle",
  what: string,
  call: string,
  meaning: string,
  o: { symbol: string; spoke: string; hub: string },
): Provenance {
  const contract =
    side === "hub"
      ? hubContract(f, o.hub)
      : side === "oracle" && f.oracle
        ? { name: `${o.spoke} oracle`, address: f.oracle }
        : spokeContract(f, o.spoke);
  return {
    kind: "chain",
    words: headParamNote(f, what.slice(o.symbol.length + 1)),
    pclass: side === "oracle" ? "oracle" : "state",
    source: { block: f.block },
    summary: `${what} (${side === "hub" ? `the ${o.hub} hub` : `the ${o.spoke} spoke`}). ${meaning[0].toUpperCase()}${meaning.slice(1)}, read${atHead(f)}.`,
    contract,
    via: `${HEAD} · ${side === "hub" ? "hub" : side === "oracle" ? "spoke oracle" : "spoke"} ${call}`,
  };
}

/** The rate curve: the hub strategy's four numbers. */
export function curveProv(f: V4ReserveFigures, o: { symbol: string; hub: string }): Provenance {
  const inputs: ProvInput[] = f.curve
    ? [
        {
          label: "optimal usage ratio",
          value: `${(f.curve.optimal * 100).toFixed(2)}%`,
          kind: "chain",
          pclass: "state",
        },
        { label: "base drawn rate", value: `${(f.curve.base * 100).toFixed(2)}%`, kind: "chain", pclass: "state" },
        {
          label: "growth before optimal",
          value: `${(f.curve.slope1 * 100).toFixed(2)}%`,
          kind: "chain",
          pclass: "state",
        },
        {
          label: "growth after optimal",
          value: `${(f.curve.slope2 * 100).toFixed(2)}%`,
          kind: "chain",
          pclass: "state",
        },
      ]
    : [];
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.curve,
    pclass: "state",
    source: { block: f.block },
    summary: `${o.symbol} rate curve on the ${o.hub} hub. The drawn rate the hub's interest rate strategy sets at each utilization, from its getInterestRateData${atHead(f)}, drawn as APY: each point ${COMPOUNDED}. The supply line multiplies the rate by utilization, by 1 + premium ÷ drawn and by 1 − the liquidity fee before compounding.`,
    contract: f.strategy ? { name: `${o.hub} rate strategy`, address: f.strategy } : undefined,
    via: `${HEAD} · strategy getInterestRateData(assetId), basis points`,
    formula: `rate = base + growth₁ × U ÷ optimal, then + growth₂ × (U − optimal) ÷ (1 − optimal); APY = ${APY_FORMULA}`,
    inputs,
  };
}

/** The spoke's liquidation settings. */
export function liquidationConfigProv(f: V4ReserveFigures, spoke: string): Provenance {
  return {
    kind: "chain",
    words: V4_MARKET_NOTES.liquidation,
    pclass: "state",
    source: { block: f.block },
    summary: `${spoke}'s liquidation settings. The target health factor a liquidation restores, the max-bonus threshold (the health factor at which the bonus reaches its maximum), and the share of the maximum bonus paid from the start, read${atHead(f)}.`,
    contract: spokeContract(f, spoke),
    via: `${HEAD} · spoke getLiquidationConfig()`,
  };
}

// ── History and holders ──────────────────────────────────────────────────────

export function historyRateProv(
  symbol: string,
  hub: string,
  p: { date: string; closeBlock: number; update: { block: number }; drawnApr: number },
): Provenance {
  return {
    kind: "chain-derived",
    words: V4_MARKET_NOTES.rateThen,
    pclass: "indexed",
    source: { block: p.update.block },
    summary: `${symbol} borrow APY on the ${hub} hub, ${p.date}. The drawn rate of the hub's last UpdateAsset at or before block ${n(p.closeBlock)}, the day's close (UTC), ${COMPOUNDED}.`,
    via: `${HISTORY} · aave_v4_reserve_rates · UpdateAsset.drawnRate ÷ 10^27, compounded`,
    formula: APY_FORMULA,
    inputs: [
      { label: "drawn rate", value: rateFraction(p.drawnApr), kind: "chain", pclass: "indexed", note: "a year" },
      { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
    ],
  };
}

export function holderAmountProv(
  side: "supplied" | "borrowed",
  symbol: string,
  wallet: string,
  amount: string,
  decimals: number,
  readBlock: number,
): Provenance {
  return {
    kind: "chain",
    words: side === "supplied" ? V4_MARKET_NOTES.holderSupplied : V4_MARKET_NOTES.holderOwed,
    pclass: "indexed",
    source: { block: readBlock },
    summary: `${symbol} ${side} by ${wallet.slice(0, 6)}…${wallet.slice(-4)}. The amount on this spoke reserve, as the spoke answered at block ${n(readBlock)}${side === "borrowed" ? ", drawn debt plus premium" : ""}.`,
    via: `${HOLDERS} · position table reserves (${side === "supplied" ? "supply balance" : "debt balance"})`,
    scaling: { raw: amount, from: "call", places: decimals, why: `${symbol} has ${decimals} decimals` },
  };
}
