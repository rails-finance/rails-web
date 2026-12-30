// What a figure of a vault is, in words that hold no values: the vault page,
// the roster, the comparison and the parts of a holder's page every vault
// family draws. The words for a holder's shares and events, and for a share
// token's name, price and supply, are lib/aave-vaults/receipt-notes.ts.
// scripts/test/vault-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** Why an amount in an asset whose decimals disagree is not shown (ui-jobs 664). */
export const SCALE_NOTE: ReceiptNote = {
  says: "The asset and the token it stands for disagree on how many decimals it has, so no amount is shown.",
};

export const VAULT_BOOK_NOTES = note({
  totalAssets: {
    says: "What the vault says it holds in all its markets, with interest counted up to now. A loss the vault keeps on record is still in it.",
  },
  lost: {
    says: "What the vault's markets have lost without the share price falling. Nothing the vault holds backs it.",
  },
  held: {
    says: "What the vault still has in its markets.",
    working: "total assets − lost assets",
  },
  supplied: {
    says: "What the vault has supplied to this market, as the market last settled it. Interest since then is not in it.",
    working: "the vault's supply shares × all that is supplied ÷ all supply shares",
  },
  shareOfSupplied: {
    says: "How much of everything the vault has supplied is in this market.",
    working: "supplied here ÷ supplied to all its markets",
  },
  allocated: {
    says: "What the vault has supplied to all its markets, as each one last settled. Interest since then is not in it.",
    working: "the vault's supply in each market, added up",
  },
  catalogued: {
    says: "Every vault the two MetaMorpho factories had created when the list was last made. One created later, by another factory or by none, is missing.",
  },
  capacity: {
    says: "What could leave the vault at once: from each market, what the vault has there or what is not lent out, whichever is less.",
    working: "the smaller amount in each market, added up",
  },
  marketUsed: { says: "How much of what was lent to this market is borrowed." },
  marketRate: { says: "What borrowing here costs over a year, with no interest on the interest." },
});

const GAP = "Interest the vault counts that its markets have not settled yet.";

/** Unaccrued interest, by what it did with lost assets (lib/morpho-base/vault-gap.ts). */
export const VAULT_GAP_NOTES = note({
  "no-ledger": { says: GAP, working: "total assets − supplied to its markets" },
  zero: {
    says: `${GAP} A loss the vault has not recorded yet would be in it too.`,
    working: "total assets − supplied to its markets",
  },
  unread: {
    says: `${GAP} The vault's record of its losses was not read, so any loss is in it too.`,
    working: "total assets − supplied to its markets",
  },
  subtracted: {
    says: `${GAP} A loss the vault has not recorded yet would be in it too.`,
    working: "total assets − supplied to its markets − lost assets",
  },
});

const GROWTH =
  "How much one share's price changed over the days measured, stated as a yearly figure without compounding.";
const GROWTH_WORKING = "the change in the share price × days in a year ÷ days measured";

export const VAULT_ROW_NOTES = note({
  yield: { says: `${GROWTH} Rewards paid outside the share are not in it.`, working: GROWTH_WORKING },
  yieldJump: {
    says: `${GROWTH} Most of the change came in one move, and rewards paid outside the share are not in it.`,
    working: GROWTH_WORKING,
  },
  assetGrowth: {
    says: "How much the asset changed over the same days in the token it wraps. The vault's share price does not show it.",
    working: "latest price ÷ earlier price − one",
  },
  holders: {
    says: "Addresses that have held shares of the vault, and how many still held some, when its holders were last counted. One address can hold for many people.",
  },
  holdersNotWhole: {
    says: "Addresses that have held shares of the vault, and how many still held some, when its holders were last counted. Their balances did not add up to all the shares, so some may be missing.",
  },
  steward: {
    says: "The address the vault names as in charge of it. The chain does not record who is behind the address.",
  },
  venue: { says: "One of the places the vault can put its assets." },
  venueShare: { says: "How much of the vault's assets is here.", working: "the amount here ÷ the whole" },
});

/** The change of a daily series over the days measured. */
export function changeNote(what: string, fromZero: boolean): ReceiptNote {
  const says = `How much ${what} changed over the days measured, from one daily read to another.`;
  return fromZero
    ? { says: `${says} It started at zero, so there is no percentage.` }
    : { says, working: "latest ÷ earlier − one" };
}

