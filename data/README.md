# Ronin case sources

[The archive](cases.json) contains 20 public Ethereum transactions. Amounts, addresses, block numbers, transaction positions, times and fees come from the transaction histories, token transfers and internal calls on [Blockscout Ethereum](https://eth.blockscout.com/). Names and action types are annotations added to those records. The app includes the archive for offline use.

## Check a transaction

Open a card in the activity feed and select **Explorer**. Use these fields to compare the record with its source.

| Field | Meaning |
| --- | --- |
| `hash` | Public transaction identifier |
| `caller` and `target` | Initiator and target of the outer call |
| `moves[].from` and `moves[].to` | Sender and recipient of a specific transfer. They can differ from the parties to the outer call. |
| `moves[].id` | Local identifier used to remove duplicates |
| `raw` and `decimals` | Integer amount and decimal precision. Divide the integer by ten raised to the power of `decimals`. |
| `time` | Unix time of the block, in seconds |

The `code_bytes` table records the code size of each nonzero address at the block where it first appears in `moves`. The check used `eth_getCode` on the [Alchemy Ethereum RPC](https://www.alchemy.com/rpc/ethereum) with a hexadecimal block number. For this incident, which predates EIP-7702, a positive size identifies a contract. Zero means no code was present at that block. Ariadne labels such an address as a likely wallet. Its owner remains unknown. More specific roles such as bridge and liquidity pool come from the recorded activity.

## What the archive covers

The archive spans blocks 14,442,835 through 14,443,013 on March 23, 2022. [BlockSec](https://blocksec.com/blog/tracing-the-stolen-fund-of-the-ronin-bridge) and [Ronin](https://blog.roninchain.com/p/the-ronin-bridge-is-open-) provide context. The feed dates refer to the transactions, which took place before the public announcement.

1. Two withdrawals moved [173,600 ETH](https://etherscan.io/tx/0xc28fad5e8d5e0ce6a2eaf67b6687be5d58113e16be590824d6cfa1a94467d0b7) and [25,500,000 USDC](https://etherscan.io/tx/0xed2c72ef1a552ddaec6dd1f5cddf0b59a8f37f82bdda5257d9c7c37db7bb9b08) to the same account.
2. Two transfers of 1 ETH each and five USDC transfers funded two other accounts. [Account A received 11 million USDC](https://etherscan.io/address/0xe708f17240732bbfa1baa8513f66b665fbc7ce10#tokentxns). [Account B received 14.5 million USDC](https://etherscan.io/address/0x665660f65e94454a64b96693a67a41d440155617#tokentxns).
3. For each of six swaps, the archive pairs the outgoing USDC with an internal ETH payment in the same transaction. See the [1inch trade](https://etherscan.io/tx/0x7f7a65ee49c3c390d77fa5852280c75d6b4a345f1d8102b43aa6073fafa5cbb0) and [Uniswap trade](https://etherscan.io/tx/0xbe0a102e13ce64035bb5d48f040b44e78cd972a7afa723504681aca3b23b64f4) for examples. The archive omits intermediate trades between pools.
4. Five transfers returned a total of 8,564.680189130746195534 ETH to [the main account](https://etherscan.io/address/0x098b716b8aaf21512996dc57eb0615e2383e2f96). This figure sums the observed transfers back. Both accounts also had ETH available to cover fees.

The [full report](../docs/ronin-report.pdf) labels the intermediate accounts A (`0xe708…ce10`) and B (`0x6656…5617`) in the order they received USDC. These labels do not establish common ownership or repayment to victims.
