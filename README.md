# Risk Game

A Risk-style strategy game as a static web app for GitHub Pages.
Original map layout/artwork; standard 42 territories, 6 continents.

## Run locally

ES modules need a local server (opening `index.html` as a file may block modules):

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

On Windows, `py -m http.server 8000` works if Python is installed.

## Run tests

Requires Node.js:

```bash
npm test
```

Tests cover map adjacency/reachability, setup, reinforcements,
continent bonuses, dice combat/capture, illegal attacks, fortify
paths, and card sets/trade values.

## Offline use (PWA)

This is a Progressive Web App. No Python or server runs on the phone
or desktop during play; those are only for local development.

1. Open the GitHub Pages URL once while online. The service worker
   caches the page, CSS, JavaScript, manifest, and icons.
2. Install it:
   - iOS Safari: Share → Add to Home Screen.
   - Android Chrome: menu → Install app / Add to Home screen.
   - Windows Chrome/Edge: Install app in the address bar or menu.
3. After that first load it runs fully offline, including airplane mode.

Notes:
- First install must be over HTTPS (GitHub Pages) or `localhost`.
  Service workers do not run from `file://`, and ES modules are
  blocked there too, so do not distribute the raw folder as files.
- The game autosaves to `localStorage` after every action and
  resumes on reopen, including RNG state so dice do not repeat.
  Export/import save files are the backup, since iOS can clear
  website storage after long disuse.
- Release updates: bump `CACHE_VERSION` in `service-worker.js`
  whenever a cached file changes, then tag the release. The old
  cache keeps serving until the new service worker activates, and
  the app shows an "Update available — reload" button. To roll
  back, redeploy the previous tag.

## Publish with GitHub Pages

1. Create a new GitHub repo, for example `risk-game`.
2. Push this folder to it (commands below).
3. In the repo: **Settings → Pages → Build and deployment**.
4. Source: **Deploy from a branch**. Branch: `main`, folder: `/ (root)`.
5. Wait for the Pages URL, usually `https://<username>.github.io/risk-game/`.

First push, from inside this folder:

```bash
git init
git add .
git commit -m "Scaffold Risk game"
git branch -M main
git remote add origin https://github.com/<username>/risk-game.git
git push -u origin main
git tag v0.2-pwa
git push origin v0.2-pwa
```

## Safe workflow / fallback

- `main` is always the playable published version.
- One branch per milestone: `feature/fortify-ui`, `feature/cards`, `feature/ai`.
- Run `npm test` before merging. Merge to `main` only when tests pass
  and the game loads locally.
- Tag every known-good milestone: `v0.1-scaffold`, `v0.2-fortify`, etc.
- If a merge breaks the app, revert that merge commit on `main`, or
  check out the last good tag and redeploy from it. Do not force-push `main`.

Everyday loop:

```bash
git pull
git checkout -b feature/name
# make one small change
npm test
git add .
git commit -m "Describe the change"
git push -u origin feature/name
# open a pull request, or merge locally after testing
```

## Architecture

- `js/map-data.js` — territories, continents, adjacency, coordinates.
- `js/game-state.js` — create/serialize game state, automatic setup.
- `js/rules.js` — pure engine rules. UI and AI call these; neither
  edits state directly. Illegal actions throw a readable error.
- `js/rng.js` — seeded RNG, so deals/dice are reproducible.
- `js/main.js` — UI only: render SVG map from state, send actions.
- `js/ai.js` — AI interface stub for later.
- `tests/` — Node built-in test runner, no dependencies.

## Current scaffold status

