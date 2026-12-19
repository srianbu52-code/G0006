(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const GAME_PHASES = Object.freeze({
    IDLE: "idle",
    PREVIEW: "preview",
    COUNTDOWN: "countdown",
    ACTIVE: "active",
  });

  const DEFAULT_COUNTDOWN_STEPS = Object.freeze([3, 2, 1]);
  const DEFAULT_COUNTDOWN_STEP_MS = 850;

  /**
   * Coordinates the pre-gameplay sequence for each level:
   * 1) PREVIEW: highlights the complete safe path for level.previewMs.
   * 2) COUNTDOWN: hides all indicators and counts down 3, 2, 1.
   * 3) ACTIVE: gameplay-ready state with the hidden path preserved unchanged.
   */
  class PreviewController {
    /**
     * @param {{
     *   onStateChange?: (snapshot: object) => void,
     *   countdownSteps?: readonly number[],
     *   countdownStepMs?: number
     * }} [options]
     */
    constructor(options = {}) {
      this.onStateChange =
        typeof options.onStateChange === "function" ? options.onStateChange : null;
      this.countdownSteps = options.countdownSteps || DEFAULT_COUNTDOWN_STEPS;
      this.countdownStepMs =
        typeof options.countdownStepMs === "number"
          ? options.countdownStepMs
          : DEFAULT_COUNTDOWN_STEP_MS;

      this.phase = GAME_PHASES.IDLE;
      this.boardGrid = null;
      this.countdownValue = null;
      this.previewRemainingMs = 0;
      this.previewTotalMs = 0;

      this._timeoutIds = new Set();
      this._rafId = null;
      this._previewEndTime = 0;
      this._countdownEndTime = 0;
      this._countdownStepIndex = 0;
      this._pausedRemainingMs = 0;
      this._isPaused = false;
    }

    /**
     * Starts the preview -> countdown -> active flow for the given populated BoardGrid.
     * Never mutates the underlying tile types or safe path.
     * @param {object} boardGrid
     */
    start(boardGrid) {
      this.stop();
      if (!boardGrid) return;

      this.boardGrid = boardGrid;
      this._isPaused = false;
      this.previewTotalMs = Math.max(200, boardGrid.level.previewMs || 2000);
      this.previewRemainingMs = this.previewTotalMs;
      this.countdownValue = null;
      this.phase = GAME_PHASES.PREVIEW;

      this._revealSafePathOnly(boardGrid);
      this._emitState();

      this._previewEndTime = performance.now() + this.previewTotalMs;
      this._tickPreviewProgress();

      this._schedulePreviewEnd(this.previewTotalMs);
    }

    /**
     * Pauses the preview or countdown phase without losing its remaining time.
     * @param {number} [nowMs]
     * @returns {boolean}
     */
    pause(nowMs = performance.now()) {
      if (
        this._isPaused ||
        (this.phase !== GAME_PHASES.PREVIEW && this.phase !== GAME_PHASES.COUNTDOWN)
      ) {
        return false;
      }

      this._isPaused = true;
      this._pausedRemainingMs =
        this.phase === GAME_PHASES.PREVIEW
          ? Math.max(0, this._previewEndTime - nowMs)
          : Math.max(0, this._countdownEndTime - nowMs);
      this._clearScheduledTimeouts();
      this._cancelPreviewProgress();
      if (this.phase === GAME_PHASES.PREVIEW) {
        this.previewRemainingMs = this._pausedRemainingMs;
        this._emitState();
      }
      return true;
    }

    /**
     * Resumes a paused preview or countdown at its exact remaining time.
     * @param {number} [nowMs]
     * @returns {boolean}
     */
    resume(nowMs = performance.now()) {
      if (!this._isPaused) {
        return false;
      }

      this._isPaused = false;
      if (this.phase === GAME_PHASES.PREVIEW) {
        this._previewEndTime = nowMs + this._pausedRemainingMs;
        this._tickPreviewProgress();
        this._schedulePreviewEnd(this._pausedRemainingMs);
      } else if (this.phase === GAME_PHASES.COUNTDOWN) {
        this._scheduleCountdownAdvance(this._pausedRemainingMs, nowMs);
      }
      this._pausedRemainingMs = 0;
      return true;
    }

    /**
     * Cancels all pending preview/countdown timers and resets controller to IDLE.
     */
    stop() {
      this._timeoutIds.forEach((id) => global.clearTimeout(id));
      this._timeoutIds.clear();
      this._cancelPreviewProgress();

      if (this.boardGrid) {
        this._hideAllPathIndicators(this.boardGrid);
      }

      this.phase = GAME_PHASES.IDLE;
      this.countdownValue = null;
      this.previewRemainingMs = 0;
      this._countdownEndTime = 0;
      this._countdownStepIndex = 0;
      this._pausedRemainingMs = 0;
      this._isPaused = false;
      this._emitState();
    }

    _clearScheduledTimeouts() {
      this._timeoutIds.forEach((id) => global.clearTimeout(id));
      this._timeoutIds.clear();
    }

    _schedulePreviewEnd(delayMs) {
      const endPreviewId = global.setTimeout(() => {
        this._timeoutIds.delete(endPreviewId);
        if (this._isPaused || this.phase !== GAME_PHASES.PREVIEW) {
          return;
        }
        this._cancelPreviewProgress();
        this._hideAllPathIndicators(this.boardGrid);
        this._startCountdown(0);
      }, delayMs);
      this._timeoutIds.add(endPreviewId);
    }

    _scheduleCountdownAdvance(delayMs, nowMs = performance.now()) {
      this._countdownEndTime = nowMs + delayMs;
      const nextId = global.setTimeout(() => {
        this._timeoutIds.delete(nextId);
        if (this._isPaused || this.phase !== GAME_PHASES.COUNTDOWN) {
          return;
        }
        this._startCountdown(this._countdownStepIndex + 1);
      }, delayMs);
      this._timeoutIds.add(nextId);
    }

    /**
     * Highlights only the tiles along the guaranteed safe path for memorization.
     * @param {object} boardGrid
     */
    _revealSafePathOnly(boardGrid) {
      const { TILE_STATES } = TileMemory;
      boardGrid.forEachTile((tile) => {
        tile.state = TILE_STATES.DEFAULT;
      });

      const safePath = boardGrid.getSafePath();
      for (const step of safePath) {
        const tile = boardGrid.getTile(step.row, step.col);
        if (tile) {
          tile.state = TILE_STATES.REVEALED;
        }
      }
    }

    /**
     * Hides all visual safe-path indicators while preserving internal tile types.
     * @param {object} boardGrid
     */
    _hideAllPathIndicators(boardGrid) {
      const { TILE_STATES } = TileMemory;
      boardGrid.forEachTile((tile) => {
        tile.state = TILE_STATES.DEFAULT;
      });
    }

    /**
     * Runs the 3, 2, 1 countdown step-by-step before entering ACTIVE phase.
     * @param {number} stepIndex
     */
    _startCountdown(stepIndex) {
      if (stepIndex >= this.countdownSteps.length) {
        this.phase = GAME_PHASES.ACTIVE;
        this.countdownValue = null;
        this.previewRemainingMs = 0;
        this._countdownEndTime = 0;
        this._emitState();
        return;
      }

      this.phase = GAME_PHASES.COUNTDOWN;
      this._countdownStepIndex = stepIndex;
      this.countdownValue = this.countdownSteps[stepIndex];
      this.previewRemainingMs = 0;
      this._emitState();

      this._scheduleCountdownAdvance(this.countdownStepMs);
    }

    /**
     * Emits smooth preview remaining-time updates via animation frames.
     */
    _tickPreviewProgress() {
      if (this._isPaused || this.phase !== GAME_PHASES.PREVIEW) {
        return;
      }

      const now = performance.now();
      this.previewRemainingMs = Math.max(0, this._previewEndTime - now);
      this._emitState();

      if (this.previewRemainingMs > 0) {
        this._rafId = global.requestAnimationFrame(() => {
          this._rafId = null;
          this._tickPreviewProgress();
        });
      }
    }

    /**
     * Stops any active animation-frame loop for preview progress.
     */
    _cancelPreviewProgress() {
      if (this._rafId !== null) {
        global.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    /**
     * Notifies listeners of the current phase snapshot.
     */
    _emitState() {
      if (!this.onStateChange) return;
      this.onStateChange({
        phase: this.phase,
        countdownValue: this.countdownValue,
        previewRemainingMs: this.previewRemainingMs,
        previewTotalMs: this.previewTotalMs,
        boardGrid: this.boardGrid,
      });
    }
  }

  TileMemory.GAME_PHASES = GAME_PHASES;
  TileMemory.PreviewController = PreviewController;
})(window);
