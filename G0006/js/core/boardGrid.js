(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Supported tile classifications for safe-path & trap gameplay.
   */
  const TILE_TYPES = Object.freeze({
    FLOOR: "floor",
    SAFE: "safe",
    TRAP: "trap",
  });

  /**
   * Supported visual/gameplay states for individual board tiles.
   * Tiles stay in DEFAULT state while hidden from the player.
   */
  const TILE_STATES = Object.freeze({
    DEFAULT: "default",
    REVEALED: "revealed",
    VISITED: "visited",
    TRIGGERED: "triggered",
  });

  const ORTHOGONAL_DIRS = Object.freeze([
    Object.freeze({ dr: -1, dc: 0 }),
    Object.freeze({ dr: 1, dc: 0 }),
    Object.freeze({ dr: 0, dc: -1 }),
    Object.freeze({ dr: 0, dc: 1 }),
  ]);

  /**
   * Represents the 2D floor tile grid for a level, storing internal
   * safe/trap tile classifications and validating reachable paths
   * from Start to Destination without revealing them to the player.
   */
  class BoardGrid {
    /**
     * @param {object} level
     */
    constructor(level) {
      this.level = level;
      this.rows = level.rows;
      this.cols = level.cols;

      // Opposite-side entry & destination anchors (bottom-left to top-right).
      this.start = Object.freeze({
        row: this.rows - 1,
        col: 0,
        label: "START",
      });

      this.destination = Object.freeze({
        row: 0,
        col: this.cols - 1,
        label: "GOAL",
      });

      this.tiles = this._createTiles();
      this._safePath = [];
    }

    /**
     * Builds the initial row-major tile matrix in hidden DEFAULT state.
     * @returns {Array<Array<object>>}
     */
    _createTiles() {
      const grid = [];
      for (let r = 0; r < this.rows; r += 1) {
        const rowTiles = [];
        for (let c = 0; c < this.cols; c += 1) {
          rowTiles.push({
            id: `${r}-${c}`,
            row: r,
            col: c,
            type: TILE_TYPES.FLOOR,
            state: TILE_STATES.DEFAULT,
            isStartAdjacent: r === this.start.row && c === this.start.col,
            isGoalAdjacent: r === this.destination.row && c === this.destination.col,
          });
        }
        grid.push(rowTiles);
      }
      return grid;
    }

    /**
     * Returns a tile at (row, col), or null if out of bounds.
     * @param {number} row
     * @param {number} col
     * @returns {object|null}
     */
    getTile(row, col) {
      if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
        return null;
      }
      return this.tiles[row][col];
    }

    /**
     * Assigns an internal tile type (floor, safe, or trap).
     * @param {number} row
     * @param {number} col
     * @param {string} type
     * @returns {boolean}
     */
    setTileType(row, col, type) {
      const tile = this.getTile(row, col);
      if (!tile || !Object.values(TILE_TYPES).includes(type)) {
        return false;
      }
      tile.type = type;
      return true;
    }

    /**
     * Returns the internal tile type without altering its hidden display state.
     * @param {number} row
     * @param {number} col
     * @returns {string|null}
     */
    getTileType(row, col) {
      const tile = this.getTile(row, col);
      return tile ? tile.type : null;
    }

    /**
     * Checks internally whether the tile at (row, col) is safe.
     * @param {number} row
     * @param {number} col
     * @returns {boolean}
     */
    isSafeTile(row, col) {
      return this.getTileType(row, col) === TILE_TYPES.SAFE;
    }

    /**
     * Checks internally whether the tile at (row, col) is a trap.
     * @param {number} row
     * @param {number} col
     * @returns {boolean}
     */
    isTrapTile(row, col) {
      return this.getTileType(row, col) === TILE_TYPES.TRAP;
    }

    /**
     * Returns orthogonal in-bounds neighbor tiles for (row, col).
     * @param {number} row
     * @param {number} col
     * @returns {Array<object>}
     */
    getNeighbors(row, col) {
      const neighbors = [];
      for (const dir of ORTHOGONAL_DIRS) {
        const tile = this.getTile(row + dir.dr, col + dir.dc);
        if (tile) {
          neighbors.push(tile);
        }
      }
      return neighbors;
    }

    /**
     * Stores a defensive copy of the generated guaranteed safe path.
     * @param {Array<{ row: number, col: number }>} path
     */
    setSafePath(path) {
      this._safePath = Array.isArray(path)
        ? path.map((step) => Object.freeze({ row: step.row, col: step.col }))
        : [];
    }

    /**
     * Returns a copy of the guaranteed Start-to-Destination safe path.
     * @returns {Array<{ row: number, col: number }>}
     */
    getSafePath() {
      return this._safePath.slice();
    }

    /**
     * Verifies via BFS that at least one orthogonal path of SAFE tiles
     * connects the Start anchor tile to the Destination anchor tile.
     * @returns {boolean}
     */
    hasValidSafePath() {
      const startTile = this.getTile(this.start.row, this.start.col);
      const goalTile = this.getTile(this.destination.row, this.destination.col);

      if (
        !startTile ||
        !goalTile ||
        startTile.type !== TILE_TYPES.SAFE ||
        goalTile.type !== TILE_TYPES.SAFE
      ) {
        return false;
      }

      const visited = new Set([startTile.id]);
      const queue = [startTile];

      while (queue.length > 0) {
        const current = queue.shift();
        if (current.row === goalTile.row && current.col === goalTile.col) {
          return true;
        }

        for (const neighbor of this.getNeighbors(current.row, current.col)) {
          if (neighbor.type === TILE_TYPES.SAFE && !visited.has(neighbor.id)) {
            visited.add(neighbor.id);
            queue.push(neighbor);
          }
        }
      }

      return false;
    }

    /**
     * Counts safe, trap, and floor tiles currently assigned in the grid.
     * @returns {{ total: number, safe: number, trap: number, floor: number }}
     */
    getTileCounts() {
      let safe = 0;
      let trap = 0;
      let floor = 0;

      this.forEachTile((tile) => {
        if (tile.type === TILE_TYPES.SAFE) safe += 1;
        else if (tile.type === TILE_TYPES.TRAP) trap += 1;
        else floor += 1;
      });

      return { total: this.rows * this.cols, safe, trap, floor };
    }

    /**
     * Resets all tiles back to hidden default floor state.
     */
    reset() {
      this._safePath = [];
      for (let r = 0; r < this.rows; r += 1) {
        for (let c = 0; c < this.cols; c += 1) {
          this.tiles[r][c].type = TILE_TYPES.FLOOR;
          this.tiles[r][c].state = TILE_STATES.DEFAULT;
        }
      }
    }

    /**
     * Iterates over every tile in row-major order.
     * @param {(tile: object) => void} callback
     */
    forEachTile(callback) {
      for (let r = 0; r < this.rows; r += 1) {
        for (let c = 0; c < this.cols; c += 1) {
          callback(this.tiles[r][c]);
        }
      }
    }
  }

  TileMemory.TILE_TYPES = TILE_TYPES;
  TileMemory.TILE_STATES = TILE_STATES;
  TileMemory.BoardGrid = BoardGrid;
})(window);
