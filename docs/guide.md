# Ariadne user guide

[Watch the walkthrough](demo-ariadne.mp4) · [Printable guide](guide-ariadne.pdf) · [Ronin report](ronin-report.pdf) · [Technical documentation](technical.md)

## Open the Ronin case

**Where did the 25.5 million USDC withdrawn from the Ronin Bridge go?** Follow the transfers on Ethereum to find the two accounts that received the funds, inspect their trades and prepare a report.

### Start Ariadne on your computer

1. Install [Rust and Cargo](https://rustup.rs/) and the build tools for your platform. Open a terminal in the folder containing `Cargo.toml`.
2. Run `cargo run --locked`. The first build may download dependencies. Keep the terminal open while you use Ariadne.
3. Open [http://127.0.0.1:8787](http://127.0.0.1:8787) in your browser. The app includes the Ronin archive. Once built, it works offline.

![The Ronin case opens with a transaction feed on the left and a numbered flow map on the right.](images/ronin-feed.png)

Choose **View case flow** for an overview, or look for **Showing 20 of 20 transactions** above the feed. Each card represents one transaction, which can include several transfers. Times follow your browser’s time zone.

> The archive covers selected transactions from March 23, 2022. You can complete this investigation without an API key or a connected wallet.

## Find a withdrawal on the map

The center of the map is the address under review. Each numbered arrow groups transactions between two points. On mobile, select **Map**. From the top of the page, press **Tab** then **Enter** to open the map with the keyboard.

1. Click **1** between Ronin Bridge and the central account. You’ll see withdrawals of 173,600 ETH and 25,500,000 USDC.
2. Select **25,500,000 USDC**. Under **Transfers in this feed**, find the two addresses linked by an arrow.
3. Read the arrow from left to right. The bridge `0x1a2a…54f2` sent the funds to `0x098b…2f96`. The address that started a transaction can differ from the address that sent the money.

![The USDC withdrawal shows the sender, recipient and three tracing controls.](images/withdrawal-details.png)

Select **Explorer** to check [the transaction on Etherscan](https://etherscan.io/tx/0xed2c72ef1a552ddaec6dd1f5cddf0b59a8f37f82bdda5257d9c7c37db7bb9b08). Its public identifier stays the same even when the order of the feed changes. This link requires internet access.

> Click an address to open its feed. Use **Back** in the app or your browser to restore the previous feed and filters. Press **Esc** to return to the previous dialog or close the current one.

## Follow both paths

In the details for the 25,500,000 USDC withdrawal, select **Later transfers**. Five outgoing transfers appear. Select **Back**, then **View case flow**. The case follows trades into ETH. The separate **Trace USDC · 2 steps** diagram stops at the three contracts that received USDC.

![The orange lines show USDC going to two accounts. The green lines show ETH sent back to the main account.](images/ronin-flow.png)

### Read the diagram from left to right

| Step | What happened |
| --- | --- |
| Withdrawal | The main account received 25,500,000 USDC from the bridge. |
| Split | Account A, ending in `ce10`, received 11 million USDC. Account B, ending in `5617`, received 14.5 million USDC. |
| Trades | Each account traded USDC for ETH three times. A used 1inch and B used Uniswap V3. |
| Return | Five transfers brought about 8,564.68 ETH back to the main account. |

Click an arrow or expand the rows below the diagram to examine the transactions. Close the diagram, choose **Swaps** and click **Uniswap V3** on the map. Its three trades appear. **Back** restores all six trades.

> ETH and USDC use different units. You cannot add them together. The return of ETH to the main account does not establish that the victims were repaid or tell us the final loss.

## Trace a merge on Solana

Select **Try the 100 USDC exercise** in the Ronin banner. Choose **Solana**, then **Trace 100 USDC** above the feed. Swipe or use the arrow buttons to see a wide diagram. The list below it gives each destination and amount.

![The recipient splits 100 USDC into two transfers of 50 USDC. Both paths lead to one address.](images/solana-exercise.png)

One account receives 100 USDC. It sends 50 USDC to each of two other accounts. Both forward 50 USDC to the same address. Expand **Observed transfers** to see the initial payment and the four transfers that followed.

### Choose a tracing tool

| Control | Question it answers |
| --- | --- |
| **Earlier receipts** | What did the sender receive before this payment? |
| **Later transfers** | What did the recipient send after receiving this payment? |
| **Trace USDC · 2 steps** | Which early outgoing transfers could reach the same address within two steps? |

All three tools follow one asset on one network. The trace button names the selected asset. A **path limit** is the most that could come from the original amount. If two paths each have a limit of 70 USDC and you started with 100, you cannot conclude that you traced 140 USDC.

> This exercise uses simulated data. A real account may spend funds it already held. The diagram shows one possible path.

## Run a live search

The badge at the top right shows the data source. **Historical case** means the Ronin archive, **Exercise** means simulated data and **Alchemy** means a live query.

1. Create an app in the [Alchemy dashboard](https://dashboard.alchemy.com/) and enable the networks you want to search.
2. Open **API keys** in Ariadne. Enter a shared key or expand **Keys by network**. A network-specific key takes priority over the shared key. Select **Save**.
3. Under **Start an investigation**, choose a type and network. Paste a public reference or select **Use case address** to copy the main Ronin address. Select **Search live**.

![The API keys dialog has a shared key field and an expandable section for each network.](images/api-keys.png)

### Which identifier should I use?

| Select | Ethereum, Arbitrum, Base, Polygon, BNB Smart Chain | Solana |
| --- | --- | --- |
| **Wallet** | Wallet or contract address, `0x` and 40 hexadecimal characters | Public address in Base58 |
| **Transaction** | Transaction hash, `0x` and 64 hexadecimal characters | Signature in Base58 |
| **Token** | Token contract address | Token issuance address, called the *mint* |

**All networks** searches all five EVM networks for a reference starting with `0x`. A valid Solana reference selects Solana automatically. Solana addresses and signatures are case-sensitive. For a token, select **Token** explicitly.

> Use only an Alchemy API key. Never enter a wallet private key or recovery phrase. Live requests count toward your Alchemy quota.

## Understand the map labels

Hover over a badge or the **ⓘ** symbol to read a definition. You can also use **Tab** to focus a button, press **Enter** to activate it or tap the information symbol on a touch screen.

| Term | What it means in Ariadne |
| --- | --- |
| **Wallet** | An address likely used to hold or send funds. Its activity alone cannot tell you who controls it. |
| **Smart contract** | A program that follows rules, for example to release or exchange funds. |
| **Bridge** | A service for moving funds between networks. A deposit on one network may lead to a payout on another. |
| **DEX** and **Swap** | A DEX is a decentralized exchange. A swap is a trade of one asset for another. |
| **LP** | A liquidity pool holds tokens that people deposit together so others can trade. LP can also mean liquidity provider. |
| **Token** | A digital asset. Check its network and contract or mint address to identify it. |
| **Solana program** | Code that a transaction calls. A program can run without receiving any of the funds. |
| **Address** | The available evidence does not establish a more specific role. |

![A tooltip explains what a liquidity pool does in a simulated transaction.](images/liquidity.png)

**Try it.** Open **Try the 100 USDC exercise** and select **BNB Smart Chain**. Stay in the multi-network feed, choose **Liquidity** and hover over the **ⓘ** next to **Liquidity added (LP)**.

> Each diagram numbers its links separately. **Map link 1** groups the two withdrawals. **Case link 1** shows the payments to account A. Filters can change map numbers.

## Prepare a PDF report

To reproduce the full example, click the source badge at the top right and select **Open the Ronin case**. Check that the feed shows **20 of 20 transactions**.

### Choose what to include

1. Select **All** or a category. **Swaps** keeps six trades in this case. The count changes to **Showing 6 of 20 transactions**.
2. Open **Filters** to narrow results by network, asset, date or another address involved in the transfer, called the *counterparty*. An asset filter keeps the whole transaction, including the other asset in a trade.
3. For live data, use **Load more** if needed and read the warnings. The report includes all loaded transactions that pass the filters, including those below the visible part of the page.
4. Check the count on the **PDF** button, then select it. Open the file in your browser’s downloads.

### Check the report

| Section | What to check |
| --- | --- |
| Summary | Confirm the network, dates, transaction count and any partial data warning. The full Ronin case also shows both paths. |
| Transaction timeline | Each step is one transaction, oldest first. Check addresses, amounts, fees and status. Blue links open real transactions for independent verification. |
| Reading guide and sources | Review the search path, filters, limitations and full public identifiers. |

The [sample Ronin report](ronin-report.pdf) has **20 transactions and 26 transfers**. Each of the six swaps includes two transfers. If you see only six transactions, select **All** and download the report again.

### Before you share

The browser builds the PDF locally. It excludes API keys and includes the public addresses and search path. Review those details before sending the file to anyone.

> A step in a report is one transaction. Arrow 1 on a map can group several steps. To match a transaction across reports, compare its full identifier.

## Troubleshoot common issues

| What you see | What to do |
| --- | --- |
| The browser cannot connect | Keep the terminal open and check the local address it prints. Open `http://127.0.0.1:8787`. If Ariadne is already using that port, open the running instance. |
| A search asks for a key | You started a live search. To return to the archive, close the dialog, click the source badge and select **Open the Ronin case**. |
| Alchemy rejects the key | Check the enabled networks and the key for the selected network. A network key overrides the shared key. If you hit the rate limit, wait before retrying. |
| The feed is empty | Select **All**, reset filters and verify the network and reference. For the March 2022 case, choose **Entire loaded feed**. |
| An address is missing from the map | The main map shows up to six counterparties. Open the transaction details for the other addresses. |
| The report button is disabled | Wait for loading to finish. At least one transaction must be visible. |
| A Solana transfer is missing | If you have the signature, select **Transaction**. Wallet and token searches may miss closed token accounts or transfers that omit the mint address. |
| The report seems incomplete | Check the filters, current feed and warnings. Return to the initial feed for a wider view. Repeat the search if pagination expired. |

### End your session

The star saves a public reference in your browser’s **Favorites**. Favorites survive a reload. **History** lists searches from this tab. Opening a live reference again may send new requests.

Select **Clear keys** under **API keys** or reload the page to clear the keys from memory. Press **Ctrl+C** in the terminal running Ariadne to stop the server.

> For more on coverage and interpretation, see the [technical documentation](technical.md) and [Ronin archive sources](../data/README.md) in the repository.
