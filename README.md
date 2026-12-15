# Ariadne

Ariadne is a local Rust application for tracing funds on **Ethereum, Arbitrum, Base, Polygon, BNB Smart Chain and Solana**. Start with a wallet, transaction or token. Follow the numbered arrows on the map, inspect the transfers in the activity feed and export a chronological PDF report.

[Watch the walkthrough](docs/demo-ariadne.mp4) · [User guide](docs/guide.md) · [Printable guide](docs/guide-ariadne.pdf) · [Sample report](docs/ronin-report.pdf) · [Technical reference](docs/technical.md)

## Quick start

**Explore the Ronin case and practice exercises without an API key or a connected wallet.**

Install [Rust and Cargo](https://rustup.rs/) and the native build tools for your platform. In the directory containing `Cargo.toml`, run

```sh
cargo run --locked
```

Open [**http://127.0.0.1:8787**](http://127.0.0.1:8787) and select **View case flow**. The first build may download dependencies. Once built, the archive, exercises and PDF export work offline. Keep the terminal open while using Ariadne. Press **Ctrl+C** to stop the server.
D:\Documents\Code\GitHub\Ariadne\docs\demo-ariadne.mp4
[![Ariadne walkthrough. Where did the 25.5 million USDC withdrawn from the Ronin Bridge go?](docs/images/demo.png)](docs/demo-ariadne.mp4)

The [2 min 4 sec video](docs/demo-ariadne.mp4) includes English narration and captions. You can also download the [English subtitles](docs/demo-ariadne.en.srt).

<details>
<summary>Video chapters</summary>

| Time | What you’ll see |
| --- | --- |
| 00:00 | The Ronin Bridge investigation |
| 00:07 | Launch Ariadne and open the case without an API key |
| 00:19 | Click a numbered arrow to find both withdrawals |
| 00:32 | Follow the funds through two accounts |
| 01:02 | Filter swaps and open a protocol’s feed |
| 01:12 | Export a PDF report and check the evidence |
| 01:26 | Trace a split and a merge on Solana |
| 01:39 | Enter a public transaction hash and see the API key prompt |
| 01:59 | Review how to run Ariadne offline |

</details>

## Where did the 25.5 million USDC go?

Ariadne opens with 20 archived Ethereum transactions from the [Ronin Bridge attack](https://blocksec.com/blog/tracing-the-stolen-fund-of-the-ronin-bridge) on March 23, 2022. The recipient split the USDC between two accounts. They exchanged it for ETH and sent about 8,564.68 ETH back to the original account in five transfers. The [archived evidence](data/README.md) does not establish repayment to victims.

![One account sends 11 million USDC to one address and 14.5 million to another. Both trade USDC for ETH and send ETH back to the first account.](docs/images/ronin-flow.png)

To check the withdrawal, close the overview and select **1** on the main flow map. On mobile, open **Map** first. Choose **25,500,000 USDC** to inspect the sender, recipient and transaction details.

| Question | What to select |
| --- | --- |
| What did the sender receive before this payment? | **Earlier receipts** |
| What did the recipient send next? | **Later transfers** shows five outgoing USDC transfers in this case. |
| Where could the USDC have gone in two steps? | **Trace USDC · 2 steps** follows USDC to three contracts. |
| What happened after the trades? | **View case flow** in the Ronin banner follows the documented exchanges into ETH. |

A two-step trace follows one asset on one network. It shows a possible path because an account can spend funds it already held. Each diagram numbers its own links. One link can group several transactions.

## Try a split and a merge

Select **Try the 100 USDC exercise**, choose **Solana** or **BNB Smart Chain**, then select **Trace 100 USDC** above the feed. In both simulations, one account sends 50 USDC to each of two addresses. Both addresses then send their share to the same recipient.

The **BNB Smart Chain** exercise opens with **All networks** selected. Choose the scope you want before exporting.

- **BNB only** — Select **BNB Smart Chain** in the network menu, then **Run exercise** to see the five BNB transactions.
- **All five networks** — Keep the full set of 27 simulated transactions to explore swaps, bridges and liquidity pools. Select **Liquidity** and tap or hover over the information icon next to **LP** for a definition.

## Search live data

1. Enable the networks you need in the [Alchemy dashboard](https://dashboard.alchemy.com/). Under **API keys** in Ariadne, save a shared Alchemy key or a separate key for each network.
2. Under **Start an investigation**, choose **Wallet**, **Transaction** or **Token**. Paste a public wallet address, a transaction hash or signature, or a token contract or mint address. On the Ronin home screen, **Use case address** fills in the main address without submitting it.
3. Check the network and select **Search live**. **All networks** searches the five EVM networks for a `0x` reference. A valid Solana address or signature selects Solana automatically.

Ariadne can match supported Across bridge deposits and payouts when both records are available. See [network coverage and limits](docs/technical.md#network-coverage) for details.

**Never enter a wallet private key or recovery phrase.** Live queries send the relevant API key through the local server to Alchemy. Reloading the tab clears the keys and search history. Favorites remain in browser storage.

## Export an investigation report

The **PDF** button shows how many loaded transactions match the current filters. For live searches, read the warnings and use **Load more** before exporting if you need more history.

| Ronin selection | Transactions | Transfers |
| --- | --- | --- |
| [Full case](docs/ronin-report.pdf) | 20 | 26 |
| **Swaps** | 6 | 12 |

The browser generates the report locally, with one step per transaction, oldest first. Review the public addresses, transaction identifiers and search path before sharing it.

## Keyboard and mobile access

- From the top of the page, press **Tab**, then **Enter** to open the enlarged map. Press **Esc** to return through nested dialogs.
- Select an address to open its feed. **Back** in Ariadne or your browser restores the previous feed and filters.
- On narrow screens, swipe or use the arrow buttons to move across a wide trace. The list below the diagram gives the destination addresses and amounts.

The [latest accessibility retest](docs/ux-retest.md) and [illustrated PDF](docs/ux-retest.pdf) document remaining issues with keyboard focus in short windows, filter visibility in forced colors and the network menu on small screens. The layout trials in the report are proposals.

The [user guide](docs/guide.md) includes a glossary and troubleshooting tips. The [technical reference](docs/technical.md) covers the Rust backend, local API and [test commands](docs/technical.md#check-a-change).
