/*
 * Game state and rules, independent of rendering. Every action returns a
 * result object describing what happened so the UI can animate and play
 * sounds without re-deriving the rules.
 */
(function (root) {
  'use strict';

  const S = root.Sudoku || (typeof require !== 'undefined' ? require('./sudoku.js') : null);

  const DIFFICULTIES = {
    easy: { label: 'Easy', empty: 38 },
    medium: { label: 'Medium', empty: 46 },
    hard: { label: 'Hard', empty: 52 },
    expert: { label: 'Expert', empty: 56 }
  };

  const MAX_MISTAKES = 3;
  const MAX_HINTS = 3;
  const DAILY_DIFFICULTY = 'hard';

  function todayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  class Game {
    static create({ difficulty = 'medium', daily = false, dateKey = todayKey() } = {}) {
      const diff = daily ? DAILY_DIFFICULTY : difficulty;
      const rand = daily ? S.mulberry32(S.hashString(`sudoku-daily-${dateKey}`)) : Math.random;
      const { puzzle, solution } = S.generate(DIFFICULTIES[diff].empty, rand);
      return new Game({
        difficulty: diff,
        daily,
        dateKey: daily ? dateKey : null,
        puzzle,
        solution
      });
    }

    static fromJSON(data) {
      return new Game(data);
    }

    constructor(data) {
      this.difficulty = data.difficulty;
      this.daily = Boolean(data.daily);
      this.dateKey = data.dateKey || null;
      this.puzzle = data.puzzle.slice();
      this.solution = data.solution.slice();
      this.board = (data.board || data.puzzle).slice();
      this.notes = (data.notes || new Array(81).fill(0)).slice();
      this.mistakes = data.mistakes || 0;
      this.hintsLeft = data.hintsLeft ?? MAX_HINTS;
      this.elapsedMs = data.elapsedMs || 0;
      this.status = data.status || 'playing';
      this.moves = data.moves || 0;
      this.usedAutoNotes = Boolean(data.usedAutoNotes);
      this.history = [];
    }

    toJSON() {
      return {
        difficulty: this.difficulty,
        daily: this.daily,
        dateKey: this.dateKey,
        puzzle: this.puzzle,
        solution: this.solution,
        board: this.board,
        notes: this.notes,
        mistakes: this.mistakes,
        hintsLeft: this.hintsLeft,
        elapsedMs: this.elapsedMs,
        status: this.status,
        moves: this.moves,
        usedAutoNotes: this.usedAutoNotes
      };
    }

    get isPlaying() {
      return this.status === 'playing';
    }

    get hintsUsed() {
      return MAX_HINTS - this.hintsLeft;
    }

    isGiven(i) {
      return this.puzzle[i] !== 0;
    }

    isCorrect(i) {
      return this.board[i] !== 0 && this.board[i] === this.solution[i];
    }

    isWrong(i) {
      return this.board[i] !== 0 && this.board[i] !== this.solution[i];
    }

    /** Correct cells are final: givens, solved entries and hints. */
    isLocked(i) {
      return this.isGiven(i) || this.isCorrect(i);
    }

    remaining(digit) {
      let placed = 0;
      for (let i = 0; i < 81; i++) {
        if (this.board[i] === digit && this.isCorrect(i)) placed++;
      }
      return 9 - placed;
    }

    tick(ms) {
      if (this.isPlaying) this.elapsedMs += ms;
    }

    snapshot(cells) {
      return cells.map((i) => ({ i, value: this.board[i], notes: this.notes[i] }));
    }

    /** Clears a digit from the notes of every peer, returning the cells changed. */
    clearPeerNotes(i, digit) {
      const bit = 1 << digit;
      return S.PEERS[i].filter((p) => this.notes[p] & bit);
    }

    completedUnits(i) {
      const units = [];
      for (const kind of ['row', 'col', 'box']) {
        const index = kind === 'row' ? S.ROW_OF[i] : kind === 'col' ? S.COL_OF[i] : S.BOX_OF[i];
        const cells = S.UNITS[kind][index];
        if (cells.every((c) => this.isCorrect(c))) units.push({ kind, index, cells });
      }
      return units;
    }

    checkWon() {
      if (this.board.every((v, i) => v === this.solution[i])) {
        this.status = 'won';
        return true;
      }
      return false;
    }

    placeDigit(i, digit) {
      if (!this.isPlaying) return { type: 'blocked' };
      if (this.isLocked(i)) return { type: 'locked' };
      if (this.board[i] === digit) return { type: 'same' };

      const touched = digit === this.solution[i] ? [i, ...this.clearPeerNotes(i, digit)] : [i];
      this.history.push(this.snapshot(touched));
      this.moves++;

      this.board[i] = digit;
      this.notes[i] = 0;

      if (digit !== this.solution[i]) {
        this.mistakes++;
        if (this.mistakes >= MAX_MISTAKES) this.status = 'lost';
        return { type: 'mistake', lost: this.status === 'lost' };
      }

      const bit = 1 << digit;
      touched.slice(1).forEach((p) => { this.notes[p] &= ~bit; });
      return {
        type: 'correct',
        units: this.completedUnits(i),
        digitDone: this.remaining(digit) === 0,
        won: this.checkWon()
      };
    }

    toggleNote(i, digit) {
      if (!this.isPlaying) return { type: 'blocked' };
      if (this.board[i] !== 0) return { type: 'locked' };
      this.history.push(this.snapshot([i]));
      this.moves++;
      this.notes[i] ^= 1 << digit;
      return { type: 'note', on: Boolean(this.notes[i] & (1 << digit)) };
    }

    erase(i) {
      if (!this.isPlaying) return { type: 'blocked' };
      if (this.isLocked(i)) return { type: 'locked' };
      if (this.board[i] === 0 && this.notes[i] === 0) return { type: 'same' };
      this.history.push(this.snapshot([i]));
      this.moves++;
      this.board[i] = 0;
      this.notes[i] = 0;
      return { type: 'erased' };
    }

    /** Undo restores cells but never refunds mistakes. */
    undo() {
      if (!this.isPlaying) return { type: 'blocked' };
      const changes = this.history.pop();
      if (!changes) return { type: 'empty' };
      for (const { i, value, notes } of changes) {
        this.board[i] = value;
        this.notes[i] = notes;
      }
      return { type: 'undone', cell: changes[0].i };
    }

    /**
     * Reveals the selected cell if it is unsolved, otherwise the unsolved
     * cell with the fewest candidates (the most natural next deduction).
     */
    hint(selected) {
      if (!this.isPlaying) return { type: 'blocked' };
      if (this.hintsLeft <= 0) return { type: 'none-left' };

      let target = selected != null && !this.isLocked(selected) ? selected : -1;
      if (target === -1) {
        const solvedView = this.board.map((v, i) => (this.isCorrect(i) ? v : 0));
        let bestCount = 10;
        for (let i = 0; i < 81; i++) {
          if (this.isLocked(i)) continue;
          const n = S.popcount(S.candidates(solvedView, i));
          if (n < bestCount) {
            bestCount = n;
            target = i;
          }
        }
      }
      if (target === -1) return { type: 'blocked' };

      this.hintsLeft--;
      const digit = this.solution[target];
      const peers = this.clearPeerNotes(target, digit);
      this.history.push(this.snapshot([target, ...peers]));
      this.board[target] = digit;
      this.notes[target] = 0;
      peers.forEach((p) => { this.notes[p] &= ~(1 << digit); });
      return {
        type: 'hint',
        cell: target,
        units: this.completedUnits(target),
        digitDone: this.remaining(digit) === 0,
        won: this.checkWon()
      };
    }

    /** Fills every empty cell's notes with its current candidates. */
    autoNotes() {
      if (!this.isPlaying) return { type: 'blocked' };
      const solvedView = this.board.map((v, i) => (this.isCorrect(i) ? v : 0));
      const empty = [];
      for (let i = 0; i < 81; i++) if (this.board[i] === 0) empty.push(i);
      if (!empty.length) return { type: 'same' };
      this.history.push(this.snapshot(empty));
      this.usedAutoNotes = true;
      empty.forEach((i) => { this.notes[i] = S.candidates(solvedView, i); });
      return { type: 'auto-notes' };
    }
  }

  const api = { Game, DIFFICULTIES, MAX_MISTAKES, MAX_HINTS, DAILY_DIFFICULTY, todayKey };
  root.SudokuGame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
