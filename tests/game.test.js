const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sudoku.js');
const { Game, DIFFICULTIES, MAX_MISTAKES, MAX_HINTS } = require('../js/game.js');

function firstEmpty(game) {
  return game.puzzle.findIndex((v) => v === 0);
}

function wrongDigit(game, i) {
  return game.solution[i] === 9 ? 1 : game.solution[i] + 1;
}

test('every difficulty generates a puzzle with exactly one solution', () => {
  for (const [key, { empty }] of Object.entries(DIFFICULTIES)) {
    for (let n = 0; n < 20; n++) {
      const game = Game.create({ difficulty: key });
      assert.equal(S.countSolutions(game.puzzle, 2), 1, `${key} puzzle not unique`);
      assert.deepEqual(S.solve(game.puzzle), game.solution);
      assert.ok(game.puzzle.filter((v) => v === 0).length >= empty - 3);
    }
  }
});

test('the daily puzzle is the same for everyone on a given date', () => {
  const a = Game.create({ daily: true, dateKey: '2026-12-10' });
  const b = Game.create({ daily: true, dateKey: '2026-12-10' });
  const c = Game.create({ daily: true, dateKey: '2026-12-11' });
  assert.deepEqual(a.puzzle, b.puzzle);
  assert.notDeepEqual(a.puzzle, c.puzzle);
});

test('repeating the same wrong digit does not cost another mistake', () => {
  const game = Game.create({ difficulty: 'easy' });
  const i = firstEmpty(game);
  const wrong = wrongDigit(game, i);
  assert.equal(game.placeDigit(i, wrong).type, 'mistake');
  assert.equal(game.placeDigit(i, wrong).type, 'same');
  assert.equal(game.placeDigit(i, wrong).type, 'same');
  assert.equal(game.mistakes, 1);
});

test('three distinct mistakes lose the game', () => {
  const game = Game.create({ difficulty: 'easy' });
  const empties = game.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  let result;
  for (let k = 0; k < MAX_MISTAKES; k++) result = game.placeDigit(empties[k], wrongDigit(game, empties[k]));
  assert.equal(result.lost, true);
  assert.equal(game.status, 'lost');
  assert.equal(game.placeDigit(empties[5], game.solution[empties[5]]).type, 'blocked');
});

test('givens and correct entries are locked', () => {
  const game = Game.create({ difficulty: 'easy' });
  const given = game.puzzle.findIndex((v) => v !== 0);
  assert.equal(game.placeDigit(given, 1).type, 'locked');
  const i = firstEmpty(game);
  game.placeDigit(i, game.solution[i]);
  assert.equal(game.placeDigit(i, wrongDigit(game, i)).type, 'locked');
  assert.equal(game.erase(i).type, 'locked');
});

test('a correct entry clears that digit from peer notes, and undo restores them', () => {
  const game = Game.create({ difficulty: 'medium' });
  const i = firstEmpty(game);
  const digit = game.solution[i];
  const peer = S.PEERS[i].find((p) => game.board[p] === 0);
  game.toggleNote(peer, digit);
  assert.ok(game.notes[peer] & (1 << digit));

  game.placeDigit(i, digit);
  assert.equal(game.notes[peer] & (1 << digit), 0);

  game.undo();
  assert.equal(game.board[i], 0);
  assert.ok(game.notes[peer] & (1 << digit));
});

test('undo does not refund mistakes', () => {
  const game = Game.create({ difficulty: 'easy' });
  const i = firstEmpty(game);
  game.placeDigit(i, wrongDigit(game, i));
  game.undo();
  assert.equal(game.board[i], 0);
  assert.equal(game.mistakes, 1);
});

test('hints fill the selected cell, are limited, and can solve the puzzle', () => {
  const game = Game.create({ difficulty: 'easy' });
  const i = firstEmpty(game);
  const result = game.hint(i);
  assert.equal(result.cell, i);
  assert.equal(game.board[i], game.solution[i]);
  game.hint();
  game.hint();
  assert.equal(game.hintsLeft, 0);
  assert.equal(game.hint().type, 'none-left');
  assert.equal(MAX_HINTS, 3);
});

test('filling every cell correctly wins and reports completed units', () => {
  const game = Game.create({ difficulty: 'easy' });
  let last;
  for (let i = 0; i < 81; i++) {
    if (!game.puzzle[i]) last = game.placeDigit(i, game.solution[i]);
  }
  assert.equal(last.won, true);
  assert.equal(game.status, 'won');
  assert.ok(last.units.length >= 1);
});

test('auto notes match the real candidates of each empty cell', () => {
  const game = Game.create({ difficulty: 'hard' });
  game.autoNotes();
  for (let i = 0; i < 81; i++) {
    if (game.board[i] === 0) {
      assert.ok(game.notes[i] & (1 << game.solution[i]), 'solution digit missing from notes');
      assert.equal(game.notes[i], S.candidates(game.board, i));
    }
  }
});

test('a saved game round-trips through JSON', () => {
  const game = Game.create({ difficulty: 'medium' });
  const i = firstEmpty(game);
  game.toggleNote(i, 4);
  game.tick(5000);
  const restored = Game.fromJSON(JSON.parse(JSON.stringify(game)));
  assert.deepEqual(restored.toJSON(), game.toJSON());
});
