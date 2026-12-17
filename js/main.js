(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Application shell controller managing screens, board generation,
   * memory preview/countdown flow, tile-click interaction, and rendering.
   */
  class TileMemoryApp {
    constructor() {
      this.activeLevel = TileMemory.getLevelById(1);
      this.tileGenerator = new TileMemory.TileGenerator();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.tileInteraction = new TileMemory.TileInteraction();
      this.currentScreen = "menu";
      this.hoveredTileId = null;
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
     * Initializes DOM references, canvas observer, renderer, preview flow, and HUD controls.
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
     * Validates and processes player tile clicks during active gameplay.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     */
    _handleCanvasClick(event, canvas) {
      if (this.currentScreen !== "game" || !this.renderer || !this.previewController) {
        return;
      }

      const point = this._getCanvasPoint(event, canvas);
      const tile = this.renderer.getTileAtPoint(point.x, point.y, this.boardGrid);
      const result = this.tileInteraction.selectTile(
        tile,
        this.boardGrid,
        this.previewController.phase
      );

      this.hudManager.updateInteractionFeedback(
        {
          moves: this.tileInteraction.moves,
          score: this.tileInteraction.score,
        },
        result
      );

      if (result.accepted) {
        this._updateHoverCursor(canvas, tile);
        this.render();
      }
    }

    /**
     * Updates hover highlight and pointer cursor for valid selectable tiles.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     */
    _handleCanvasHover(event, canvas) {
      if (this.currentScreen !== "game" || !this.renderer || !this.previewController) {
        return;
      }

      if (this.previewController.phase !== TileMemory.GAME_PHASES.ACTIVE) {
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
     * Updates hoveredTileId and canvas cursor based on whether tile is a valid move.
     * @param {HTMLCanvasElement} canvas
     * @param {object|null} tile
     * @returns {boolean} True if hoveredTileId changed.
     */
    _updateHoverCursor(canvas, tile) {
      const validIds = this.tileInteraction.getValidNextTileIds(this.boardGrid);
      const nextHoveredId = tile && validIds.has(tile.id) ? tile.id : null;

      canvas.style.cursor = nextHoveredId ? "pointer" : "default";

      if (nextHoveredId !== this.hoveredTileId) {
        this.hoveredTileId = nextHoveredId;
        return true;
      }
      return false;
    }

    /**
     * Transitions from the Main Menu to the Game Screen, sizes the canvas,
     * and starts the safe-path memory preview + 3, 2, 1 countdown.
     */
    openGameScreen() {
      this.currentScreen = "game";
      this.tileInteraction.reset();
      this.hoveredTileId = null;
      this.hudManager.updateActiveLevel(this.activeLevel);
      this.hudManager.showGameScreen();

      // Re-measure canvas once the Game Screen container becomes visible,
      // then start the preview for the prepared BoardGrid without altering its path.
      global.requestAnimationFrame(() => {
        if (this.canvasManager) {
          this.canvasManager.resize();
        }
        this.previewController.start(this.boardGrid);
      });
    }

    /**
     * Returns from the Game Screen back to the Main Menu and stops pending timers.
     */
    openMenuScreen() {
      this.currentScreen = "menu";
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hudManager.showMenuScreen();
    }

    /**
     * Switches the active level configuration, generates a valid board,
     * and runs the preview + countdown if currently on the Game Screen.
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
      this.hudManager.updateActiveLevel(this.activeLevel);

      if (this.currentScreen === "game") {
        this.previewController.start(this.boardGrid);
      }
    }

    /**
     * Generates a fresh board for the current level and runs its preview + countdown.
     */
    restartLevel() {
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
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
        this.tileInteraction.beginAttempt();
      }

      if (this.hudManager) {
        this.hudManager.updatePhaseState(snapshot, this.activeLevel);
      }
      if (this.currentScreen === "game") {
        this.render();
      }
    }

    /**
     * Draws the current BoardGrid onto the responsive 2D canvas.
     */
    render() {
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
