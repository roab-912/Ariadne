# Ariadne technical reference

[Project overview](../README.md) · [User guide](guide.md) · [Ronin archive](../data/README.md)

Ariadne runs locally. The Rust 2024 backend uses Axum and listens on `127.0.0.1:8787`. It embeds the web client and assets at compile time. After changing `web/` or `data/cases.json`, restart with `cargo run --locked` and reload the tab. Documentation and video files stay outside the executable.

## Request lifecycle

1. [The client](../web/app.js) determines the search type and network. **All networks** dispatches independent EVM requests, with at most two running at once. A valid Base58 reference selects Solana.
2. [The server](../src/main.rs) applies [input validation](../src/domain.rs) and routes the request to the [historical case](../src/cases.rs), [practice data](../src/demo.rs) or [Alchemy client](../src/alchemy.rs).
3. The server returns a page of transactions, observed roles, warnings and pagination cursors. The client groups transactions by network and hash. Within each transaction it deduplicates transfers by movement ID.
4. [The feed](../web/feed.js) applies filters. The [flow map](../web/graphics.js) and [individual traces](../web/branches.js) group transfers into separate sets of numbered links. The [report builder](../web/report.js) sorts a copy of the selection chronologically. The [PDF renderer](../web/pdf.js) lays out the pages in the browser.

### Local API

| Method and route | Purpose | Response fields |
| --- | --- | --- |
| `GET /api/config` | List networks, exercise references and case metadata | `networks`, `solanaId`, `cases`, `examples` |
| `POST /api/activity` | Load a feed or trace for one network | `items`, `entities`, `next`, `warnings` |
| `POST /api/flow` | Follow a transfer forward for up to two steps | `edges`, `merges`, `entities`, `warnings` |

The API exchanges JSON. PDF export works from the loaded feed without another data query. Request bodies are limited to 8 KiB. Live activity queries time out after 40 seconds and flow calculations after 60 seconds.

### Reproduce the case query without a key

With the server running, execute this PowerShell example. It returns **20 transactions and 26 transfers**.

```powershell
$base = 'http://127.0.0.1:8787'
$config = Invoke-RestMethod -Uri "$base/api/config"
$ronin = $config.cases[0]
$body = @{
    chain = 1
    kind = 'wallet'
    value = $ronin.wallet
    case_id = $ronin.id
    overview = $true
} | ConvertTo-Json
$page = Invoke-RestMethod -Uri "$base/api/activity" -Method Post -ContentType 'application/json' -Body $body
$page.items.Count
@($page.items.moves).Count
```

Setting `overview` to `$true` includes trades made by the two intermediate accounts. With `overview = $false` the results only cover the requested address. For the main account, that yields 14 transactions.

## Network coverage

The `NETWORKS` registry in [src/domain.rs](../src/domain.rs) defines the identifiers, explorer URLs, native assets, Alchemy endpoints and Across contract addresses. Ariadne uses 101 as an internal routing key for Solana.

| Network | ID | Native asset | Internal activity included |
| --- | --- | --- | --- |
| Ethereum | 1 | ETH | Internal transfers |
| Arbitrum | 42161 | ETH | External and token transfers only |
| Base | 8453 | ETH | Internal transfers |
| Polygon | 137 | POL | Internal transfers |
| BNB Smart Chain | 56 | BNB | Internal transfers |
| Solana | 101 | SOL | Explicit transfers in outer and inner instructions |

### EVM networks

