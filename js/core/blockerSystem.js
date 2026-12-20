(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const DEFAULT_STEP_INTERVAL_MS = 1150;
  const DEFAULT_SLIDE_MS = 360;

  /**
   * Computes greatest common divisor and least common multiple for cycle lengths.
   */
  function gcd(a, b) {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y !== 0) {
      const t = y;
      y = x % y;
      x = t;
    }
    return x || 1;
  }

  function lcm(a, b) {
    return (a * b) / gcd(a, b);
  }

  /**
   * Manages predictable patrolling moving blockers on the Tile Memory board.
   * Supports both 2-tile ping-pong patrols (Level 2) and changing 3-tile
   * sweeping patterns (Level 4) without ever touching Start/Destination or
   * making the destination unreachable.
   */
  class BlockerSystem {
    /**
     * @param {{ stepIntervalMs?: number, slideMs?: number }} [options]
     */
    constructor(options = {}) {
      this.defaultStepIntervalMs =
        typeof options.stepIntervalMs === "number"
          ? options.stepIntervalMs
          : DEFAULT_STEP_INTERVAL_MS;
      this.stepIntervalMs = this.defaultStepIntervalMs;
      this.slideMs =
        typeof options.slideMs === "number" ? options.slideMs : DEFAULT_SLIDE_MS;

      this.blockers = [];
      this.active = false;
      this.animationsEnabled = true;
      this._startTimeMs = 0;
      this._pausedAtMs = null;
    }

    setAnimationsEnabled(enabled) {
      this.animationsEnabled = Boolean(enabled);
      if (!this.animationsEnabled) {
        for (const blocker of this.blockers) {
          const current = blocker.sequence[blocker.stepIndex];
          if (current) {
            blocker.visualRow = current.row;
            blocker.visualCol = current.col;
          }
          blocker.isSliding = false;
        }
      }
    }

    /**
     * Generates up to level.blockerCount predictable moving blockers for boardGrid
     * and validates via time-expanded BFS that Destination stays reachable.
     * @param {object} boardGrid
     */
    generateForBoard(boardGrid) {
      this.blockers = [];
      this.active = false;
      this._pausedAtMs = null;

      if (!boardGrid || !boardGrid.level) {
        return;
      }

      this.stepIntervalMs =
        typeof boardGrid.level.blockerStepMs === "number"
          ? boardGrid.level.blockerStepMs
          : this.defaultStepIntervalMs;

      const targetCount = Math.max(0, boardGrid.level.blockerCount || 0);
      if (targetCount === 0) {
        return;
      }

      const { TILE_TYPES } = TileMemory;
      const isDynamic = boardGrid.level.blockerPatternMode === "dynamic";
      const startId = `${boardGrid.start.row}-${boardGrid.start.col}`;
      const goalId = `${boardGrid.destination.row}-${boardGrid.destination.col}`;
      const safePath = boardGrid.getSafePath();
      const safePathIds = new Set(safePath.map((s) => `${s.row}-${s.col}`));

      const candidates = [];

      // 1. Dynamic 3-tile sweeping patterns (offPathA -> safePathTile -> offPathB -> safePathTile)
      if (isDynamic) {
        for (let i = 1; i < safePath.length - 1; i += 1) {
          const pathStep = safePath[i];
          const pathId = `${pathStep.row}-${pathStep.col}`;
          const offPathNeighbors = boardGrid
            .getNeighbors(pathStep.row, pathStep.col)
            .filter(
              (n) => n.id !== startId && n.id !== goalId && !safePathIds.has(n.id)
            );

          for (let a = 0; a < offPathNeighbors.length; a += 1) {
            for (let b = a + 1; b < offPathNeighbors.length; b += 1) {
              const nA = offPathNeighbors[a];
              const nB = offPathNeighbors[b];
              const trapBonus =
                (nA.type === TILE_TYPES.TRAP ? 1 : 0) +
                (nB.type === TILE_TYPES.TRAP ? 1 : 0);

              candidates.push({
                track: [
                  { row: nA.row, col: nA.col },
                  { row: pathStep.row, col: pathStep.col },
                  { row: nB.row, col: nB.col },
                ],
                sequence: [
                  { row: nA.row, col: nA.col },
                  { row: pathStep.row, col: pathStep.col },
                  { row: nB.row, col: nB.col },
                  { row: pathStep.row, col: pathStep.col },
                ],
                ids: [nA.id, pathId, nB.id],
                priority: 4 + trapBonus,
              });
            }
          }
        }
      }

      // 2. 2-tile tracks pairing an interior safe-path tile with an adjacent off-path tile.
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
              sequence: [
                { row: neighbor.row, col: neighbor.col },
                { row: pathStep.row, col: pathStep.col },
              ],
              ids: [neighbor.id, pathId],
              priority: neighbor.type === TILE_TYPES.TRAP ? 3 : 2,
            });
          }
        }
      }

      // 3. Fallback 2-tile off-path pairs avoiding Start, Goal, and double safe-path pairs.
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
              sequence: [
                { row: tile.row, col: tile.col },
                { row: neighbor.row, col: neighbor.col },
              ],
              ids: [tile.id, neighbor.id],
              priority: 1,
            });
          }
        }
      });

      candidates.sort((a, b) => b.priority - a.priority);

      const usedTileIds = new Set();
      for (const candidate of candidates) {
        if (this.blockers.length >= targetCount) break;
        if (candidate.ids.some((id) => usedTileIds.has(id))) continue;

        const seqLen = candidate.sequence.length;
        const phaseOffset =
          isDynamic && seqLen >= 4
            ? (this.blockers.length * 2 + 1) % seqLen
            : this.blockers.length % seqLen;

        const blocker = {
          id: `blocker-${this.blockers.length + 1}`,
          track: candidate.track.map((pt) => Object.freeze({ row: pt.row, col: pt.col })),
          sequence: candidate.sequence.map((pt) =>
            Object.freeze({ row: pt.row, col: pt.col })
          ),
          stepIndex: 0,
          phaseOffset,
          visualRow: candidate.sequence[0].row,
          visualCol: candidate.sequence[0].col,
          nextRow: candidate.sequence[1].row,
          nextCol: candidate.sequence[1].col,
          isSliding: false,
          lastTickIndex: -1,
          pausedForPlayer: false,
          pausedDurationMs: 0,
          waitStartedAtMs: null,
          waitPhaseMs: 0,
          waitTargetIndex: null,
          waitPreviousIndex: null,
        };

        this.blockers.push(blocker);
        if (!this.isDestinationReachable(boardGrid)) {
          this.blockers.pop();
          continue;
        }

        candidate.ids.forEach((id) => usedTileIds.add(id));
      }

      this._syncInitialPositions();
    }

    /**
     * Resets blockers to their initial staggered positions along their sequences.
     */
    _syncInitialPositions() {
      for (const blocker of this.blockers) {
        const len = blocker.sequence.length;
        const idx = blocker.phaseOffset % len;
        const nextIdx = (idx + 1) % len;
        blocker.stepIndex = idx;
        blocker.visualRow = blocker.sequence[idx].row;
        blocker.visualCol = blocker.sequence[idx].col;
        blocker.nextRow = blocker.sequence[nextIdx].row;
        blocker.nextCol = blocker.sequence[nextIdx].col;
        blocker.isSliding = false;
        blocker.lastTickIndex = -1;
        blocker.pausedForPlayer = false;
        blocker.pausedDurationMs = 0;
        blocker.waitStartedAtMs = null;
        blocker.waitPhaseMs = 0;
        blocker.waitTargetIndex = null;
        blocker.waitPreviousIndex = null;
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
      this._pausedAtMs = null;
    }

    /**
     * Stops patrol updates while preserving generated blocker definitions.
     */
    stop() {
      this.active = false;
      this._pausedAtMs = null;
    }

    /**
     * Freezes blocker positions and remembers the pause time.
     * @param {number} [nowMs]
     * @param {{ row: number, col: number }|Array<{ row: number, col: number }>|null} [playerPos]
     * @returns {boolean}
     */
    pause(nowMs = performance.now(), playerPos = null) {
      if (!this.active) {
        return false;
      }
      this.update(nowMs, playerPos);
      this.active = false;
      this._pausedAtMs = nowMs;
      return true;
    }

    /**
     * Resumes blocker patrols without advancing their paused animation time.
     * @param {number} [nowMs]
     * @returns {boolean}
     */
    resume(nowMs = performance.now()) {
      if (this._pausedAtMs === null) {
        return false;
      }
      const pausedDurationMs = nowMs - this._pausedAtMs;
      this._startTimeMs += pausedDurationMs;
      for (const blocker of this.blockers) {
        if (blocker.waitStartedAtMs !== null) {
          blocker.waitStartedAtMs += pausedDurationMs;
        }
      }
      this._pausedAtMs = null;
      this.active = this.blockers.length > 0;
      return true;
    }

    /**
     * Clears all blockers.
     */
    clear() {
      this.blockers = [];
      this.active = false;
      this._pausedAtMs = null;
    }

    /**
     * Advances every blocker along its predictable sequence.
     * If the player occupies either end of a blocker slide, it waits until clear.
     * @param {number} [nowMs]
     * @param {{ row: number, col: number }|Array<{ row: number, col: number }>|null} [playerPos]
     */
    update(nowMs = performance.now(), playerPos = null) {
      if (!this.active || this.blockers.length === 0) {
        return;
      }

      const playerPositions = Array.isArray(playerPos)
        ? playerPos
        : playerPos
          ? [playerPos]
          : [];
      const playerOccupies = (tile) =>
        playerPositions.some(
          (position) => position.row === tile.row && position.col === tile.col
        );

      for (const blocker of this.blockers) {
        const len = blocker.sequence.length;
        if (len < 2) continue;

        if (blocker.waitStartedAtMs !== null) {
          const waitingTarget = blocker.sequence[blocker.waitTargetIndex];
          const waitingPrevious = blocker.sequence[blocker.waitPreviousIndex];
          if (playerOccupies(waitingTarget) || playerOccupies(waitingPrevious)) {
            blocker.stepIndex = blocker.waitPreviousIndex;
            blocker.visualRow = waitingPrevious.row;
            blocker.visualCol = waitingPrevious.col;
            blocker.nextRow = waitingTarget.row;
            blocker.nextCol = waitingTarget.col;
            blocker.isSliding = false;
            blocker.pausedForPlayer = true;
            continue;
          }

          blocker.pausedDurationMs +=
            nowMs - blocker.waitStartedAtMs + blocker.waitPhaseMs;
          blocker.waitStartedAtMs = null;
          blocker.waitPhaseMs = 0;
          blocker.waitTargetIndex = null;
          blocker.waitPreviousIndex = null;
          blocker.pausedForPlayer = false;
        }

        const elapsed = Math.max(
          0,
          nowMs - this._startTimeMs - blocker.pausedDurationMs
        );
        const tickIndex = Math.floor(elapsed / this.stepIntervalMs);
        const phaseMs = elapsed % this.stepIntervalMs;
        const cycleSteps = (tickIndex + blocker.phaseOffset) % len;
        const prevSteps = (cycleSteps - 1 + len) % len;
        const nextSteps = (cycleSteps + 1) % len;
        const targetTile = blocker.sequence[cycleSteps];
        const prevTile = blocker.sequence[prevSteps];
        const upcomingTile = blocker.sequence[nextSteps];
        const isSliding =
          this.animationsEnabled && tickIndex > 0 && phaseMs < this.slideMs;
        if (
          playerOccupies(targetTile) ||
          (isSliding && playerOccupies(prevTile))
        ) {
          blocker.waitStartedAtMs = nowMs;
          blocker.waitPhaseMs = phaseMs;
          blocker.waitTargetIndex = cycleSteps;
          blocker.waitPreviousIndex = prevSteps;
          blocker.stepIndex = prevSteps;
          blocker.visualRow = prevTile.row;
          blocker.visualCol = prevTile.col;
          blocker.nextRow = targetTile.row;
          blocker.nextCol = targetTile.col;
          blocker.isSliding = false;
          blocker.pausedForPlayer = true;
          continue;
        }

        blocker.lastTickIndex = tickIndex;
        blocker.pausedForPlayer = false;
        blocker.stepIndex = cycleSteps;
        blocker.nextRow = upcomingTile.row;
        blocker.nextCol = upcomingTile.col;

        if (isSliding) {
          const t = Math.max(0, Math.min(1, phaseMs / this.slideMs));
          const eased = t * t * (3 - 2 * t);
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
        const current = blocker.sequence[blocker.stepIndex];
        if (current && current.row === row && current.col === col) {
          return true;
        }
        if (blocker.isSliding) {
          const previous =
            blocker.sequence[
              (blocker.stepIndex - 1 + blocker.sequence.length) %
                blocker.sequence.length
            ];
          if (previous && previous.row === row && previous.col === col) {
            return true;
          }
          if (
            Math.round(blocker.visualRow) === row &&
            Math.round(blocker.visualCol) === col
          ) {
            return true;
          }
        }
      }
      return false;
    }

    /**
     * Returns the set of tile IDs currently occupied by any blocker.
     * @returns {Set<string>}
     */
    getBlockedTileIds() {
      const ids = new Set();
      for (const blocker of this.blockers) {
        const current = blocker.sequence[blocker.stepIndex];
        if (current) {
          ids.add(`${current.row}-${current.col}`);
        }
        if (blocker.isSliding) {
          const previous =
            blocker.sequence[
              (blocker.stepIndex - 1 + blocker.sequence.length) %
                blocker.sequence.length
            ];
          if (previous) {
            ids.add(`${previous.row}-${previous.col}`);
          }
          ids.add(`${Math.round(blocker.visualRow)}-${Math.round(blocker.visualCol)}`);
        }
      }
      return ids;
    }

    /**
     * Returns the set of tile IDs blockers are scheduled to step onto next.
     * @returns {Set<string>}
     */
    getIncomingTileIds() {
      const ids = new Set();
      for (const blocker of this.blockers) {
        if (typeof blocker.nextRow === "number" && typeof blocker.nextCol === "number") {
          ids.add(`${blocker.nextRow}-${blocker.nextCol}`);
        }
      }
      return ids;
    }

    /**
     * Verifies via time-expanded BFS across the combined patrol period
     * that the player can always reach Destination from Start without stepping on a blocker.
     * @param {object} boardGrid
     * @returns {boolean}
     */
    isDestinationReachable(boardGrid) {
      const { TILE_TYPES } = TileMemory;
      const start = boardGrid.start;
      const goal = boardGrid.destination;

      let cycleLen = 2;
      for (const blocker of this.blockers) {
        cycleLen = lcm(cycleLen, Math.max(1, blocker.sequence.length));
      }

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
          const len = blocker.sequence.length;
          const pos = blocker.sequence[(tickMod + blocker.phaseOffset) % len];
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
        if (!isBlockedAtTick(curr.row, curr.col, nextTick)) {
          const waitKey = `${curr.row}-${curr.col}-${nextTick}`;
          if (!visited.has(waitKey)) {
            visited.add(waitKey);
            queue.push({ row: curr.row, col: curr.col, tick: nextTick });
          }
        }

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
