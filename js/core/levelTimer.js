(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Manages the per-level countdown challenge after memory preview + 3-2-1 countdown.
   * Supports untimed levels (durationSec == null) and clean cancellation.
   */
  class LevelTimer {
    /**
     * @param {{
     *   onTick?: (snapshot: {
     *     isTimed: boolean,
     *     remainingMs: number,
     *     remainingSec: number|null,
     *     totalMs: number,
     *     ratio: number
     *   }) => void,
     *   onExpire?: () => void
     * }} [options]
     */
    constructor(options = {}) {
      this.onTick = typeof options.onTick === "function" ? options.onTick : null;
      this.onExpire = typeof options.onExpire === "function" ? options.onExpire : null;

      this.isTimed = false;
      this.isRunning = false;
      this.isPaused = false;
      this.totalMs = 0;
      this.remainingMs = 0;
      this._endTimeMs = 0;
      this._intervalId = null;
      this._lastDisplayedSec = null;
    }

    /**
     * Configures the timer display for a level without starting the countdown yet.
     * @param {number|null|undefined} durationSec
     */
    reset(durationSec) {
      this.stop();
      if (typeof durationSec === "number" && durationSec > 0) {
        this.isTimed = true;
        this.totalMs = Math.round(durationSec * 1000);
        this.remainingMs = this.totalMs;
        this._lastDisplayedSec = Math.ceil(this.remainingMs / 1000);
      } else {
        this.isTimed = false;
        this.totalMs = 0;
        this.remainingMs = 0;
        this._lastDisplayedSec = null;
      }
      this._emitTick();
    }

    /**
     * Starts counting down from durationSec using wall-clock performance.now().
     * @param {number|null|undefined} durationSec
     */
    start(durationSec) {
      this.reset(durationSec);
      if (!this.isTimed) {
        return;
      }

      this.isRunning = true;
      this._endTimeMs = performance.now() + this.totalMs;
      this._intervalId = global.setInterval(() => {
        this._update();
      }, 100);
    }

    /**
     * Stops the active countdown without altering remainingMs.
     */
    stop() {
      if (this._intervalId !== null) {
        global.clearInterval(this._intervalId);
        this._intervalId = null;
      }
      this.isRunning = false;
      this.isPaused = false;
    }

    /**
     * Freezes the countdown while preserving its exact remaining time.
     * @returns {boolean}
     */
    pause() {
      if (!this.isRunning || !this.isTimed) {
        return false;
      }

      this.remainingMs = Math.max(0, this._endTimeMs - performance.now());
      if (this.remainingMs <= 0) {
        this._update();
        return false;
      }

      if (this._intervalId !== null) {
        global.clearInterval(this._intervalId);
        this._intervalId = null;
      }
      this.isRunning = false;
      this.isPaused = true;
      this._lastDisplayedSec = Math.ceil(this.remainingMs / 1000);
      this._emitTick();
      return true;
    }

    /**
     * Resumes a paused countdown without resetting its remaining time.
     * @returns {boolean}
     */
    resume() {
      if (!this.isPaused || !this.isTimed || this.remainingMs <= 0) {
        return false;
      }

      this.isPaused = false;
      this.isRunning = true;
      this._endTimeMs = performance.now() + this.remainingMs;
      this._intervalId = global.setInterval(() => {
        this._update();
      }, 100);
      return true;
    }

    /**
     * Returns remaining whole seconds (ceil) or null when untimed.
     * @returns {number|null}
     */
    getRemainingSeconds() {
      if (!this.isTimed) return null;
      return Math.max(0, Math.ceil(this.remainingMs / 1000));
    }

    /**
     * Internal tick update checking remaining wall-clock time and expiry.
     */
    _update() {
      if (!this.isRunning || !this.isTimed) {
        return;
      }

      const now = performance.now();
      this.remainingMs = Math.max(0, this._endTimeMs - now);
      const nextSec = Math.ceil(this.remainingMs / 1000);

      if (nextSec !== this._lastDisplayedSec || this.remainingMs === 0) {
        this._lastDisplayedSec = nextSec;
        this._emitTick();
      }

      if (this.remainingMs <= 0) {
        this.stop();
        if (this.onExpire) {
          this.onExpire();
        }
      }
    }

    /**
     * Emits current timer state snapshot to listener.
     */
    _emitTick() {
      if (!this.onTick) return;
      this.onTick({
        isTimed: this.isTimed,
        remainingMs: this.remainingMs,
        remainingSec: this.getRemainingSeconds(),
        totalMs: this.totalMs,
        ratio: this.totalMs > 0 ? Math.max(0, Math.min(1, this.remainingMs / this.totalMs)) : 1,
      });
    }
  }

  TileMemory.LevelTimer = LevelTimer;
})(window);
