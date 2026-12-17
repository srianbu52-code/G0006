(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Application shell controller managing screens, board generation,
   * memory preview/countdown flow, canvas sizing, and level UI.
   */
  class TileMemoryApp {
    constructor() {
      this.activeLevel = TileMemory.getLevelById(1);
      this.tileGenerator = new TileMemory.TileGenerator();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.currentScreen = "menu";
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

      this.hudManager.init(this.activeLevel);
      this.canvasManager.init();
    }

    /**
     * Transitions from the Main Menu to the Game Screen, sizes the canvas,
     * and starts the safe-path memory preview + 3, 2, 1 countdown.
     */
    openGameScreen() {
      this.currentScreen = "game";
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
      const showSafePathTrace =
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.PREVIEW;

      this.renderer.render(
        {
          width: this.canvasManager.width,
          height: this.canvasManager.height,
        },
        this.boardGrid,
        { showSafePathTrace }
      );
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = new TileMemoryApp();
    app.init();
    TileMemory.app = app;
  });
})(window);