export const YOUNG_NOTE: ReceiptNote = {
  says: "The first day this figure was read for the vault. The daily reads are still too few for a change.",
};

export const VAULT_CENSUS_NOTES = note({
  holding: { says: "How many addresses held shares of the vault when its holders were last counted." },
  others: {
    says: "How many addresses held shares when the holders were last counted, besides the ones named here.",
    working: "all holders − those named",
  },
  othersShare: {
    says: "How much of all the shares those other addresses held when the holders were last counted.",
    working: "all the shares − those of the addresses named",
  },
  counted: {
    says: "The latest point up to which the holders of these vaults were counted. Some vaults may have been counted earlier.",
  },
  neverHeld: { says: "The counted vaults whose shares no address had ever held." },
  notWhole: {
    says: "The counted vaults where the balances found did not add up to all the shares, so some holders may be missing.",
  },
  unpriced: { says: "The vaults some address has held whose asset has no price from Aave's oracle." },
  unpricedHoldings: {
    says: "Addresses holding shares of a vault whose asset has no price. An address in two such vaults is counted twice.",
  },
});

export const VAULT_ROSTER_NOTES = note({
  funded: { says: "How many of the listed vaults hold assets." },
  shown: {
    says: "How many of the vaults that hold assets match the filters and search set here.",
    working: "vaults holding assets − those left out",
  },
  listed: { says: "How many vaults are on this list, the ones holding nothing included." },
  listedAsset: { says: "How many vaults on this list take this asset, the ones holding nothing included." },
  read: { says: "How long ago the figures on this list were read. They are kept between visits." },
  readMany: { says: "How long ago the oldest of these lists was read. They are kept between visits." },
  ofKind: { says: "How many of the listed vaults are of this kind." },
});

/** What a holder has now, and what went in and came out. */
const LEFT_OUT = "A transfer with no share price read near it is left out.";
const side = (dir: "in" | "out", leftOut: boolean, near = false): ReceiptNote => ({
  says: `${
    dir === "in"
      ? "Everything this address deposited, and the shares it was sent"
      : "Everything this address withdrew, and the shares it sent away"
  }, priced ${near ? "at or near" : "at"} the time of each transfer.${leftOut ? ` ${LEFT_OUT}` : ""}`,
  working: dir === "in" ? "deposits + shares received × share price" : "withdrawals + shares sent × share price",
});
export const holdingSideNote = side;

export const HOLDING_NOTES = note({
  withdraw: {
    says: "The most the vault would pay this address now. It can be less than the shares are worth when the vault's assets are lent out.",
  },
  profit: {
    says: "What the shares are worth now and everything taken out, less everything put in.",
    working: "worth now + taken out − put in",
  },
  profitShare: {
    says: "The profit or loss as a part of everything put in. It covers the whole life of the holding.",
    working: "profit or loss ÷ put in",
  },
  carried: {
    says: "No profit or loss is stated, because the share price at one of this address's transfers was not read.",
  },
  unreplayed: {
    says: "No profit or loss is stated, because this address's transfers did not add up to the shares it holds.",
  },
  unread: {
    says: "No profit or loss is stated, because the vault did not answer what the shares are worth now.",
  },
  unpriced: {
    says: "Not stated, because no share price was read near the transfers listed here.",
  },
  worthLine: {
    says: "What this address's shares were worth on each day the share price was read. A day with no read is a gap.",
    working: "shares held that day × share price that day",
  },
});

/** One event of a holder, in the vault's asset. */
export const HOLDER_EVENT_NOTES = note({
  last: {
    says: "What the shares were worth once the event before this one was done, at that event's share price.",
    working: "shares held × share price then",
  },
  interest: {
    says: "How much the shares held between the event before this one and this one gained or lost as the share price moved.",
    working: "shares held × (share price now − share price then)",
  },
  before: {
    says: "What the shares held just before this event were worth, at this event's share price.",
    working: "shares held before × share price now",
  },
  after: {
    says: "What the shares held once this event was done were worth, at this event's share price.",
    working: "shares held after × share price now",
  },
  nearPrice: {
    says: "What the shares this event moved were worth, at the closest share price read. The price at the event was not read.",
    working: "shares moved × nearest share price",
  },
  shareOfVault: {
    says: "This address's shares as a part of all the vault's shares, once this event was done. It also moves when other holders deposit or withdraw.",
    working: "shares held after ÷ all shares",
  },
  withheldRows: {
    says: "How many transfers of shares to or from this address were counted. Its events are not drawn, because the whole history could not be drawn and checked together.",
  },
  building: {
    says: "How much of this address's history has been read so far. Its events are drawn once all of it has been.",
  },
  decimals: { says: "How many decimal places the vault's shares have, as the vault answers." },
  storedRows: {
    says: "Where these events come from: older ones kept from an earlier read, and newer ones read for this visit.",
  },
  readRows: { says: "Every event here was read for this visit, from the vault's creation on." },
});

