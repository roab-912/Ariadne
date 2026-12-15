# Ariadne

Ariadne traces the movement of funds on **Ethereum, Arbitrum, Base, Polygon, BNB Smart Chain and Solana**. Start with a wallet, a transaction or a token. Follow transfers on an interactive map, inspect each transaction in the feed and export a chronological PDF report.

[**Watch the walkthrough**](docs/demo-ariadne.mp4) · [User guide](docs/guide.md) · [Printable guide](docs/guide-ariadne.pdf) · [Sample report](docs/ronin-report.pdf) · [Technical documentation](docs/technical.md)

[![Ariadne walkthrough. Where did the 25.5 million USDC withdrawn from the Ronin Bridge go?](docs/images/demo.png)](docs/demo-ariadne.mp4)

The **2 min 4 sec** video has English narration, on-screen captions and nine chapters. If your browser cannot play it in the repository, download the [MP4](docs/demo-ariadne.mp4). An [English SRT file](docs/demo-ariadne.en.srt) is also available.

| Time | What you’ll see |
| --- | --- |
| 00:00 | The Ronin Bridge investigation |
| 00:07 | Launch Ariadne and open the case without an API key |
| 00:19 | Click a numbered arrow to find both withdrawals |
| 00:32 | Follow the funds through two accounts |
| 01:01 | Filter swaps and open a protocol’s feed |
| 01:11 | Export a PDF report and check the evidence |
| 01:26 | Trace a split and a merge on Solana |
| 01:39 | Set up a live search |
| 01:59 | Reopen the offline case |

## Run locally

Install [stable Rust and Cargo](https://rustup.rs/) and the native build tools for your platform. From the directory containing `Cargo.toml`, run

```sh
cargo run --locked
```

Open **[http://127.0.0.1:8787](http://127.0.0.1:8787)**. Keep the terminal open while you use the app. The first build may need internet access to download dependencies. Once built, Ariadne can open the archive, run both exercises and generate reports offline. Press **Ctrl+C** in the terminal to stop the server.

## Follow the Ronin withdrawals

Ariadne opens its single historical case, [the Ronin Bridge attack](https://blocksec.com/blog/tracing-the-stolen-fund-of-the-ronin-bridge). The archive covers 20 Ethereum transactions on March 23, 2022.

1. Click **1** on the flow map, then select the **25,500,000 USDC** withdrawal. On mobile, open **Map** first.
2. Select **Follow funds** to see five outgoing transfers. Choose **Back**, then **View flow** to see how the funds split between two accounts.
3. Close the diagram and select **Swaps** to isolate six trades. Click **Uniswap V3** on the map to inspect its three trades. **Back** restores your filters.
4. Choose **All**, then **PDF report**. The [full report](docs/ronin-report.pdf) covers 20 transactions and 26 transfers. If you keep a filter active, the report includes only matching transactions.

![Two accounts receive 11 million and 14.5 million USDC. Five transfers bring ETH back to the main account.](docs/images/ronin-flow.png)

**The ETH returned to the account that received the withdrawals. This does not show that the victims were repaid.** The [archive and its sources](data/README.md) cover only part of the activity.

To practice with smaller amounts, open **?** and go to **Splits and merges**. Each exercise follows 100 USDC split into two transfers of 50 USDC that later reach the same address.

## Search live data

1. Create an app in the [Alchemy dashboard](https://dashboard.alchemy.com/) and enable the networks you need. Open **API keys** in Ariadne and save a shared key or separate keys by network.
2. Choose **Wallet**, **Transaction** or **Token**. Enter a public address, transaction identifier or token contract or mint. **All networks** searches the five EVM networks for a `0x` reference. A valid Solana address or signature selects Solana.
3. Click **Trace**. Read any warnings and use **Load more** before exporting if you need more of the history.

**Never enter a wallet private key or recovery phrase.** Ariadne only needs an Alchemy API key for live queries. Reloading the tab clears the keys. Reports are generated in your browser and include the public references you examined.

See the [user guide](docs/guide.md) for examples, a glossary and troubleshooting. The [technical documentation](docs/technical.md) covers the Rust backend, local API, network coverage, tracing rules and tests.
