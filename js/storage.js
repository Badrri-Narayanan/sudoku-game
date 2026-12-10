/*
 * localStorage persistence: settings, the in-progress game, statistics and
 * achievements. Every read tolerates missing or corrupt data.
 */
(function (root) {
  'use strict';

  const KEYS = {
    settings: 'sudoku.settings.v1',
    save: 'sudoku.save.v1',
    stats: 'sudoku.stats.v1'
  };

  const DEFAULT_SETTINGS = {
    theme: 'system',
    sound: true,
    haptics: true,
    showTimer: true,
    highlightPeers: true,
    highlightSame: true,
    seenWelcome: false
  };

  const ACHIEVEMENTS = [
    { id: 'first-win', icon: '🌱', name: 'First Steps', desc: 'Solve your first puzzle' },
    { id: 'flawless', icon: '💎', name: 'Flawless', desc: 'Solve a puzzle with no mistakes' },
    { id: 'purist', icon: '🧠', name: 'Purist', desc: 'Solve without hints or auto-notes' },
    { id: 'speedy', icon: '⚡', name: 'Speed Demon', desc: 'Solve Easy in under 5 minutes' },
    { id: 'hard-win', icon: '🔥', name: 'Hardened', desc: 'Solve a Hard puzzle' },
    { id: 'expert-win', icon: '👑', name: 'Grandmaster', desc: 'Solve an Expert puzzle' },
    { id: 'streak-5', icon: '🎯', name: 'On a Roll', desc: 'Win 5 games in a row' },
    { id: 'daily', icon: '📅', name: 'Daily Ritual', desc: 'Complete a daily challenge' },
    { id: 'daily-7', icon: '🗓️', name: 'Devoted', desc: 'Complete 7 daily challenges in a row' },
    { id: 'comeback', icon: '🩹', name: 'Comeback', desc: 'Win with 2 mistakes on the board' }
  ];

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      // Storage full or disabled (e.g. private mode): the game still works.
    }
  }

  function emptyStats() {
    const byDifficulty = {};
    for (const key of Object.keys(root.SudokuGame.DIFFICULTIES)) {
      byDifficulty[key] = { played: 0, won: 0, bestMs: null, totalWonMs: 0 };
    }
    return {
      byDifficulty,
      streak: 0,
      bestStreak: 0,
      daily: { completed: {}, streak: 0, bestStreak: 0, last: null },
      achievements: {}
    };
  }

  function loadStats() {
    const base = emptyStats();
    const saved = read(KEYS.stats, null);
    if (!saved) return base;
    return {
      ...base,
      ...saved,
      byDifficulty: { ...base.byDifficulty, ...saved.byDifficulty },
      daily: { ...base.daily, ...saved.daily },
      achievements: { ...saved.achievements }
    };
  }

  function previousDay(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return root.SudokuGame.todayKey(new Date(y, m - 1, d - 1));
  }

  /**
   * Records a finished (or abandoned) game. Returns what changed so the UI
   * can celebrate: a new best time and newly unlocked achievements.
   */
  function recordResult(game) {
    const stats = loadStats();
    const entry = stats.byDifficulty[game.difficulty];
    const won = game.status === 'won';
    let newBest = false;

    entry.played++;
    if (won) {
      entry.won++;
      entry.totalWonMs += game.elapsedMs;
      if (entry.bestMs === null || game.elapsedMs < entry.bestMs) {
        newBest = entry.bestMs !== null;
        entry.bestMs = game.elapsedMs;
      }
      stats.streak++;
      stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
    } else {
      stats.streak = 0;
    }

    if (won && game.daily && !stats.daily.completed[game.dateKey]) {
      const d = stats.daily;
      d.completed[game.dateKey] = { ms: game.elapsedMs, mistakes: game.mistakes, hints: game.hintsUsed };
      d.streak = d.last === previousDay(game.dateKey) ? d.streak + 1 : 1;
      d.bestStreak = Math.max(d.bestStreak, d.streak);
      d.last = game.dateKey;
    }

    const unlocked = [];
    const unlock = (id, condition) => {
      if (condition && !stats.achievements[id]) {
        stats.achievements[id] = Date.now();
        unlocked.push(ACHIEVEMENTS.find((a) => a.id === id));
      }
    };
    if (won) {
      unlock('first-win', true);
      unlock('flawless', game.mistakes === 0);
      unlock('purist', game.hintsUsed === 0 && !game.usedAutoNotes);
      unlock('speedy', game.difficulty === 'easy' && game.elapsedMs < 5 * 60 * 1000);
      unlock('hard-win', game.difficulty === 'hard');
      unlock('expert-win', game.difficulty === 'expert');
      unlock('streak-5', stats.streak >= 5);
      unlock('daily', game.daily);
      unlock('daily-7', stats.daily.streak >= 7);
      unlock('comeback', game.mistakes === root.SudokuGame.MAX_MISTAKES - 1);
    }

    write(KEYS.stats, stats);
    return { stats, newBest, unlocked };
  }

  const api = {
    ACHIEVEMENTS,
    loadSettings: () => {
      const settings = { ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) };
      if (!['system', 'light', 'dark'].includes(settings.theme)) settings.theme = 'system';
      return settings;
    },
    saveSettings: (settings) => write(KEYS.settings, settings),
    loadGame: () => read(KEYS.save, null),
    saveGame: (data) => write(KEYS.save, data),
    clearGame: () => write(KEYS.save, null),
    loadStats,
    recordResult,
    resetStats: () => write(KEYS.stats, null)
  };

  root.SudokuStorage = api;
})(typeof window !== 'undefined' ? window : globalThis);