/** Where a holder's claim sat among the vault's markets at an event. */
export const ALLOCATION_NOTES = note({
  bands: {
    says: "Each band shows where the vault's assets were at that event alone. What the vault moved between two events is not drawn.",
  },
  part: {
    says: "This address's part of what the vault had in the market at this event, by its share of the vault. The chain does not record whose deposit went where.",
    working: "the vault's supply here × shares held ÷ all shares",
  },
  supplied: {
    says: "What the vault had supplied to this market at this event, as the market last settled it.",
    working: "the vault's supply shares × all that is supplied ÷ all supply shares",
  },
  collected: {
    says: "The smallest of this address's parts at this event, added up because the band has no room for each.",
  },
  partShareUnread: {
    says: "How much of what this address's shares stood for at this event was in this market. A market that was not read is left out, so the share is this much at most.",
    working: "its part here ÷ its parts in the markets read",
  },
  partShare: {
    says: "How much of what this address's shares stood for at this event was in this market.",
    working: "its part here ÷ its parts in all the markets",
  },
});

export const VAULT_CONFIG_NOTES = note({
  fee: { says: "How much of the interest the vault earns is kept as a fee. Any fee is paid in new shares." },
  feeCompared: { says: "How much of the interest the vault earns is kept as a fee." },
  feesCompared: {
    says: "The fees set for this vault: one on what it earns, and one each year on everything it holds.",
  },
  release: { says: "The version of the factory contract that created the vault." },
  created: { says: "When the vault was created, as its factory recorded." },
  wraps: { says: "The token the vault's asset stands for." },
});

/** An address or a word the vault answers, by the label it is drawn under. */
export const CONFIG_CALL_NOTES: Record<string, ReceiptNote> = note({
  Vault: { says: "The contract this page is about." },
  Asset: { says: "The token the vault takes in deposits." },
  "Fee recipient": { says: "The address the vault's fee is paid to." },
  Owner: { says: "The address that owns the vault, and can change how it is run." },
  Curator: { says: "The address that chooses which markets the vault may use, and how much may go into each." },
  Guardian: { says: "The address that can cancel a change while it waits to take effect." },
  "Morpho Blue": { says: "The lending contract this vault supplies its assets to." },
  "Reward tokens": { says: "How many tokens the vault collects as rewards for its holders." },
  aToken: { says: "The interest-earning token the vault holds for its holders." },
  "Aave V3 Pool": { says: "The Aave lending contract this vault supplies its assets to." },
  "Reserve covered": { says: "The asset on Aave whose bad debt this stake protects against." },
  "Role manager": { says: "The address that decides who may do what with the vault." },
  Accountant: { says: "The contract that works out the vault's fees." },
  Factory: { says: "The contract that created the vault." },
  "Access manager": { says: "The contract that decides who holds which role over the vault." },
  "Price oracle middleware": { says: "The contract the vault asks for the price of each token it holds." },
  "Performance fee account": { says: "The address the fee on the vault's gains is paid to." },
  "Management fee account": { says: "The address the vault's yearly fee is paid to." },
  "Yearn V3 Registry": { says: "Yearn's list of the vaults it endorses." },
});

export const VAULT_CHANGE_NOTES = note({
  date: { says: "The day this change was made." },
  change: { says: "A change to the vault's settings, as the vault recorded it." },
  from: {
    says: "A change to the vault's settings, as the vault recorded it. The earlier value is from the change before.",
  },
  waits: {
    says: "A change that was proposed and, by the vault's record, not accepted. Whether it was called off since is not read.",
  },
  accepted: { says: "A change that was proposed, and was accepted later." },
  count: {
    says: "Changes to the vault's settings in the last thirty days, proposed market limits included. Fee changes and moves between its markets are not counted.",
  },
  since: { says: "The day this address was given the role. No other address has been given it since." },
  before: { says: "When this address held the role, from the day it was given to the day it passed on." },
  beforeMany: {
    says: "When this address held the role, from the first day to the last. It was given the role more than once, so there are gaps.",
  },
  beforeCount: { says: "How many vaults this address ran before and no longer runs." },
  runs: {
    says: "How many of the listed vaults this address runs now.",
  },
});

