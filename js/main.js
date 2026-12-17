(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Application shell controller that wires canvas sizing, rendering, and level UI.
   */
  class TileMemoryApp {
    constructor() {
      this.activeLevel = TileMemory.getLevelById(1);
      this.canvasManager = null;
      this.renderer = null;
      this.hudManager = null;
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
      });

      this.hudManager.init(this.activeLevel);
      this.canvasManager.init();
      this.render();
    }

    /**
     * Switches the prepared active level configuration and redraws the stage.
     * @param {number} levelId
     */
    selectLevel(levelId) {
      this.activeLevel = TileMemory.getLevelById(levelId);
      this.hudManager.updateActiveLevel(this.activeLevel);
      this.render();
    }

    /**
     * Draws the current level layout onto the responsive 2D canvas.
     */
    render() {
      if (!this.renderer || !this.canvasManager) return;
      this.renderer.render(
        {
          width: this.canvasManager.width,
          height: this.canvasManager.height,
        },
        this.activeLevel
      );
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const app = new TileMemoryApp();
    app.init();
    TileMemory.app = app;
  });
})(window);
