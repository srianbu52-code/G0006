(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const ATTEMPT_STATUS = Object.freeze({
    IDLE: "idle",
    PLAYING: "playing",
    TRAPPED: "trapped",
    COMPLETED: "completed",
  });

  const CLICK_DEBOUNCE_MS = 90;

  /**
   * Manages tile-click validation, accidental multi-click prevention,
   * safe/trap reveal transitions, and move/score tracking during an attempt.
   */
  class TileInteraction {
    constructor() {
      this.status = ATTEMPT_STATUS.IDLE;
      this.moves = 0;
      this.score = 0;
      this.currentPos = null;
      this.visitedSafeIds = new Set();
      this._lastClickAt = -Infinity;
    }

    /**
     * Resets interaction state when entering or restarting a level.
     */
    reset() {
      this.status = ATTEMPT_STATUS.IDLE;
      this.moves = 0;
      this.score = 0;
      this.currentPos = null;
      this.visitedSafeIds.clear();
      this._lastClickAt = -Infinity;
    }

    /**
     * Activates player tile selection once preview and countdown complete,
     * anchoring the player character on the starting tile.
     * @param {object} [boardGrid]
     */
    beginAttempt(boardGrid) {
      const { TILE_STATES } = TileMemory;
      this.moves = 0;
      this.score = 0;
      this.currentPos = null;
      this.visitedSafeIds.clear();
      this._lastClickAt = -Infinity;
      this.status = ATTEMPT_STATUS.PLAYING;

      if (boardGrid) {
        const startTile = boardGrid.getTile(boardGrid.start.row, boardGrid.start.col);
        if (startTile) {
          startTile.state = TILE_STATES.VISITED;
          this.visitedSafeIds.add(startTile.id);
          this.currentPos = { row: startTile.row, col: startTile.col };
        }
      }
    }

    /**
     * Returns the set of tile IDs currently eligible as valid next moves.
     * - First move: only the tile adjacent to START.
     * - Subsequent moves: any unrevealed tile orthogonally adjacent to a visited safe tile.
     * @param {object} boardGrid
     * @returns {Set<string>}
     */
    getValidNextTileIds(boardGrid) {
      const validIds = new Set();
      if (!boardGrid || this.status !== ATTEMPT_STATUS.PLAYING) {
        return validIds;
      }

      const { TILE_STATES } = TileMemory;

      if (this.visitedSafeIds.size === 0) {
        const startTile = boardGrid.getTile(boardGrid.start.row, boardGrid.start.col);
        if (startTile && startTile.state === TILE_STATES.DEFAULT) {
          validIds.add(startTile.id);
        }
        return validIds;
      }

      for (const visitedId of this.visitedSafeIds) {
        const [rStr, cStr] = visitedId.split("-");
        const r = Number(rStr);
        const c = Number(cStr);
        for (const neighbor of boardGrid.getNeighbors(r, c)) {
          if (neighbor.state === TILE_STATES.DEFAULT) {
            validIds.add(neighbor.id);
          }
        }
      }

      return validIds;
    }

    /**
     * Validates and processes a player click on a candidate tile.
     * Keeps previously revealed safe tiles visible and blocks invalid/duplicate clicks.
     * @param {object|null} tile
     * @param {object} boardGrid
     * @param {string} currentPhase
     * @param {number} [nowMs]
     * @returns {{ accepted: boolean, reason?: string, outcome?: string, tile?: object }}
     */
    selectTile(tile, boardGrid, currentPhase, nowMs = performance.now()) {
      const { GAME_PHASES, TILE_STATES } = TileMemory;

      if (currentPhase !== GAME_PHASES.ACTIVE || this.status !== ATTEMPT_STATUS.PLAYING) {
        return { accepted: false, reason: "inactive" };
      }

      if (!tile || !boardGrid) {
        return { accepted: false, reason: "no-tile" };
      }

      // Guard against accidental rapid multi-clicks / double-taps.
      if (nowMs - this._lastClickAt < CLICK_DEBOUNCE_MS) {
        return { accepted: false, reason: "debounced" };
      }

      // Reject clicks on already-revealed safe or triggered trap tiles.
      if (tile.state !== TILE_STATES.DEFAULT) {
        return { accepted: false, reason: "already-revealed", tile };
      }

      const validIds = this.getValidNextTileIds(boardGrid);
      if (!validIds.has(tile.id)) {
        return { accepted: false, reason: "not-adjacent", tile };
      }

      this._lastClickAt = nowMs;
      this.moves += 1;

      if (boardGrid.isSafeTile(tile.row, tile.col)) {
        tile.state = TILE_STATES.VISITED;
        this.visitedSafeIds.add(tile.id);
        this.currentPos = { row: tile.row, col: tile.col };
        this.score += 100;

        const reachedGoal =
          tile.row === boardGrid.destination.row &&
          tile.col === boardGrid.destination.col;

        if (reachedGoal) {
          this.status = ATTEMPT_STATUS.COMPLETED;
          this.score += 250;
          return { accepted: true, outcome: "goal", tile };
        }

        return { accepted: true, outcome: "safe", tile };
      }

      // Trap tile triggered: mark warning state and stop further moves for this attempt.
      tile.state = TILE_STATES.TRIGGERED;
      this.status = ATTEMPT_STATUS.TRAPPED;
      return { accepted: true, outcome: "trap", tile };
    }
  }

  TileMemory.ATTEMPT_STATUS = ATTEMPT_STATUS;
  TileMemory.TileInteraction = TileInteraction;
})(window);
