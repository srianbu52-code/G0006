(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const ARROW_DELTAS = Object.freeze({
    ArrowUp: Object.freeze({ dr: -1, dc: 0 }),
    ArrowDown: Object.freeze({ dr: 1, dc: 0 }),
    ArrowLeft: Object.freeze({ dr: 0, dc: -1 }),
    ArrowRight: Object.freeze({ dr: 0, dc: 1 }),
  });

  /**
   * Application shell controller managing screens, board generation,
   * memory preview/countdown flow, mouse/keyboard movement, character animation, and rendering.
   */
  class TileMemoryApp {
    constructor() {
      this.activeLevel = TileMemory.getLevelById(1);
      this.tileGenerator = new TileMemory.TileGenerator();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.tileInteraction = new TileMemory.TileInteraction();
      this.playerCharacter = new TileMemory.PlayerCharacter();
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);

      this.currentScreen = "menu";
      this.hoveredTileId = null;
      this._animRafId = null;
      this.canvasManager = null;
      this.renderer = null;
      this.hudManager = null;
      this.previewController = null;
    }

    /**
     * Builds a BoardGrid for the given level and populates hidden safe/trap tiles
     * with a guaranteed reachable path from Start to Destination.
     * @param {object} level
     * @returns {object}
     */
    _createPopulatedBoard(level) {
      const board = new TileMemory.BoardGrid(level);
      return this.tileGenerator.populateBoard(board);
    }

    /**
     * Initializes DOM references, canvas observer, renderer, preview flow, and input controls.
     */
    init() {
      const canvas = document.getElementById("game-canvas");
      const wrapper = document.getElementById("canvas-wrapper");

      this.canvasManager = new TileMemory.CanvasManager(canvas, wrapper, () => {
        this.render();
      });

      this.renderer = new TileMemory.Renderer(this.canvasManager.ctx);

      this.hudManager = new TileMemory.HudManager({
        levels: TileMemory.LEVELS,
        getLevelMetrics: TileMemory.getLevelMetrics,
        onLevelSelect: (levelId) => this.selectLevel(levelId),
        onStartGame: () => this.openGameScreen(),
        onReturnToMenu: () => this.openMenuScreen(),
        onRestartLevel: () => this.restartLevel(),
      });

      this.previewController = new TileMemory.PreviewController({
        onStateChange: (snapshot) => this._handlePhaseChange(snapshot),
      });

      this._bindCanvasEvents(canvas);
      this._bindKeyboardEvents(canvas);
      this.hudManager.init(this.activeLevel);
      this.canvasManager.init();
    }

    /**
     * Binds pointer click and hover listeners on the 2D canvas.
     * @param {HTMLCanvasElement} canvas
     */
    _bindCanvasEvents(canvas) {
      if (!canvas) return;

      canvas.addEventListener("click", (event) => {
        this._handleCanvasClick(event, canvas);
      });

      canvas.addEventListener("mousemove", (event) => {
        this._handleCanvasHover(event, canvas);
      });

      canvas.addEventListener("mouseleave", () => {
        if (this.hoveredTileId !== null) {
          this.hoveredTileId = null;
          canvas.style.cursor = "default";
          if (this.currentScreen === "game") {
            this.render();
          }
        }
      });
    }

    /**
     * Binds keyboard arrow key navigation on the Game Screen.
     * @param {HTMLCanvasElement} canvas
     */
    _bindKeyboardEvents(canvas) {
      document.addEventListener("keydown", (event) => {
        const delta = ARROW_DELTAS[event.key];
        if (!delta || this.currentScreen !== "game") {
          return;
        }

        // Prevent arrow keys from scrolling the page while on the Game Screen.
        event.preventDefault();

        if (event.repeat) {
          return;
        }

        this._handleArrowMove(delta, canvas);
      });
    }

    /**
     * Translates a pointer event to logical canvas coordinates.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     * @returns {{ x: number, y: number }}
     */
    _getCanvasPoint(event, canvas) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    }

    /**
     * Processes a mouse click onto the board grid.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     */
    _handleCanvasClick(event, canvas) {
      if (this.currentScreen !== "game" || !this.renderer || !this.previewController) {
        return;
      }

      const point = this._getCanvasPoint(event, canvas);
      const tile = this.renderer.getTileAtPoint(point.x, point.y, this.boardGrid);
      this._attemptMoveToTile(tile, canvas);
    }

    /**
     * Processes a keyboard arrow key move relative to currentPos.
     * @param {{ dr: number, dc: number }} delta
     * @param {HTMLCanvasElement} canvas
     */
    _handleArrowMove(delta, canvas) {
      if (
        !this.previewController ||
        this.previewController.phase !== TileMemory.GAME_PHASES.ACTIVE ||
        !this.tileInteraction.currentPos
      ) {
        return;
      }

      const targetRow = this.tileInteraction.currentPos.row + delta.dr;
      const targetCol = this.tileInteraction.currentPos.col + delta.dc;
      const tile = this.boardGrid.getTile(targetRow, targetCol);
      this._attemptMoveToTile(tile, canvas);
    }

    /**
     * Unified movement pipeline shared by mouse clicks and arrow keys.
     * Validates grid adjacency, blocks moves during animation, and animates only safe tiles.
     * @param {object|null} tile
     * @param {HTMLCanvasElement} canvas
     */
    _attemptMoveToTile(tile, canvas) {
      const result = this.tileInteraction.selectTile(
        tile,
        this.boardGrid,
        this.previewController.phase,
        performance.now(),
        this.playerCharacter.isMoving()
      );

      this.hudManager.updateInteractionFeedback(
        {
          moves: this.tileInteraction.moves,
          score: this.tileInteraction.score,
        },
        result
      );

      if (result.accepted) {
        if (result.outcome === "safe" || result.outcome === "goal") {
          this.playerCharacter.moveTo(result.tile.row, result.tile.col);
        }
        this._updateHoverCursor(canvas, tile);
        this.render();
      }
    }

    /**
     * Updates hover highlight and pointer cursor for valid neighboring tiles.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     */
    _handleCanvasHover(event, canvas) {
      if (this.currentScreen !== "game" || !this.renderer || !this.previewController) {
        return;
      }

      if (
        this.previewController.phase !== TileMemory.GAME_PHASES.ACTIVE ||
        this.playerCharacter.isMoving()
      ) {
        if (this.hoveredTileId !== null || canvas.style.cursor !== "default") {
          this.hoveredTileId = null;
          canvas.style.cursor = "default";
        }
        return;
      }

      const point = this._getCanvasPoint(event, canvas);
      const tile = this.renderer.getTileAtPoint(point.x, point.y, this.boardGrid);
      const changed = this._updateHoverCursor(canvas, tile);

      if (changed) {
        this.render();
      }
    }

    /**
     * Updates hoveredTileId and canvas cursor based on strict orthogonal adjacency.
     * @param {HTMLCanvasElement} canvas
     * @param {object|null} tile
     * @returns {boolean} True if hoveredTileId changed.
     */
    _updateHoverCursor(canvas, tile) {
      const { ATTEMPT_STATUS } = TileMemory;
      const canSelect =
        this.tileInteraction.status === ATTEMPT_STATUS.PLAYING &&
        !this.playerCharacter.isMoving() &&
        this.tileInteraction.isOrthogonalNeighbor(tile);

      if (canvas) {
        canvas.style.cursor = canSelect ? "pointer" : "default";
      }

      const nextHoveredId = canSelect ? tile.id : null;
      if (nextHoveredId !== this.hoveredTileId) {
        this.hoveredTileId = nextHoveredId;
        return true;
      }
      return false;
    }

    /**
     * Starts the 60fps animation loop for character idle bobbing and tile movement.
     */
    _startRenderLoop() {
      if (this._animRafId !== null) {
        return;
      }
      const tick = (nowMs) => {
        if (this.currentScreen !== "game") {
          this._animRafId = null;
          return;
        }
        this.playerCharacter.update(nowMs);
        this.render(nowMs);
        this._animRafId = global.requestAnimationFrame(tick);
      };
      this._animRafId = global.requestAnimationFrame(tick);
    }

    /**
     * Stops the animation loop when leaving the Game Screen.
     */
    _stopRenderLoop() {
      if (this._animRafId !== null) {
        global.cancelAnimationFrame(this._animRafId);
        this._animRafId = null;
      }
    }

    /**
     * Transitions from the Main Menu to the Game Screen, places character at start,
     * sizes the canvas, and starts the memory preview + 3, 2, 1 countdown.
     */
    openGameScreen() {
      this.currentScreen = "game";
      this.tileInteraction.reset();
      this.hoveredTileId = null;
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);
      this.hudManager.showGameScreen();

      // Re-measure canvas once the Game Screen container becomes visible,
      // then start the preview and character animation loop.
      global.requestAnimationFrame(() => {
        if (this.canvasManager) {
          this.canvasManager.resize();
        }
        this.previewController.start(this.boardGrid);
        this._startRenderLoop();
      });
    }

    /**
     * Returns from the Game Screen back to the Main Menu and stops pending timers.
     */
    openMenuScreen() {
      this.currentScreen = "menu";
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this._stopRenderLoop();
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hudManager.showMenuScreen();
    }

    /**
     * Switches the active level configuration, generates a valid board,
     * places the character at the starting tile, and runs preview if on Game Screen.
     * @param {number} levelId
     */
    selectLevel(levelId) {
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this.activeLevel = TileMemory.getLevelById(levelId);
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);

      if (this.currentScreen === "game") {
        this.previewController.start(this.boardGrid);
      }
    }

    /**
     * Generates a fresh board for the current level, resets the character to start,
     * and runs its preview + countdown.
     */
    restartLevel() {
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);

      if (this.currentScreen === "game") {
        this.previewController.start(this.boardGrid);
      }
    }

    /**
     * Handles phase transitions from PreviewController and refreshes UI + canvas.
     * @param {object} snapshot
     */
    _handlePhaseChange(snapshot) {
      if (snapshot.phase === TileMemory.GAME_PHASES.ACTIVE) {
        this.tileInteraction.beginAttempt(this.boardGrid);
        this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      }

      if (this.hudManager) {
        this.hudManager.updatePhaseState(snapshot, this.activeLevel);
      }
      if (this.currentScreen === "game") {
        this.render();
      }
    }

    /**
     * Draws the current BoardGrid and player character onto the responsive 2D canvas.
     * @param {number} [timeMs]
     */
    render(timeMs = performance.now()) {
      if (!this.renderer || !this.canvasManager || !this.boardGrid) return;
      const isPreview =
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.PREVIEW;
      const isActive =
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.ACTIVE;

      this.renderer.render(
        {
          width: this.canvasManager.width,
          height: this.canvasManager.height,
        },
        this.boardGrid,
        {
          showSafePathTrace: isPreview,
          validTileIds: isActive
            ? this.tileInteraction.getValidNextTileIds(this.boardGrid)
            : null,
          hoveredTileId: isActive ? this.hoveredTileId : null,
          currentPos: isActive ? this.tileInteraction.currentPos : null,
          playerCharacter: this.playerCharacter,
          timeMs,
        }
      );
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = new TileMemoryApp();
    app.init();
    TileMemory.app = app;
  });
})(window);
