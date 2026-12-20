(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Represents and renders the player character on the Tile Memory board.
   * Maintains a consistent proportional vector design across all 5 levels,
   * smooth position transitions between safe tiles, and a gentle idle animation.
   */
  class PlayerCharacter {
    constructor() {
      this.row = 0;
      this.col = 0;
      this.visualRow = 0;
      this.visualCol = 0;

      this._fromRow = 0;
      this._fromCol = 0;
      this._moveStartTime = 0;
      this._moveDurationMs = 240;
      this._isMoving = false;
      this._landedAtMs = -Infinity;
      this.animationsEnabled = true;
    }

    setAnimationsEnabled(enabled) {
      this.animationsEnabled = Boolean(enabled);
      if (!this.animationsEnabled) {
        this.visualRow = this.row;
        this.visualCol = this.col;
        this._fromRow = this.row;
        this._fromCol = this.col;
        this._isMoving = false;
        this._landedAtMs = -Infinity;
      }
    }

    /**
     * Places the character immediately at the given grid tile with no transition.
     * @param {number} row
     * @param {number} col
     */
    placeAt(row, col) {
      this.row = row;
      this.col = col;
      this.visualRow = row;
      this.visualCol = col;
      this._fromRow = row;
      this._fromCol = col;
      this._isMoving = false;
      this._landedAtMs = -Infinity;
    }

    /**
     * Returns true while a tile-to-tile movement animation is currently running.
     * @returns {boolean}
     */
    isMoving() {
      return this._isMoving;
    }

    /**
     * Returns the tiles occupied by the character during a move.
     * @returns {Array<{ row: number, col: number }>}
     */
    getOccupiedTiles() {
      if (!this._isMoving) {
        return [{ row: this.row, col: this.col }];
      }
      return [
        { row: this._fromRow, col: this._fromCol },
        { row: this.row, col: this.col },
      ];
    }

    /**
     * Smoothly moves the character to a new safe tile coordinate.
     * Ignores requests while an animation is already running.
     * @param {number} row
     * @param {number} col
     * @param {number} [nowMs]
     * @returns {boolean}
     */
    moveTo(row, col, nowMs = performance.now()) {
      if (this._isMoving || (this.row === row && this.col === col)) {
        return false;
      }
      if (!this.animationsEnabled) {
        this.placeAt(row, col);
        return true;
      }
      this._fromRow = this.visualRow;
      this._fromCol = this.visualCol;
      this.row = row;
      this.col = col;
      this._moveStartTime = nowMs;
      this._isMoving = true;
      this._landedAtMs = -Infinity;
      return true;
    }

    /**
     * Advances smooth movement interpolation toward the target tile.
     * @param {number} [nowMs]
     */
    update(nowMs = performance.now()) {
      if (!this.animationsEnabled) {
        this.visualRow = this.row;
        this.visualCol = this.col;
        this._isMoving = false;
        return;
      }
      if (!this._isMoving) {
        this.visualRow = this.row;
        this.visualCol = this.col;
        return;
      }

      const elapsed = nowMs - this._moveStartTime;
      const t = Math.max(0, Math.min(1, elapsed / this._moveDurationMs));
      const eased =
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.visualRow = this._fromRow + (this.row - this._fromRow) * eased;
      this.visualCol = this._fromCol + (this.col - this._fromCol) * eased;

      if (t >= 1) {
        this.visualRow = this.row;
        this.visualCol = this.col;
        this._isMoving = false;
        this._landedAtMs = nowMs;
      }
    }

    /**
     * Draws the character centered at its current tile using proportions derived
     * strictly from tileSize so appearance stays consistent across all 5 levels.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} layout
     * @param {number} [timeMs]
     */
    draw(ctx, layout, timeMs = performance.now()) {
      if (!ctx || !layout) return;

      const { gridX, gridY, tileSize, gap } = layout;
      const stride = tileSize + gap;
      const cx = gridX + this.visualCol * stride + tileSize / 2;
      const cy = gridY + this.visualRow * stride + tileSize / 2;

      // Gentle idle bobbing & subtle hop arc during movement
      const timeSec = timeMs / 1000;
      const bobOffset = this.animationsEnabled
        ? Math.sin(timeSec * 2.8) * (tileSize * 0.035)
        : 0;
      let hopArc = 0;
      if (this.animationsEnabled && this._isMoving) {
        const t = Math.max(0, Math.min(1, (timeMs - this._moveStartTime) / this._moveDurationMs));
        hopArc = Math.sin(t * Math.PI) * (tileSize * 0.14);
      }

      const bodyR = Math.max(8, tileSize * 0.25);
      const drawY = cy + bobOffset - hopArc;
      const landingElapsedMs = timeMs - this._landedAtMs;
      const landingProgress = Math.max(0, Math.min(1, landingElapsedMs / 300));
      const idlePulse = this.animationsEnabled
        ? 0.5 + 0.5 * Math.sin(timeSec * 2.4)
        : 0.5;

      ctx.save();

      // 1. Soft ground shadow centered on tile
      const shadowScale = 1 - (hopArc / (tileSize * 0.35)) - (bobOffset / (tileSize * 0.4));
      ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + bodyR * 0.92,
        bodyR * 0.82 * shadowScale,
        bodyR * 0.3 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      if (
        this.animationsEnabled &&
        landingElapsedMs >= 0 &&
        landingElapsedMs < 300
      ) {
        ctx.save();
        ctx.globalAlpha = 1 - landingProgress;
        ctx.strokeStyle = "#6ee7b7";
        ctx.lineWidth = Math.max(1.5, tileSize * 0.035);
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy + bodyR * 0.9,
          bodyR * (0.85 + landingProgress * 0.85),
          bodyR * (0.24 + landingProgress * 0.08),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.restore();
      }

      // 2. Subtle outer aura for high visibility over both slate and green tiles
      const auraRadius = bodyR * (1.42 + idlePulse * 0.08);
      const aura = ctx.createRadialGradient(cx, drawY, bodyR * 0.2, cx, drawY, auraRadius);
      aura.addColorStop(0, `rgba(56, 189, 248, ${(0.26 + idlePulse * 0.08).toFixed(3)})`);
      aura.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, drawY, auraRadius, 0, Math.PI * 2);
      ctx.fill();

      if (this._isMoving) {
        const lean =
          (this.col - this._fromCol) * 0.08 + (this.row - this._fromRow) * 0.035;
        ctx.translate(cx, drawY);
        ctx.rotate(lean);
        ctx.translate(-cx, -drawY);
      }

      // 3. Antenna crest & glowing amber-gold gem
      const antennaTopY = drawY - bodyR * 1.24;
      ctx.strokeStyle = "#bae6fd";
      ctx.lineWidth = Math.max(1.4, bodyR * 0.12);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx, drawY - bodyR * 0.82);
      ctx.lineTo(cx, antennaTopY);
      ctx.stroke();

      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(cx, antennaTopY, Math.max(2.2, bodyR * 0.19), 0, Math.PI * 2);
      ctx.fill();

      // 4. Main rounded character body (luminous cool-white & sky gradient)
      const bodyGrad = ctx.createLinearGradient(cx - bodyR, drawY - bodyR, cx + bodyR, drawY + bodyR);
      bodyGrad.addColorStop(0, "#ffffff");
      bodyGrad.addColorStop(0.55, "#e0f2fe");
      bodyGrad.addColorStop(1, "#7dd3fc");

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(cx, drawY, bodyR, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = Math.max(1.4, bodyR * 0.11);
      ctx.strokeStyle = "#0284c7";
      ctx.stroke();

      // 5. Dark sleek visor band
      const visorW = bodyR * 1.32;
      const visorH = bodyR * 0.64;
      const visorX = cx - visorW / 2;
      const visorY = drawY - visorH * 0.52;
      const visorR = visorH * 0.45;

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(visorX + visorR, visorY);
      ctx.lineTo(visorX + visorW - visorR, visorY);
      ctx.quadraticCurveTo(visorX + visorW, visorY, visorX + visorW, visorY + visorR);
      ctx.lineTo(visorX + visorW, visorY + visorH - visorR);
      ctx.quadraticCurveTo(
        visorX + visorW,
        visorY + visorH,
        visorX + visorW - visorR,
        visorY + visorH
      );
      ctx.lineTo(visorX + visorR, visorY + visorH);
      ctx.quadraticCurveTo(visorX, visorY + visorH, visorX, visorY + visorH - visorR);
      ctx.lineTo(visorX, visorY + visorR);
      ctx.quadraticCurveTo(visorX, visorY, visorX + visorR, visorY);
      ctx.closePath();
      ctx.fill();

      // 6. Expressive glowing eyes with occasional blink
      const blinkCycle = timeSec % 4.2;
      const isBlinking = blinkCycle > 4.02;
      const eyeOffsetX = visorW * 0.23;
      const eyeY = visorY + visorH * 0.52;
      const eyeR = Math.max(1.6, bodyR * 0.16);

      ctx.fillStyle = "#38bdf8";
      if (isBlinking) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(1.3, bodyR * 0.1);
        ctx.beginPath();
        ctx.moveTo(cx - eyeOffsetX - eyeR, eyeY);
        ctx.lineTo(cx - eyeOffsetX + eyeR, eyeY);
        ctx.moveTo(cx + eyeOffsetX - eyeR, eyeY);
        ctx.lineTo(cx + eyeOffsetX + eyeR, eyeY);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx - eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.arc(cx + eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  TileMemory.PlayerCharacter = PlayerCharacter;
})(window);
