# Phaser Sudoku

A browser Sudoku built on [Phaser 4](https://phaser.io), with no build step.

## Run

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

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
| `js/main.js` | Controller: input, HUD, dialogs, timer |

`sudoku.js` and `game.js` have no DOM or Phaser dependency, so they run in Node for the tests.