- The [Alchemy Transfers API](https://www.alchemy.com/docs/data/transfers-api/transfers-endpoints/alchemy-get-asset-transfers) provides native transfers and ERC-20 or BEP-20 token activity. Ariadne requests internal transfers on the four networks shown above, including [BNB Smart Chain](https://www.alchemy.com/rpc/bnb). Each page contains up to 16 transfers per direction per network. If an [Alchemy cursor expires](https://www.alchemy.com/docs/reference/transfers-api-quickstart), run the search again.
- A transaction lookup reads the transaction, receipt, block, ERC-20 logs and [token metadata](https://www.alchemy.com/docs/reference/alchemy-gettokenmetadata). Internal transfer lookups are limited to the first 1,000 in the block. A failed transaction produces no transfers. Transfer histories exclude NFTs and calls with no value transfer.
- Ariadne identifies assets by network and contract address, or by the native currency of that network. Raw quantities remain base-10 integers. Details show the available precision. A symbol or icon alone cannot establish a token’s identity.
- Swap, Mint and Burn events compatible with [Uniswap V2](https://github.com/Uniswap/v2-core/blob/master/contracts/interfaces/IUniswapV2Pair.sol) and [V3](https://github.com/Uniswap/v3-core/blob/main/contracts/interfaces/pool/IUniswapV3PoolEvents.sol) inform classification. Other protocols can emit the same signatures. Ariadne assigns a protocol name only for a recognized address or a historical annotation.
- Cross-network matching covers [Across FundsDeposited and FilledRelay events](https://github.com/across-protocol/contracts/blob/master/contracts/interfaces/V3SpokePoolInterface.sol) on the [configured SpokePools](https://legacy.docs.across.to/chains-and-contracts). It compares networks, deposit ID, participants, assets and initial quantities. The other receipt must be available in the feed or on the loaded pages for the depositor or recipient. A missing match leaves the outcome open.

### Solana

The [Solana adapter](../src/alchemy/solana.rs) reads SOL and SPL token transfers. For a wallet, it requests the 12 most recent address signatures and four signatures for each of up to six [current SPL accounts](https://solana.com/developers/docs/rpc/http/gettokenaccountsbyowner). Each source has its own cursor. Repeated signatures are deduplicated. A mint lookup only finds transactions that mention that mint, so some simple SPL transfers can be missed. Closed accounts may also be absent.

The server retrieves [finalized signatures](https://solana.com/developers/docs/rpc/http/getsignaturesforaddress) and [parsed transactions](https://solana.com/developers/docs/rpc/http/gettransaction). It keeps explicit SOL, SPL and Token-2022 transfers, including [inner instructions](https://solana.com/developers/docs/rpc/json-structures). It displays fees in SOL and substitutes known owners for token accounts unless the account itself is the subject of the search. Balance changes, rent and account closures alone do not count as transfers. Called programs appear separately. Opening a program shows transfers from transactions that invoke it.

Pages start with the most recent signatures. Earlier outgoing transfers may fall outside the loaded page. The trace excludes movements in the same slot if their order cannot be verified. Across matching is limited to the supported EVM networks.

## How tracing works

**Later transfers** and **Earlier receipts** explore one step at a time for the same asset and network. Each path has its own upper limit. Paths can overlap, so adding their limits can double count funds. The trail above the feed takes you back to earlier results.

The **Trace** button names the selected asset and the two-step limit. It allocates the starting amount to the earliest compatible outgoing transfers over two steps. An outgoing transfer consumes at most the available credit. A later receipt can never fund an earlier transfer. The [flow engine](../src/flow.rs) groups multiple payments to the same intermediary and detects shared recipients. It examines the first page for the starting address and up to six intermediaries. Existing balances mean the result is a hypothesis. The dedicated Ronin view uses documented swaps to show the two assets on separate scales.

### Interpreting results

- The chronological comparison uses timestamp, network, block, available transaction position and identifier. Equal timestamps on different networks cannot establish actual order. Within a block, tracing requires verifiable order.
- The backend preserves raw amounts and token addresses. It uses `BigUint` for allocations. The client formats decimal strings and uses `BigInt` for exact arithmetic. English formatting uses commas for thousands and a period for the decimal point.
- [EVM categories](../src/evm.rs) and map roles depend on observable evidence. Live classification inspects up to 12 addresses per page and network with a three-second timeout. Transfers remain visible if the lookup fails.
- Live EVM classification checks current code and recognizes [EIP-7702 delegation](https://eips.ethereum.org/EIPS/eip-7702). The archive uses code size at the first recorded block for each address. These roles cannot establish ownership.
- The main map shows up to six counterparties, selected by interaction frequency. Links are numbered by their first visible transaction. Filters or newly loaded pages can change those numbers.
- The PDF summary may show confirmed amounts received and sent for the most frequently transferred asset at an address. Totals exclude fees and keep networks, asset identifiers and decimal scales separate. The timeline orders transactions from oldest to newest even if the feed is reversed.

The PDF writer records headings, paragraphs, links and transfer figures in reading order. Each transfer figure includes a description of its sender, recipient and amount. Decorative elements and repeated headers and footers are marked as artifacts.

## API keys and local data

The browser holds keys in memory. For each live query it sends the relevant key in the request body to the local server. The server contacts the configured Alchemy host over HTTPS. The client disables redirects and maps errors to local messages to keep URLs containing a key out of the response.

Browser Back and Forward restore feeds, filters and scroll positions from memory within the current page session. The browser history entry holds only a session identifier and a visit index. Completed searches reopen without another provider request. Reloading the page clears keys and the in-memory results. Favorites persist in browser storage. PDF reports include public addresses, transaction identifiers and search paths. The server is intended for a trusted local machine. Explorer links open external services.

## Check a change

```sh
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

The [usability review and implementation checks](ux-review.md) cover keyboard navigation, narrow layouts, contrast and report scope. The Rust suite includes local RPC fixtures. The optional browser suite requires Node.js, Playwright and Chromium. Stop any running Ariadne instance first. The script starts and stops its own debug server on port 8787.

```sh
cargo build --locked
npm install --no-save --no-package-lock playwright-core
npx playwright-core install chromium
node tests/browser.cjs
```

To use an existing Chromium installation, set `CHROMIUM_PATH` to its executable. The browser test simulates key-dependent requests and checks the map, filters, tracing, PDF downloads and links. If Poppler’s `pdftotext` is available, the test also checks the report text.

## Assets and walkthrough

The server includes [jsPDF](../web/assets/jsPDF-LICENSE.txt) 4.2.1 from `dist/jspdf.umd.min.js`, [Inter](../web/assets/Inter-LICENSE.txt) and icons from [Web3icons](../web/assets/Web3icons-LICENSE.txt). The regular and bold TTF files for PDF export were produced from `inter.woff2` with FontTools at weights 420 and 700.

The [walkthrough](demo-ariadne.mp4) uses a local Chromium session and the [report downloaded from that session](ronin-report.pdf). Pointer effects, zooms and [English captions](demo-ariadne.en.srt) were added during editing. No API key was entered. The live search demonstration ends at the key prompt.

The English narration was synthesized locally with [Piper’s US English LJ Speech voice](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD). The voice uses [The LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/) by Keith Ito and Linda Johnson, 2017.
