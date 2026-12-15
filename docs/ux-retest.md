# Ariadne usability and accessibility retest

[Illustrated retest](ux-retest.pdf) · [Earlier review](ux-review.md) · [User guide](guide.md) · 15 December 2026

## A clearer first investigation

**Yes, Ariadne is easier to use.** I could open the Ronin case, follow the 25.5 million USDC withdrawal and export the six trades without entering a key. Browser Back restored my six swaps without reloading the data. A fixed dialog title can still hide the focused control.

### What changed for a first-time visitor

| Task | Earlier review | Retest |
| --- | --- | --- |
| Start the investigation | The main action asked for a key. | **View case flow** opens the archive. Live search has a separate empty field. |
| Open the enlarged map | 94 Tab stops | **One Tab, then Enter.** Two more Tabs reach map link 1. |
| Follow a payment at 320 px | Three labels overlapped. | All three buttons fit, each 252 × 44 px. |
| Read an LP definition | 21 × 21 px target | A 30 × 30 px button opens the definition on tap. |
| Change a filter | Focus returned to the page body. | **Swaps** stays focused. The next Tab reaches **Liquidity**. |
| Export six trades | The button gave no count. | **Showing 6 of 20 transactions** matches the button and the downloaded file. |

### Two diagrams now tell different parts of the story

**View case flow** follows the two branches through exchanges into ETH. **Trace USDC · 2 steps** stays in USDC. At 390 px the diagram still needs 78 px of sideways movement, but an arrow reveals the rest. The text list identifies all three destinations and their amounts.

> Keep both views. The case explains what happened across assets. The two-step trace shows one possible path for a single asset.

## Keep the focused control in sight

**First priority.** At 320 × 200 CSS pixels, press Tab and Enter to open the map. Press Tab twice. The first numbered arrow has focus, but the fixed “Flow map” title hides it completely. Pressing Enter can now open a transaction list without a visible indication of what was selected.

### How often the title hid a control

I moved forward and backward through the map, case overview, transaction details, filters and expanded key form. Each row covers 132 focus observations, including repeated visits to controls.

| Viewport in CSS pixels | Current interface | Temporary layout |
| --- | --- | --- |
| 1,366 × 768 | 2 hidden | 0 hidden |
| 640 × 400 | 7 hidden | 0 hidden |
| 320 × 200 | 19 hidden | 0 hidden |
| 390 × 844 | 1 hidden | 0 hidden |

**What worked in the trial.** Reserving scroll space for the title and letting it scroll away on very short screens removed all 29 instances. The two shortest viewports model the space available at 200% and 400% zoom on a 1,280 × 800 display.

### Keep the user’s place after opening an address

With **Swaps** selected, I opened **Uniswap V3** using the keyboard. Three trades loaded, but focus moved to the page body. The next Tab jumped to the map center. After browser Back, the next Tab went to a map link. Entering through the map shortcut and choosing the bridge returned focus to the shortcut.

> Move focus to the new feed heading, announce the selected address and count, and restore the originating node on return. Keep the existing Esc behavior inside nested dialogs.

## Make the selection visible

**On a small phone**, opening the network menu at 320 × 568 px left most choices below the screen. Scrolling revealed the list over the input and category buttons. I could still select Solana.

### A menu that covers the next action

With the menu open, axe flagged the wallet field and the partly covered **Liquidity** filter. These are warnings about the open menu. Both controls were usable after I closed it.

In a temporary layout, the network list expanded inside the form and the input had a larger touch area. The two target-size warnings cleared.

### Which category is active?

Choose **Swaps** and press Tab. In forced colors, **Liquidity** has a focus outline while **Swaps** looks like the other inactive categories. The selected state remains available to assistive technology through the button’s pressed state.

> Add a check mark to the selected category. Keep the focus outline on the control that will respond to Enter. These two cues serve different purposes.

**One wording change would help beginners.** After a bad Solana address, I saw “32 bytes required.” Lead with “Copy the full public address from your Solana wallet. Keep its uppercase and lowercase letters.”

## Check the scope before exporting

**The BNB exercise is easy to misread.** I chose **BNB Smart Chain**, saw a BNB banner and found an Ethereum swap at the top of the feed. The network selector still said **All networks**. Only five of the 27 transactions were on BNB Smart Chain.

### The PDF follows the feed

| Download | Transactions | Transfers |
| --- | --- | --- |
| Ronin, all activity | 20 | 26 |
| Ronin, swaps only | 6 | 12 |
| Solana exercise | 5 | 5 |
| BNB exercise, default feed | 27 | 33 |

Selecting **BNB Smart Chain** in the network menu and choosing **Run exercise** produced the expected five transactions. The current wider feed also includes 15 Ethereum, three Arbitrum, two Base and two Polygon transactions.

> Open the BNB exercise on BNB Smart Chain by default. Keep the wider practice feed available as an explicit **Explore all five networks** option so users can still try liquidity pools and bridges.

### How to interpret this retest

Chromium 153 ran the local English build. I used the keyboard, mouse, emulated touch, forced colors and reduced viewport sizes. The CSS trials ran only in the browser. The application was unchanged.

axe-core 4.14.1 reported no automatic violations in the 20 repeated checks. Of 24 additional checks, one flagged two targets in the open network menu. Some map contrast checks remained inconclusive. The four PDFs passed checks for reading order, transfer descriptions and link structure.

This walkthrough used local data. It did not include participants, physical phones, screen-reader sessions or a live Alchemy key. Accessibility conformance remains unverified.
