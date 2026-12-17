(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Supported tile classifications for future safe-path & trap gameplay.
   */
  const TILE_TYPES = Object.freeze({
    FLOOR: "floor",
    SAFE: "safe",
    TRAP: "trap",
  });

  /**
   * Supported visual/gameplay states for individual board tiles.
   */
  const TILE_STATES = Object.freeze({
    DEFAULT: "default",
    REVEALED: "revealed",
    VISITED: "visited",
    TRIGGERED: "triggered",
  });

  /**
   * Represents the responsive 2D floor tile grid for a level,
   * including opposite-side Start and Destination anchors and
   * structured slots prepared for safe and trap tiles.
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
    }

    /**
     * Builds the initial row-major tile matrix.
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
     * Assigns a tile type (floor, safe, or trap) for future gameplay setup.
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
     * Resets all tiles back to default floor state.
     */
    reset() {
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
