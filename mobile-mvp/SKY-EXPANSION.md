# Hearthline Sky expansion

## Android playthrough

1. Open Tonight and tap **Cook This** on the first pick. The kitchen window loads separately. In Passport, each of the first five distinct stamps adds a miniature to the shelf. Try the herb pot, kettle, spice jars, whisk and soy cruet. Switch from Morning Linen to Rainy Dusk at two stamps and Midnight Ramen at four. Drag Braise to turn or tap to hop. Reduced motion and unavailable WebGL use the SVG scene.
2. Enable **Kitchen sound** in the top bar. Listen for the lid and steam on a Braise tap or Basket opening, ceramic notes on Pantry and Shop, and a rising chord for a new stamp or Duel match. Background and resume the app during Focus rain.
3. Equip a Passport outfit. Start Focus Cook Mode, advance a step, shorten the timer and watch for extra steam in the final 30 seconds. Finish with **Mark Cooked!** to see the lantern swing and Braise hop.
4. After cooking or clearing a Mystery Basket, change the glaze, garnish artwork and mood in **Plating Studio**. Try the Android share sheet and PNG download. The 1800 × 1200 image is rendered locally. A garnish is a decorative stamp. It does not change the recipe.
5. Pin Tonight’s pick, a Duel winner, a previously cooked favorite or a Cook’s Nook dish. Open **Fridge Board** below the games on Tonight. Pin the same meal twice and sync twice. Shop should include both meals once. The Monday–Sunday board stays pinned until changed.
6. In **Dinner Duel**, choose two to four players. Set a name, color, tastes and exclusions for each. The household profile and all participating cards are combined before ranking. Unrecognized exclusions block play. Confirm the final player’s exclusion applies on the very first turn. Vote yes on a shared dish and feel for the match pulse. A single pass should disqualify that dish.

## Verification

The production build passed typecheck, ESLint, 21 unit tests, the seven-step mobile journey, the expansion browser journey, the layout and contrast audit, the diorama lifecycle test and the distribution audit. The offline journey used the mock adapter. Live adapter coverage used the contract tests. No backend deployment was performed.

| Production JavaScript | Gzip, decimal kB |
| --- | ---: |
| Initial application | 112.58 |
| Lazy Three.js diorama | 29.47 |
| Lazy Web Audio synthesizer | 0.91 |
| Lazy Plating Studio and Canvas renderer | 3.07 |

Vite emitted all four scripts in the service worker precache. The audio and Studio scripts were absent from the initial page resource entries. The browser exercised them while offline.

**Chrome 159.0.8154.112** ran headlessly on Windows at 390 × 844 CSS pixels, emulated DPR 3 and a canvas DPR cap of 2. A 1.2 second Showtime sample recorded 73 intervals between WebGL draws after warmup. The median was 16.7 ms, p95 was 16.9 ms and the longest was 16.9 ms. Startup to the first measured frame took 265.6 ms after the warmup draw began. These timings describe this run only.

The watchdog reacts to at least 16 intervals above 24 ms in a 24-frame sample. Alternate particles fade over 450 ms of animation time. Injecting slow frame timestamps in Chrome reduced measured dust and steam draws from 38 to 19 per frame. Pausing resets the sampling window. The lower budget lasts until the scene unmounts.

Light and dark layouts passed at 360, 390 and 430 px. The visual pass used all three unlocked themes and verified the first cooking action stayed above navigation at 844 px high. The reduced-motion audit checked control sizes, overflow and text contrast. Run the verification commands in README.md after changes. Set CAPTURE=1 for the expansion test to save local screenshots under test-results/hearthline/sky/. Set CHROME=1 for the diorama benchmark to use installed Chrome.

## Data and limitations

- New preferences, pins, favorites and cards use the existing namespaced Hearthline record. Prop unlocks derive from stamps. **Delete All My Data** clears the record and closes audio. Copies already downloaded or shared are outside app storage.
- Pantry quantities have no unit field. The planner interprets counts in the recipe’s listed units and subtracts unexpired stock once across the week. Unlisted quantities default to one item. Sync tops up existing requests and preserves larger manual quantities. Removing a pin does not delete groceries from Shop.
- Duel guest flags apply to the active group. Household exclusions continue to filter solo modes, including previously pinned meals. The app relies on recipe metadata and ingredient matching. Check labels, dietary needs and cross-contact before cooking.
- Physical Android vibration, graphics performance, speaker balance and native file handling still need device validation. The browser test intercepted vibration and native share requests and checked the actual downloaded PNG signature and dimensions.
