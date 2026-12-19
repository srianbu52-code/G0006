(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const ATTEMPT_STATUS = Object.freeze({
    IDLE: "idle",
    PLAYING: "playing",
    TRAPPED: "trapped",
    TIMED_OUT: "timed_out",
    COMPLETED: "completed",
  });

  const CLICK_DEBOUNCE_MS = 90;
  const SCORE_RULES = Object.freeze({
    SAFE_TILE: 100,
    DESTINATION: 250,
    INCORRECT_SELECTION_PENALTY: 100,
    CLEAN_RUN_BONUS: 200,
    EFFICIENCY_BONUS: 300,
    EXTRA_MOVE_PENALTY: 50,
    TIME_BONUS_PER_SECOND: 10,
    FINAL_LEVEL_BONUS: 500,
  });

  /**
   * Manages grid-constrained player movement (mouse clicks and keyboard arrows),
   * preventing diagonal movement, tile skipping, and overlapping animations.
   */
  class TileInteraction {
    constructor() {
      this.status = ATTEMPT_STATUS.IDLE;
      this.moves = 0;
      this.score = 0;
      this.mistakes = 0;
      this.currentPos = null;
      this.visitedSafeIds = new Set();
      this._lastMoveAt = -Infinity;
    }

    /**
     * Resets interaction state when entering or restarting a level.
     */
    reset() {
      this.status = ATTEMPT_STATUS.IDLE;
      this.moves = 0;
      this.score = 0;
      this.mistakes = 0;
      this.currentPos = null;
      this.visitedSafeIds.clear();
      this._lastMoveAt = -Infinity;
    }

    /**
     * Marks the active attempt as timed out so no further moves are accepted.
     * @returns {boolean}
     */
    expireTime() {
      if (this.status !== ATTEMPT_STATUS.PLAYING) {
        return false;
      }
      this.status = ATTEMPT_STATUS.TIMED_OUT;
      return true;
    }

    /**
     * Activates player movement once preview and countdown complete,
     * anchoring the player character on the starting tile.
     * @param {object} [boardGrid]
     */
    beginAttempt(boardGrid) {
      const { TILE_STATES } = TileMemory;
      this.moves = 0;
      this.score = 0;
      this.mistakes = 0;
      this.currentPos = null;
      this.visitedSafeIds.clear();
      this._lastMoveAt = -Infinity;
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
     * Returns true if targetTile is an immediate 4-directional orthogonal neighbor
     * of the player's current grid position (no diagonals, no tile skipping).
     * @param {object|null} targetTile
     * @returns {boolean}
     */
    isOrthogonalNeighbor(targetTile) {
      if (!targetTile || !this.currentPos) {
        return false;
      }
      const dr = Math.abs(targetTile.row - this.currentPos.row);
      const dc = Math.abs(targetTile.col - this.currentPos.col);
      return dr + dc === 1;
    }

    /**
     * Returns unvisited orthogonal neighbor tile IDs from currentPos for visual hints.
     * Excludes tiles currently occupied by moving blockers when blockerSystem is provided.
     * @param {object} boardGrid
     * @param {object|null} [blockerSystem]
     * @returns {Set<string>}
     */
    getValidNextTileIds(boardGrid, blockerSystem = null) {
      const validIds = new Set();
      if (!boardGrid || this.status !== ATTEMPT_STATUS.PLAYING || !this.currentPos) {
        return validIds;
      }

      const { TILE_STATES } = TileMemory;
      for (const neighbor of boardGrid.getNeighbors(this.currentPos.row, this.currentPos.col)) {
        if (
          neighbor.state === TILE_STATES.DEFAULT &&
          (!blockerSystem || !blockerSystem.isTileBlocked(neighbor.row, neighbor.col))
        ) {
          validIds.add(neighbor.id);
        }
      }

      return validIds;
    }

    /**
     * Returns all orthogonal neighbor tile IDs where movement is currently possible
     * (unblocked by moving blockers and not already triggered as a trap).
     * @param {object} boardGrid
     * @param {object|null} [blockerSystem]
     * @returns {Set<string>}
     */
    getMovableTileIds(boardGrid, blockerSystem = null) {
      const movableIds = new Set();
      if (!boardGrid || this.status !== ATTEMPT_STATUS.PLAYING || !this.currentPos) {
        return movableIds;
      }

      const { TILE_STATES } = TileMemory;
      for (const neighbor of boardGrid.getNeighbors(this.currentPos.row, this.currentPos.col)) {
        const isBlocked = Boolean(
          blockerSystem && blockerSystem.isTileBlocked(neighbor.row, neighbor.col)
        );
        if (!isBlocked && neighbor.state !== TILE_STATES.TRIGGERED) {
          movableIds.add(neighbor.id);
        }
      }

      return movableIds;
    }

    /**
     * Validates and processes a movement attempt toward targetTile.
     * Enforces:
     * - Active gameplay phase & playing status
     * - No movement while a tile animation is running
     * - Strict orthogonal adjacency (prevents diagonal or skipped-tile moves)
     * - Smooth movement only onto valid safe tiles
     * @param {object|null} tile
     * @param {object} boardGrid
     * @param {string} currentPhase
     * @param {number} [nowMs]
     * @param {boolean} [isAnimating]
     * @param {boolean} [isTileBlocked]
     * @returns {{ accepted: boolean, reason?: string, outcome?: string, tile?: object }}
     */
    selectTile(
      tile,
      boardGrid,
      currentPhase,
      nowMs = performance.now(),
      isAnimating = false,
      isTileBlocked = false
    ) {
      const { GAME_PHASES, TILE_STATES } = TileMemory;

      if (currentPhase !== GAME_PHASES.ACTIVE || this.status !== ATTEMPT_STATUS.PLAYING) {
        return { accepted: false, reason: "inactive" };
      }

      if (isAnimating) {
        return { accepted: false, reason: "animating" };
      }

      if (!tile || !boardGrid) {
        return { accepted: false, reason: "out-of-bounds" };
      }

      // Guard against accidental rapid multi-clicks / key bursts.
      if (nowMs - this._lastMoveAt < CLICK_DEBOUNCE_MS) {
        return { accepted: false, reason: "debounced" };
      }

      if (
        this.currentPos &&
        tile.row === this.currentPos.row &&
        tile.col === this.currentPos.col
      ) {
        return { accepted: false, reason: "same-tile", tile };
      }

      // Enforce strict grid movement: only 1-step orthogonal neighbor from currentPos.
      if (!this.isOrthogonalNeighbor(tile)) {
        return { accepted: false, reason: "not-adjacent", tile };
      }

      // Prevent stepping onto a tile currently occupied by a moving blocker.
      if (isTileBlocked) {
        return { accepted: false, reason: "blocked", tile };
      }

      // Prevent stepping onto an already-triggered trap.
      if (tile.state === TILE_STATES.TRIGGERED) {
        return { accepted: false, reason: "already-triggered", tile };
      }

      this._lastMoveAt = nowMs;
      this.moves += 1;

      if (boardGrid.isSafeTile(tile.row, tile.col)) {
        const isFirstVisit = !this.visitedSafeIds.has(tile.id);
        tile.state = TILE_STATES.VISITED;
        this.visitedSafeIds.add(tile.id);
        this.currentPos = { row: tile.row, col: tile.col };

        if (isFirstVisit) {
          this.score += SCORE_RULES.SAFE_TILE;
        }

        const reachedGoal =
          tile.row === boardGrid.destination.row &&
          tile.col === boardGrid.destination.col;

        if (reachedGoal) {
          this.status = ATTEMPT_STATUS.COMPLETED;
          this.score += SCORE_RULES.DESTINATION;
          return { accepted: true, outcome: "goal", tile };
        }

        return { accepted: true, outcome: "safe", tile };
      }

      // Trap tile: reveal warning state and stop movement (character does not move onto traps).
      tile.state = TILE_STATES.TRIGGERED;
      this.status = ATTEMPT_STATUS.TRAPPED;
      this.mistakes += 1;
      this.score = Math.max(
        0,
        this.score - SCORE_RULES.INCORRECT_SELECTION_PENALTY
      );
      return { accepted: true, outcome: "trap", tile };
    }
  }

  TileMemory.ATTEMPT_STATUS = ATTEMPT_STATUS;
  TileMemory.SCORE_RULES = SCORE_RULES;
  TileMemory.TileInteraction = TileInteraction;
})(window);
