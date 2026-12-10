# Phaser Sudoku

A Sudoku game built on [Phaser 4](https://phaser.io), installable as a Progressive Web App on
phones, tablets and desktops, and playable offline. There is no build step.

**Play:** https://badrri-narayanan.github.io/sudoku-game/

## Run locally

Serve the folder (the service worker needs `http://`, not `file://`):

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Deploy

GitHub Pages serves the repo as-is: **Settings → Pages → Deploy from a branch → `main` / root**.
All paths are relative, so it works under the `/sudoku-game/` subpath.

The service worker loads app files network-first, so a deploy reaches players on their next
online visit with no version bump. Bump `CACHE` in `sw.js` only when you rename or remove
files, so old caches get cleared. When upgrading Phaser, add the new file under `vendor/` with
the version in its name and update `index.html` and `sw.js`.

## Test

```sh
node --test tests/
```

## Layout

| File | Role |
|---|---|
| `index.html` | Page structure, dialogs, script order |
| `css/style.css` | Light and dark themes (CSS variables), layout, DOM animations |
| `js/sudoku.js` | Seeded RNG, bitmask solver, unique-solution generator |
| `js/game.js` | Game rules and state: mistakes, notes, undo, hints, save format |
| `js/storage.js` | localStorage: settings, saved game, stats, achievements |
| `js/audio.js` | Sound effects synthesized with the Web Audio API |
| `js/scene.js` | Phaser scene: draws the board and plays animations |
| `js/main.js` | Controller: input, HUD, dialogs, timer, settings, install prompt |
| `sw.js` | Service worker: offline cache |
| `manifest.webmanifest` | PWA metadata: name, icons, shortcuts, screenshots |
| `icons/`, `screenshots/` | App icons (SVG sources plus PNGs) and install-dialog screenshots |
| `vendor/` | Phaser 4.1.0, bundled so the game works offline (MIT licence included) |

`sudoku.js` and `game.js` have no DOM or Phaser dependency, so they run in Node for the tests.
