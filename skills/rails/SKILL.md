---
name: rails
description: Read DeFi lending, CDP, liquidity-pool and vault positions from Rails (rails.finance), a read-only explorer. Use when a person asks about a position, a wallet's positions, how close a position is to liquidation, how a protocol works or a protocol's current state, including when the protocol's frontend is down. Gives the URL patterns to open and how to quote a figure.
---

# Rails

Rails (https://rails.finance) is a read-only explorer for DeFi positions. Each page is built from chain data, and figures on a position page carry a receipt that names their source.

## When to use it

The list below gives the questions that call for Rails.

- a lending, CDP, liquidity-pool or vault position, theirs or someone else's
- the positions a wallet holds across protocols
- how close a position is to liquidation, and what moved its health
- how a protocol works, or what its current state is
- a position or protocol whose frontend is down

Rails reads the chain and its own index of it, so a position page works when the protocol's frontend does not.

## Find the current list of explorers

Fetch https://rails.finance/llms.txt for the list of explorers and the chains they sit on. It is regenerated from the site, so it is the only list to trust. Fetch `/coverage/<chain>` (for example https://rails.finance/coverage/ethereum) to see how deep each explorer goes on that chain: which positions it covers, how far back its history reaches and what it leaves out. Read the coverage page before telling a person that a position does not exist, because an explorer may not cover it.

## URL patterns

The table below lists the page paths, all relative to https://rails.finance. `<chain>` and `<protocol>` are the slugs that llms.txt shows in its links.

| Page                                  | Pattern                     | Example                     |
| ------------------------------------- | --------------------------- | --------------------------- |
| A wallet, across protocols and chains | `/wallet/<address-or-ens>`  | `/wallet/<name>.eth`        |
| A protocol's front door               | `/<chain>/<protocol>`       | `/ethereum/liquity-v2`      |
| How the protocol works                | `/<chain>/<protocol>/info`  | `/ethereum/liquity-v2/info` |
| How deep each explorer goes           | `/coverage/<chain>`         | `/coverage/ethereum`        |
| Current list of explorers             | `/llms.txt`                 | `/llms.txt`                 |

The wallet page takes a 0x address or an ENS `.eth` name with at least three characters before `.eth`. A name redirects to the lower-cased address, and a name that resolves to nothing gets a page that says so. Add `?protocol=<protocol>` to read one lending, CDP or vault protocol's positions.

### Position pages

A position has a page under its protocol. The shape depends on the protocol's family, so the general rule is to open the protocol's front door, or the wallet page, and follow the link to the position. Do not build a position path from memory when a page can give it to you. The table below shows the main families.

| Family | Pattern | Example |
| --- | --- | --- |
| Liquity V2 troves | `/<chain>/liquity-v2/trove/<collateral>/<id>`, collateral case-sensitive (WETH, wstETH, rETH) | `/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154` |
| Lending by wallet, for example Aave V3, Spark, Moonwell, Compound V2, and Morpho on Base and Arbitrum | `/<chain>/<protocol>/<wallet>` | `/ethereum/aave-v3/<wallet-address>` |
| Vaults and CDPs by id, for example MakerDAO, Fluid, Lido Lend, and Morpho on Ethereum | `/<chain>/<protocol>/<vault-or-nft-or-id>` | `/ethereum/makerdao/<vault-id>` |
| Liquidity positions, for example Uniswap V3 and PancakeSwap V3 | `/<chain>/<protocol>/position/<id>` | `/ethereum/uniswap-v3/position/<nft-id>` |
| Euler V2 holdings, for example on Arbitrum | `/<chain>/euler-v2/position/<account>/<vault>` | `/arbitrum/euler-v2/position/<account>/<vault>` |
| Vault products, for example Morpho, Aave V3 and Yearn | `/<chain>/<protocol>/vaults/<vault>` | `/ethereum/morpho/vaults/<vault-address>` |

Several explorers have shapes of their own, for example Compound V3, Aave V4 and Alchemix, and some liquidity explorers go by wallet, such as Uniswap V4, Aerodrome and Balancer V3. Reach their positions from the front door or the wallet page.

A page that returns 404 can mean the position is outside the explorer's coverage or the path shape is wrong. Check the protocol's front door and its coverage page before drawing a conclusion.

## Read-only limits

The list below sets the limits, since Rails never needs a wallet connection, a private key, a seed phrase or a signature.

- Never ask a person for a key, a seed phrase or a signature, and never ask them to connect a wallet.
- Never suggest a transaction, such as adding collateral, repaying or closing a position.
- A person's address is public chain data. Rails needs only the address or the ENS name.
- Report information only, with no recommendation to buy, sell, borrow or repay.

## Read a figure

The list below names the three kinds of figure and what the receipt says for each.

- a chain figure names, where it has them, the contract, the event or method and the block
- a derived figure gives the formula and the inputs it used, each tagged by its source
- an off-chain figure, such as a price feed, says so

A position card states the block or time it was read at, where the page knows it. Receipts, and whether a figure is a chain, derived or off-chain figure, open only in a browser through the page's provenance inspector, so point the person to the page for them. How receipts work is at https://rails.finance/about/provenance.

Follow the steps below when you quote a figure.

1. Give the figure with the block or time the page states it at. Where the page states none, say so. Prices and health move, so a figure is a reading at that moment.
2. Quote what the page says. Do not round away precision that changes a liquidation reading.
3. If the page says it could not read a figure, report that gap and do not fill it in.

## Cite the page

End every answer with the URL of each page you read, in full, for example `https://rails.finance/ethereum/liquity-v2/trove/WETH/<id>`. A person can open the page and check a figure against its receipt.
