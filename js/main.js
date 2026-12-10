/*
 * App controller: owns the current game, routes input from the board, numpad
 * and keyboard, and keeps the DOM (HUD, dialogs, toasts) in sync.
 */
(function (root) {
  'use strict';

  const { Game, DIFFICULTIES, MAX_MISTAKES, todayKey } = root.SudokuGame;
  const Store = root.SudokuStorage;
  const sfx = root.SudokuSfx;
  const { BoardScene, CANVAS } = root.SudokuScene;
  const S = root.Sudoku;

  const $ = (id) => document.getElementById(id);

  function formatTime(ms) {
    if (ms == null) return '—';
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${m}:${s}` : `${m}:${s}`;
  }

  function prettyDate(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  const App = {
    game: null,
    scene: null,
    selected: null,
    paused: false,
    notesMode: false,
    settings: null,
    reducedMotion: root.matchMedia('(prefers-reduced-motion: reduce)').matches,
    lastTick: 0,
    lastSave: 0,

    init() {
      this.settings = Store.loadSettings();
      sfx.enabled = this.settings.sound;
      this.applyTheme();
      root.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (this.settings.theme === 'system') this.applyTheme();
      });

      const saved = Store.loadGame();
      let resumed = false;
      if (saved && saved.status === 'playing') {
        try {
          this.game = Game.fromJSON(saved);
          resumed = true;
        } catch (err) {
          this.game = null;
        }
      }
      if (!this.game) this.game = Game.create({ difficulty: $('difficulty-select').value });
      if (!this.game.daily) $('difficulty-select').value = this.game.difficulty;

      this.buildNumpad();
      this.bindDom();
      this.bindKeyboard();
      this.bindSettings();
      this.setupPwa();
      this.updateHud();

      const phaser = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-container',
        width: CANVAS,
        height: CANVAS,
        backgroundColor: this.theme === 'dark' ? '#0f172a' : '#ffffff',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }
      });
      phaser.scene.add('BoardScene', BoardScene, true, { app: this, theme: this.theme });

      this.lastTick = performance.now();
      setInterval(() => this.tick(), 250);

      const start = new URLSearchParams(root.location.search).get('start');
      if (start) root.history.replaceState(null, '', root.location.pathname);

      if (!this.settings.seenWelcome) {
        this.settings.seenWelcome = true;
        this.saveSettings();
        this.showHelp(true);
      } else if (start === 'daily' || start === 'new') {
        this.newGame({ daily: start === 'daily' });
      } else if (resumed) {
        this.toast('Welcome back! Your game was restored.');
      }
    },

    onSceneReady(scene) {
      this.scene = scene;
      scene.render();
      this.animate('animateIntro');
    },

    /** Calls a scene animation unless the user prefers reduced motion. */
    animate(method, ...args) {
      if (this.scene && !this.reducedMotion) this.scene[method](...args);
    },

    render() {
      if (this.scene) this.scene.render();
      this.updateHud();
    },

    async newGame({ daily = false } = {}) {
      if (daily) {
        const key = todayKey();
        const done = Store.loadStats().daily.completed[key];
        if (done) {
          this.toast(`Today's daily is done in ${formatTime(done.ms)}. Come back tomorrow!`);
          return false;
        }
        if (this.game.daily && this.game.dateKey === key && this.game.isPlaying) {
          this.toast("You're already playing today's daily.");
          return false;
        }
      }

      if (this.game.isPlaying && this.game.moves > 0) {
        const ok = await this.confirm('Abandon the current game? It will count as a loss and reset your win streak.');
        if (!ok) return false;
        this.game.status = 'abandoned';
        Store.recordResult(this.game);
      }

      this.game = Game.create({ difficulty: $('difficulty-select').value, daily });
      this.selected = null;
      this.setPaused(false);
      this.saveNow();
      this.render();
      this.animate('animateIntro');
      if (daily) this.toast(`Daily challenge · ${prettyDate(this.game.dateKey)}`);
      return true;
    },

    finishGame() {
      Store.clearGame();
      const { stats, newBest, unlocked } = Store.recordResult(this.game);
      const won = this.game.status === 'won';

      if (won) {
        sfx.win();
        this.buzz([30, 60, 30, 60, 120]);
        this.animate('animateWin');
      } else {
        sfx.lose();
        this.buzz(250);
        this.animate('animateLose');
      }
      if (unlocked.length) setTimeout(() => sfx.unlock(), 1600);
      setTimeout(() => this.showEndDialog({ won, stats, newBest, unlocked }), won ? 1700 : 1400);
    },

    tick() {
      const now = performance.now();
      const dt = now - this.lastTick;
      this.lastTick = now;
      if (this.paused || !this.game.isPlaying || document.hidden || document.querySelector('dialog[open]')) return;
      this.game.tick(dt);
      this.updateTimer();
      if (now - this.lastSave > 5000) this.saveNow();
    },

    saveNow() {
      this.lastSave = performance.now();
      if (this.game.isPlaying) Store.saveGame(this.game.toJSON());
    },

    setPaused(paused) {
      if (paused && !this.game.isPlaying) return;
      this.paused = paused;
      $('pause-overlay').classList.toggle('hidden', !paused);
      $('btn-pause').textContent = paused ? '▶' : '⏸';
      if (paused) this.saveNow();
      this.render();
    },

    canAct() {
      return !this.paused && this.game.isPlaying;
    },

    select(i) {
      if (this.paused) return;
      this.selected = i;
      sfx.select();
      this.render();
    },

    moveSelection(dRow, dCol) {
      const cur = this.selected ?? 40;
      const row = (S.ROW_OF[cur] + dRow + 9) % 9;
      const col = (S.COL_OF[cur] + dCol + 9) % 9;
      this.selected = this.selected == null ? 40 : row * 9 + col;
      sfx.select();
      this.render();
    },

    inputDigit(digit, asNote = this.notesMode) {
      if (!this.canAct()) return;
      if (this.selected == null) {
        this.toast('Tap a cell on the board first');
        return;
      }
      const i = this.selected;
      if (asNote) {
        const r = this.game.toggleNote(i, digit);
        if (r.type === 'note') {
          sfx.note(r.on);
          this.render();
          this.animate('animateNote', i);
        } else {
          this.blocked(i);
        }
      } else {
        this.handleResult(i, digit, this.game.placeDigit(i, digit));
      }
      this.saveNow();
    },

    handleResult(i, digit, r) {
      switch (r.type) {
        case 'mistake':
          sfx.mistake();
          this.buzz([50, 40, 50]);
          this.render();
          this.animate('animateMistake', i);
          this.popHeart();
          if (r.lost) this.finishGame();
          break;
        case 'correct':
        case 'hint':
          if (r.type === 'hint') sfx.hint();
          else sfx.place(digit);
          this.buzz(8);
          this.render();
          this.animate(r.type === 'hint' ? 'animateHint' : 'animatePlace', i);
          if (r.won) {
            this.finishGame();
            break;
          }
          if (r.units.length) {
            sfx.unit(r.units.length);
            this.animate('animateUnits', r.units, i);
          }
          if (r.digitDone) {
            this.animate('animateDigitDone', this.game.board[i]);
            this.celebrateNum(this.game.board[i]);
          }
          break;
        case 'locked':
        case 'same':
          this.blocked(i);
          break;
        default:
          break;
      }
    },

    blocked(i) {
      sfx.blocked();
      this.animate('animateBlocked', i);
    },

    erase() {
      if (!this.canAct() || this.selected == null) return;
      const r = this.game.erase(this.selected);
      if (r.type === 'erased') {
        sfx.erase();
        this.render();
        this.saveNow();
      } else {
        this.blocked(this.selected);
      }
    },

    undo() {
      if (!this.canAct()) return;
      const r = this.game.undo();
      if (r.type === 'undone') {
        sfx.undo();
        this.selected = r.cell;
        this.render();
        this.animate('animatePlace', r.cell);
        this.saveNow();
      } else {
        this.toast('Nothing to undo');
      }
    },

    hint() {
      if (!this.canAct()) return;
      const r = this.game.hint(this.selected);
      if (r.type === 'none-left') {
        this.toast('No hints left this game');
        sfx.blocked();
        return;
      }
      if (r.type !== 'hint') return;
      this.selected = r.cell;
      this.handleResult(r.cell, this.game.board[r.cell], r);
      this.saveNow();
    },

    autoNotes() {
      if (!this.canAct()) return;
      const r = this.game.autoNotes();
      if (r.type !== 'auto-notes') return;
      sfx.hint();
      this.render();
      for (let i = 0; i < 81; i++) if (this.game.board[i] === 0) this.animate('animateNote', i);
      this.toast('Notes filled in. Undo to remove them.');
      this.saveNow();
    },

    toggleNotesMode() {
      this.notesMode = !this.notesMode;
      sfx.note(this.notesMode);
      this.updateHud();
    },

    buildNumpad() {
      const pad = $('numpad');
      for (let d = 1; d <= 9; d++) {
        const btn = document.createElement('button');
        btn.className = 'num';
        btn.dataset.digit = d;
        btn.setAttribute('aria-label', `Digit ${d}`);
        btn.innerHTML = `${d}<span class="count"></span>`;
        btn.addEventListener('click', () => this.inputDigit(d));
        pad.appendChild(btn);
      }
    },

    bindDom() {
      const diff = $('difficulty-select');
      diff.addEventListener('change', async () => {
        diff.blur();
        const started = await this.newGame();
        if (!started && !this.game.daily) diff.value = this.game.difficulty;
      });

      $('btn-new').addEventListener('click', () => this.newGame());
      $('btn-daily').addEventListener('click', () => this.newGame({ daily: true }));
      $('btn-pause').addEventListener('click', () => this.setPaused(!this.paused));
      $('btn-resume').addEventListener('click', () => this.setPaused(false));
      $('btn-undo').addEventListener('click', () => this.undo());
      $('btn-erase').addEventListener('click', () => this.erase());
      $('btn-notes').addEventListener('click', () => this.toggleNotesMode());
      $('btn-auto').addEventListener('click', () => this.autoNotes());
      $('btn-hint').addEventListener('click', () => this.hint());

      $('btn-stats').addEventListener('click', () => this.showStats());
      $('btn-settings').addEventListener('click', () => this.openSettings());
      $('btn-help').addEventListener('click', () => this.showHelp(false));

      $('btn-end-new').addEventListener('click', () => {
        $('end-dialog').close();
        this.newGame();
      });
      $('btn-view-board').addEventListener('click', () => $('end-dialog').close());
      $('btn-share').addEventListener('click', () => this.share());
      $('btn-reset-stats').addEventListener('click', async () => {
        $('stats-dialog').close();
        if (await this.confirm('Reset all statistics and achievements? This cannot be undone.')) {
          Store.resetStats();
          this.toast('Statistics reset');
        }
        this.showStats();
      });

      document.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => btn.closest('dialog').close());
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.game.isPlaying) this.setPaused(true);
      });
      root.addEventListener('pagehide', () => this.saveNow());
    },

    bindKeyboard() {
      document.addEventListener('keydown', (e) => {
        if (document.querySelector('dialog[open]')) return;
        const tag = e.target.tagName;
        if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.altKey) return;

        const digitMatch = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
        const key = e.key.toLowerCase();
        const mod = e.ctrlKey || e.metaKey;

        if (mod && key === 'z') {
          e.preventDefault();
          this.undo();
          return;
        }
        if (mod) return;

        if (digitMatch && digitMatch[1] !== '0') {
          e.preventDefault();
          this.inputDigit(Number(digitMatch[1]), e.shiftKey ? !this.notesMode : this.notesMode);
          return;
        }

        const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        if (arrows[e.key]) {
          e.preventDefault();
          if (!this.paused) this.moveSelection(...arrows[e.key]);
          return;
        }

        const actions = {
          backspace: () => this.erase(),
          delete: () => this.erase(),
          0: () => this.erase(),
          n: () => this.toggleNotesMode(),
          u: () => this.undo(),
          h: () => this.hint(),
          a: () => this.autoNotes(),
          ' ': () => this.setPaused(!this.paused),
          escape: () => {
            this.selected = null;
            this.render();
          }
        };
        const action = actions[digitMatch ? '0' : key];
        if (action) {
          e.preventDefault();
          if (e.target.tagName === 'BUTTON') e.target.blur();
          action();
        }
      });
    },

    applyTheme() {
      const pref = this.settings.theme;
      const prefersDark = root.matchMedia('(prefers-color-scheme: dark)').matches;
      const name = pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;
      this.theme = name;
      document.documentElement.dataset.theme = name;
      document.querySelector('meta[name="theme-color"]').setAttribute('content', name === 'dark' ? '#020617' : '#f1f5f9');
      if (this.scene) this.scene.setTheme(name);
    },

    saveSettings() {
      Store.saveSettings(this.settings);
    },

    bindSettings() {
      if (!('vibrate' in navigator)) $('row-haptics').classList.add('hidden');

      document.querySelectorAll('[data-setting]').forEach((input) => {
        input.addEventListener('change', () => {
          const key = input.dataset.setting;
          this.settings[key] = input.checked;
          this.saveSettings();
          if (key === 'sound') {
            sfx.enabled = input.checked;
            if (input.checked) sfx.place(5);
          }
          if (key === 'haptics' && input.checked) this.buzz(30);
          this.render();
        });
      });

      document.querySelectorAll('[data-theme-option]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.settings.theme = btn.dataset.themeOption;
          this.saveSettings();
          this.applyTheme();
          this.syncSettingsUi();
        });
      });
    },

    syncSettingsUi() {
      document.querySelectorAll('[data-setting]').forEach((input) => {
        input.checked = Boolean(this.settings[input.dataset.setting]);
      });
      document.querySelectorAll('[data-theme-option]').forEach((btn) => {
        btn.setAttribute('aria-checked', String(btn.dataset.themeOption === this.settings.theme));
      });
    },

    openSettings() {
      this.syncSettingsUi();
      this.openDialog('settings-dialog');
    },

    buzz(pattern) {
      if (this.settings.haptics && 'vibrate' in navigator) navigator.vibrate(pattern);
    },

    setupPwa() {
      this.installPrompt = null;
      this.isStandalone = root.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

      root.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this.installPrompt = e;
        $('btn-install').classList.remove('hidden');
      });
      root.addEventListener('appinstalled', () => {
        this.installPrompt = null;
        $('btn-install').classList.add('hidden');
        this.toast('Installed! Open Sudoku from your home screen or app list.');
      });
      $('btn-install').addEventListener('click', () => this.install());
      $('btn-install-help').addEventListener('click', () => this.install());

      if ('serviceWorker' in navigator && root.location.protocol !== 'file:') {
        const firstVisit = !navigator.serviceWorker.controller;
        navigator.serviceWorker.register('sw.js').then((reg) => {
          const worker = reg.installing;
          if (!firstVisit || !worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') this.toast('Ready to play offline ✈️');
          });
        }).catch(() => {});
      }
    },

    async install() {
      if (!this.installPrompt) return;
      const prompt = this.installPrompt;
      this.installPrompt = null;
      $('btn-install').classList.add('hidden');
      $('btn-install-help').classList.add('hidden');
      prompt.prompt();
      await prompt.userChoice;
    },

    installInstructions() {
      if (this.isStandalone) return null;
      if (this.installPrompt) return 'Install Sudoku for a full-screen game that works offline.';
      const ua = navigator.userAgent;
      const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (ios) return 'Tap the Share button in Safari, then “Add to Home Screen”. It works offline too.';
      if (/Firefox/.test(ua) && !/Android/.test(ua)) {
        return 'Firefox on desktop cannot install web apps, but you can bookmark this page. It works offline after your first visit.';
      }
      if (/Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return 'In Safari, choose File → Add to Dock.';
      return 'Use the install icon in your browser’s address bar, or “Install app” in its menu.';
    },

    showHelp(welcome) {
      $('help-title').textContent = welcome ? 'Welcome to Sudoku 👋' : 'How to play';
      $('help-close').textContent = welcome ? 'Let’s play' : 'Got it';
      const text = this.installInstructions();
      $('install-help').classList.toggle('hidden', !text);
      if (text) $('install-text').textContent = text;
      $('btn-install-help').classList.toggle('hidden', !this.installPrompt);
      this.openDialog('help-dialog');
    },

    updateTimer() {
      $('hud-timer').textContent = this.settings.showTimer ? formatTime(this.game.elapsedMs) : '––:––';
    },

    updateHud() {
      const g = this.game;
      $('hud-mode').textContent = g.daily
        ? `Daily · ${prettyDate(g.dateKey)}`
        : DIFFICULTIES[g.difficulty].label;
      this.updateTimer();

      const hearts = $('hud-mistakes');
      if (hearts.children.length !== MAX_MISTAKES) {
        hearts.innerHTML = '<span>❤️</span>'.repeat(MAX_MISTAKES);
      }
      [...hearts.children].forEach((h, k) => h.classList.toggle('lost', k >= MAX_MISTAKES - g.mistakes));

      $('btn-notes').setAttribute('aria-pressed', String(this.notesMode));
      $('notes-pill').textContent = this.notesMode ? 'ON' : 'OFF';
      $('numpad').classList.toggle('notes-mode', this.notesMode);

      const hintPill = $('hint-pill');
      hintPill.textContent = g.hintsLeft;
      hintPill.classList.toggle('empty', g.hintsLeft === 0);
      $('btn-hint').disabled = g.hintsLeft === 0 || !g.isPlaying;
      $('btn-undo').disabled = !g.isPlaying || g.history.length === 0;
      $('btn-auto').disabled = !g.isPlaying;
      $('btn-erase').disabled = !g.isPlaying;
      $('btn-pause').disabled = !g.isPlaying;
      $('btn-notes').disabled = !g.isPlaying;

      document.querySelectorAll('.num').forEach((btn) => {
        const left = g.remaining(Number(btn.dataset.digit));
        btn.classList.toggle('done', left === 0);
        btn.querySelector('.count').textContent = left;
      });
    },

    popHeart() {
      const hearts = $('hud-mistakes').children;
      const heart = hearts[MAX_MISTAKES - this.game.mistakes];
      if (!heart) return;
      heart.classList.remove('pop');
      void heart.offsetWidth;
      heart.classList.add('pop');
    },

    celebrateNum(digit) {
      const btn = document.querySelector(`.num[data-digit="${digit}"]`);
      if (!btn) return;
      btn.classList.remove('celebrate');
      void btn.offsetWidth;
      btn.classList.add('celebrate');
    },

    toast(message, duration = 2400) {
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = message;
      $('toasts').appendChild(el);
      setTimeout(() => {
        el.classList.add('out');
        el.addEventListener('animationend', () => el.remove(), { once: true });
      }, duration);
    },

    openDialog(id) {
      const dialog = $(id);
      if (!dialog.open) dialog.showModal();
    },

    confirm(message) {
      return new Promise((resolve) => {
        const dialog = $('confirm-dialog');
        $('confirm-message').textContent = message;
        const finish = (value) => {
          dialog.close();
          $('confirm-ok').onclick = null;
          $('confirm-cancel').onclick = null;
          dialog.oncancel = null;
          resolve(value);
        };
        $('confirm-ok').onclick = () => finish(true);
        $('confirm-cancel').onclick = () => finish(false);
        dialog.oncancel = () => finish(false);
        dialog.showModal();
      });
    },

    showEndDialog({ won, stats, newBest, unlocked }) {
      const g = this.game;
      $('end-title').textContent = won ? 'Puzzle Solved! 🎉' : 'Out of mistakes';
      $('end-sub').textContent = won
        ? `${g.daily ? `Daily challenge · ${prettyDate(g.dateKey)}` : DIFFICULTIES[g.difficulty].label} solved. Win streak: ${stats.streak}.`
        : 'The solution is revealed on the board. Better luck next time!';
      $('end-time').textContent = formatTime(g.elapsedMs);
      $('end-mistakes').textContent = `${g.mistakes}/${MAX_MISTAKES}`;
      $('end-hints').textContent = g.hintsUsed;
      $('end-best').textContent = formatTime(stats.byDifficulty[g.difficulty].bestMs);
      $('end-record').classList.toggle('hidden', !newBest);
      $('btn-share').classList.toggle('hidden', !won);
      $('btn-end-new').textContent = won ? 'New Game' : 'Try Again';

      $('end-unlocked').innerHTML = unlocked.map((a) =>
        `<li><span class="ach-icon">${a.icon}</span><span><span class="ach-name">Achievement unlocked: ${a.name}</span><span class="ach-desc">${a.desc}</span></span></li>`
      ).join('');

      this.updateHud();
      this.openDialog('end-dialog');
    },

    async share() {
      const g = this.game;
      const hearts = '❤️'.repeat(MAX_MISTAKES - g.mistakes) + '🖤'.repeat(g.mistakes);
      const title = g.daily
        ? `Sudoku Daily ${g.dateKey} (${DIFFICULTIES[g.difficulty].label})`
        : `Sudoku · ${DIFFICULTIES[g.difficulty].label}`;
      const text = `${title}\n✅ Solved in ${formatTime(g.elapsedMs)}\n${hearts}  💡×${g.hintsUsed}`;
      try {
        await navigator.clipboard.writeText(text);
        this.toast('Result copied to clipboard');
      } catch (err) {
        this.toast('Could not access the clipboard');
      }
    },

    showStats() {
      const stats = Store.loadStats();
      $('st-streak').textContent = stats.streak;
      $('st-best-streak').textContent = stats.bestStreak;
      $('st-daily-streak').textContent = stats.daily.streak;

      $('st-table').innerHTML = Object.entries(DIFFICULTIES).map(([key, { label }]) => {
        const s = stats.byDifficulty[key];
        const pct = s.played ? Math.round((s.won / s.played) * 100) + '%' : '—';
        const avg = s.won ? formatTime(s.totalWonMs / s.won) : '—';
        return `<tr><td>${label}</td><td>${s.played}</td><td>${s.won}</td><td>${pct}</td><td>${formatTime(s.bestMs)}</td><td>${avg}</td></tr>`;
      }).join('');

      const today = new Date();
      const cells = [];
      for (let k = 27; k >= 0; k--) {
        const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - k);
        const key = todayKey(day);
        const done = stats.daily.completed[key];
        const cls = [done ? 'done' : '', k === 0 ? 'today' : ''].join(' ');
        const title = done ? `${key}: ${formatTime(done.ms)}` : key;
        cells.push(`<span class="${cls}" title="${title}">${day.getDate()}</span>`);
      }
      $('st-calendar').innerHTML = cells.join('');

      const list = Store.ACHIEVEMENTS;
      const got = list.filter((a) => stats.achievements[a.id]).length;
      $('st-ach-count').textContent = `${got}/${list.length}`;
      $('st-achievements').innerHTML = list.map((a) => `
        <li class="${stats.achievements[a.id] ? '' : 'locked'}">
          <span class="ach-icon">${a.icon}</span>
          <span><span class="ach-name">${a.name}</span><span class="ach-desc">${a.desc}</span></span>
        </li>`).join('');

      this.openDialog('stats-dialog');
    }
  };

  root.SudokuApp = App;
  root.addEventListener('DOMContentLoaded', () => App.init());
})(window);
