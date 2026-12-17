(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Application shell controller managing screens, board generation, canvas sizing, and level UI.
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
     * Initializes DOM references, canvas observer, renderer, and HUD controls.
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
      });

      this.hudManager.init(this.activeLevel);
      this.canvasManager.init();
    }

    /**
     * Transitions from the Main Menu to the Game Screen and sizes the canvas.
     */
    openGameScreen() {
      this.currentScreen = "game";
      this.hudManager.showGameScreen();

      // Re-measure canvas once the Game Screen container becomes visible.
      global.requestAnimationFrame(() => {
        if (this.canvasManager) {
          this.canvasManager.resize();
          this.render();
        }
      });
    }

    /**
     * Returns from the Game Screen back to the Main Menu.
     */
    openMenuScreen() {
      this.currentScreen = "menu";
      this.hudManager.showMenuScreen();
    }

    /**
     * Switches the active level configuration, generates a valid board, and updates UI + canvas.
     * @param {number} levelId
     */
    selectLevel(levelId) {
      this.activeLevel = TileMemory.getLevelById(levelId);
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.hudManager.updateActiveLevel(this.activeLevel);
      if (this.currentScreen === "game") {
        this.render();
      }
    }

    /**
     * Draws the current BoardGrid onto the responsive 2D canvas.
     */
    render() {
      if (!this.renderer || !this.canvasManager || !this.boardGrid) return;
      this.renderer.render(
        {
          width: this.canvasManager.width,
          height: this.canvasManager.height,
        },
        this.boardGrid
      );
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = new TileMemoryApp();
    app.init();
    TileMemory.app = app;
  });
})(window);
