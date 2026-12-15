# Ariadne usability and accessibility review

[Illustrated review with before and after examples](ux-review.pdf) · 15 December 2026 · English interface

## Implementation check

The findings below and the illustrated PDF describe the earlier build. The [updated guide](guide.md) shows the current interface.

| Task | Result after the changes |
| --- | --- |
| Open Ronin without a key | **View case flow** opens the archived trades. Live search starts empty. **Use case address** fills the field without sending a request. |
| Compare the two views | The case shows the trades into ETH. **Trace USDC · 2 steps** lists all three destinations and offers scrolling controls when needed. |
| Navigate by keyboard | The first Tab reaches **Skip to flow map**. Enter opens it. Selecting **Swaps** keeps focus there and the next Tab reaches **Liquidity**. |
| Return to filtered results | Both Back buttons restore six swaps. Browser Forward reopens the three Uniswap V3 transactions. A simulated live search confirmed that returning to a completed feed made no further provider request. |
| Confirm the PDF scope | The count and download agree. The full report has 20 transactions and 26 transfers. The swaps report has 6 transactions and 12 transfers. |

Chromium checks covered six views at 35 widths between 320 and 1,440 CSS pixels. The selected controls and page containers fit at every width. An axe-core scan of ten views each at 390 and 1,366 pixels reported no automatic violations. Some map text required separate contrast checks. The measured text and background color pairs for the numbered arrows and node labels exceeded 4.5 to 1.

The Ronin, filtered swaps and Solana PDFs passed structural checks for reading order, headings, transfer descriptions and links. The [sample report](ronin-report.pdf) preserves all 20 transaction links in chronological order. These checks used local data and simulated touch. Physical devices, voice control, screen readers and live Alchemy responses still need independent testing.

## Make the first step obvious

I wanted to find out where the 25.5 million USDC went. The most prominent button, **Trace**, looked like the way to begin. With the prefilled Ronin address unchanged, it asked for an Alchemy key. Closing that dialog and selecting **View flow** gave me the answer without a key.

### Current first screen

Two actions compete for attention. The archive is already open, yet the live search looks like the primary way to explore it. The **Historical case** badge gives no hint that it opens a menu.

### Proposed first screen

Lead with **View case flow** and **No key needed**. Give live search its own empty field and label it **Search live · Key required** when no key is available. Keep the case address in the feed header and offer a way to copy it into a live search.

> Start here. A newcomer should be able to open the two branches, name the recipients and check the first withdrawal without opening the API key dialog. Keep the direct search available to returning analysts.

## Explain what each path follows

The same withdrawal produced two apparently different endings. The archive overview follows trades into ETH. The transaction tool tracks USDC for two steps. The data makes sense once that difference is clear.

### The case overview

**View flow** shows the main account splitting 25.5 million USDC into 11 million and 14.5 million. After the trades, about 8,564.68 ETH returns to the main account. This does not establish repayment to victims.

### The transaction view

**Trace flow** on that withdrawal ends at three contracts. “No paths rejoin” applies to the two USDC steps shown. On a 390 px screen the diagram is 408 px wide inside 330 px. I could swipe to reveal the third contract, but the view did not say to swipe.

### Make the choices specific

| Current label | Suggested label | What opens |
| --- | --- | --- |
| View flow | View case flow | Documented trades and ETH returns |
| Trace flow | Trace USDC · 2 steps | A possible path in the same asset |
| Trace source | Earlier receipts | What the sender received before this transfer |
| Follow funds | Later transfers | What the recipient sent next |

Generate the asset name from the selected transfer. Label the first two views **Case overview** and **USDC only**. Give the diagram a short text summary with all three destinations and an edge cue when content extends offscreen.

> A number belongs to its view. I clicked 1 on the main map and saw the two withdrawals. Clicking 1 in the case diagram showed two outgoing transfers to account A. Use “Map link 1” and “Case link 1” to distinguish both from report step 1.

## Give mobile controls enough room

At 320 CSS pixels wide, I could still open the 25.5 million USDC withdrawal. The three action labels ran into one another. Each button had 77 px of inner width. **Follow funds** needed 88 px. At 360 px it still overflowed.

### A layout trial at 320 px

A temporary one-column layout gave each button 250 px of inner width and at least 44 px of height. All three labels fit. Retain the compact row where it fits, then wrap or stack based on the content.

### Make the next action visible