Working: 42-territory map, 2–6 player automatic setup, seeded deal,
reinforcement placement, attack with dice choice, dice combat/capture,
fortify UI (once per turn, connected path only), phase enforcement,
cards (44-card deck, earn on capture, escalating trades 4/6/8/10/12/15
then +5, territory bonus +2, forced trade at 5, elimination card
transfer with forced trade at 6+), autosave/resume with RNG state
plus export/import save files, heuristic AI opponents for solo play
(card trades, border reinforcement, favorable attacks, continent
pressure, fortify to front), player panel with human/AI/alive status,
territories, armies, cards and continents, elimination banner, win
panel with game stats, full-page map layout with zoom/pan, dismissible
players/elimination/win popups over the map, collapsible settings and
log, all players' cards in a bottom bar, real world-map territory geometry derived from Natural Earth
public-domain data (countries grouped/split into the 42 territories,
regenerate with `tools/build-map-shapes.py`), visible names, continent
Robinson projection for accurate, pleasing continent dimensions,
continent outline borders only, no internal gold lines (gold until claimed, then
the claiming player's color) with bonus labels, ocean gradient,
random territory/unit setup by default with optional seed for
testing, offline PWA.

Next milestones:
1. AI difficulty levels and stronger heuristics.
2. Mobile map usability: names, larger touch targets, legal highlights,
   defender dice choice.
3. Prettier territory shapes instead of node circles.

Deferred polish (known issue): fortify executes immediately on the
second click with the count in the box (default 1). Planned branch
`feature/move-confirmation`: confirm panel with some/all-but-1 choice
and cancel, plus capture move-in choice. Deferred until the project
is more complete, by decision on 2026-12-23.

## Rules variant (v1)

Classic structure: reinforcements `max(3, floor(territories/3))` plus
continent bonuses; attacker up to 3 dice, defender up to 2, ties to
defender; capture moves at least as many armies as dice rolled;
fortify only through connected own territories; card trade values, earn a card on capture, forced trades,
elimination card transfer
4, 6, 8, 10, 12, 15, then +5. Automatic initial army placement.

## Manual playtest checklist

- [ ] New game loads, map shows 42 territories.
- [ ] Reinforce only your own territory; phase changes when done.
- [ ] Illegal attack (non-neighbor / own territory) is rejected.
- [ ] Capture moves armies in and leaves at least 1 behind.
- [ ] End attack, fortify once through connected land, then end turn.
- [ ] Second fortify and self-fortify are rejected.
- [ ] End turn is disabled until the fortify phase.
- [ ] Next player gets reinforcements.
- [ ] Capture a territory, end turn, earn exactly 1 card.
- [ ] Trade a valid set in reinforce phase; armies increase by trade value.
- [ ] With 5 cards, placing armies is blocked until a set is traded.
- [ ] Eliminating a player transfers their cards.
- [ ] Close and reopen the app mid-turn; the game resumes as left.
- [ ] Export a save, start a new game, import the save; state restores.
- [ ] Start a game with AI opponents; AI turns run automatically.
- [ ] Human input during an AI turn does not change the game.
- [ ] Player panel shows human/AI, alive/eliminated, territories,
      armies, cards, and continents for every player.
- [ ] Eliminating a player shows the elimination banner.
- [ ] Winning shows the win panel with stats and Play again.
- [ ] Map fits the window; drag pans, scroll/pinch and +/- zoom, Fit resets.
- [ ] Players popup opens over the map and dismisses.
- [ ] Settings and Log panels collapse; cards for all players show at bottom.
- [ ] Territory shapes/names resemble the standard world map.
- [ ] Continent borders follow territory lines and stay gold until claimed.
- [ ] Claiming a continent turns its border and label to the owner's color.
- [ ] New game with blank seed randomizes deal and unit placement.
- [ ] New game with an entered seed reproduces that setup.
- [ ] Same seed produces the same initial deal.

## Update workflow (avoid stale local copies)

1. Apply patches on the branch that contains the previous version.
2. Test on a fresh localhost port.
3. Merge that branch into `main`, tag the release, and push
   `main`, the branch, and tags. Do not leave tested work only on a
   feature branch; serving `main` later will look like updates vanished.
4. Before serving, run `powershell -File tools\check-version.ps1`
   and confirm branch, latest commit, package version, header build
   label, and service worker cache agree.
5. Serve from the repo root on a new port after each update, and
   confirm the header build label in the browser matches.
