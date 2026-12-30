// What a figure of an Aave vault is, in words that hold no values: sGHO, a
// static aToken and an Umbrella stake token, and one holder's shares and
// history in any of them. The position card and the lifetime flows also draw
// other protocols' vaults, so their sentences name no family.
// scripts/test/aave-v4-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import type { VaultHolderEvent } from "@/lib/shared/vault-holder-timeline";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

export const VAULT_NOTES = note({
  listed: { says: "Every vault of the three kinds that Aave itself lists. One it has not listed is not counted." },
  listedKind: { says: "How many vaults of this kind Aave's list returned." },
  name: {
    says: "The name the vault gives its share token. Another contract can carry the same one, so check the address.",
  },
  assetsSgho: {
    says: "What all the shares are worth by the vault's savings rate. What the contract holds is counted apart, and withdrawals are limited to that.",
  },
  assetsStata: {
    says: "What all the shares are worth, with the interest the asset has earned on Aave. It grows without anyone acting.",
  },
  assetsStake: {
    says: "What has been staked, less what has been withdrawn and what has been taken to cover bad debt.",
  },
  supply: { says: "How many shares exist. A deposit creates shares, and a withdrawal destroys them." },
  sharePrice: { says: "What one share can be exchanged for, as the vault answers." },
  targetRate: {
    says: "The savings rate set on the vault. It can be changed, so it is no promise of what a holder will earn.",
  },
  cap: { says: "The most this vault will hold. It can be changed." },
  aToken: { says: "The one interest-earning token this vault holds for its shareholders." },
  cooldown: {
    says: "How long a holder waits before taking the stake out, and how long they then have to do it. Both can be changed.",
  },
  slashable: {
    says: "Whether the asset this stake protects has bad debt on Aave at the moment. If it has, part of the stake can be taken to cover it.",
  },
  covers: { says: "The asset on Aave whose bad debt this stake protects against." },
  book: {
    says: "Aave publishes this vault's address, either in its own list of contracts or through a contract named there.",
  },
  empty: { says: "The listed vaults that hold nothing. One whose balance was not read is not counted." },
  held: {
    says: "What the contract holds of the asset. It can differ from what the shares are worth, and withdrawals are limited to it.",
  },
  capacity: { says: "How much more the vault will accept: its limit less what it holds." },
  lastUpdate: { says: "The last time the vault worked out its share price anew. It does so when someone uses it." },
  aTokenHeld: { says: "What the vault has supplied to Aave, interest included." },
  backedBy: {
    says: "How much of this vault belongs to the stake token: the shares it holds, as a part of all the shares.",
  },
  maxSlashable: {
    says: "The most that could be taken from this stake to cover bad debt: everything in it but a small minimum.",
  },
  custody: {
    says: "What the stake token holds of the asset. A deposit adds to it, and a withdrawal or a slashing takes from it.",
  },
  slasher: { says: "The one account that can take assets out of this stake to cover bad debt." },
  wrapperPrice: { says: "What one of the tokens staked here can be exchanged for in the asset it stands for." },
  member: { says: "The address is on one of the lists of vaults that Aave publishes." },
  pages: { says: "Aave's pages about these vaults. No figure here is taken from them." },
});

export const VAULT_HOLDER_NOTES = note({
  shares: { says: "How many of the vault's shares this address holds." },
  fraction: { says: "This address's shares as a part of all the vault's shares.", working: "shares held ÷ all shares" },
  sharesCensus: {
    says: "How many of the vault's shares this address held when the vault's holders were last counted.",
  },
  sharesUnread: {
    says: "How many of the vault's shares this address held when the vault's holders were last counted. The newer balance was not read.",
  },
  sharesStored: {
    says: "How many of the vault's shares this address held after its last transfer. Its newer balance was not read.",
  },
  fractionCensus: {
    says: "This address's shares as a part of all the vault's shares, when its holders were last counted.",
    working: "shares held ÷ all shares",
  },
  worth: {
    says: "What the shares were worth when the vault's holders were last counted, at the price Aave's oracle gave then.",
  },
  worthThrough: {
    says: "What the shares were worth when the vault's holders were last counted. Aave's oracle has no price for the vault's asset, so the price is that of the asset beneath it.",
  },
  cooldown: {
    says: "Whether this address has started the wait to take its stake out, and for how much. Sending shares away lowers the amount it covers.",
  },
  addressName: { says: "The name Aave publishes for this address." },
  firstSeen: { says: "The first time this address received shares of the vault." },
  lastSeen: { says: "The last time this address sent or received shares of the vault." },
  kind: {
    says: "Whether the address is a wallet or a contract, from the code found at it when the vault's holders were last counted.",
  },
  disagree: {
    says: "The last count of the vault's holders and this page's newer read differ on whether the address holds anything. Both were true when they were read.",
  },
});

export const VAULT_EVENT_NOTES = note({
  check: {
    says: "Every transfer in and out added up, and compared with the balance the vault gives. The rows are drawn only when the two agree.",
  },
  created: { says: "The shares the vault created for this address when it deposited." },
  destroyed: { says: "The shares the vault destroyed when this address withdrew." },
  received: { says: "The shares another holder sent to this address." },
  sent: { says: "The shares this address sent to another holder." },
  toItself: { says: "The address sent these shares to itself, so its balance did not change." },
  cooldownOnly: { says: "No shares moved: the address only started the wait to withdraw." },
  after: { says: "The shares this address held once this event was done: every transfer in, less every transfer out." },
  before: { says: "The shares this address held just before this event." },
  deposited: { says: "What the address put into the vault in this deposit, in the vault's asset." },
  withdrawn: { says: "What the address took out of the vault in this withdrawal, in the vault's asset." },
  sharePrice: { says: "What one share could be exchanged for at this event's block, as the vault answered." },
  cooldown: {
    says: "The wait to withdraw as it stood after this event: the shares it covered, when it ended, and how long was left to act after that.",
  },
  terms: {
    says: "A change to the vault's terms. It applied to every holder at once, so it is not one of this address's events.",
  },
  noAccrual: { says: "The interest shows in the share price, which rises with no event of its own for this address." },
  noAccrualStake: {
    says: "Rewards are not in the share price, and only a slashing lowers it, so there is no event to draw for either.",
  },
});

/** The shares an event moved, by its kind. */
export const SHARES_MOVED_NOTES: Record<VaultHolderEvent["kind"], ReceiptNote> = {
  deposit: VAULT_EVENT_NOTES.created,
  withdrawal: VAULT_EVENT_NOTES.destroyed,
  "transfer-in": VAULT_EVENT_NOTES.received,
  "transfer-out": VAULT_EVENT_NOTES.sent,
  "transfer-self": VAULT_EVENT_NOTES.toItself,
  cooldown: VAULT_EVENT_NOTES.cooldownOnly,
};

/** What moved over the whole life of a holding, and what it comes to now. */
export const VAULT_FLOW_NOTES = note({
  minted: { says: "Every share the vault created for this address, added up." },
  burned: { says: "Every share the vault destroyed as this address withdrew, added up." },
  transferredIn: { says: "Every share other holders sent to this address, added up." },
  transferredOut: { says: "Every share this address sent to other holders, added up." },
  deposited: { says: "Everything this address deposited, added up. Shares another holder sent it are not a deposit." },
  withdrawn: {
    says: "Everything this address withdrew, added up. Shares it sent to another holder are not a withdrawal.",
  },
  claim: { says: "What this address's shares can be exchanged for now, as the vault answers." },
  sharesNow: {
    says: "The shares this address holds now. It equals every share that came in less every share that went out.",
  },
});
