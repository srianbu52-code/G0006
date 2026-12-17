(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Formats seconds as MM:SS for the HUD timer display.
   * @param {number} totalSeconds
   * @returns {string}
   */
  function formatTime(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  /**
   * Manages the HUD metrics, 5-level selector, specs panel, and ready overlay.
   */
  class HudManager {
    /**
     * @param {{
     *   levels: readonly object[],
     *   getLevelMetrics: (level: object) => { totalTiles: number, totalPairs: number },
     *   onLevelSelect: (levelId: number) => void
     * }} options
     */
    constructor(options) {
      this.levels = options.levels;
      this.getLevelMetrics = options.getLevelMetrics;
      this.onLevelSelect = options.onLevelSelect;

      this.elements = {
        hudLevel: document.getElementById("hud-level"),
        hudDifficulty: document.getElementById("hud-difficulty"),
        hudGrid: document.getElementById("hud-grid"),
        hudScore: document.getElementById("hud-score"),
        hudMoves: document.getElementById("hud-moves"),
        hudTime: document.getElementById("hud-time"),
        stageOverlay: document.getElementById("stage-overlay"),
        overlayBadge: document.getElementById("overlay-badge"),
        overlayTitle: document.getElementById("overlay-title"),
        overlayMeta: document.getElementById("overlay-meta"),
        btnTogglePreview: document.getElementById("btn-toggle-preview"),
        btnResetView: document.getElementById("btn-reset-view"),
        levelList: document.getElementById("level-list"),
        specGrid: document.getElementById("spec-grid"),
        specPairs: document.getElementById("spec-pairs"),
        specPreview: document.getElementById("spec-preview"),
        specTime: document.getElementById("spec-time"),
      };

      this._levelButtons = new Map();
    }

    /**
     * Builds the level selector list, binds UI events, and displays the initial level.
     * @param {object} initialLevel
     */
    init(initialLevel) {
      this._renderLevelList();
      this._bindEvents();
      this.updateActiveLevel(initialLevel);
    }

    /**
     * Populates the 5 prepared level buttons in the sidebar.
     */
    _renderLevelList() {
      const container = this.elements.levelList;
      if (!container) return;

      container.innerHTML = "";
      this._levelButtons.clear();

      this.levels.forEach((level) => {
        const { totalPairs } = this.getLevelMetrics(level);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "level-item";
        button.dataset.levelId = String(level.id);
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", "false");

        const main = document.createElement("span");
        main.className = "level-item-main";

        const title = document.createElement("span");
        title.className = "level-item-title";
        title.textContent = `Level ${level.id}: ${level.name}`;

        const sub = document.createElement("span");
        sub.className = "level-item-sub";
        sub.textContent = `${level.rows} × ${level.cols} • ${totalPairs} Pairs`;

        main.appendChild(title);
        main.appendChild(sub);

        const pill = document.createElement("span");
        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;

        button.appendChild(main);
        button.appendChild(pill);

        button.addEventListener("click", () => {
          if (typeof this.onLevelSelect === "function") {
            this.onLevelSelect(level.id);
          }
        });

        container.appendChild(button);
        this._levelButtons.set(level.id, button);
      });
    }

    /**
     * Wires overlay inspection and reset buttons.
     */
    _bindEvents() {
      if (this.elements.btnTogglePreview) {
        this.elements.btnTogglePreview.addEventListener("click", () => {
          this.setOverlayVisible(false);
        });
      }

      if (this.elements.btnResetView) {
        this.elements.btnResetView.addEventListener("click", () => {
          this.setOverlayVisible(true);
        });
      }
    }

    /**
     * Shows or hides the stage overlay over the canvas.
     * @param {boolean} visible
     */
    setOverlayVisible(visible) {
      if (!this.elements.stageOverlay) return;
      this.elements.stageOverlay.classList.toggle("is-hidden", !visible);
    }

    /**
     * Updates HUD, overlay, sidebar specs, and active level button state.
     * @param {object} level
     */
    updateActiveLevel(level) {
      const { totalTiles, totalPairs } = this.getLevelMetrics(level);
      const totalLevels = this.levels.length;

      if (this.elements.hudLevel) {
        this.elements.hudLevel.textContent = `${level.id} / ${totalLevels}`;
      }
      if (this.elements.hudDifficulty) {
        this.elements.hudDifficulty.textContent = level.difficulty;
      }
      if (this.elements.hudGrid) {
        this.elements.hudGrid.textContent = `${level.rows} × ${level.cols}`;
      }
      if (this.elements.hudScore) {
        this.elements.hudScore.textContent = "0";
      }
      if (this.elements.hudMoves) {
        this.elements.hudMoves.textContent = "0";
      }
      if (this.elements.hudTime) {
        this.elements.hudTime.textContent = formatTime(level.timeLimitSec);
      }

      if (this.elements.overlayBadge) {
        this.elements.overlayBadge.textContent = `Level ${level.id} • ${level.difficulty}`;
      }
      if (this.elements.overlayTitle) {
        this.elements.overlayTitle.textContent = level.name;
      }
      if (this.elements.overlayMeta) {
        this.elements.overlayMeta.textContent = `${level.rows} × ${level.cols} Grid • ${totalPairs} Pairs • ${level.timeLimitSec}s Limit`;
      }

      if (this.elements.specGrid) {
        this.elements.specGrid.textContent = `${level.rows} × ${level.cols} (${totalTiles} tiles)`;
      }
      if (this.elements.specPairs) {
        this.elements.specPairs.textContent = `${totalPairs} pairs`;
      }
      if (this.elements.specPreview) {
        this.elements.specPreview.textContent = `${(level.previewMs / 1000).toFixed(1)}s`;
      }
      if (this.elements.specTime) {
        this.elements.specTime.textContent = `${level.timeLimitSec}s`;
      }

      this._levelButtons.forEach((btn, id) => {
        const isActive = id === level.id;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-checked", isActive ? "true" : "false");
      });
    }
  }

  TileMemory.HudManager = HudManager;
})(window);