const JUST_BEFORE = "A move the vault made earlier in the same block is not counted.";

export const BAD_DEBT_NOTES = note({
  date: { says: "The day of the liquidation." },
  market: {
    says: "The market the liquidation was in: its loan asset, its collateral and its LLTV. None of them can change.",
  },
  amount: { says: "The debt this liquidation left with no collateral behind it. The market's lenders bore the loss." },
  share: {
    says: `How much of everything lent to the market was the vault's, just before the liquidation. ${JUST_BEFORE}`,
    working: "the vault's supply shares ÷ all supply shares",
  },
  part: {
    says: `What the liquidation cost the vault. ${JUST_BEFORE}`,
    working: "bad debt × the vault's supply shares ÷ all supply shares",
  },
  ofVault: {
    says: `What the liquidation cost the vault, as a part of its total assets just before. ${JUST_BEFORE}`,
    working: "the vault's part ÷ its total assets",
  },
  count: {
    says: "Liquidations that left bad debt in a market while one of these vaults was lending there. Markets a vault has left since are not checked.",
  },
  large: {
    says: "The liquidations listed that cost one of the vaults a hundredth of a percent of its total assets or more.",
  },
});

export const HEALTH_NOTES = note({
  tooSmall: { says: "The vault holds so little that rounding alone would move its share price." },
  yield: VAULT_ROW_NOTES.yield,
  falls: { says: "How often the share price was lower than at the daily read before, since the first read." },
  lost: { says: "What the vault's markets have lost without the share price falling, by the vault's record." },
  noRecord: { says: "This vault keeps no record of what its markets have lost." },
  steward: VAULT_ROW_NOTES.steward,
});

/** What a holder, or everyone, could take out now. */
export const WITHDRAWAL_NOTES = note({
  shut: { says: "The vault says it is paused or shut down." },
  holder: { says: "The most the vault would pay this address now, against what its shares are worth." },
  queue: {
    says: "How much of the vault's assets could leave at once. In each market that is what the vault has there or what is not lent out, whichever is less.",
  },
  idle: { says: "How much of the vault's assets is kept in the vault and not lent out." },
  cooldown: { says: "How long a holder waits before taking the stake out, and how long they then have to do it." },
  read: { says: "Whether the vault is letting assets out, as it answers now." },
});

/** What protects a vault, by its kind. */
export const PROTECTS_NOTES = note({
  metamorpho: {
    says: "How long a riskier change to the vault has to wait, and who can call it off in that time.",
  },
  "yearn-v3": {
    says: "How long the vault takes to add a profit to its share price. No change to its settings has to wait out a delay.",
  },
  "aave-gov": {
    says: "How long an Aave governance decision takes to reach this vault, from the vote to the last wait before it takes effect.",
  },
  umbrella: {
    says: "How long a holder waits before taking the stake out, and how long an Aave governance decision takes to change its terms.",
  },
  maple: {
    says: "How long an upgrade by the pool's delegate has to wait. One made by Maple's security administrator does not wait.",
  },
});

const REPLACEABLE = "How long the contract underneath has been in use, and whether its code can be replaced.";

/** The protocol a vault stands on, by its kind; `undated` where its creation was not confirmed. */
export const UNDERNEATH_NOTE: ReceiptNote = { says: REPLACEABLE };
export const UNDERNEATH_UNDATED_NOTE: ReceiptNote = {
  says: `${REPLACEABLE} The day it was created could not be confirmed, so none is given.`,
};

const AS_REPORTED = "It is the vault's record, so what a strategy gained or lost since its last report is not in it.";