| Finding | Recommended change |
| --- | --- |
| At 390 px, the category strip uses 493 px inside 363 px. **Bridges** is cut off and **Contracts** starts offscreen. | Wrap categories onto a second row or add an explicit **More filters** control. Keep the active category and count visible. |
| The first exercise begins 1,304 px below the top of a 760 px help dialog. After selecting Solana, the trace button sits under the map. | Offer **Try the 100 USDC exercise** near the case opener. Once loaded, show **Trace 100 USDC** above the feed. |
| Tapping the LP information icon opened a useful definition. The touch target measured 21 × 21 px. | Keep the explanation. Enlarge the tappable area without crowding the neighboring action. The [W3C target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) accounts for spacing and equivalent controls. |

> Retest at 320 and 360 px. All actions should be readable and reachable. A diagram may need horizontal movement. The surrounding text and controls should fit the viewport. See [W3C guidance on reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

## Reach the map without tabbing through the feed

Starting at the top of the desktop page, **Expand map** was the 94th Tab stop. The feed comes before it in keyboard order. **View flow** was the 15th stop and opens a different diagram. A temporary **Skip to flow map** button at the first Tab stop opened the existing map with Enter.

### Keep the user’s place

In the expanded map, two Tabs from **Close** reached link 1. Enter opened both withdrawals. Esc returned to the previous control at each level. Keep this behavior.

After I selected **Swaps** with Enter, focus moved to the document body. The next Tab landed on **All**, skipping back to the start of the row. Preserve focus on the active category and announce “6 of 20 transactions” when the results change. See [W3C guidance on focus order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html).

### Improve text contrast

The desktop home scan flagged **43 elements** across four recurring color pairs. Forty were timestamps and short transaction identifiers. The mobile home scan flagged 23. The [WCAG 2.2 AA threshold for normal text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) is 4.5 to 1.

| Text | Current | Trial | Proposed color |
| --- | --- | --- | --- |
| Trace on orange | 3.35:1 | 5.72:1 | White on #BB3713 |
| Active navigation | 3.92:1 | 5.72:1 | #BB3713 on white |
| Times and hashes | 3.51:1 | 5.62:1 | #5D687B on white |
| Date in the feed | 3.63:1 | 5.29:1 | #5D687B on #F7F8FA |

Ratios are truncated to two decimal places. A second scan of the same desktop home screen with the temporary palette returned zero automatic text-contrast failures. Some regions still required manual review.

### Give similar controls distinct names

Both withdrawal buttons are named **Bridge withdrawal**. Include amount and asset in each accessible name. The scan also flagged five map labels on the desktop home screen. Their accessible names contain the main words, so check [label matching](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) with voice input before treating these as confirmed defects.

## Make the report scope predictable

I selected **Swaps**, opened **Uniswap V3** and used **Back**. The app correctly restored all six swaps. The nearby **All 20** count stayed visible, and the download button gave no count. I had to open the report to confirm its scope.

### Two downloads from the same case

| Selection | Transactions | Transfers | Proposed button |
| --- | --- | --- | --- |
| All | 20 | 26 | PDF · 20 transactions |
| Swaps | 6 | 12 | PDF · 6 transactions |

Keep the chronological timeline and verification links. Add a visible “Showing 6 of 20” beside the category and include the count in the download button’s accessible name. The full export has selectable English text and no PDF structure tree. Check [tagging and reading order](https://www.w3.org/WAI/WCAG22/Techniques/pdf/PDF3) with a screen reader.

### What to change first

1. **Start and interpret.** Separate the case from live search. Show the asset and time horizon of each trace. Test whether a first-time visitor can explain why the USDC paths end while the case shows ETH coming back.
2. **Remove access barriers.** Stack narrow controls, add the keyboard shortcut, preserve focus and darken low-contrast text. Verify the results with keyboard, touch and assistive technology.
3. **Support recovery.** Keep the app’s **Back** behavior when using browser Back. In a fresh tab, browser Back left the investigation. For the 2022 case, explain why **7 days** returns no results, change “7 j” to “Last 7 days” and keep one clear reset action.

### How this review was conducted

15 December 2026. A task-based walkthrough of the local English build in Chromium 153 used mouse, keyboard and emulated touch at widths from 320 to 1,366 CSS pixels. I tested the Ronin archive, both exercises, invalid input, the key prompt, history, favorites, filters, map links and PDF exports. No live Alchemy calls were made.

axe-core 4.14.1 checked nine views at each of two widths. The alternative layouts, colors and shortcut ran only in a temporary browser session. This review includes no participant study, physical phone test or screen-reader session. Accessibility conformance remains unverified.
