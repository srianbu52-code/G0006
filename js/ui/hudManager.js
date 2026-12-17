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
   * Manages Main Menu navigation, modals, HUD metrics, and 5-level selectors.
   */
  class HudManager {
    /**
     * @param {{
     *   levels: readonly object[],
     *   getLevelMetrics: (level: object) => { totalTiles: number, safeCount: number, trapCount: number },
     *   onLevelSelect: (levelId: number) => void,
     *   onStartGame: () => void,
     *   onReturnToMenu: () => void,
     *   onRestartLevel?: () => void
     * }} options
     */
    constructor(options) {
      this.levels = options.levels;
      this.getLevelMetrics = options.getLevelMetrics;
      this.onLevelSelect = options.onLevelSelect;
      this.onStartGame = options.onStartGame;
      this.onReturnToMenu = options.onReturnToMenu;
      this.onRestartLevel = options.onRestartLevel;

      this.elements = {
        mainMenu: document.getElementById("main-menu"),
        gameScreen: document.getElementById("game-screen"),
        btnPlay: document.getElementById("btn-play"),
        btnLevelSelect: document.getElementById("btn-level-select"),
        btnHowToPlay: document.getElementById("btn-how-to-play"),
        btnBackMenu: document.getElementById("btn-back-menu"),
        btnRestartLevel: document.getElementById("btn-restart-level"),
        btnPlaySelected: document.getElementById("btn-play-selected"),
        menuPlaySub: document.getElementById("menu-play-sub"),
        modalLevels: document.getElementById("modal-levels"),
        modalHowToPlay: document.getElementById("modal-how-to-play"),
        modalLevelGrid: document.getElementById("modal-level-grid"),
        hudLevel: document.getElementById("hud-level"),
        hudDifficulty: document.getElementById("hud-difficulty"),
        hudGrid: document.getElementById("hud-grid"),
        hudScore: document.getElementById("hud-score"),
        hudMoves: document.getElementById("hud-moves"),
        hudTime: document.getElementById("hud-time"),
        boardStatusPill: document.getElementById("board-status-pill"),
        boardStatusText: document.getElementById("board-status-text"),
        previewProgressTrack: document.getElementById("preview-progress-track"),
        previewProgressFill: document.getElementById("preview-progress-fill"),
        countdownOverlay: document.getElementById("countdown-overlay"),
        countdownNumber: document.getElementById("countdown-number"),
        levelList: document.getElementById("level-list"),
        specGrid: document.getElementById("spec-grid"),
        specPairs: document.getElementById("spec-pairs"),
        specPreview: document.getElementById("spec-preview"),
        specTime: document.getElementById("spec-time"),
      };

      this._sidebarButtons = new Map();
      this._modalCards = new Map();
    }

    /**
     * Builds the level selectors, binds UI events, and displays the initial level.
     * @param {object} initialLevel
     */
    init(initialLevel) {
      this._renderSidebarLevels();
      this._renderModalLevels();
      this._bindEvents();
      this.updateActiveLevel(initialLevel);
      this.showMenuScreen();
    }

    /**
     * Populates the 5 prepared level buttons in the game screen sidebar.
     */
    _renderSidebarLevels() {
      const container = this.elements.levelList;
      if (!container) return;

      container.innerHTML = "";
      this._sidebarButtons.clear();

      this.levels.forEach((level) => {
        const { totalTiles } = this.getLevelMetrics(level);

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
        sub.textContent = `${level.rows} × ${level.cols} • ${totalTiles} Tiles`;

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
        this._sidebarButtons.set(level.id, button);
      });
    }

    /**
     * Populates the Level Selection modal grid from the 5 prepared levels.
     */
    _renderModalLevels() {
      const container = this.elements.modalLevelGrid;
      if (!container) return;

      container.innerHTML = "";
      this._modalCards.clear();

      this.levels.forEach((level) => {
        const { totalTiles, safeCount, trapCount } = this.getLevelMetrics(level);

        const card = document.createElement("button");
        card.type = "button";
        card.className = "modal-level-card";
        card.dataset.levelId = String(level.id);

        const top = document.createElement("div");
        top.className = "modal-level-top";

        const name = document.createElement("span");
        name.className = "modal-level-name";
        name.textContent = `Level ${level.id}: ${level.name}`;

        const pill = document.createElement("span");
        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;

        top.appendChild(name);
        top.appendChild(pill);

        const meta = document.createElement("span");
        meta.className = "modal-level-meta";
        meta.textContent = `${level.rows} × ${level.cols} (${totalTiles} tiles) • ${safeCount} Safe / ${trapCount} Traps • ${level.timeLimitSec}s`;

        card.appendChild(top);
        card.appendChild(meta);

        card.addEventListener("click", () => {
          if (typeof this.onLevelSelect === "function") {
            this.onLevelSelect(level.id);
          }
        });

        card.addEventListener("dblclick", () => {
          if (typeof this.onLevelSelect === "function") {
            this.onLevelSelect(level.id);
          }
          this.closeAllModals();
          if (typeof this.onStartGame === "function") {
            this.onStartGame();
          }
        });

        container.appendChild(card);
        this._modalCards.set(level.id, card);
      });
    }

    /**
     * Wires Main Menu, modal, and Game Screen navigation buttons.
     */
    _bindEvents() {
      if (this.elements.btnPlay) {
        this.elements.btnPlay.addEventListener("click", () => {
          if (typeof this.onStartGame === "function") {
            this.onStartGame();
          }
        });
      }

      if (this.elements.btnLevelSelect) {
        this.elements.btnLevelSelect.addEventListener("click", () => {
          this.openModal(this.elements.modalLevels);
        });
      }

      if (this.elements.btnHowToPlay) {
        this.elements.btnHowToPlay.addEventListener("click", () => {
          this.openModal(this.elements.modalHowToPlay);
        });
      }

      if (this.elements.btnPlaySelected) {
        this.elements.btnPlaySelected.addEventListener("click", () => {
          this.closeAllModals();
          if (typeof this.onStartGame === "function") {
            this.onStartGame();
          }
        });
      }

      if (this.elements.btnBackMenu) {
        this.elements.btnBackMenu.addEventListener("click", () => {
          if (typeof this.onReturnToMenu === "function") {
            this.onReturnToMenu();
          }
        });
      }

      if (this.elements.btnRestartLevel) {
        this.elements.btnRestartLevel.addEventListener("click", () => {
          if (typeof this.onRestartLevel === "function") {
            this.onRestartLevel();
          }
        });
      }

      document.querySelectorAll("[data-close-modal]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.closeAllModals();
        });
      });

      [this.elements.modalLevels, this.elements.modalHowToPlay].forEach((backdrop) => {
        if (!backdrop) return;
        backdrop.addEventListener("click", (event) => {
          if (event.target === backdrop) {
            this.closeAllModals();
          }
        });
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          this.closeAllModals();
        }
      });
    }

    /**
     * Shows the Main Menu and hides the Game Screen.
     */
    showMenuScreen() {
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.remove("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "false");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.add("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "true");
      }
    }

    /**
     * Shows the Game Screen and hides the Main Menu.
     */
    showGameScreen() {
      this.closeAllModals();
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.add("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.remove("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "false");
      }
    }

    /**
     * Opens a modal dialog while closing any other open dialog.
     * @param {HTMLElement|null} modalElement
     */
    openModal(modalElement) {
      this.closeAllModals();
      if (!modalElement) return;
      modalElement.classList.remove("is-hidden");
      modalElement.setAttribute("aria-hidden", "false");
    }

    /**
     * Closes all open modals.
     */
    closeAllModals() {
      [this.elements.modalLevels, this.elements.modalHowToPlay].forEach((modal) => {
        if (!modal) return;
        modal.classList.add("is-hidden");
        modal.setAttribute("aria-hidden", "true");
      });
    }

    /**
     * Syncs Main Menu Play subtitle, HUD, sidebar specs, and active level cards.
     * @param {object} level
     */
    updateActiveLevel(level) {
      const { totalTiles, safeCount, trapCount } = this.getLevelMetrics(level);
      const totalLevels = this.levels.length;

      if (this.elements.menuPlaySub) {
        this.elements.menuPlaySub.textContent = `Level ${level.id} • ${level.name} (${level.rows} × ${level.cols})`;
      }

      if (this.elements.btnPlaySelected) {
        this.elements.btnPlaySelected.textContent = `Play Level ${level.id}`;
      }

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

      if (this.elements.boardStatusText) {
        this.elements.boardStatusText.textContent = `Level ${level.id} (${level.name}) • Ready`;
      }

      if (this.elements.specGrid) {
        this.elements.specGrid.textContent = `${level.rows} × ${level.cols} (${totalTiles} tiles)`;
      }
      if (this.elements.specPairs) {
        this.elements.specPairs.textContent = `${safeCount} safe • ${trapCount} traps`;
      }
      if (this.elements.specPreview) {
        this.elements.specPreview.textContent = `${(level.previewMs / 1000).toFixed(1)}s`;
      }
      if (this.elements.specTime) {
        this.elements.specTime.textContent = `${level.timeLimitSec}s`;
      }

      this._sidebarButtons.forEach((btn, id) => {
        const isActive = id === level.id;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-checked", isActive ? "true" : "false");
      });

      this._modalCards.forEach((card, id) => {
        card.classList.toggle("is-active", id === level.id);
      });
    }

    /**
     * Updates the preview progress bar, countdown overlay, and status pill
     * based on the active PreviewController phase snapshot.
     * @param {{
     *   phase: string,
     *   countdownValue: number|null,
     *   previewRemainingMs: number,
     *   previewTotalMs: number
     * }} snapshot
     * @param {object} level
     */
    updatePhaseState(snapshot, level) {
      const { GAME_PHASES } = TileMemory;
      const { phase, countdownValue, previewRemainingMs, previewTotalMs } = snapshot;

      const isCountdown = phase === GAME_PHASES.COUNTDOWN && countdownValue !== null;
      if (this.elements.countdownOverlay) {
        this.elements.countdownOverlay.classList.toggle("is-hidden", !isCountdown);
        this.elements.countdownOverlay.setAttribute(
          "aria-hidden",
          isCountdown ? "false" : "true"
        );
      }
      if (isCountdown && this.elements.countdownNumber) {
        this.elements.countdownNumber.textContent = String(countdownValue);
      }

      const isPreview = phase === GAME_PHASES.PREVIEW;
      if (this.elements.previewProgressTrack) {
        this.elements.previewProgressTrack.classList.toggle("is-hidden", !isPreview);
      }
      if (isPreview && this.elements.previewProgressFill) {
        const ratio = previewTotalMs > 0 ? Math.max(0, Math.min(1, previewRemainingMs / previewTotalMs)) : 0;
        this.elements.previewProgressFill.style.transform = `scaleX(${ratio})`;
      }

      if (this.elements.boardStatusText) {
        if (isPreview) {
          const secs = (previewRemainingMs / 1000).toFixed(1);
          this.elements.boardStatusText.textContent = `Memorize the Safe Path • ${secs}s`;
        } else if (isCountdown) {
          this.elements.boardStatusText.textContent = `Path Hidden • Starting in ${countdownValue}...`;
        } else if (phase === GAME_PHASES.ACTIVE) {
          this.elements.boardStatusText.textContent = `Use clicks or arrow keys to step toward GOAL`;
        } else {
          this.elements.boardStatusText.textContent = `Level ${level.id} (${level.name}) • Ready`;
        }
      }
    }

    /**
     * Updates HUD score/moves and displays tile selection feedback.
     * @param {{ moves: number, score: number }} stats
     * @param {{ accepted: boolean, reason?: string, outcome?: string }} result
     */
    updateInteractionFeedback(stats, result) {
      if (this.elements.hudMoves) {
        this.elements.hudMoves.textContent = String(stats.moves);
      }
      if (this.elements.hudScore) {
        this.elements.hudScore.textContent = String(stats.score);
      }

      if (!this.elements.boardStatusText || !result) return;

      if (result.accepted) {
        if (result.outcome === "safe") {
          this.elements.boardStatusText.textContent = "Safe tile! Select an adjacent tile toward GOAL";
        } else if (result.outcome === "goal") {
          this.elements.boardStatusText.textContent = "Destination reached! Safe path completed";
        } else if (result.outcome === "trap") {
          this.elements.boardStatusText.textContent = "Trap triggered! Press Restart to try again";
        }
      } else if (result.reason === "not-adjacent") {
        this.elements.boardStatusText.textContent = "Move 1 tile up, down, left, or right (no diagonals or skipping)";
      }
    }
  }

  TileMemory.HudManager = HudManager;
})(window);