/** A Yearn V3 vault's own figures. */
export const YEARN_VAULT_NOTES = note({
  catalogued: {
    says: "Every vault that Yearn's vault factories had created when the list was last made. A vault created later, or without a factory, is missing.",
  },
  totalAssets: {
    says: "What the vault holds: what is idle in it, and what it has lent to its strategies by its record.",
  },
  endorsed: { says: "Yearn's registry lists this vault as endorsed. Yearn can take an endorsement back." },
  notEndorsed: {
    says: "Yearn's registry does not list this vault as endorsed. It runs Yearn's code, but anyone can create one.",
  },
  shutDown: { says: "The vault has been shut down, so it takes no more deposits. Holders can still withdraw." },
  endorsedCount: {
    says: "How many of the listed vaults Yearn's registry endorses. Yearn can take an endorsement back.",
  },
  oldRegistry: {
    says: "The Yearn factories that an older list of factories leaves out. The vaults they made are counted here.",
  },
  assets: { says: "How many different tokens the listed vaults take. Two tokens with the same symbol count as two." },
  idle: { says: "What sits in the vault, lent to no strategy. A withdrawal is paid from it first." },
  lent: { says: `What the vault has lent to all its strategies. ${AS_REPORTED}` },
  queue: {
    says: "How many strategies a withdrawal draws on, in this order, once what is idle runs out. One taken off this list can still hold assets.",
  },
  strategy: { says: `What the vault has lent to this strategy. ${AS_REPORTED}` },
  strategyCap: { says: "The most the vault may lend to this strategy. It limits new lending, and can be changed." },
  unlock: { says: "How long a gain takes to reach the share price once a strategy reports it. A loss lands at once." },
  unlockNone: { says: "A gain reaches the share price at once when a strategy reports it, and so does a loss." },
  noReports: {
    says: "The share price takes in what the strategies report. Those reports are the vault's events, so none is drawn among this address's.",
  },
});

/** An IPOR Fusion vault's own figures. */
export const IPOR_VAULT_NOTES = note({
  catalogued: {
    says: "Every vault IPOR's factory had created when the list was last made. One created later, or without the factory, is missing.",
  },
  empty: {
    says: "The listed vaults that hold nothing.",
    working: "vaults listed − vaults holding assets",
  },
  emptyUnread: {
    says: "The listed vaults that hold nothing. One whose balance was not read is not counted.",
    working: "vaults listed − vaults holding assets − vaults that did not answer",
  },
  totalAssets: {
    says: "What sits in the vault, what it has in its markets by its record, and rewards not yet put to work. The record can trail the markets.",
  },
  cap: { says: "The most shares the vault may issue. A deposit that would go past it is refused." },
  performanceFee: { says: "How much of a gain in the share price is kept as a fee. Any fee is paid in new shares." },
  managementFee: { says: "What is charged each year on everything the vault holds. Any fee is paid in new shares." },
  fuse: {
    says: "A contract the vault can act through, as IPOR's register lists it. The vault does not have to follow the register.",
  },
  fuseNotListed: {
    says: "A contract the vault can act through. IPOR's register does not list it, and the vault can use it all the same.",
  },
  role: { says: "An address that holds this role over the vault now." },
  roleNone: { says: "No address holds this role over the vault now." },
  market: { says: "What the vault has in this market, by its record. It can trail the market." },
  grants: { says: "What the vault is permitted to act on in this market." },
  inVault: { says: "What sits in the vault, outside every market." },
  rewards: { says: "Rewards collected for the vault and not yet put to work. The vault's total assets count them." },
  feeNotTaken: {
    says: "The yearly fee that has built up since the vault last took it. The vault's total assets are lower by it.",
  },
  feeNotTakenCapped: {
    says: "The yearly fee that has built up since the vault last took it, counted only up to the gap between the rows here and its total assets.",
    working: "the fee answered or the shortfall, whichever is less",
  },
  share: { says: "This row as a part of all the rows added up.", working: "this row ÷ the rows' sum" },
  shareOfNothing: { says: "The vault holds nothing, so every row's share is zero." },
  shareUnread: { says: "No share is stated, because an amount it needs was not read." },
  shareFee: {
    says: "No share is stated, because this fee is taken off the rows and is no part of what the vault holds.",
  },
  shareOver: {
    says: "No share is stated, because the rows come to more than the vault's total assets by this amount.",
  },
  gap: {
    says: "What the vault's total assets and the rows here differ by.",
    working: "total assets − the rows' sum",
  },
  gapFee: {
    says: "What the vault's total assets and the rows here differ by, once the fee not yet taken is counted.",
    working: "total assets − the rows' sum + the fee not yet taken",
  },
  gapFeeUnread: {
    says: "What the vault's total assets and the rows here differ by. The fee not yet taken was not read, so it may be in this amount.",
    working: "total assets − the rows' sum",
  },
});
