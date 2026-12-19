(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const PATH_PATTERNS = Object.freeze(["winding", "zigzag", "perimeter", "staircase"]);

  /**
   * Shuffles an array in place using Fisher-Yates.
   * @template T
   * @param {T[]} items
   * @param {() => number} rng
   * @returns {T[]}
   */
  function shuffleInPlace(items, rng) {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }

  /**
   * Computes shortest orthogonal step count from (startRow, startCol) to goal
   * avoiding any tile ids in blockedIds. Returns Infinity if unreachable.
   * @param {object} boardGrid
   * @param {number} startRow
   * @param {number} startCol
   * @param {Set<string>} blockedIds
   * @returns {number}
   */
  function bfsDistanceToGoal(boardGrid, startRow, startCol, blockedIds) {
    const goal = boardGrid.destination;
    const startId = `${startRow}-${startCol}`;
    if (blockedIds.has(startId)) {
      return Infinity;
    }
    if (startRow === goal.row && startCol === goal.col) {
      return 0;
    }

    const visited = new Set(blockedIds);
    visited.add(startId);
    const queue = [{ row: startRow, col: startCol, dist: 0 }];

    while (queue.length > 0) {
      const current = queue.shift();
      for (const neighbor of boardGrid.getNeighbors(current.row, current.col)) {
        if (visited.has(neighbor.id)) {
          continue;
        }
        const nextDist = current.dist + 1;
        if (neighbor.row === goal.row && neighbor.col === goal.col) {
          return nextDist;
        }
        visited.add(neighbor.id);
        queue.push({ row: neighbor.row, col: neighbor.col, dist: nextDist });
      }
    }

    return Infinity;
  }

  /**
   * Counts the number of 90-degree direction turns along an orthogonal grid path.
   * @param {Array<{ row: number, col: number }>} path
   * @returns {number}
   */
  function countPathTurns(path) {
    if (!path || path.length < 3) {
      return 0;
    }
    let turns = 0;
    let prevDr = path[1].row - path[0].row;
    let prevDc = path[1].col - path[0].col;
    for (let i = 2; i < path.length; i += 1) {
      const dr = path[i].row - path[i - 1].row;
      const dc = path[i].col - path[i - 1].col;
      if (dr !== prevDr || dc !== prevDc) {
        turns += 1;
        prevDr = dr;
        prevDc = dc;
      }
    }
    return turns;
  }

  /**
   * Generates a guaranteed valid safe path from Start to Destination and populates
   * internal SAFE and TRAP tile classifications while keeping all tiles hidden.
   */
  class TileGenerator {
    /**
     * @param {() => number} [rng]
     */
    constructor(rng) {
      this.rng = typeof rng === "function" ? rng : Math.random;
    }

    /**
     * Populates boardGrid with hidden SAFE and TRAP tiles and at least one
     * reachable orthogonal path from Start to Destination.
     * @param {object} boardGrid
     * @returns {object}
     */
    populateBoard(boardGrid) {
      const { TILE_TYPES, getLevelMetrics } = TileMemory;
      boardGrid.reset();

      const metrics = getLevelMetrics(boardGrid.level);
      const minManhattanLen =
        Math.abs(boardGrid.start.row - boardGrid.destination.row) +
        Math.abs(boardGrid.start.col - boardGrid.destination.col) +
        1;

      const safeBudget = Math.max(minManhattanLen, metrics.safeCount);
      let path;
      let chosenPattern = "tutorial";

      if (boardGrid.level.isTutorial) {
        path = this._buildTutorialPath(boardGrid);
      } else {
        const minTurns = boardGrid.level.minPathTurns || 0;
        const targetLength = Math.min(
          safeBudget,
          Math.max(minManhattanLen, boardGrid.level.minPathLength || minManhattanLen)
        );
        chosenPattern = PATH_PATTERNS[Math.floor(this.rng() * PATH_PATTERNS.length)];
        path = this._buildPatternedPath(boardGrid, safeBudget, targetLength, minTurns, chosenPattern);
      }

      boardGrid.pathPattern = chosenPattern;

      const pathIds = new Set();
      for (const step of path) {
        boardGrid.setTileType(step.row, step.col, TILE_TYPES.SAFE);
        pathIds.add(`${step.row}-${step.col}`);
      }
      boardGrid.setSafePath(path);

      // Partition all non-path tiles into remaining SAFE tiles and TRAP tiles.
      const remainingTiles = [];
      boardGrid.forEachTile((tile) => {
        if (!pathIds.has(tile.id)) {
          remainingTiles.push(tile);
        }
      });

      shuffleInPlace(remainingTiles, this.rng);

      const extraSafeNeeded = Math.max(0, safeBudget - path.length);
      remainingTiles.forEach((tile, index) => {
        const type = index < extraSafeNeeded ? TILE_TYPES.SAFE : TILE_TYPES.TRAP;
        boardGrid.setTileType(tile.row, tile.col, type);
      });

      // Defense-in-depth: guarantee reachability even under unexpected configurations.
      if (!boardGrid.hasValidSafePath()) {
        this._applyDeterministicFallback(boardGrid);
      }

      return boardGrid;
    }

    /**
     * Generates a valid safe path matching targetLength, minTurns, and a steering
     * pattern ("winding", "zigzag", "perimeter", "staircase") across bounded retries.
     * @param {object} boardGrid
     * @param {number} safeBudget
     * @param {number} targetLength
     * @param {number} minTurns
     * @param {string} pattern
     * @returns {Array<{ row: number, col: number }>}
     */
    _buildPatternedPath(boardGrid, safeBudget, targetLength, minTurns, pattern) {
      let bestPath = this._buildGuaranteedPath(boardGrid, safeBudget, pattern);
      let bestScore = this._scorePathCandidate(bestPath, targetLength, minTurns);

      if (bestPath.length >= targetLength && countPathTurns(bestPath) >= minTurns) {
        return bestPath;
      }

      for (let attempt = 0; attempt < 28; attempt += 1) {
        const candidate = this._buildGuaranteedPath(boardGrid, safeBudget, pattern);
        const score = this._scorePathCandidate(candidate, targetLength, minTurns);
        if (score > bestScore) {
          bestPath = candidate;
          bestScore = score;
        }
        if (candidate.length >= targetLength && countPathTurns(candidate) >= minTurns) {
          return candidate;
        }
      }

      return bestPath;
    }

    /**
     * Scores a candidate path by how well it meets minimum length and turn targets.
     * @param {Array<{ row: number, col: number }>} path
     * @param {number} targetLength
     * @param {number} minTurns
     * @returns {number}
     */
    _scorePathCandidate(path, targetLength, minTurns) {
      const lenScore = Math.min(path.length, targetLength) * 10;
      const turnScore = Math.min(countPathTurns(path), minTurns) * 8;
      return lenScore + turnScore + path.length * 0.1;
    }

    /**
     * Performs a bounded self-avoiding random walk from Start to Destination,
     * validating via BFS at every step that the Destination remains reachable
     * within the remaining safe tile budget.
     * @param {object} boardGrid
     * @param {number} maxBudget
     * @param {string} [pattern]
     * @returns {Array<{ row: number, col: number }>}
     */
    _buildGuaranteedPath(boardGrid, maxBudget, pattern = "winding") {
      const { start, destination } = boardGrid;
      const path = [{ row: start.row, col: start.col }];
      const visited = new Set([`${start.row}-${start.col}`]);

      let current = { row: start.row, col: start.col };
      let prevDir = null;
      let remainingBudget = maxBudget - 1;

      while (current.row !== destination.row || current.col !== destination.col) {
        const candidates = [];

        for (const neighbor of boardGrid.getNeighbors(current.row, current.col)) {
          if (visited.has(neighbor.id)) {
            continue;
          }
          const distToGoal = bfsDistanceToGoal(
            boardGrid,
            neighbor.row,
            neighbor.col,
            visited
          );
          if (distToGoal <= remainingBudget - 1) {
            candidates.push({
              row: neighbor.row,
              col: neighbor.col,
              id: neighbor.id,
              distToGoal,
              dr: neighbor.row - current.row,
              dc: neighbor.col - current.col,
            });
          }
        }

        if (candidates.length === 0) {
          return this._buildShortestPath(boardGrid);
        }

        const chosen = this._pickCandidate(
          candidates,
          remainingBudget,
          boardGrid,
          prevDir,
          pattern
        );
        prevDir = { dr: chosen.dr, dc: chosen.dc };
        path.push({ row: chosen.row, col: chosen.col });
        visited.add(chosen.id);
        current = { row: chosen.row, col: chosen.col };
        remainingBudget -= 1;
      }

      return path;
    }

    /**
     * Selects among admissible next steps using the active path pattern bias
     * while honoring the remaining safe tile budget.
     * @param {Array<object>} candidates
     * @param {number} remainingBudget
     * @param {object} boardGrid
     * @param {{ dr: number, dc: number }|null} prevDir
     * @param {string} pattern
     * @returns {object}
     */
    _pickCandidate(candidates, remainingBudget, boardGrid, prevDir, pattern) {
      if (candidates.length === 1) {
        return candidates[0];
      }

      const minDist = Math.min(...candidates.map((c) => c.distToGoal));
      const slack = remainingBudget - 1 - minDist;

      const weighted = candidates.map((candidate) => {
        const extraSteps = candidate.distToGoal - minDist;
        if (slack <= 0) {
          return { candidate, weight: extraSteps === 0 ? 1 : 0 };
        }

        let weight = extraSteps === 0 ? 2.2 : 1.8;
        const isTurn = Boolean(prevDir && (candidate.dr !== prevDir.dr || candidate.dc !== prevDir.dc));
        const onPerimeter =
          candidate.row === 0 ||
          candidate.row === boardGrid.rows - 1 ||
          candidate.col === 0 ||
          candidate.col === boardGrid.cols - 1;

        if (pattern === "zigzag") {
          weight *= isTurn ? 2.4 : 0.7;
        } else if (pattern === "perimeter") {
          weight *= onPerimeter ? 2.6 : 0.75;
        } else if (pattern === "staircase") {
          weight *= extraSteps === 0 && isTurn ? 2.8 : 1.0;
        } else {
          // "winding" favors longer scenic detours when slack allows
          weight *= extraSteps > 0 ? 2.0 : 1.1;
        }

        return { candidate, weight };
      });

      const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
      let roll = this.rng() * totalWeight;
      for (const item of weighted) {
        roll -= item.weight;
        if (roll <= 0) {
          return item.candidate;
        }
      }

      return candidates[0];
    }

    /**
     * Builds a simple, single-turn L-shaped path for the tutorial level
     * so beginners can easily memorize the route without zig-zags.
     * @param {object} boardGrid
     * @returns {Array<{ row: number, col: number }>}
     */
    _buildTutorialPath(boardGrid) {
      const { start, destination } = boardGrid;
      const path = [{ row: start.row, col: start.col }];
      let r = start.row;
      let c = start.col;

      const goHorizontalFirst = this.rng() < 0.7;
      if (goHorizontalFirst) {
        while (c !== destination.col) {
          c += c < destination.col ? 1 : -1;
          path.push({ row: r, col: c });
        }
        while (r !== destination.row) {
          r += r > destination.row ? -1 : 1;
          path.push({ row: r, col: c });
        }
      } else {
        while (r !== destination.row) {
          r += r > destination.row ? -1 : 1;
          path.push({ row: r, col: c });
        }
        while (c !== destination.col) {
          c += c < destination.col ? 1 : -1;
          path.push({ row: r, col: c });
        }
      }

      return path;
    }

    /**
     * Builds a guaranteed shortest Manhattan path from Start to Destination.
     * @param {object} boardGrid
     * @returns {Array<{ row: number, col: number }>}
     */
    _buildShortestPath(boardGrid) {
      const path = [];
      let r = boardGrid.start.row;
      let c = boardGrid.start.col;
      path.push({ row: r, col: c });

      while (r !== boardGrid.destination.row || c !== boardGrid.destination.col) {
        const canStepRow = r !== boardGrid.destination.row;
        const canStepCol = c !== boardGrid.destination.col;
        if (canStepRow && (!canStepCol || this.rng() < 0.5)) {
          r += r > boardGrid.destination.row ? -1 : 1;
        } else if (canStepCol) {
          c += c < boardGrid.destination.col ? 1 : -1;
        }
        path.push({ row: r, col: c });
      }

      return path;
    }

    /**
     * Deterministic fallback ensuring a reachable path and trap tiles exist.
     * @param {object} boardGrid
     */
    _applyDeterministicFallback(boardGrid) {
      const { TILE_TYPES } = TileMemory;
      boardGrid.reset();

      const path = this._buildShortestPath(boardGrid);
      const pathIds = new Set();
      for (const step of path) {
        boardGrid.setTileType(step.row, step.col, TILE_TYPES.SAFE);
        pathIds.add(`${step.row}-${step.col}`);
      }
      boardGrid.setSafePath(path);

      boardGrid.forEachTile((tile) => {
        if (!pathIds.has(tile.id)) {
          boardGrid.setTileType(tile.row, tile.col, TILE_TYPES.TRAP);
        }
      });
    }
  }

  TileMemory.PATH_PATTERNS = PATH_PATTERNS;
  TileMemory.countPathTurns = countPathTurns;
  TileMemory.TileGenerator = TileGenerator;
})(window);
