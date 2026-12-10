/*
 * Phaser scene that draws the board and plays animations. It holds no game
 * rules: it reads state from the app controller and forwards cell clicks.
 */
(function (root) {
  'use strict';

  const S = root.Sudoku;

  // The canvas renders at 2-3x its CSS size so the board stays crisp when it
  // is scaled up on tablets, desktops and high-density screens.
  const U = (root.devicePixelRatio || 1) >= 2 ? 3 : 2;
  const PAD = 15 * U;
  const CELL = 50 * U;
  const BOARD = CELL * 9;
  const CANVAS = BOARD + PAD * 2;

  const THEMES = {
    light: {
      background: '#ffffff',
      cell: 0xffffff,
      peer: 0xf1f5f9,
      same: 0xdbeafe,
      selected: 0xbfdbfe,
      error: 0xfee2e2,
      gridMinor: 0xcbd5e1,
      gridMajor: 0x334155,
      outline: 0x2563eb,
      flash: 0x60a5fa,
      hint: 0xfbbf24,
      given: '#0f172a',
      user: '#2563eb',
      errorText: '#dc2626',
      note: '#64748b',
      reveal: '#94a3b8'
    },
    dark: {
      background: '#0f172a',
      cell: 0x1e293b,
      peer: 0x2b3b57,
      same: 0x1e3a8a,
      selected: 0x3a5a94,
      error: 0x4c1d24,
      gridMinor: 0x334155,
      gridMajor: 0x94a3b8,
      outline: 0x60a5fa,
      flash: 0x3b82f6,
      hint: 0xf59e0b,
      given: '#e2e8f0',
      user: '#60a5fa',
      errorText: '#f87171',
      note: '#94a3b8',
      reveal: '#64748b'
    }
  };

  const CONFETTI = [0xf43f5e, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6, 0xec4899];

  function cellCenter(i) {
    return {
      x: PAD + S.COL_OF[i] * CELL + CELL / 2,
      y: PAD + S.ROW_OF[i] * CELL + CELL / 2
    };
  }

  class BoardScene extends Phaser.Scene {
    constructor() {
      super('BoardScene');
      this.app = null;
      this.themeName = 'light';
    }

    init(data) {
      this.app = data.app;
      this.themeName = data.theme || 'light';
    }

    get theme() {
      return THEMES[this.themeName];
    }

    create() {
      this.cells = [];
      this.flashes = [];
      this.values = [];
      this.noteTexts = [];

      for (let i = 0; i < 81; i++) {
        const { x, y } = cellCenter(i);
        const rect = this.add.rectangle(x, y, CELL, CELL, this.theme.cell).setInteractive({ useHandCursor: true });
        rect.on('pointerdown', () => this.app.select(i));
        this.cells.push(rect);
        this.flashes.push(this.add.rectangle(x, y, CELL, CELL, this.theme.flash).setAlpha(0));
      }

      this.grid = this.add.graphics();

      this.outline = this.add.rectangle(0, 0, CELL - 3 * U, CELL - 3 * U).setVisible(false);

      for (let i = 0; i < 81; i++) {
        const { x, y } = cellCenter(i);
        this.values.push(this.add.text(x, y + U, '', {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          fontSize: `${28 * U}px`,
          fontStyle: '600'
        }).setOrigin(0.5));
        this.noteTexts.push(this.add.text(x, y + U, '', {
          fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
          fontSize: `${12 * U}px`,
          align: 'center',
          lineSpacing: U
        }).setOrigin(0.5));
      }

      this.applyTheme();
      this.app.onSceneReady(this);
    }

    setTheme(name) {
      this.themeName = name;
      this.applyTheme();
    }

    applyTheme() {
      const t = this.theme;
      this.cameras.main.setBackgroundColor(t.background);
      this.outline.setStrokeStyle(3 * U, t.outline);
      this.flashes.forEach((f) => f.setFillStyle(t.flash));
      this.drawGrid();
      this.render();
    }

    drawGrid() {
      const g = this.grid;
      const t = this.theme;
      g.clear();
      for (const major of [false, true]) {
        g.lineStyle((major ? 3 : 1) * U, major ? t.gridMajor : t.gridMinor, 1);
        for (let k = 0; k <= 9; k++) {
          if ((k % 3 === 0) !== major) continue;
          const o = PAD + k * CELL;
          g.lineBetween(o, PAD, o, PAD + BOARD);
          g.lineBetween(PAD, o, PAD + BOARD, o);
        }
      }
    }

    render() {
      const game = this.app && this.app.game;
      if (!game || !this.cells) return;
      const t = this.theme;
      const sel = this.app.selected;
      const paused = this.app.paused;
      const lost = game.status === 'lost';
      const { highlightPeers, highlightSame } = this.app.settings;
      const selValue = highlightSame && sel != null && game.isCorrect(sel) ? game.board[sel] : 0;

      for (let i = 0; i < 81; i++) {
        const v = game.board[i];
        let fill = t.cell;
        if (!paused && sel != null) {
          const peer = S.ROW_OF[i] === S.ROW_OF[sel] || S.COL_OF[i] === S.COL_OF[sel] || S.BOX_OF[i] === S.BOX_OF[sel];
          if (i === sel) fill = t.selected;
          else if (selValue && v === selValue && game.isCorrect(i)) fill = t.same;
          else if (peer && highlightPeers) fill = t.peer;
        }
        if (!paused && game.isWrong(i)) fill = t.error;
        this.cells[i].setFillStyle(fill);

        const text = this.values[i];
        const notes = this.noteTexts[i];
        if (paused) {
          text.setText('');
          notes.setText('');
          continue;
        }

        if (v) {
          text.setText(String(v));
          text.setColor(game.isGiven(i) ? t.given : game.isWrong(i) ? t.errorText : t.user);
        } else if (lost) {
          text.setText(String(game.solution[i]));
          text.setColor(t.reveal);
        } else {
          text.setText('');
        }

        notes.setText(v || lost ? '' : this.formatNotes(game.notes[i]));
        notes.setColor(t.note);
      }

      if (sel != null && !paused) {
        const { x, y } = cellCenter(sel);
        this.outline.setPosition(x, y).setVisible(true);
      } else {
        this.outline.setVisible(false);
      }
    }

    formatNotes(mask) {
      if (!mask) return '';
      const lines = [];
      for (let row = 0; row < 3; row++) {
        const chars = [];
        for (let d = row * 3 + 1; d <= row * 3 + 3; d++) chars.push(mask & (1 << d) ? String(d) : ' ');
        lines.push(chars.join(' '));
      }
      return lines.join('\n');
    }

    resetText(i) {
      const text = this.values[i];
      this.tweens.killTweensOf(text);
      const { x, y } = cellCenter(i);
      text.setPosition(x, y + U).setScale(1).setAlpha(1).setAngle(0);
      return text;
    }

    flash(i, { color = this.theme.flash, delay = 0, peak = 0.55, duration = 220 } = {}) {
      const f = this.flashes[i];
      this.tweens.killTweensOf(f);
      f.setFillStyle(color).setAlpha(0);
      this.tweens.add({ targets: f, alpha: peak, duration, delay, yoyo: true, ease: 'Sine.InOut' });
    }

    animateIntro() {
      for (let i = 0; i < 81; i++) {
        const text = this.resetText(i);
        text.setAlpha(0).setScale(0.4);
        const delay = (S.ROW_OF[i] + S.COL_OF[i]) * 28;
        this.tweens.add({ targets: text, alpha: 1, scale: 1, duration: 320, delay, ease: 'Back.Out' });
      }
    }

    animatePlace(i) {
      const text = this.resetText(i);
      text.setScale(0.3);
      this.tweens.add({ targets: text, scale: 1, duration: 260, ease: 'Back.Out' });
    }

    animateNote(i) {
      const notes = this.noteTexts[i];
      this.tweens.killTweensOf(notes);
      notes.setScale(0.85);
      this.tweens.add({ targets: notes, scale: 1, duration: 140, ease: 'Quad.Out' });
    }

    animateMistake(i) {
      const text = this.resetText(i);
      const x = text.x;
      text.setScale(1.25);
      this.tweens.add({ targets: text, scale: 1, duration: 200, ease: 'Quad.Out' });
      this.tweens.add({
        targets: text,
        x: x + 6 * U,
        duration: 45,
        yoyo: true,
        repeat: 3,
        ease: 'Sine.InOut',
        onComplete: () => text.setX(x)
      });
      this.cameras.main.shake(140, 0.004);
    }

    animateBlocked(i) {
      const text = this.resetText(i);
      this.tweens.add({ targets: text, scale: 0.85, duration: 70, yoyo: true, ease: 'Quad.Out' });
    }

    animateUnits(units, origin) {
      const seen = new Set();
      for (const unit of units) {
        for (const c of unit.cells) {
          if (seen.has(c)) continue;
          seen.add(c);
          const dist = Math.abs(S.ROW_OF[c] - S.ROW_OF[origin]) + Math.abs(S.COL_OF[c] - S.COL_OF[origin]);
          this.flash(c, { delay: dist * 45 });
          const text = this.resetText(c);
          this.tweens.add({ targets: text, scale: 1.25, duration: 150, delay: dist * 45, yoyo: true, ease: 'Sine.Out' });
        }
      }
    }

    animateDigitDone(digit) {
      const game = this.app.game;
      for (let i = 0; i < 81; i++) {
        if (game.board[i] !== digit) continue;
        const text = this.resetText(i);
        this.tweens.add({ targets: text, angle: 360, duration: 500, delay: 120, ease: 'Cubic.InOut' });
      }
    }

    animateHint(i) {
      this.flash(i, { color: this.theme.hint, peak: 0.8, duration: 300 });
      const text = this.resetText(i);
      text.setScale(0).setAngle(-90);
      this.tweens.add({ targets: text, scale: 1, angle: 0, duration: 450, ease: 'Back.Out' });
    }

    animateWin() {
      for (let i = 0; i < 81; i++) {
        const delay = (S.ROW_OF[i] + S.COL_OF[i]) * 40;
        this.flash(i, { delay, peak: 0.45, duration: 260 });
        const text = this.resetText(i);
        this.tweens.add({ targets: text, scale: 1.35, duration: 180, delay, yoyo: true, ease: 'Sine.Out' });
      }
      this.time.delayedCall(450, () => this.confetti());
    }

    confetti() {
      for (let k = 0; k < 140; k++) {
        const x = Phaser.Math.Between(0, CANVAS);
        const piece = this.add.rectangle(x, -20 * U, Phaser.Math.Between(6, 10) * U, Phaser.Math.Between(10, 16) * U,
          Phaser.Utils.Array.GetRandom(CONFETTI)).setAngle(Phaser.Math.Between(0, 360));
        this.tweens.add({
          targets: piece,
          y: CANVAS + 30 * U,
          x: x + Phaser.Math.Between(-120, 120) * U,
          angle: piece.angle + Phaser.Math.Between(-540, 540),
          duration: Phaser.Math.Between(1500, 2800),
          delay: Phaser.Math.Between(0, 600),
          ease: 'Quad.In',
          onComplete: () => piece.destroy()
        });
      }
    }

    animateLose() {
      this.cameras.main.shake(350, 0.012);
      const game = this.app.game;
      for (let i = 0; i < 81; i++) {
        if (game.isCorrect(i)) continue;
        const text = this.resetText(i);
        text.setAlpha(0);
        this.tweens.add({ targets: text, alpha: 1, duration: 400, delay: 500 + i * 12 });
      }
    }
  }

  root.SudokuScene = { BoardScene, CANVAS };
})(typeof window !== 'undefined' ? window : globalThis);
