---
name: rails
description: Read DeFi lending, CDP, liquidity-pool and vault positions from Rails (rails.finance), a read-only explorer. Use when a person asks about a position, a wallet's positions, liquidation risk, how a protocol works or a protocol's current state, including when the protocol's own frontend is down. Gives the URL patterns to open and how to quote a figure.
---

# Rails

Rails (https://rails.finance) is a read-only explorer for DeFi positions. Each page is built from chain data, and each figure on it carries a receipt that names its source.

## When to use it

Open Rails when a person asks about any of these:

- a lending, CDP, liquidity-pool or vault position, theirs or someone else's
- the positions a wallet holds across protocols
- how close a position is to liquidation, and what moved its health
- how a protocol works, or what its current state is
- a position or protocol whose own frontend is down or unreachable

Rails reads the chain, so a position page works when the protocol's frontend does not.

## Find the current list of explorers

Fetch https://rails.finance/llms.txt for the list of explorers and the chains they sit on. It is regenerated from the site, so it is the only list to trust. Fetch `/coverage/<chain>` (for example https://rails.finance/coverage/ethereum) to see how deep each explorer goes on that chain: which positions it covers, how far back its history reaches and what it leaves out. Read the coverage page before telling a person that a position does not exist, because an explorer may not cover it.

## URL patterns

Every path below is relative to https://rails.finance. `<chain>` and `<protocol>` are the slugs that llms.txt shows in its links.

| Page | Pattern | Example |
|---|---|---|
| A wallet, across protocols and chains | `/wallet/<address-or-ens>` | `/wallet/<name>.eth` |
| A protocol's front door | `/<chain>/<protocol>` | `/ethereum/liquity-v2` |
| How the protocol works | `/<chain>/<protocol>/info` | `/ethereum/liquity-v2/info` |
| How deep each explorer goes | `/coverage/<chain>` | `/coverage/ethereum` |
| Current list of explorers | `/llms.txt` | `/llms.txt` |

The wallet page takes a 0x address or an ENS name. A name redirects to the lower-cased address, and a name that resolves to nothing gets a page that says so. Add `?protocol=<protocol>` to read one protocol's positions for that wallet.

### Position pages

A position has its own page under its protocol. The shape depends on the protocol's family, so the general rule is to open the protocol's front door, or the wallet page, and follow the link to the position. Do not build a position path from memory when a page can give it to you. The shapes below show the main families.

| Family | Pattern | Example |
|---|---|---|
| Liquity V2 and its forks (troves) | `/<chain>/<protocol>/trove/<collateral>/<id>` | `/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154` |
| Lending by wallet (Aave V3, Morpho, Spark, Moonwell, Compound V2 and others) | `/<chain>/<protocol>/<wallet>` | `/ethereum/aave-v3/<wallet-address>` |
| Vaults and CDPs by id (MakerDAO, Fluid, Morpho positions, Lido Lend) | `/<chain>/<protocol>/<vault-or-nft-or-id>` | `/ethereum/makerdao/<vault-id>` |
| Liquidity positions (Uniswap, PancakeSwap, Fluid on Base) | `/<chain>/<protocol>/position/<id>` | `/arbitrum/uniswap-v3/position/<nft-id>` |
| Euler V2 holdings | `/<chain>/euler-v2/position/<account>/<vault>` | `/arbitrum/euler-v2/position/<account>/<vault>` |
| Vault products (Yearn, Morpho, Aave V3, IPOR Fusion) | `/<chain>/<protocol>/vaults/<vault>` | `/ethereum/yearn/vaults/<vault-address>` |

A page that returns 404 can mean the position is outside the explorer's coverage or the path shape is wrong. Check the protocol's front door and its coverage page before drawing a conclusion.

## Read-only limits

Rails never needs a wallet connection, a private key, a seed phrase or a signature.

- Never ask a person for a key, a seed phrase or a signature, and never ask them to connect a wallet.
- Never suggest a transaction, such as adding collateral, repaying or closing a position.
- A person's address is public chain data. Rails needs only the address or the ENS name.
- What you report is information. It is not financial advice, and it carries no recommendation to buy, sell, borrow or repay.

## Read a figure

Every number on a position page carries a receipt. The receipt says where the figure came from:

- a chain figure was read from a contract, and the receipt names the contract, the event or method, and the block
- a derived figure was computed, and the receipt gives the formula and the inputs it used, each tagged by its own source
- an off-chain figure came from outside the chain, such as a price feed, and the receipt says so

The page's text gives each figure and the block or time it was read at. The receipts open in a browser, through the page's provenance inspector, so when you read the page as text, point the person to the page to see a figure's receipt. How receipts work is at https://rails.finance/about/provenance.

When you quote a figure:

1. Give the figure with the block or time the page states it at, and say whether it is a chain, derived or off-chain figure.
2. Quote what the page says. Do not round away precision that changes a liquidation reading.
3. If a figure has no receipt, or the page says it could not read it, report that gap and do not fill it in.
4. Treat a figure as a reading at one block. Prices and health move, so say when it was read.

## Cite the page

End every answer with the URL of each page you read, in full, for example `https://rails.finance/ethereum/liquity-v2/trove/WETH/<id>`. A person can open the page and check every figure against its receipt.
