<div align="center">

<img src="icons/icon-192.png" alt="" width="96" height="96" />

# Sudoku

**A clean, free Sudoku that installs like an app on your phone, tablet or computer and plays offline.**

### [▶ Play now](https://badrri-narayanan.github.io/sudoku-game/)

No ads, no account, no tracking. Your progress stays on your device.

<img src="screenshots/wide.png" alt="Sudoku on a tablet: the board on the left, the number pad and controls on the right" width="760" />

</div>

## Features

**Fair puzzles**
- Every puzzle has exactly **one solution**, so you can always solve it by logic, with no guessing.
- Four difficulties: **Easy, Medium, Hard and Expert**.
- A **Daily challenge**: one Hard puzzle per day, the same for everyone, with a streak to keep up.

**Helpful tools**
- **Notes** to pencil in candidates. They clear themselves when you place a digit in the same row, column or box.
- **Auto notes** fill in every cell's candidates in one tap.
- **3 hints** per game, **undo**, and a **remaining count** on each number.
- Wrong entries show in red right away. Three mistakes and the game ends, then the solution is revealed.

**Progress and rewards**
- **Statistics** for each difficulty: games played, win rate, best and average times, win streaks.
- A **calendar** of the daily challenges you've completed.
- **10 achievements** to unlock, from *First Steps* to *Grandmaster*.
- **Share** your result as a short message.

**Feels good to play**
- **Animations**: digits pop in, mistakes shake, finished rows ripple, and wins end in confetti.
- **Sound**: each digit plays its own note, so a run of correct moves turns into a melody.
- **Vibration** on supported phones.
- **Light and dark themes** (or follow your system), with an option to hide the timer if it stresses you out.

**Works everywhere**
- Fits phones, tablets and desktops, in portrait or landscape.
- **Installs as an app** and **works offline** after your first visit.
- Your game **saves automatically**. Close the tab and pick up where you left off.
- Full **keyboard** controls on desktop.

## Install it as an app

Open the [game](https://badrri-narayanan.github.io/sudoku-game/), then:

| Device | How |
|---|---|
| **iPhone / iPad** (Safari) | Tap **Share** → **Add to Home Screen** |
| **Android** (Chrome) | Tap **⬇ Install** in the game, or **⋮** → **Install app** |
| **Windows / macOS / Linux** (Chrome, Edge) | Click **⬇ Install** in the game, or the install icon in the address bar |
| **Mac** (Safari) | **File** → **Add to Dock** |

Once installed, it opens full-screen like a native app, and long-pressing the icon gives shortcuts to
**Daily challenge** and **New game** on supported devices.

## How to play

Fill every row, column and 3×3 box with the digits 1 to 9, using each digit once.

1. **Tap a cell** on the board.
2. **Tap a number** to fill it in.
3. Turn on **Notes** to pencil in possibilities instead.

### Keyboard shortcuts

| Key | Action |
|---|---|
| <kbd>1</kbd>–<kbd>9</kbd> | Enter a digit |
| <kbd>Shift</kbd> + digit | Toggle a note |
| Arrow keys | Move around the board |
| <kbd>Backspace</kbd> / <kbd>0</kbd> | Erase |
| <kbd>N</kbd> | Notes mode on/off |
| <kbd>U</kbd> / <kbd>Ctrl</kbd>+<kbd>Z</kbd> | Undo |
| <kbd>H</kbd> | Hint |
| <kbd>A</kbd> | Auto notes |
| <kbd>Space</kbd> | Pause |
| <kbd>Esc</kbd> | Deselect |

## Development

Plain HTML, CSS and JavaScript with [Phaser 4](https://phaser.io) for the board. No build step and no dependencies to install.

### Run locally

```sh
git clone https://github.com/Badrri-Narayanan/sudoku-game.git
cd sudoku-game
python3 -m http.server 8000
```

Then open http://localhost:8000. Use a local server rather than opening the file directly, because the service worker that provides offline support only runs over `http(s)://`.

### Run the tests

The puzzle engine and game rules have no browser dependencies, so they run in Node (18 or later):

```sh
node --test tests/
```

### Deploy

The site deploys with GitHub Pages straight from the `main` branch root. Every push to `main` goes live within a minute or two. All paths are relative, so it works under the `/sudoku-game/` subpath.

- **Updates reach players automatically.** The service worker loads app files network-first, so players get the latest version on their next online visit.
- **Renaming or removing files:** bump `CACHE` in `sw.js` so old caches are cleared.
- **Upgrading Phaser:** add the new build to `vendor/` with the version in its filename, then update the `<script>` tag in `index.html` and the list in `sw.js`.

### How it's built

| File | What it does |
|---|---|
| `index.html` | Page structure, dialogs and script order |
| `css/style.css` | Themes (CSS variables), the responsive layout, interface animations |
| `js/sudoku.js` | Puzzle engine: seeded random numbers, a fast bitmask solver, a generator that guarantees one solution |
| `js/game.js` | Game rules and state: mistakes, notes, undo, hints, saving |
| `js/storage.js` | Settings, saved game, statistics and achievements in `localStorage` |
| `js/audio.js` | Sound effects generated with the Web Audio API (no audio files) |
| `js/scene.js` | Phaser scene that draws the board and plays its animations |
| `js/main.js` | Connects everything: input, timer, dialogs, settings, install prompt |
| `sw.js` | Service worker for offline play |
| `manifest.webmanifest` | App name, icons, shortcuts and install screenshots |
| `icons/`, `screenshots/` | App icons (SVG sources and PNGs) and install-dialog screenshots |
| `vendor/` | Phaser 4.1.0, bundled for offline use |
| `tests/` | Unit tests for the engine and rules |

**How puzzles are made.** The generator fills a complete grid at random, then removes clues in symmetric pairs. After each removal, a solver counts solutions, stopping as soon as it finds two. A clue is only removed if the puzzle still has exactly one solution. The daily puzzle uses a random-number generator seeded with the date, so everyone gets the same board.

## Credits

Built with [Phaser](https://phaser.io), © Phaser Studio Inc., MIT licence (see `vendor/PHASER-LICENSE.md`).
