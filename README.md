# Clan Invasion Timeline

An interactive, wave-by-wave map of the Clan invasion in *A Young Woman's Defense of the Inner Sphere* by Failninja. Read the story on [SpaceBattles](https://forums.spacebattles.com/threads/a-young-womans-defense-of-the-inner-sphere.1210145/) or [AO3](https://archiveofourown.org/works/62278963).

Live at https://stev06.github.io/aywdis-invasion-map/

The timeline runs from chapter 10 (Clan Wolf lands on Icar, 20 March 3050) to chapter 103 (29 April 3054), through Waves 1–15 and the bands after them (Outreach summit, After REVIVAL, Race for Terra). Chapters 1–9 come before the invasion and are summed up in the "Before the invasion" step.

## Using the map

- **Timeline** (bottom bar): Play (press it again for 2× and 3× speed, once more to pause), ‹ › for a chapter, « » for a wave, or drag along the track. Keys: ← → chapters, Shift+← → (or Page Up / Page Down) waves, Home / End, Space to play, + − to zoom, / to find a world or character, Esc to close the world card or turn off a highlight, Compare or Route.
- **Map**: drag to pan, scroll or pinch to zoom. Front frames the current fighting, All shows the whole Inner Sphere. Hover a world for a summary; click or tap it for its world card (owner, keystone notes, full history: changes of hands and the plot points tied to that world).
- **Find** (top bar): searches worlds and the tracked characters. A character matches on their short name or any word of their full name ("Kerensky" finds Natasha and Ulric); those whose name starts with what's typed come before the worlds. Picking a world opens its card; picking a character flies the map to where they are in the chapter on screen, and shows them if they were hidden.
- **Order of battle** (left): worlds held by each power, with the change since the invasion began; for a Clan, the worlds it has conquered and still holds, with all its worlds in brackets (homeworlds and the ones it had before the invasion included), listed from its first conquest on; and the key to the important-world markers (the Important worlds box hides them). Clicking a power highlights it: everyone else's territory is dimmed and its worlds are outlined, and the map moves to show them if some are off screen. Click it again, the name at the top of the map, or press Esc to see every power again.
- **Grid** (beside Save; in the Menu on phones; off at first, remembered) lays a grid of 30 ly squares, one jump each, over the map, with a stronger line every 150 ly; lines run through Terra. Clicking a world also draws a red dashed circle of one jump (30 ly) around it.
- **Compare** (beside Grid; in the Menu on phones) picks an earlier chapter, at first the one just before the current wave, and outlines every world that has changed hands between it and the chapter on screen, in the colour of whoever holds it now, with everything else dimmed. A bar at the top of the map changes the earlier chapter (only up to the Spoiler guard) and counts how many worlds each power took. It stays on as the chapter changes; press Compare again, or Esc, to turn it off. Compare and a highlighted power don't show at the same time.
- **Route** (beside Compare; in the Menu on phones) plans a trip. Stops are added by typing a world's name, by clicking worlds on the map while the planner is open, or with the button on a world's card, and can be moved up or removed. Each leg takes the fewest jumps of 30 ly or less from star to star, then the fewest stars with no world on the map, then the fewest light years. The panel gives the jumps and light years for each leg and the whole trip and lists the stars on the way; the map draws the path with numbered stops. Saved pictures include it, timelapses don't. It takes turns with Compare and a highlighted power, and keeps its stops until the page is closed. It ignores who holds the stars and how long a ship needs to recharge between jumps. The light years and jumps in a character's list of places are worked out the same way, one move at a time; the total says "at least" because it's the fewest jumps each move could take.
- **Sitrep** (right): the chapter's plot points (click one to fly to the world), where each tracked character is (Tracking: show or hide, follow, trail, places been with dates, distances and jumps), links to read the chapter, Copy link, and the Contact log of worlds that changed hands (this chapter, this wave or all, by date or by Clan).
- Either side panel hides with the arrow in its corner; a small tab on that screen edge brings it back.
- **Follow**: the crosshair on a Tracking row keeps the camera on that character. Each chapter change recentres on them (in the part of the map the panels leave free), zooming keeps them in place, and a "Following …" pill at the top of the map has a × to stop. Dragging the map, Front, All or flying to another world also stops it; hiding the character does too. It isn't remembered between visits.
- **Save** (bottom-left of the map) saves a picture, Whole map (every world named) or This view (what's on screen), both PNGs with a caption strip, or a **Timelapse**.
- **Timelapse** makes an animated GIF, one frame per chapter, over a range the reader picks (up to their Spoiler guard). The camera is All, Front or Following one character (it waits where they first turn up until they appear). Front frames a whole wave at a time (or a named band between waves, using only chapters inside the GIF's range), keeps its view when the next one already fits, and glides over five in-between frames when it does move, so it changes about once a wave instead of every chapter. Sizes are 640 × 480, 960 × 720 or 1280 × 960 plus the caption; speed is 1×, 2× or 3× (1.7, 0.85 or 0.57 seconds a chapter, the same as Play), and the last frame holds 1.5 s longer. Characters and trails are drawn as set under Tracking. Frames are drawn off screen (`makeTimelapse` in `app.js`) on a canvas of their own, kept off the GPU with `willReadFrequently` (Firefox on Android drops fills at random on a GPU canvas), and encoded with gifenc, which is only loaded when someone makes a GIF. After the first frame, each frame stores only the pixels that changed since the one before, in colours picked for those pixels, and leaves the rest transparent over the frame before (`frameDiff` and `scatterIndex` in `model.js`). Roughly, the whole story takes 5–10 seconds on a desktop. Following someone, it comes to about 2.5 MB at 640 × 480 and 7 MB at 960 × 720. Front comes to about 8 MB and 16 MB, because every pixel changes while the camera glides.
- **Help** opens a manual with pictures, and can label the parts of the real screen (see [Help](#help)); **About** has the credits and a **Changelog** button. The changelog is the `#changelog` dialog in `index.html`, newest date first; add to it when readers will notice a change.

### Phones and small screens

The layout switches at 820 px wide or 500 px tall (`@media (max-width: 820px), (max-height: 500px)` in `style.css`).

- **Phones held upright**: the top bar keeps the chapter chips plus Find and Menu. Menu opens the order of battle as an overlay with the buttons that don't fit elsewhere, on a 12-column grid: Front, All, Help, About / Save map, Save view, Timelapse / Compare, Route, Grid / Spoiler guard. A narrow menu or large text drops it to two columns (a container query in `em`, so it follows the reader's text size). The sitrep starts hidden and opens from its tab above the timeline; the world card replaces it while open.
- **Phones held sideways** (under 500 px tall): there's one bar, at the bottom. The chapter chip, Find and Menu move to the right end of the timeline; the sitrep and world card sit on the right of the map, and the menu scrolls as one piece with its buttons first.
- **Small laptops and tablets** (under 1200 px wide): the order of battle starts hidden so the map isn't a thin strip.
- The page itself never scrolls. Panels stop at their ends instead of passing the scroll on (`overscroll-behavior`), and if a phone still shifts the page (the keyboard opening for Find, say) `app.js` puts it straight back. The browser's own page zoom is turned off so pinching only zooms the map.

## Layout

- `site/` – the static website (what GitHub Pages serves)
  - `index.html`, `app.js`, `style.css` – the page, the map (plain ES modules, no build step) and its look
  - `model.js` – the map's logic with no DOM: the timeline (who holds what after each chapter), each world's territory cell, the old Clan border, the spoiler limit, search for worlds and characters, dates, which worlds a highlighted power holds, which worlds changed hands between two chapters and who took them, the distances in a character's list of places, jump routes from star to star, how Help's labels stack, which pixels changed between timelapse frames, where the camera frames the front (on the map and in timelapses), where characters' name tags go, corridor ribbons, the Play button's speeds, the contact log's order and headings. `app.js` imports it and draws from it; `tests/` checks it under Node. Logic that doesn't need the page belongs here, with a test.
  - `lib/gifenc.esm.js` – [gifenc](https://github.com/mattdesl/gifenc) 1.0.3 (MIT, `lib/gifenc-LICENSE.md`), the GIF encoder for timelapses. It sits in `lib/` because `.gitignore` skips every folder named `vendor/`.
  - `data/systems.json` – every star system on the map (the Inner Sphere, the near Periphery and all Clan worlds, homeworlds included): name, x/y position, owner at the start. Clan worlds over 560 ly from Terra are drawn but left out of the All view, and in the order of battle they only count in a Clan's bracketed total.
  - `data/stars.json` – the other stars a ship can jump to, for the Route planner, as `[name, x, y]`: canon systems left off the map (empty, abandoned or too far off) and MegaMek's connector systems, the uninhabited stars it adds so routes join up across deep space. With them every world on the map can be reached by jumps. Fetched only when the planner or a character's list of places is first opened; a `<meta name="lazy-data">` in `index.html` holds its stamped address
  - `data/factions.json` – faction names and tags
  - `data/timeline.json` – the chapters (with their waves and plot points), the worlds that changed hands in each, and the tracked characters' moves
  - `data/keystones.json` – important worlds and their tier
  - `data/chapter-links.json` – where to read each chapter, by chapter number (`{"chapters": {"14": {"ao3": "...", "sb": "..."}}}`), taken from the AO3 chapter index and SpaceBattles threadmarks
  - `data/canon-events.json` – canon BattleTech ownership changes from MegaMek, written by `build-data.mjs`; only `make-sample.mjs` uses it, the site doesn't load it
- `tools/build-data.mjs` – rebuilds `systems.json` / `stars.json` / `factions.json` / `canon-events.json` from MegaMek data, then adds the story's own worlds and states
- `site/fonts/` – the two fonts (Chakra Petch, JetBrains Mono), hosted with the site; licence in `OFL.txt`
- `site/og.jpg` – the picture shown when the link is shared (made with the map's own Save image, then saved as a JPEG at about 85% quality to keep it under 100 KB)
- `tools/story-import/` – the one-off import of the story into `timeline.json` (see "Where the data comes from")
- `tools/stamp-data.mjs` – stamps the links to the data files and the Help pictures in `index.html` with a hash of their contents (see the publishing checklist); `app.js` fetches whatever `index.html` preloads, and `stars.json` later, from the address in the `lazy-data` tag
- `tools/help-shots.mjs` – takes the pictures in the Help manual from the real site, in headless Chrome (see [Help](#help))
- `tools/make-sample.mjs` – the old demo timeline from canon history; it won't overwrite the real data unless run with `--force`
- `tools/check-data.mjs` – checks `timeline.json` for mistakes: `node tools/check-data.mjs` (run it after every edit)
- `tests/` – `node --test tests/*.test.mjs` (Node 22 or later, nothing to install; GitHub uses Node 24). `model.test.mjs` tests `model.js` on small made-up maps; `data.test.mjs` runs the real data through it (every world has an area, shared edges agree on both sides, the old Clan border joins up, Zertarum, Star's End and Circinus, characters never stand on a hidden world, every world can be reached by jumps of 30 ly or less, ...); `site.test.mjs` checks that `app.js`, `model.js` and `index.html` fit together (imports, `?v=` numbers, element ids, data files) and runs `check-data.mjs`. GitHub runs them before every deploy and won't publish if one fails.
- `tests/browser.smoke.mjs` – browser smoke tests: they open the real site in headless Chrome and use it like a reader (every chapter in turn, Play and its speeds, the tracking list and a character's list of places, finding a world or a character, a world's card, highlighting a power, Compare, the Route planner, Help, a timelapse GIF, the phone layout, the scale bar, how often an idle map redraws), and fail on any error in the page. They need Google Chrome and one dev dependency, `playwright-core`, which drives the installed Chrome and downloads no browsers: `npm install` once, then `npm run test:browser` (about 20 seconds). Set `CHROME_PATH` to use another Chromium. GitHub runs them before every deploy too. `package.json` exists only for this; the site still has no build step.
- `.github/workflows/pages.yml` – runs the data check and both test suites on every push and pull request, and publishes `site/` to GitHub Pages after a push to `main` if they pass
- `.github/dependabot.yml` – once a month GitHub opens a pull request when an action in the workflow or `playwright-core` has a new version; the tests run on it, and it's merged by hand
- `tools/serve.mjs` – local preview server: `node tools/serve.mjs` then open http://localhost:8642
- `tools/refview.html`, `tools/refdetect.js` – dev tools for reading the reference maps: `serve.mjs` serves them at `/__tools/refview.html?img=post_revival.jpeg&x=0&y=0&w=2000`, which draws a crop of a picture in `references/`; `refdetect.js` finds the star glyphs on the Keystone Worlds map
- `references/` – the fan maps and the story text the data was read from (not committed)
- `vendor/mm-data/` – sparse copy of MegaMek's data repo (not committed)

## timeline.json format

Each step is one chapter. Chapters that share a `wave` are drawn as one band on the timeline; a chapter with no `wave` sits between waves. A run of between-wave chapters can carry the same `"interlude": "Truce"` to get a labelled band of its own.

```json
{
  "trackers": [
    { "id": "katanya", "name": "KaTanya", "color": "#e3262b" },
    { "id": "victor", "name": "Victor Steiner-Davion", "short": "Victor", "color": "#3d9bff" }
  ],
  "links": { "ao3": "https://archiveofourown.org/works/62278963", "sb": "https://forums.spacebattles.com/threads/..." },
  "start": { "label": "Before the invasion", "date": "3050-02-28", "plot": ["..."] },
  "steps": [
    {
      "chapter": 6, "title": "Optional chapter title", "wave": "Wave 2", "date": "3050-04-09",
      "links": { "ao3": "https://archiveofourown.org/works/62278963/chapters/...", "sb": "https://forums.spacebattles.com/threads/.../post-..." },
      "plot": [
        "Wave 2 begins.",
        { "text": "Clan Wolf takes Rasalhague.", "world": "Rasalhague" },
        { "text": "KaTanya arrives on Coventry.", "world": "Coventry", "tracker": "katanya" }
      ],
      "events": [
        { "date": "3050-04-01", "world": "Rasalhague", "type": "taken", "by": "CW", "from": "FRR" }
      ],
      "moves": [
        { "date": "3050-04-05", "world": "Coventry", "note": "Arrives with the relief force" },
        { "who": "victor", "date": "3050-04-07", "world": "Tharkad" }
      ]
    }
  ]
}
```

- `trackers` – the characters followed on the map. `id` is what moves and plot points use to name them, `short` is the name on the map tag (defaults to `name`), `color` is their marker and route colour (optional; a set of distinct colours is used otherwise). Every tracker is shown at first; readers can hide each one with the checkboxes under Tracking in the right panel. The site remembers which ones they hid, so a tracker added later shows up for returning readers too. A character only appears once the chapter of their first move is reached.
- `plot` – the chapter's major plot points, shown at the top of the right panel. Plain strings, or objects with `world` (click to fly there) and `tracker` (a tracker id; shows that character's marker beside the text; `true` means the first tracker). A plot point with a `world` also shows in that world's card history, up to the chapter on screen.
- `events` – `type` is `taken` (a Clan captures it), `retaken` (an Inner Sphere power takes it back), `contested` (fighting has started but the world hasn't fallen: it shows striped in the attacker's colour until a later `taken`, `retaken` or `defended` event on the same world) `defended` (attack failed, no change) or `raided` (the attacker did its damage but didn't take the world: crossed swords in that chapter only, like ComStar's strike on Kathil). `from` is always the faction holding the world at that moment; the checker flags it if not. `by` / `from` are faction codes from `factions.json` (e.g. `CW` Clan Wolf, `CJF` Jade Falcon, `CGB` Ghost Bear, `CSJ` Smoke Jaguar, `CNC` Nova Cat, `CSV` Steel Viper, `FRR`, `DC`, `FC`). World names must match `systems.json` (the short form without a bracketed alias also works, e.g. `Star's End`).
- `transfers` (optional) – worlds that change hands without a fight: a treaty, a new state, a hidden base being settled. `{"world": "Keid", "to": "FC", "note": "returned under the Capellan deal"}`. The owner changes in that chapter, but the contact log leaves it out; the world card's history shows "Passed to … from …" (or "Settled by …" for a world that was hidden until then) plus the note. They apply after the chapter's events.
- `moves` – where the characters go. `who` is a tracker id; leave it out for the first tracker (KaTanya). Every character is listed under Tracking from the start (those who haven't appeared yet show as "not yet") and shown at first; each row's box hides one. The map shows each character's latest position with a dashed trail in their colour through earlier ones. Each row's trail button (also on "not yet" rows, taking effect once they appear) cycles that character's trail between Off, Recent (the last 3 moves) and Full (the whole route), and All trails in the Tracking header sets everyone at once; only the first tracker, KaTanya, has one at first (Recent). The markers stay either way. The number at the end of each row under Tracking opens a list of every place that character has been so far, newest first, with links to each world and chapter, the date of each move and how far it was (light years and jumps), under a line of totals (stops, worlds and distance travelled); name tags of characters on the same world stack. The Tracking header folds the list away (remembered between visits). Only the first three characters are listed until the reader presses "Show N more" at the end of the list (also remembered); `TRACK_FEW` in `app.js` sets how many. `start` can carry moves too.
- `corridors` (top level, optional) – ribbons in a Clan's colour joining its worlds in order, for territory that runs as a narrow line through someone else's, like the Star Adders' drive on Terra: `{"by": "CSA", "worlds": ["Oshika", "Togura", ...]}`. Each link shows once the Clan holds both ends, and the ribbon bends around other worlds so their dots stay outside it.

- `links` – where to read. Chapter links normally come from `data/chapter-links.json`; a chapter's own `links` here overrides them. The top-level `links` is the fallback: before chapter 1 it shows as "Read the story", and for a site with no link for that chapter it shows as e.g. "SpaceBattles thread". Known keys: `ao3`, `sb`, `sv`, `qq`, `ff`; any other key shows as written.

Links use the chapter number: `…/#12` opens chapter 12. The "Copy link" button in the sitrep copies it.

## Where the data comes from

`tools/story-import/build-timeline.mjs` wrote the first version of `timeline.json`. `timeline.json` has been edited by hand since, so the script won't overwrite it unless run with `--force`, which would throw those edits away:

- **Who holds each world** after each wave was read off the fan maps in `references/1.png` … `15.png` (Waves 1–15) by sampling the colour around every world dot; the results are in `tools/story-import/wave-map-readings.json`. The retaken (X) and held (shield) marks on those maps became `retaken` and `defended` events.
- **Which chapter** a change falls in: the chapter whose scene is set on that world, or else the first chapter from the wave's start that names it; worlds the story never places go in the chapter where the wave starts.
- **Character moves** come from the scene headers (place and date). The narrator (KaTanya on the map) tells the story in the first person, so her scenes give her location; the others were placed from the scenes they appear in.
- **Plot points** were written from each chapter's scenes, plus a line per Clan summing up the captures in a chapter.
- Changes the maps don't show (after Wave 15, and fights that didn't change the owner) were added by hand from the text.
- Owners were also checked against the post-REVIVAL map (1 Jan 3054): Burrock's conquest of the Outworlds Alliance and five Davion worlds, the Ice Hellions in the Circinus Federation, the Ghost Bears' and Star Adders' drives on Terra, the November Trials, Liao's gains near Sarna, and KaTanya freeing Shaula. Each event sits in the chapter where the story says it happened; changes only the map shows (Paris, Le Blanc, Awano, Kajikazawa, Kagoshima, Unity, Alula Borealis) sit in chapter 93. See the comments in `build-timeline.mjs`.
- The Clans' Periphery worlds taken before the invasion (Oberon VI, Botany Bay, Elissa, Santander V and the rest) start Clan-held, as MegaMek and the story have them; the wave maps leave the Periphery uncoloured. On the map a narrow gap (`HOLDING_GAP` in `app.js`) and a white dashed line mark where they meet the worlds that weren't Clan-held at the start, so the old border stays clear after the Clans take the worlds beyond it. Erewhon and Lackhove pass from the Jade Falcons to the Diamond Sharks in chapter 32.

Later hand edits, from readers' notes in the thread:

- Zertarum, the Diamond Sharks' hidden base (ch40, settled in ch51), isn't in MegaMek, so `tools/build-data.mjs` adds it (`STORY_SYSTEMS`). It starts hidden (`UND`) and a ch51 transfer hands it to the Sharks. The story gives no position. People move there from Erewhon, so it sits just west of Erewhon, inside the Diamond Shark area on the post-REVIVAL map (which doesn't show it), and it gets a small area of its own (`R_STORY` in `model.js`). It counts as part of the Clan pocket, and until it appears its area is drawn in the colour of the world next to it (Erewhon), so the map looks the same as without it. The Diamond Shark colour is the post-REVIVAL map's dark teal.
- Chapter 96: Candace Liao's deal with Sun-Tzu. The Capellan worlds below the Shiba–Mitchel line pass to `CCS` (Sun-Tzu's Capellan Confederation, also added by `build-data.mjs`), and Keid, New Home and Bryant go back to the Federated Commonwealth. Sarmaxa, Campertown and Tsinghai, taken with them in ch46, go back too; the text doesn't name them, so their note says it's assumed.
- Chapter 46: Federated Commonwealth agents free Cusset in secret. The wave maps keep it Steel Viper through Wave 15, as the Vipers themselves believe.
- Chapter 81: the Steel Vipers leave the Inner Sphere, so their last worlds go to the Federated Commonwealth there. Apostica counts as retaken, because ch80 says troops were sent; Hyperion, Laurent and Maestu are transfers. The story dates none of the four, and the post-REVIVAL map still shows Apostica and Hyperion as Viper on 1 Jan 3054.
- Chapter 72: Circinus falls to the Ice Hellions with Andiron, Baltazar III, Clayborne II and Diedre's Den. The story says the Hellions swallow the whole Federation; the post-REVIVAL map colours those four, but its label hides the Circinus dot.
- Star's End starts as Clan Wolf (`OWNER_FIXES` in `tools/build-data.mjs`). MegaMek has the canon Wolf conquest of 3049-09-24, then a SUCS snapshot dated 3049-12-31 that marks it independent, and the script would take the later one.
- Hohiro Kurita, Peter Steiner-Davion and Thoman Clarke were added as trackers, placed from the scenes they appear in. Hohiro's arrival on Dieron (ch76) is an estimate: he is ordered there in ch69, and the route via Benjamin and Algedi is about 13 jumps, so about four months.

Running the script again overwrites `timeline.json`, so once you've edited the timeline by hand, edit `timeline.json` directly.

## Spoilers

On a first visit the map asks how far the reader has got and remembers it in the browser. Chapters past that are locked on the timeline, Next and Play stop there, and a link to a later chapter asks before showing it. The Spoiler guard button in the top bar (in the Menu on phones) changes it; it shows "Spoiler guard (Ch 42)", "(start)" for a reader who hasn't begun, or "(off)" when every chapter is shown.

## Colors

Each power's color is in `COLORS` in `site/model.js`. They follow the thread's fan maps, shifted where two neighbors looked too much alike. `tests/colors.test.mjs` compares every pair of powers that share a border at some point in the story, as normal and as simulated color-blind eyes see them, and fails if a pair is too close. After changing a color, run it, then remake the Help pictures and `og.jpg`.

## What the browser remembers

Everything is in `localStorage`, so it stays on one browser. The plain address opens at `aywdis.place`: the chapter, the camera and the character being followed. It is saved when the chapter changes and when the page is hidden or closed, and only if something moved, so opening a `#40` link and closing it again keeps the reader's own place. A chapter link opens that chapter; with neither, the map opens at the last chapter read. The spoiler guard always wins.

- `aywdis.prefs`: folded side panels (kept apart for windows under 1200px; phones always start with the sitrep folded), the contact log's buttons and whether it's open, and the Important worlds tick
- `aywdis.routeStops`: the Route planner's stops, by world name
- `aywdis.trailModes`, `aywdis.hiddenTrackers`, `aywdis.trackOpen`, `aywdis.trackMore`, `aywdis.plotOpen`: the Tracking list and the sitrep's folds
- the grid, `aywdis.readTo` (spoiler guard) and `aywdis.helpSeen`

Compare, a highlighted power and an open world card aren't kept, so the map never opens dimmed.

**Reset the map**, in Help under "Save and share", removes every `aywdis.` key except `aywdis.readTo` and `aywdis.helpSeen`, so a new key is covered as long as it has that prefix.

## Help

The Help button (in the Menu on phones) opens the `#help` dialog in `index.html`. It has two parts:

- **The manual**, where it opens, has a page per topic: a picture with numbers on it, then a few words for each number. On phones it opens on the list of topics, the pages fill the screen, the pictures are of the phone layout, and "click" becomes "tap" (`.help-pc` and `.help-phone`).
- **The labelled screen**, the last topic. The page is dimmed and its parts are lit up and named, with a label for each; clicking one opens its page in the manual. `app.js` places the labels from where things are on the screen (each `<li>` in `#tourTags` says what it points at on a PC, `data-at`, and on a phone, `data-phone`). Where they don't all fit (phones, and windows where a side panel is folded away), they're shown one at a time.

The pictures are screenshots of the real site, in `site/help/`, taken by `tools/help-shots.mjs` with the numbers already on. When a control in one of them changes, run `node tools/help-shots.mjs` (or with a name, such as `route`), look at the result, and run `node tools/stamp-data.mjs`. They're all of chapter 10, because a first-time reader sees them and they can't spoil later chapters. When you add a feature, add it to a manual page too.

A first visit shows it once, right after the spoiler question; `aywdis.helpSeen` in the browser's storage remembers that it has been seen.

## Publishing checklist

1. `node --test tests/*.test.mjs` passes (it runs `check-data.mjs` too), and so does `npm run test:browser`.
2. If anything in `site/data/` or `site/help/` changed, run `node tools/stamp-data.mjs`. It stamps each file's link in `index.html` with a hash of the file (`data/timeline.json?v=1a2b3c4d`), so browsers fetch the new data instead of a copy they kept, and a page that's still open keeps the data it was published with. The tests fail if a stamp is out of date.
3. If `app.js` or `style.css` changed, raise the `?v=` number on their links in `site/index.html`, so visitors' browsers fetch the new copies instead of mixing old and new files. If `model.js` changed, raise its number in both places it appears (the import at the top of `app.js` and the `modulepreload` link in `index.html`), and `app.js`'s with it; the tests check they agree.
4. `og:image` and `og:url` in `site/index.html` point at https://stev06.github.io/aywdis-invasion-map/. If the site moves to a custom domain, change both (link previews ignore a relative picture address).
5. Remake `og.jpg` if the map's look changed: open the map at 1200×572, pick an early chapter (the preview is seen by everyone, so avoid spoilers), and use Save → This view; the caption makes it 1200×630. Convert it to JPEG (about 85% quality).
6. Check a phone layout too (upright and sideways), e.g. with the browser's device toolbar: open the Menu and make sure the buttons sit on their grid.

## keystones.json (important worlds)

Copied from the post-revival map in the thread's Keystone Worlds post. Each entry has a world plus either or both of:

- `tier` – industry: `rare` (8-point star), `critical` (6-point) or `useful` (5-point)
- `capital` – `major` (gold sunburst), `minor` (state capital: star on a dark disc with a gold rim) or `regional` (thin gold ring around the star)

```json
{ "world": "Twycross", "tier": "rare", "note": "Harjel deposit" }
{ "world": "Dieron", "tier": "critical", "capital": "regional" }
```

`note` is optional and shows in the hover tooltip. `from` and `until` (chapter numbers, both included) limit an entry to some chapters, so a world can have several entries as its industry changes; the checker flags two entries that overlap:

```json
{ "world": "Tikonov", "tier": "critical", "until": 87 },
{ "world": "Tikonov", "tier": "rare", "from": 88, "note": "Clan-grade 'Mech factories being built" }
```
 Major capitals show at every zoom level, other capitals once you zoom in a little, and industry-only worlds once you zoom in further.

## Credits

The story: *A Young Woman's Defense of the Inner Sphere* by Failninja, on [SpaceBattles](https://forums.spacebattles.com/threads/a-young-womans-defense-of-the-inner-sphere.1210145/) and [AO3](https://archiveofourown.org/works/62278963). Every event, character move and plot point on the map comes from it; this is a fan-made companion, not part of the story.

Who holds each world, wave by wave, and the post-REVIVAL map: read from the maps memoryofglory and Stanley44 posted in the SpaceBattles thread.

Star positions and pre-invasion borders: [MegaMek Data](https://github.com/MegaMek/mm-data) © The MegaMek Team, CC BY-NC-SA 4.0. This project's data is shared under the same license. BattleTech is a trademark of The Topps Company, Inc.; this is an unofficial, non-commercial fan project.

Timelapse GIFs are encoded with [gifenc](https://github.com/mattdesl/gifenc) by Matt DesLauriers (MIT). Fonts: Chakra Petch and JetBrains Mono (SIL Open Font License).
