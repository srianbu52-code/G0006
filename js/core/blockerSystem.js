(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const DEFAULT_STEP_INTERVAL_MS = 1150;
  const DEFAULT_SLIDE_MS = 320;

  /**
   * Manages predictable patrolling moving blockers on the Tile Memory board.
   * Each blocker patrols back and forth along a 2-tile orthogonal track without
   * ever touching Start/Destination or permanently blocking the safe route.
   */
  class BlockerSystem {
    /**
     * @param {{ stepIntervalMs?: number, slideMs?: number }} [options]
     */
    constructor(options = {}) {
      this.stepIntervalMs =
        typeof options.stepIntervalMs === "number"
          ? options.stepIntervalMs
          : DEFAULT_STEP_INTERVAL_MS;
      this.slideMs =
        typeof options.slideMs === "number" ? options.slideMs : DEFAULT_SLIDE_MS;

      this.blockers = [];
      this.active = false;
      this._startTimeMs = 0;
    }

    /**
     * Generates up to level.blockerCount predictable moving blockers for boardGrid
     * and validates via time-expanded BFS that Destination stays reachable.
     * @param {object} boardGrid
     */
    generateForBoard(boardGrid) {
      this.blockers = [];
      this.active = false;

      if (!boardGrid || !boardGrid.level) {
        return;
      }

      const targetCount = Math.max(0, boardGrid.level.blockerCount || 0);
      if (targetCount === 0) {
        return;
      }

      const { TILE_TYPES } = TileMemory;
      const startId = `${boardGrid.start.row}-${boardGrid.start.col}`;
      const goalId = `${boardGrid.destination.row}-${boardGrid.destination.col}`;
      const safePath = boardGrid.getSafePath();
      const safePathIds = new Set(safePath.map((s) => `${s.row}-${s.col}`));

      const candidates = [];

      // Primary candidates: 2-tile tracks pairing an interior safe-path tile
      // with an adjacent off-path tile (strongly preferring TRAP tiles so the player
      // never blocks the blocker's off-path retreat tile).
      for (let i = 1; i < safePath.length - 1; i += 1) {
        const pathStep = safePath[i];
        const pathId = `${pathStep.row}-${pathStep.col}`;
        for (const neighbor of boardGrid.getNeighbors(pathStep.row, pathStep.col)) {
          if (neighbor.id === startId || neighbor.id === goalId) continue;
          if (!safePathIds.has(neighbor.id)) {
            candidates.push({
              track: [
                { row: neighbor.row, col: neighbor.col },
                { row: pathStep.row, col: pathStep.col },
              ],
              ids: [neighbor.id, pathId],
              priority: neighbor.type === TILE_TYPES.TRAP ? 3 : 2,
            });
          }
        }
      }

      // Secondary candidates: any 2-tile orthogonal pair avoiding Start, Goal,
      // and never putting two safe-path tiles on the same blocker track.
      boardGrid.forEachTile((tile) => {
        if (tile.id === startId || tile.id === goalId) return;
        for (const neighbor of boardGrid.getNeighbors(tile.row, tile.col)) {
          if (neighbor.id === startId || neighbor.id === goalId) continue;
          if (safePathIds.has(tile.id) && safePathIds.has(neighbor.id)) continue;
          if (tile.id < neighbor.id) {
            candidates.push({
              track: [
                { row: tile.row, col: tile.col },
                { row: neighbor.row, col: neighbor.col },
              ],
              ids: [tile.id, neighbor.id],
              priority: 1,
            });
          }
        }
      });

      // Prefer tracks that step off-path, spaced out across the board.
      candidates.sort((a, b) => b.priority - a.priority);

      const usedTileIds = new Set();
      for (const candidate of candidates) {
        if (this.blockers.length >= targetCount) break;
        if (candidate.ids.some((id) => usedTileIds.has(id))) continue;

        const blocker = {
          id: `blocker-${this.blockers.length + 1}`,
          track: candidate.track.map((pt) => Object.freeze({ row: pt.row, col: pt.col })),
          stepIndex: 0,
          direction: 1,
          phaseOffset: this.blockers.length % 2,
          visualRow: candidate.track[0].row,
          visualCol: candidate.track[0].col,
          nextRow: candidate.track[1].row,
          nextCol: candidate.track[1].col,
          isSliding: false,
          lastTickIndex: -1,
          pausedForPlayer: false,
        };

        this.blockers.push(blocker);
        if (!this.isDestinationReachable(boardGrid)) {
          // Reject any placement that could create an unreachable destination.
          this.blockers.pop();
          continue;
        }

        candidate.ids.forEach((id) => usedTileIds.add(id));
      }

      this._syncInitialPositions();
    }

    /**
     * Resets blockers to their initial staggered positions.
     */
    _syncInitialPositions() {
      for (const blocker of this.blockers) {
        const len = blocker.track.length;
        const idx = blocker.phaseOffset % len;
        const nextIdx = (idx + 1) % len;
        blocker.stepIndex = idx;
        blocker.visualRow = blocker.track[idx].row;
        blocker.visualCol = blocker.track[idx].col;
        blocker.nextRow = blocker.track[nextIdx].row;
        blocker.nextCol = blocker.track[nextIdx].col;
        blocker.isSliding = false;
        blocker.lastTickIndex = -1;
        blocker.pausedForPlayer = false;
      }
    }

    /**
     * Starts predictable patrol animation from nowMs.
     * @param {number} [nowMs]
     */
    start(nowMs = performance.now()) {
      this._syncInitialPositions();
      this._startTimeMs = nowMs;
      this.active = this.blockers.length > 0;
    }

    /**
     * Stops patrol updates while preserving generated blocker definitions.
     */
    stop() {
      this.active = false;
    }

    /**
     * Clears all blockers (used on levels without moving blockers).
     */
    clear() {
      this.blockers = [];
      this.active = false;
    }

    /**
     * Advances every blocker along its predictable patrol schedule.
     * If the player is standing on a blocker's next tile, the blocker politely holds
     * at its current tile until the player moves away.
     * @param {number} [nowMs]
     * @param {{ row: number, col: number }|null} [playerPos]
     */
    update(nowMs = performance.now(), playerPos = null) {
      if (!this.active || this.blockers.length === 0) {
        return;
      }

      const elapsed = Math.max(0, nowMs - this._startTimeMs);
      const tickIndex = Math.floor(elapsed / this.stepIntervalMs);
      const phaseMs = elapsed % this.stepIntervalMs;

      for (const blocker of this.blockers) {
        const len = blocker.track.length;
        if (len < 2) continue;

        const cycleSteps = (tickIndex + blocker.phaseOffset) % len;
        const prevSteps = (cycleSteps - 1 + len) % len;
        const nextSteps = (cycleSteps + 1) % len;

        const targetTile = blocker.track[cycleSteps];
        const prevTile = blocker.track[prevSteps];
        const upcomingTile = blocker.track[nextSteps];

        const playerOnTarget = Boolean(
          playerPos &&
            playerPos.row === targetTile.row &&
            playerPos.col === targetTile.col
        );

        if (tickIndex !== blocker.lastTickIndex) {
          blocker.lastTickIndex = tickIndex;
          blocker.pausedForPlayer = playerOnTarget;
        }

        if (blocker.pausedForPlayer) {
          // Hold safely on previous tile while the player occupies targetTile.
          blocker.stepIndex = prevSteps;
          blocker.visualRow = prevTile.row;
          blocker.visualCol = prevTile.col;
          blocker.nextRow = targetTile.row;
          blocker.nextCol = targetTile.col;
          blocker.isSliding = false;
          continue;
        }

        blocker.stepIndex = cycleSteps;
        blocker.nextRow = upcomingTile.row;
        blocker.nextCol = upcomingTile.col;

        if (tickIndex > 0 && phaseMs < this.slideMs) {
          const t = phaseMs / this.slideMs;
          const eased = 1 - Math.pow(1 - t, 3);
          blocker.visualRow = prevTile.row + (targetTile.row - prevTile.row) * eased;
          blocker.visualCol = prevTile.col + (targetTile.col - prevTile.col) * eased;
          blocker.isSliding = true;
        } else {
          blocker.visualRow = targetTile.row;
          blocker.visualCol = targetTile.col;
          blocker.isSliding = false;
        }
      }
    }

    /**
     * Returns true if any blocker currently occupies or is sliding through (row, col).
     * @param {number} row
     * @param {number} col
     * @returns {boolean}
     */
    isTileBlocked(row, col) {
      for (const blocker of this.blockers) {
        const current = blocker.track[blocker.stepIndex];
        if (current && current.row === row && current.col === col) {
          return true;
        }
        if (
          blocker.isSliding &&
          Math.round(blocker.visualRow) === row &&
          Math.round(blocker.visualCol) === col
        ) {
          return true;
        }
      }
      return false;
    }

    /**
     * Verifies via time-expanded BFS across the patrol cycle (allowing waiting on safe tiles)
     * that the player can always reach Destination from Start without stepping on a blocker.
     * @param {object} boardGrid
     * @returns {boolean}
     */
    isDestinationReachable(boardGrid) {
      const { TILE_TYPES } = TileMemory;
      const start = boardGrid.start;
      const goal = boardGrid.destination;

      // Cycle period is LCM of track lengths (all tracks are length 2 -> period 2, max 12 ticks).
      const cycleLen = 6;
      const startTile = boardGrid.getTile(start.row, start.col);
      const goalTile = boardGrid.getTile(goal.row, goal.col);
      if (
        !startTile ||
        !goalTile ||
        startTile.type !== TILE_TYPES.SAFE ||
        goalTile.type !== TILE_TYPES.SAFE
      ) {
        return false;
      }

      const isBlockedAtTick = (row, col, tickMod) => {
        for (const blocker of this.blockers) {
          const len = blocker.track.length;
          const pos = blocker.track[(tickMod + blocker.phaseOffset) % len];
          if (pos.row === row && pos.col === col) {
            return true;
          }
        }
        return false;
      };

      const startKey = `${start.row}-${start.col}-0`;
      const visited = new Set([startKey]);
      const queue = [{ row: start.row, col: start.col, tick: 0 }];

      while (queue.length > 0) {
        const curr = queue.shift();
        if (curr.row === goal.row && curr.col === goal.col) {
          return true;
        }

        const nextTick = (curr.tick + 1) % cycleLen;
        // Option 1: Wait 1 beat on current safe tile
        if (!isBlockedAtTick(curr.row, curr.col, nextTick)) {
          const waitKey = `${curr.row}-${curr.col}-${nextTick}`;
          if (!visited.has(waitKey)) {
            visited.add(waitKey);
            queue.push({ row: curr.row, col: curr.col, tick: nextTick });
          }
        }

        // Option 2: Move to an orthogonal safe neighbor not occupied by a blocker at nextTick
        for (const neighbor of boardGrid.getNeighbors(curr.row, curr.col)) {
          if (
            neighbor.type === TILE_TYPES.SAFE &&
            !isBlockedAtTick(neighbor.row, neighbor.col, nextTick)
          ) {
            const moveKey = `${neighbor.row}-${neighbor.col}-${nextTick}`;
            if (!visited.has(moveKey)) {
              visited.add(moveKey);
              queue.push({ row: neighbor.row, col: neighbor.col, tick: nextTick });
            }
          }
        }
      }

      return false;
    }

    /**
     * Returns current blocker list for rendering.
     * @returns {Array<object>}
     */
    getBlockers() {
      return this.blockers;
    }
  }

  TileMemory.BlockerSystem = BlockerSystem;
})(window);
