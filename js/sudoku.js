/*
 * Puzzle engine: seeded randomness, a bitmask solver and a generator that
 * only produces puzzles with exactly one solution.
 * Boards are flat arrays of 81 numbers (index = row * 9 + col, 0 = empty).
 */
(function (root) {
  'use strict';

  const ALL_DIGITS = 0x3fe; // bits 1..9

  const ROW_OF = [];
  const COL_OF = [];
  const BOX_OF = [];
  for (let i = 0; i < 81; i++) {
    ROW_OF[i] = Math.floor(i / 9);
    COL_OF[i] = i % 9;
    BOX_OF[i] = Math.floor(ROW_OF[i] / 3) * 3 + Math.floor(COL_OF[i] / 3);
  }

  const UNITS = { row: [], col: [], box: [] };
  for (let u = 0; u < 9; u++) {
    UNITS.row[u] = [];
    UNITS.col[u] = [];
    UNITS.box[u] = [];
  }
  for (let i = 0; i < 81; i++) {
    UNITS.row[ROW_OF[i]].push(i);
    UNITS.col[COL_OF[i]].push(i);
    UNITS.box[BOX_OF[i]].push(i);
  }

  const PEERS = [];
  for (let i = 0; i < 81; i++) {
    const set = new Set([...UNITS.row[ROW_OF[i]], ...UNITS.col[COL_OF[i]], ...UNITS.box[BOX_OF[i]]]);
    set.delete(i);
    PEERS[i] = [...set];
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function shuffle(items, rand) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function popcount(mask) {
    let n = 0;
    while (mask) {
      mask &= mask - 1;
      n++;
    }
    return n;
  }

  function maskToDigits(mask) {
    const digits = [];
    for (let d = 1; d <= 9; d++) {
      if (mask & (1 << d)) digits.push(d);
    }
    return digits;
  }

  /**
   * Depth-first search over the board, always branching on the empty cell
   * with the fewest candidates. onSolution returns true to stop the search.
   * Returns false if the starting board breaks a rule.
   */
  function search(board, orderDigits, onSolution) {
    const cells = board.slice();
    const rows = new Array(9).fill(0);
    const cols = new Array(9).fill(0);
    const boxes = new Array(9).fill(0);

    for (let i = 0; i < 81; i++) {
      const v = cells[i];
      if (!v) continue;
      const bit = 1 << v;
      if ((rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]) & bit) return false;
      rows[ROW_OF[i]] |= bit;
      cols[COL_OF[i]] |= bit;
      boxes[BOX_OF[i]] |= bit;
    }

    function step() {
      let best = -1;
      let bestMask = 0;
      let bestCount = 10;
      for (let i = 0; i < 81; i++) {
        if (cells[i]) continue;
        const mask = ALL_DIGITS & ~(rows[ROW_OF[i]] | cols[COL_OF[i]] | boxes[BOX_OF[i]]);
        const n = popcount(mask);
        if (n === 0) return false;
        if (n < bestCount) {
          best = i;
          bestMask = mask;
          bestCount = n;
          if (n === 1) break;
        }
      }
      if (best === -1) return onSolution(cells);

      const r = ROW_OF[best];
      const c = COL_OF[best];
      const b = BOX_OF[best];
      for (const d of orderDigits(maskToDigits(bestMask))) {
        const bit = 1 << d;
        cells[best] = d;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
        if (step()) return true;
        rows[r] &= ~bit;
        cols[c] &= ~bit;
        boxes[b] &= ~bit;
      }
      cells[best] = 0;
      return false;
    }

    step();
    return true;
  }

  function countSolutions(board, limit = 2) {
    let count = 0;
    search(board, (digits) => digits, () => ++count >= limit);
    return count;
  }

  function solve(board) {
    let solution = null;
    search(board, (digits) => digits, (cells) => {
      solution = cells.slice();
      return true;
    });
    return solution;
  }

  function randomSolvedBoard(rand) {
    let solution = null;
    search(new Array(81).fill(0), (digits) => shuffle(digits, rand), (cells) => {
      solution = cells.slice();
      return true;
    });
    return solution;
  }

  /**
   * Removes clues while the puzzle keeps exactly one solution. The first pass
   * removes rotationally symmetric pairs for a classic look; if that stalls
   * before targetEmpty, a second pass tries single cells.
   */
  function generate(targetEmpty, rand = Math.random) {
    const solution = randomSolvedBoard(rand);
    const puzzle = solution.slice();
    let empty = 0;

    function tryRemove(group) {
      if (empty + group.length > targetEmpty) return;
      const saved = group.map((k) => puzzle[k]);
      group.forEach((k) => { puzzle[k] = 0; });
      if (countSolutions(puzzle, 2) === 1) {
        empty += group.length;
      } else {
        group.forEach((k, n) => { puzzle[k] = saved[n]; });
      }
    }

    for (const i of shuffle([...Array(41).keys()], rand)) {
      if (empty >= targetEmpty) break;
      tryRemove(i === 40 ? [i] : [i, 80 - i]);
    }

    for (const i of shuffle([...Array(81).keys()], rand)) {
      if (empty >= targetEmpty) break;
      if (puzzle[i]) tryRemove([i]);
    }

    return { puzzle, solution, empty };
  }

  function candidates(board, i) {
    if (board[i]) return 0;
    let used = 0;
    for (const p of PEERS[i]) {
      if (board[p]) used |= 1 << board[p];
    }
    return ALL_DIGITS & ~used;
  }

  const api = {
    ROW_OF,
    COL_OF,
    BOX_OF,
    UNITS,
    PEERS,
    mulberry32,
    hashString,
    shuffle,
    popcount,
    maskToDigits,
    countSolutions,
    solve,
    generate,
    candidates
  };

  root.Sudoku = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
