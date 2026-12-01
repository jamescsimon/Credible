# Credible

A daily information-literacy game presented as a retro Windows XP desktop. A real article opens in a simulated browser; investigate it (and the links it leads to), then guess which information-disorder category describes it. (Version 1: classification only.)

## Run it
Start everything with one command (Node 18+, no installs):

```
node proxy/server.js
```
then open **http://localhost:8000**. This serves the app (port 8000) and the page proxy (port 8787). The app also works with any static server (`python -m http.server 8000`), but then real articles load without the proxy (see below). Open `index.html?date=2026-11-18` to load a specific day.

## Why a proxy
Most news sites refuse to appear inside an iframe (`X-Frame-Options` / `frame-ancestors`), and nothing in the iframe tag can override that. `proxy/server.js` fetches the page for the player, drops those headers, and rewrites links so each click stays inside the game. The proxied page also reports its real address back, so **every page the player reaches by clicking inside an article is recorded in History** and shown in the results.

- Website links never open a new tab: the frame has no pop-up permission, and the proxy loads "new window" links, scripted pop-ups, Ctrl/middle clicks inside the game instead. Links inside third-party embeds (and, without the proxy, links that ask for a new tab) do nothing. Only **↗** and web searches open real tabs.
- **Pop-ups:** through the proxy, cookie/consent banners and newsletter or notification pop-ups, large overlays such as full-screen adverts that have a close button, and sign-in prompts that have one are hidden, and scrolling is restored. It recognises common consent tools and wording, so an unusual one may slip through. Paywalls and required sign-ins are deliberately left alone: choose articles that are free to read.
- **Broken links:** a clicked link is listed in History at once, even if it is dead, slow or never loads; **⌂ Home** always reloads the article.
- **PDFs:** through the proxy, PDF files open in a viewer inside the game (zoom, text selection, clickable links; visits are recorded in History). It loads PDF.js from the jsDelivr CDN. The proxy's size limit applies (25 MB local, 12 MB Worker). Without the proxy, use **↗**. After changing `proxy/worker.js`, paste it into your Worker and Deploy again.
- **Back / Forward / History:** Back returns to the page viewed before the current one. History never lists the same page twice in a row (addresses differing only by `http`/`https`, `www.`, a final slash or `#section` count as one page).
- If the proxy is not running, the browser falls back to plain iframes: sites that allow embedding work, others stay blank (use the **↗** button to open them in a real tab). Links clicked inside those pages cannot be recorded.
- **Direct sites:** addresses on a site listed in `directSites` (`data/config.js`) skip the proxy and load as in a normal tab. Clicks inside them aren't recorded, pop-ups aren't hidden, and a site that forbids embedding stays blank.
- Some sites put a bot check ("Just a moment…") in front of automated fetches. The proxy does not try to defeat those; it shows a message and the player can use **↗**. In a test, 5 of the 8 sites in the example sheet loaded (BuzzFeed, Breitbart, ScienceAlert, Climate.gov, VT Foreign Policy's other pages); vtforeignpolicy.com's article, Politico and AP showed the bot check. Pick sources that load, or accept ↗ for them.
- The proxy refuses private-network addresses, only handles http(s), limits size and time, and never forwards cookies. It is still an open fetcher: **do not expose it publicly without access control**. The proxy must be on a different origin from the app (different port or host).
- **GitHub Pages / any static host cannot run a proxy**, so a hosted copy needs one elsewhere. `proxy/worker.js` is the same proxy as a free Cloudflare Worker:
  1. dash.cloudflare.com > Workers & Pages > Create > Create Worker > Deploy, then *Edit code*, paste `proxy/worker.js`, Deploy.
  2. Worker > Settings > Variables: add `ALLOWED_ORIGINS` = `https://YOURNAME.github.io` (your Pages site; comma-separate more). Without it anyone can use your Worker as a free proxy.
  3. Put the Worker address in `proxyUrl` in `data/config.js` (e.g. `https://credible.YOURNAME.workers.dev`), commit and push.

  On localhost the game uses `localProxyUrl` (`node proxy/server.js`); anywhere else it uses `proxyUrl`. With neither reachable it loads pages directly and blocked sites stay blank (that is what a Pages copy shows until the Worker is set up).

## How it plays
On a first visit only the **Instructions** window is open. Minimizing or closing it opens the Internet Browser, Control Panel, Alarm Clock and Media Player.

1. **Internet Browser**: the article is open. Read it, click links inside it, open **☰** for *History*, type a web address, or type words to search the web (the search opens in a real tab and the query is logged).
2. **Control Panel**: pick one of 8 categories **and** set the credibility slider (1-5), then press **Submit answer**. Both are part of the answer. Three guesses. **The right category ends the puzzle**, whatever the rating; the rating on the final guess is scored by how far off it is. A wrong category is ruled out. No hint about the rating is given.
3. A question can have **more than one correct category**; any of them is right. The results list them all.
4. **Task Manager** opens when the puzzle ends: the **Result** tab is laid out like the XP Performance page: time and score gauges, each beside an estimated bell curve showing where you land among all players (see below), then correct categories, credibility rating, a score breakdown and a spoiler-free copyable share result (🟩 right category, 🟥 wrong, then the score and time). The **Explanation** tab gives the reasoning followed by the sources (you can reopen them).
   The clock starts when the instructions are closed or the player does something, and pauses while the browser tab is hidden.
5. **Time travel:** click the clock in the taskbar. A Windows XP "Date and Time Properties" calendar opens; pick a day and OK to load that day's question (`?date=YYYY-MM-DD`). Days with a question have a dot. While time-travelling the clock shows the date, and finished games count in the shared statistics for that day's question. Progress is saved per day. A day before the first question's date shows "unlocks on…" with a link.
6. **Alarm Clock** shows time played (it counts against the score, see below), **Media Player** has the music and mute/volume, the **Start menu** reopens windows, shows Instructions, Credits and **Your Data** (the research notice and the sharing switch), and resets the demo.

Windows can be dragged by their title bar (they stay on-screen), minimized, closed and reopened. The Internet Browser can also be resized by dragging any edge or corner. Progress, timer, browser history, window layout and sound settings persist in `localStorage`, per day.

## Category icons
The Control Panel shows one icon per information disorder, loaded from `images/disorder-icons/`. To use a finished icon, **replace the placeholder file, keeping its name exactly** (all lowercase, hyphens, `.png`; GitHub Pages is case-sensitive):

| File name | Button it appears on |
|---|---|
| `satire.png` | Satire or parody |
| `false-connection.png` | False connection |
| `misleading.png` | Misleading content |
| `false-context.png` | False context |
| `imposter.png` | Imposter content |
| `manipulated.png` | Manipulated content |
| `fabricated.png` | Fabricated content |
| `none.png` | No information disorder identified |

Use square PNGs with a transparent background, ideally 96×96 pixels (they are shown at 44×44). The eight files are currently the same "?" placeholder. No code changes are needed; reload the page after swapping them. Each name is the category's `id` in `data/categories.js`.

## Scoring
Every score is between 0 and 1000. The numbers are in `scoring` in `data/config.js`.

| Part | Points |
|---|---|
| Start | 500 |
| Clue pages opened while the puzzle is unfinished | up to +200, split evenly across the question's `Supporting Clue` pages (all 200 if it has none) |
| Solved on try 1 / 2 / 3, or out of tries | +200 / +120 / +50, or -200 |
| Final rating 0 / 1 / 2 / 3 / 4 off | +100 / 0 / -50 / -100 / -200 (+100 if the question has no rating) |
| Time | -15 for every full 10 s after the first 60 s (first at 1:10) |

A perfect game is solved first try with the exact rating and every clue before 1:10. Only play time counts: the clock pauses while the game's browser tab is hidden, so searches and **↗** pages opened in other tabs cost nothing. A clue counts when its page is opened inside the game (see the limits under *Why a proxy*).

## Writing questions (one table, one row per question)
One sheet tab named `questions` (the example is `data/questions.csv`). Columns are found by their header text:

| Column | What to write |
|---|---|
| `Date Playable` | `YYYY-MM-DD`: the day this question becomes playable. On a given day the game uses that day's row, or the most recent earlier one if there isn't one. (Leave the column out and questions run one per day in row order from `startDate`.) |
| `Original Source` | the article's web address |
| `Information Distorders?` | one or more category names, separated by commas: Satire, False connection, Misleading content, False context, Imposter content, Manipulated content, Fabricated content, None. Any listed one counts as correct. |
| `Reasoning` (first) | why that classification is right (shown after the game) |
| `Credibility (1-5)` | a number |
| `Reasoning` (second) | why that credibility rating (shown after the game) |
| `Supporting Clue` (as many columns as you like) | web addresses of pages that help (not shown while playing; listed with the results in Task Manager's *Explanation* tab) |
| `players_completed` | players who finished it (all the statistics are filled in by the script) |
| `players_solved` | how many of them solved it |
| `avg_guesses` | average guesses, finished players |
| `avg_time_sec` | average play time in seconds, finished players |
| `players_started` | players who started it |
| `first_try_solved` | players who solved it with their first guess |
| `avg_first_guess_sec` | average seconds before the first guess |
| `avg_visits` | average times each player opened it |
| `avg_pages_viewed` | average pages opened besides the article |
| `avg_clues_found` | average `Supporting Clue` pages opened |
| `avg_searches` | average web searches |
| `avg_score` | average score, finished players with a recorded score |
| `avg_score_tries` | average points for the try it was solved on (or running out) |
| `avg_score_rating` | average points for the final credibility rating |
| `avg_score_clues` | average points for clue pages |
| `avg_score_time` | average time penalty (zero or negative) |
| `avg_rating_off` | average distance between the final rating and `Credibility (1-5)` |

Don't edit the statistics columns: they are calculated from the `users` tab. Because each score is kept between 0 and 1000, the average parts may not add up exactly to `avg_score`.

## Play data (the `users` tab)
Created by the script, one row per player per puzzle:
`player_id, puzzle_date, source, outcome, guess_count, guess_log, first_guess_sec, play_time_sec, visits, pages_viewed, clues_found, searches, first_visit, last_visit, score, score_start, score_tries, score_rating, score_clues, score_time, final_rating, rating_off, clue_total`.

The columns from `score` onward are the score and what went into it: `score` = `score_start` + `score_tries` + `score_rating` + `score_clues` + `score_time`, kept between 0 and 1000 (see *Scoring*). The inputs are `guess_count` and `outcome` (tries), `final_rating` and `rating_off` (rating), `clues_found` of `clue_total` (clues) and `play_time_sec` (time). Score columns stay blank until the puzzle is finished (`clue_total` is always filled in), and rows finished before these columns existed stay blank.


- `player_id` is a random ID kept in the browser's `localStorage`: it identifies a browser, not a person. Search words and visited addresses are never sent.
- A row is updated as the player progresses (start, each guess, finish, leaving the tab, and about once a minute). Only the first finished attempt counts, even after *Reset demo*.
- A failed upload is queued and retried; repeats update the same row, so nothing is counted twice.
- Nothing is sent before the instructions are dismissed, when `sheetUrl` is empty, or when the player turns sharing off in **Start menu > Your Data**, which also explains the research project.
- Visit trends: group rows by `puzzle_date`, `first_visit` or `last_visit`; `visits` counts return visits to a puzzle.
- After editing or deleting `users` rows by hand, use the sheet's **Credible > Recalculate averages** menu.

## Research results (the `analytics` tab)
Calculated by the script after each play and by **Credible > Recalculate averages**. It is created if missing; if you made it yourself, it needs a header row containing `players_started` with the disorder names in column A below it.

**Which disorders are harder?** One row per disorder, pooling every play of the questions that list it, so each question counts in proportion to the players who tried it. A question listing two disorders counts under both. The `players_*` columns count plays: one player answering two such questions counts twice. Columns shared with the `questions` tab mean the same here. Added:

| Column | Meaning |
|---|---|
| `questions` | questions in the sheet listing this disorder |
| `players_failed`, `failed_rate` | used all guesses without finding it; the rate is out of finished plays |
| `players_unfinished`, `unfinished_rate` | started but never finished; the rate is out of started plays |

**Do people get better with practice?** Each finished score is paired with the number of puzzles that player had finished before it, ordered by `first_visit` (not `puzzle_date`, since the calendar allows any order). `predicted score = at_first_puzzle + points_per_extra_puzzle × puzzles finished before`.

| Comparison | What it does |
|---|---|
| All finished scores | one line through every score. Players who keep playing may simply be stronger |
| Same player over time | compares each player only with themselves (players with two or more scores) |
| Same player over time, compared with others on the same question | the same, using score minus the average of other players on that question, so harder questions don't look like getting worse. Its `at_first_puzzle` is points above or below others |

`low_95` to `high_95` is the 95% range for `points_per_extra_puzzle`. The verdict is *positive* or *negative* only when the whole range is on one side of zero; with very few scores it says *not enough data*. In **All finished scores** each score is treated as independent, so its range is narrower than it should be. Below the comparisons is the average score at each number of earlier puzzles. Columns A-J under the second title are rewritten every time, so keep notes elsewhere.

Read the results with care: a disorder with only one or two questions reflects those articles as much as the disorder, and none of this shows that playing *causes* the change.

Only `http(s)` addresses are used. Unknown category names stop the game with a message listing the valid ones.

### Connecting the Google Sheet
1. Make a sheet with one tab named `questions` and import `data/questions.csv`.
2. Extensions > Apps Script, paste `sheets/Code.gs`, Deploy > New deployment > Web app (execute as you, access: Anyone). Put the `/exec` URL in `sheetUrl` in `data/config.js`.

That one URL serves today's question (only that day's row is ever sent, plus the list of playable dates for the calendar, so other answers and the `users` tab aren't exposed) and receives play data. If you already deployed an earlier script, paste the new one and use *Deploy > Manage deployments > edit > New version*, then reload the sheet and run **Credible > Recalculate averages** to add any new columns and fill the `analytics` tab.

### How the bell curve is made
The game receives only the question's averages, not every player's score, so the curves are **estimates**: a normal (Gaussian) distribution centred on the average, with an assumed spread (time: 45% of the average, at least 10 s; score: 180 points). "Faster than N% of players" is `1 − Φ((you − average) / spread)` using the normal CDF, clamped to 1-99% ("scored higher than" is `Φ(...)`). It says so on the screen.

## Layout
```
index.html  css/  js/ (loader, csv, state, stats, wm, sound, icons, main, apps/* incl. calendar)
data/ (config, categories, questions.csv)  proxy/ (server.js local, worker.js Cloudflare)  sheets/Code.gs  images/ (incl. disorder-icons/)  licenses/
```

## Assets and licenses
- Music: "dream OS" by alyzea, https://www.youtube.com/watch?v=pr6t6AJ6lho (rights remain with the artist).
- `images/retrobar/help.png` is copied from RetroBar (Apache-2.0). License texts are in `licenses/`.
- `images/*` (wallpaper, taskbar, Start button) were already provided in this project.
- Application icons, window chrome and the Control Panel toolbar and watermark are drawn with SVG/CSS/Unicode. The category icons in `images/disorder-icons/` are temporary placeholders (see *Category icons*).
- Windows XP is a trademark of Microsoft; this is an unofficial educational homage.
- The articles are real third-party pages shown from their publishers' sites; Credible stores only their web addresses. The classifications and ratings are the course authors' own analysis.

## Tests run
Headless Chrome (puppeteer-core) with real sites stubbed: question selection (rotation, wrap-around, multiple answers, blank clue cells), iframe attributes and sandbox, typed addresses, free-text search logging, `javascript:` rejection, back/forward/home, guesses and persistence, multi-category solve, results, sources, failed path, reset, statistics display, and a readable error for bad data. A second suite starts the proxy against a local page that sends `X-Frame-Options: DENY`: it renders, in-article link clicks and redirects are recorded in History with page titles, back works, fragment links stay put, the proxy-down fallback works, and private/non-http targets are refused. The proxy was also run against the real sites listed above.

## Known limitations
- Sites with bot protection (see above) and heavily script-driven pages may not display correctly through the proxy; navigation done by a page's own JavaScript (not link clicks) isn't tracked.
- Real articles change or disappear after a question is written; the sheet only stores addresses.
- Statistics are unauthenticated (anyone can POST to the web app URL), so treat them as a casual indicator.
- Reading from the sheet and the stats web app is untested against a real Google deployment (only a local stand-in).
- There is no hint per wrong category any more (the sheet format has no such column); wrong guesses get one generic message.
- Background music (`images/alyzea - dream OS.mp3`, 17 MB) starts on the first click because browsers block autoplay. Confirm the track's license before sharing publicly.
- Only the Internet Browser can be resized, and no window has a maximize button. Layout is built for desktop-size screens.
- Progress lives in this browser's `localStorage` only; clearing site data resets it.
