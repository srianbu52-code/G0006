(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Formats seconds as MM:SS for the HUD timer display, or "No Timer" when untimed.
   * @param {number|null|undefined} totalSeconds
   * @returns {string}
   */
  function formatTime(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined) {
      return "No Timer";
    }
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  /**
   * Formats a 0-3 star rating for visible and accessible result labels.
   * @param {number} stars
   * @returns {string}
   */
  function formatStars(stars) {
    const earned = Math.max(0, Math.min(3, Math.floor(stars || 0)));
    return `${"★".repeat(earned)}${"☆".repeat(3 - earned)}`;
  }

  /**
   * Manages Main Menu navigation, modals, HUD metrics, level unlocking UI,
   * and Game Over / Victory outcome overlays.
   */
  class HudManager {
    /**
     * @param {{
     *   levels: readonly object[],
     *   getLevelMetrics: (level: object) => { totalTiles: number, safeCount: number, trapCount: number },
     *   onLevelSelect: (levelId: number) => boolean|void,
     *   onShowSettings?: () => void,
     *   onStartGame: () => void,
     *   onReturnToMenu: () => void,
     *   onShowLevelSelect?: () => void,
     *   onPause?: () => void,
     *   onResume?: () => void,
     *   onRequestHint?: () => void,
     *   onRestartLevel?: () => void,
     *   onContinueNextLevel?: () => void,
     *   onResetProgress?: () => void
     * }} options
     */
    constructor(options) {
      this.levels = options.levels;
      this.getLevelMetrics = options.getLevelMetrics;
      this.onLevelSelect = options.onLevelSelect;
      this.onShowSettings = options.onShowSettings;
      this.onStartGame = options.onStartGame;
      this.onReturnToMenu = options.onReturnToMenu;
      this.onShowLevelSelect = options.onShowLevelSelect;
      this.onPause = options.onPause;
      this.onResume = options.onResume;
      this.onRequestHint = options.onRequestHint;
      this.onRestartLevel = options.onRestartLevel;
      this.onContinueNextLevel = options.onContinueNextLevel;
      this.onResetProgress = options.onResetProgress;

      this.highestUnlockedLevel = 1;

      this.elements = {
        mainMenu: document.getElementById("main-menu"),
        settingsScreen: document.getElementById("settings-screen"),
        btnSettings: document.getElementById("btn-settings"),
        btnSettingsBack: document.getElementById("btn-settings-back"),
        levelSelectScreen: document.getElementById("level-select-screen"),
        gameScreen: document.getElementById("game-screen"),
        btnPlay: document.getElementById("btn-play"),
        btnLevelSelect: document.getElementById("btn-level-select"),
        btnLevelsBack: document.getElementById("btn-levels-back"),
        btnHowToPlay: document.getElementById("btn-how-to-play"),
        howToPlayScreen: document.getElementById("how-to-play-screen"),
        btnHowToPlayBack: document.getElementById("btn-howto-back"),
        btnHowToPlayBackBottom: document.getElementById("btn-howto-back-bottom"),
        btnHowToPlayPlay: document.getElementById("btn-howto-play"),
        btnBackMenu: document.getElementById("btn-back-menu"),
        btnRestartLevel: document.getElementById("btn-restart-level"),
        btnGameLevels: document.getElementById("btn-game-levels"),
        btnPause: document.getElementById("btn-pause"),
        btnHint: document.getElementById("btn-hint"),
        pauseOverlay: document.getElementById("pause-overlay"),
        btnResume: document.getElementById("btn-resume"),
        btnPauseRestart: document.getElementById("btn-pause-restart"),
        btnPauseMenu: document.getElementById("btn-pause-menu"),
        btnResetProgress: document.getElementById("btn-reset-progress"),
        menuPlaySub: document.getElementById("menu-play-sub"),
        menuLevelsSub: document.getElementById("menu-levels-sub"),
        menuStatusDot: document.getElementById("menu-status-dot"),
        menuStatusText: document.getElementById("menu-status-text"),
        levelSelectGrid: document.getElementById("level-select-grid"),
        levelSelectProgress: document.getElementById("level-select-progress"),
        hudLevel: document.getElementById("hud-level"),
        hudDifficulty: document.getElementById("hud-difficulty"),
        hudGrid: document.getElementById("hud-grid"),
        hudScore: document.getElementById("hud-score"),
        hudMoves: document.getElementById("hud-moves"),
        hudTime: document.getElementById("hud-time"),
        hudTimeCard: document.getElementById("hud-time-card"),
        hudTimeTrack: document.getElementById("hud-time-track"),
        hudTimeFill: document.getElementById("hud-time-fill"),
        hudProgressTrack: document.getElementById("hud-progress-track"),
        hudProgressFill: document.getElementById("hud-progress-fill"),
        hudProgressValue: document.getElementById("hud-progress-value"),
        boardStatusPill: document.getElementById("board-status-pill"),
        boardStatusText: document.getElementById("board-status-text"),
        previewProgressTrack: document.getElementById("preview-progress-track"),
        previewProgressFill: document.getElementById("preview-progress-fill"),
        countdownOverlay: document.getElementById("countdown-overlay"),
        countdownNumber: document.getElementById("countdown-number"),
        tutorialBanner: document.getElementById("tutorial-banner"),
        tutorialPill: document.getElementById("tutorial-pill"),
        tutorialText: document.getElementById("tutorial-text"),
        gameOverOverlay: document.getElementById("gameover-overlay"),
        gameOverBadge: document.getElementById("gameover-badge"),
        gameOverLevel: document.getElementById("gameover-level"),
        gameOverTitle: document.getElementById("gameover-title"),
        gameOverMessage: document.getElementById("gameover-message"),
        gameOverScore: document.getElementById("gameover-score"),
        gameOverMoves: document.getElementById("gameover-moves"),
        btnRetryLevel: document.getElementById("btn-retry-level"),
        btnGameOverLevels: document.getElementById("btn-gameover-levels"),
        victoryOverlay: document.getElementById("victory-overlay"),
        victoryCard: document.getElementById("victory-card"),
        victoryBadge: document.getElementById("victory-badge"),
        victoryLevel: document.getElementById("victory-level"),
        victoryTitle: document.getElementById("victory-title"),
        victoryMessage: document.getElementById("victory-message"),
        victoryScore: document.getElementById("victory-score"),
        victoryMoves: document.getElementById("victory-moves"),
        victoryStars: document.getElementById("victory-stars"),
        btnVictoryContinue: document.getElementById("btn-victory-continue"),
        btnVictoryReplay: document.getElementById("btn-victory-replay"),
        btnVictoryLevels: document.getElementById("btn-victory-levels"),
        btnVictoryMenu: document.getElementById("btn-victory-menu"),
        levelList: document.getElementById("level-list"),
        specGrid: document.getElementById("spec-grid"),
        specPairs: document.getElementById("spec-pairs"),
        specPreview: document.getElementById("spec-preview"),
        specTime: document.getElementById("spec-time"),
      };

      this._sidebarButtons = new Map();
      this._levelCards = new Map();
      this.activeLevelId = null;
      this._initialScreenShown = false;
      this._screenTransitionTimer = null;
      this._loadingHideTimer = null;
      this._loadingStartedAt = 0;
      this._loadingVisible = false;
      this.elements.screenLoader = document.getElementById("screen-loader");
      this.elements.screenLoaderMessage = document.getElementById("screen-loader-message");
    }

    get isBusy() {
      return this._screenTransitionTimer !== null || this._loadingVisible;
    }

    _refreshInteractionLock() {
      document.body.classList.toggle("screen-transitioning", this.isBusy);
      document.body.setAttribute("aria-busy", String(this.isBusy));
    }

    _animateScreenEntrance(screen) {
      if (!screen) return;
      if (!this._initialScreenShown) {
        this._initialScreenShown = true;
        return;
      }

      const reducedMotion =
        document.body.classList.contains("animations-disabled") ||
        (typeof global.matchMedia === "function" &&
          global.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (reducedMotion) return;

      [
        this.elements.mainMenu,
        this.elements.settingsScreen,
        this.elements.howToPlayScreen,
        this.elements.levelSelectScreen,
        this.elements.gameScreen,
      ].forEach((item) => {
        if (item) item.classList.remove("screen-entering");
      });

      void screen.offsetWidth;
      screen.classList.add("screen-entering");
      if (this._screenTransitionTimer !== null) {
        global.clearTimeout(this._screenTransitionTimer);
      }
      this._screenTransitionTimer = global.setTimeout(() => {
        screen.classList.remove("screen-entering");
        this._screenTransitionTimer = null;
        this._refreshInteractionLock();
      }, 500);
      this._refreshInteractionLock();
    }

    showLoading(message = "Preparing your level…") {
      if (this._loadingHideTimer !== null) {
        global.clearTimeout(this._loadingHideTimer);
        this._loadingHideTimer = null;
      }
      if (!this._loadingVisible) {
        this._loadingStartedAt = Date.now();
      }
      this._loadingVisible = true;
      if (this.elements.screenLoader) {
        this.elements.screenLoader.classList.remove("is-hidden");
        this.elements.screenLoader.setAttribute("aria-hidden", "false");
      }
      if (this.elements.screenLoaderMessage) {
        this.elements.screenLoaderMessage.textContent = message;
      }
      this._refreshInteractionLock();
    }

    hideLoading() {
      if (!this._loadingVisible || this._loadingHideTimer !== null) return;
      const minimumDisplayMs = 280;
      const remainingMs = Math.max(
        0,
        minimumDisplayMs - (Date.now() - this._loadingStartedAt)
      );
      this._loadingHideTimer = global.setTimeout(() => {
        this._loadingHideTimer = null;
        this._loadingVisible = false;
        if (this.elements.screenLoader) {
          this.elements.screenLoader.classList.add("is-hidden");
          this.elements.screenLoader.setAttribute("aria-hidden", "true");
        }
        this._refreshInteractionLock();
      }, remainingMs);
    }

    /**
     * Builds the level selectors, binds UI events, and displays the initial level.
     * @param {object} initialLevel
     * @param {object} [progressionManager]
     */
    init(initialLevel, progressionManager = null) {
      this.highestUnlockedLevel = progressionManager
        ? progressionManager.highestUnlockedLevel
        : 1;
      this._renderSidebarLevels();
      this._renderLevelSelectCards();
      this._bindEvents();
      if (progressionManager) {
        this.updateProgressionState(progressionManager);
      } else {
        this.updateUnlockedLevels(this.highestUnlockedLevel);
      }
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
        const { totalTiles, blockerCount } = this.getLevelMetrics(level);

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
        sub.textContent =
          blockerCount > 0
            ? `${level.rows} × ${level.cols} • ${blockerCount} Blockers`
            : `${level.rows} × ${level.cols} • ${totalTiles} Tiles`;

        main.appendChild(title);
        main.appendChild(sub);

        const pill = document.createElement("span");
        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;

        button.appendChild(main);
        button.appendChild(pill);

        button.addEventListener("click", () => {
          if (level.id > this.highestUnlockedLevel) {
            return;
          }
          if (typeof this.onLevelSelect === "function") {
            this.onLevelSelect(level.id);
          }
        });

        container.appendChild(button);
        this._sidebarButtons.set(level.id, { button, pill, level });
      });
    }

    /**
     * Populates the dedicated Level Selection screen from the prepared levels.
     */
    _renderLevelSelectCards() {
      const container = this.elements.levelSelectGrid;
      if (!container) return;

      container.innerHTML = "";
      this._levelCards.clear();

      this.levels.forEach((level) => {
        const { totalTiles } = this.getLevelMetrics(level);
        const card = document.createElement("button");
        card.type = "button";
        card.className = "level-select-card";
        card.dataset.levelId = String(level.id);

        const top = document.createElement("span");
        top.className = "level-select-card-top";

        const number = document.createElement("span");
        number.className = "level-select-number";
        number.textContent = String(level.id).padStart(2, "0");

        const stateBadge = document.createElement("span");
        stateBadge.className = "level-state-badge is-locked";
        stateBadge.textContent = "Locked";
        top.appendChild(number);

        const title = document.createElement("span");
        title.className = "level-select-card-title";
        const label = document.createElement("span");
        label.className = "level-select-label";
        label.textContent = `Level ${level.id}`;
        const name = document.createElement("span");
        name.className = "level-select-name";
        name.textContent = level.name;
        title.appendChild(label);
        title.appendChild(name);

        const timeText = level.timeLimitSec == null ? "No timer" : `${level.timeLimitSec}s`;
        const meta = document.createElement("span");
        meta.className = "level-select-meta";
        meta.textContent = `${level.rows} × ${level.cols} • ${totalTiles} tiles • ${timeText}`;

        const record = document.createElement("span");
        record.className = "level-select-record";
        record.textContent = "Best — • ☆☆☆";

        const stars = document.createElement("span");
        stars.className = "level-select-stars";
        stars.textContent = "☆☆☆";
        stars.setAttribute("aria-label", "No stars earned");

        const footer = document.createElement("span");
        footer.className = "level-select-card-footer";
        const pill = document.createElement("span");
        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;
        const action = document.createElement("span");
        action.className = "level-select-action";
        action.textContent = "Play level";
        footer.appendChild(pill);
        footer.appendChild(action);

        const statusRow = document.createElement("span");
        statusRow.className = "level-select-status-row";
        statusRow.appendChild(stateBadge);
        statusRow.appendChild(stars);

        const content = document.createElement("span");
        content.className = "level-select-card-content";
        content.appendChild(title);
        content.appendChild(meta);
        content.appendChild(statusRow);
        content.appendChild(record);
        content.appendChild(footer);

        card.appendChild(top);
        card.appendChild(content);

        card.addEventListener("click", () => {
          if (card.disabled) return;
          if (
            typeof this.onLevelSelect === "function" &&
            this.onLevelSelect(level.id) === false
          ) {
            return;
          }
          if (typeof this.onStartGame === "function") {
            this.onStartGame();
          }
        });

        container.appendChild(card);
        this._levelCards.set(level.id, {
          card,
          pill,
          stateBadge,
          action,
          stars,
          record,
          level,
        });
      });
    }

    /**
     * Updates Locked / Unlocked / Completed indicators across the level screen,
     * and the Game Screen sidebar using ProgressionManager state.
     * @param {object} progressionManager
     */
    updateProgressionState(progressionManager) {
      if (!progressionManager) return;
      const summary = progressionManager.getSummary();
      this.highestUnlockedLevel = summary.highestUnlockedLevel;
      if (this.elements.levelSelectGrid && summary.totalLevels > 1) {
        const progressPercent =
          ((summary.highestUnlockedLevel - 1) / (summary.totalLevels - 1)) * 100;
        this.elements.levelSelectGrid.style.setProperty(
          "--map-progress",
          `${progressPercent}%`
        );
      }

      this._sidebarButtons.forEach(({ button, pill, level }, id) => {
        const status = progressionManager.getLevelStatus(id);
        const isLocked = status === "locked";
        const isCompleted = status === "completed";

        button.disabled = isLocked;
        button.classList.toggle("is-locked", isLocked);
        button.classList.toggle("is-completed", isCompleted);
        button.setAttribute("aria-disabled", isLocked ? "true" : "false");

        if (isLocked) {
          pill.className = "difficulty-pill difficulty-locked";
          pill.textContent = "Locked";
        } else if (isCompleted) {
          pill.className = "difficulty-pill difficulty-easy";
          pill.textContent = "✓ Done";
        } else {
          pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
          pill.textContent = level.difficulty;
        }
      });

      this._levelCards.forEach(({ card, pill, stateBadge, action, stars, record, level }, id) => {
        const status = progressionManager.getLevelStatus(id);
        const isLocked = status === "locked";
        const isCompleted = status === "completed";
        const isCurrent = id === this.activeLevelId;

        card.disabled = isLocked;
        card.classList.toggle("is-locked", isLocked);
        card.classList.toggle("is-completed", isCompleted);
        card.classList.toggle("is-available", status === "unlocked");
        card.classList.toggle("is-current", isCurrent);
        card.setAttribute("aria-disabled", isLocked ? "true" : "false");
        card.setAttribute("aria-current", isCurrent ? "step" : "false");

        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;
        if (isLocked) {
          stateBadge.className = "level-state-badge is-locked";
          stateBadge.textContent = "Locked";
          action.textContent = `Complete Level ${id - 1}`;
        } else if (isCompleted) {
          stateBadge.className = `level-state-badge ${isCurrent ? "is-current" : "is-completed"}`;
          stateBadge.textContent = isCurrent ? "Current • Complete" : "Completed";
          action.textContent = "Replay level";
        } else {
          stateBadge.className = `level-state-badge ${isCurrent ? "is-current" : "is-unlocked"}`;
          stateBadge.textContent = isCurrent ? "Current" : "Unlocked";
          action.textContent = "Play level";
        }
        stateBadge.setAttribute(
          "aria-label",
          isCurrent && isCompleted
            ? `Level ${id}, current and completed`
            : `Level ${id}, ${isCurrent ? "current" : status}`
        );
        stateBadge.dataset.levelState = isCompleted ? "Completed" : isLocked ? "Locked" : "Unlocked";

        const bestScore = progressionManager.getBestScore(id);
        const bestStars = progressionManager.getBestStars(id);
        record.textContent =
          bestScore > 0
            ? `Best score ${bestScore.toLocaleString()}`
            : "No score recorded";
        stars.textContent = formatStars(bestStars);
        stars.classList.toggle("has-earned-stars", isCompleted && bestStars > 0);
        stars.setAttribute(
          "aria-label",
          isCompleted ? `${bestStars} of 3 stars earned` : "No stars earned"
        );
        record.setAttribute(
          "aria-label",
          bestScore > 0
            ? `Best score ${bestScore}`
            : "No score recorded"
        );
      });

      if (this.elements.menuLevelsSub) {
        this.elements.menuLevelsSub.textContent = summary.gameCompleted
          ? `All ${summary.totalLevels} Levels Completed ★`
          : `${summary.highestUnlockedLevel} / ${summary.totalLevels} Unlocked • ${summary.completedCount} Completed`;
      }

      if (this.elements.levelSelectProgress) {
        this.elements.levelSelectProgress.classList.toggle("is-complete", summary.gameCompleted);
        this.elements.levelSelectProgress.textContent = summary.gameCompleted
          ? `${summary.totalLevels} / ${summary.totalLevels} Completed • Game Complete ★`
          : `${summary.completedCount} / ${summary.totalLevels} Completed`;
      }

      if (this.elements.menuStatusDot) {
        this.elements.menuStatusDot.classList.toggle("is-complete", summary.gameCompleted);
      }

      if (this.elements.menuStatusText) {
        if (summary.gameCompleted) {
          this.elements.menuStatusText.textContent =
            "All 5 Levels Completed • Tile Memory Mastered!";
        } else if (summary.completedCount > 0) {
          this.elements.menuStatusText.textContent = `Progress Saved • ${summary.completedCount} / ${summary.totalLevels} Completed`;
        } else {
          this.elements.menuStatusText.textContent =
            "Level 1 Unlocked • Complete levels to unlock more";
        }
      }

      if (this.elements.btnResetProgress) {
        const hasProgress =
          summary.highestUnlockedLevel > 1 || summary.completedCount > 0;
        this.elements.btnResetProgress.disabled = !hasProgress;
      }
    }

    /**
     * Backward-compatible lock/unlock helper.
     * @param {number} highestUnlockedLevel
     */
    updateUnlockedLevels(highestUnlockedLevel) {
      this.highestUnlockedLevel = Math.max(1, highestUnlockedLevel);

      this._sidebarButtons.forEach(({ button, pill, level }, id) => {
        const isLocked = id > this.highestUnlockedLevel;
        button.disabled = isLocked;
        button.classList.toggle("is-locked", isLocked);
        button.setAttribute("aria-disabled", isLocked ? "true" : "false");
        pill.className = isLocked
          ? "difficulty-pill difficulty-locked"
          : `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = isLocked ? "Locked" : level.difficulty;
      });

      this._levelCards.forEach(({ card, pill, stateBadge, action, level }, id) => {
        const isLocked = id > this.highestUnlockedLevel;
        card.disabled = isLocked;
        card.classList.toggle("is-locked", isLocked);
        card.classList.toggle("is-available", !isLocked);
        card.setAttribute("aria-disabled", isLocked ? "true" : "false");
        pill.className = `difficulty-pill difficulty-${level.difficultyKey}`;
        pill.textContent = level.difficulty;
        if (stateBadge) {
          stateBadge.className = isLocked
            ? "level-state-badge is-locked"
            : "level-state-badge is-unlocked";
          stateBadge.textContent = isLocked ? "Locked" : "Unlocked";
        }
        action.textContent = isLocked ? `Complete Level ${id - 1}` : "Play level";
      });
    }

    /**
     * Wires Main Menu, modal, Game Over, Victory, and Game Screen navigation buttons.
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
          if (typeof this.onShowLevelSelect === "function") {
            this.onShowLevelSelect();
          } else {
            this.showLevelSelectScreen();
          }
        });
      }

      if (this.elements.btnHowToPlay) {
        this.elements.btnHowToPlay.addEventListener("click", () => {
          this.showHowToPlayScreen();
        });
      }

      if (this.elements.btnSettings) {
        this.elements.btnSettings.addEventListener("click", () => {
          if (typeof this.onShowSettings === "function") {
            this.onShowSettings();
          } else {
            this.showSettingsScreen();
          }
        });
      }

      if (this.elements.btnSettingsBack) {
        this.elements.btnSettingsBack.addEventListener("click", () => {
          this.showMenuScreen();
        });
      }

      [this.elements.btnHowToPlayBack, this.elements.btnHowToPlayBackBottom].forEach((button) => {
        if (button) {
          button.addEventListener("click", () => {
            if (typeof this.onReturnToMenu === "function") {
              this.onReturnToMenu();
            } else {
              this.showMenuScreen();
            }
          });
        }
      });

      if (this.elements.btnHowToPlayPlay) {
        this.elements.btnHowToPlayPlay.addEventListener("click", () => {
          if (typeof this.onStartGame === "function") {
            this.onStartGame();
          }
        });
      }

      if (this.elements.btnLevelsBack) {
        this.elements.btnLevelsBack.addEventListener("click", () => {
          if (typeof this.onReturnToMenu === "function") {
            this.onReturnToMenu();
          } else {
            this.showMenuScreen();
          }
        });
      }

      if (this.elements.btnResetProgress) {
        this.elements.btnResetProgress.addEventListener("click", () => {
          if (typeof this.onResetProgress === "function") {
            this.onResetProgress();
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

      if (this.elements.btnGameLevels) {
        this.elements.btnGameLevels.addEventListener("click", () => {
          if (typeof this.onShowLevelSelect === "function") {
            this.onShowLevelSelect();
          } else {
            this.showLevelSelectScreen();
          }
        });
      }

      if (this.elements.btnPause) {
        this.elements.btnPause.addEventListener("click", () => {
          if (typeof this.onPause === "function") {
            this.onPause();
          }
        });
      }

      if (this.elements.btnHint) {
        this.elements.btnHint.addEventListener("click", () => {
          if (typeof this.onRequestHint === "function") {
            this.onRequestHint();
          }
        });
      }

      if (this.elements.btnResume) {
        this.elements.btnResume.addEventListener("click", () => {
          if (typeof this.onResume === "function") {
            this.onResume();
          }
        });
      }

      if (this.elements.btnPauseRestart) {
        this.elements.btnPauseRestart.addEventListener("click", () => {
          if (typeof this.onRestartLevel === "function") {
            this.onRestartLevel();
          }
          if (this.elements.btnPause) {
            this.elements.btnPause.focus();
          }
        });
      }

      if (this.elements.btnPauseMenu) {
        this.elements.btnPauseMenu.addEventListener("click", () => {
          if (typeof this.onReturnToMenu === "function") {
            this.onReturnToMenu();
          }
          if (this.elements.btnPlay) {
            this.elements.btnPlay.focus();
          }
        });
      }

      if (this.elements.btnRetryLevel) {
        this.elements.btnRetryLevel.addEventListener("click", () => {
          if (typeof this.onRestartLevel === "function") {
            this.onRestartLevel();
          }
        });
      }

      if (this.elements.btnGameOverLevels) {
        this.elements.btnGameOverLevels.addEventListener("click", () => {
          if (typeof this.onShowLevelSelect === "function") {
            this.onShowLevelSelect();
          } else {
            this.showLevelSelectScreen();
          }
        });
      }

      if (this.elements.btnVictoryContinue) {
        this.elements.btnVictoryContinue.addEventListener("click", () => {
          if (typeof this.onContinueNextLevel === "function") {
            this.onContinueNextLevel();
          }
        });
      }

      if (this.elements.btnVictoryReplay) {
        this.elements.btnVictoryReplay.addEventListener("click", () => {
          if (typeof this.onRestartLevel === "function") {
            this.onRestartLevel();
          }
        });
      }

      if (this.elements.btnVictoryLevels) {
        this.elements.btnVictoryLevels.addEventListener("click", () => {
          if (typeof this.onShowLevelSelect === "function") {
            this.onShowLevelSelect();
          } else {
            this.showLevelSelectScreen();
          }
        });
      }

      if (this.elements.btnVictoryMenu) {
        this.elements.btnVictoryMenu.addEventListener("click", () => {
          if (typeof this.onReturnToMenu === "function") {
            this.onReturnToMenu();
          }
        });
      }

      document.addEventListener("keydown", (event) => {
        if (
          event.key === "Escape" &&
          ((this.elements.howToPlayScreen &&
            !this.elements.howToPlayScreen.classList.contains("is-hidden")) ||
            (this.elements.settingsScreen &&
              !this.elements.settingsScreen.classList.contains("is-hidden")))
        ) {
          if (typeof this.onReturnToMenu === "function") {
            this.onReturnToMenu();
          } else {
            this.showMenuScreen();
          }
        }
      });
    }

    /**
     * Shows the Main Menu and hides the other screens.
     */
    showMenuScreen() {
      this.hideOutcomeOverlays();
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.remove("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "false");
      }
      if (this.elements.settingsScreen) {
        this.elements.settingsScreen.classList.add("is-hidden");
        this.elements.settingsScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.howToPlayScreen) {
        this.elements.howToPlayScreen.classList.add("is-hidden");
        this.elements.howToPlayScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.levelSelectScreen) {
        this.elements.levelSelectScreen.classList.add("is-hidden");
        this.elements.levelSelectScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.add("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "true");
      }
      this._animateScreenEntrance(this.elements.mainMenu);
    }

    /**
     * Shows the Settings screen and hides the other screens.
     */
    showSettingsScreen() {
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.add("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "true");
      }
      if (this.elements.howToPlayScreen) {
        this.elements.howToPlayScreen.classList.add("is-hidden");
        this.elements.howToPlayScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.levelSelectScreen) {
        this.elements.levelSelectScreen.classList.add("is-hidden");
        this.elements.levelSelectScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.add("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.settingsScreen) {
        this.elements.settingsScreen.classList.remove("is-hidden");
        this.elements.settingsScreen.setAttribute("aria-hidden", "false");
      }
      this._animateScreenEntrance(this.elements.settingsScreen);
    }

    /**
     * Shows the How to Play screen and hides the other screens.
     */
    showHowToPlayScreen() {
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.add("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "true");
      }
      if (this.elements.settingsScreen) {
        this.elements.settingsScreen.classList.add("is-hidden");
        this.elements.settingsScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.levelSelectScreen) {
        this.elements.levelSelectScreen.classList.add("is-hidden");
        this.elements.levelSelectScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.add("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.howToPlayScreen) {
        this.elements.howToPlayScreen.classList.remove("is-hidden");
        this.elements.howToPlayScreen.setAttribute("aria-hidden", "false");
      }
      this._animateScreenEntrance(this.elements.howToPlayScreen);
    }

    /**
     * Shows the Level Selection screen and hides the other screens.
     */
    showLevelSelectScreen() {
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.add("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "true");
      }
      if (this.elements.howToPlayScreen) {
        this.elements.howToPlayScreen.classList.add("is-hidden");
        this.elements.howToPlayScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.settingsScreen) {
        this.elements.settingsScreen.classList.add("is-hidden");
        this.elements.settingsScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.add("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.levelSelectScreen) {
        this.elements.levelSelectScreen.classList.remove("is-hidden");
        this.elements.levelSelectScreen.setAttribute("aria-hidden", "false");
      }
      this._animateScreenEntrance(this.elements.levelSelectScreen);
    }

    /**
     * Shows the Game Screen and hides the menu and level selection.
     */
    showGameScreen() {
      if (this.elements.mainMenu) {
        this.elements.mainMenu.classList.add("is-hidden");
        this.elements.mainMenu.setAttribute("aria-hidden", "true");
      }
      if (this.elements.settingsScreen) {
        this.elements.settingsScreen.classList.add("is-hidden");
        this.elements.settingsScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.howToPlayScreen) {
        this.elements.howToPlayScreen.classList.add("is-hidden");
        this.elements.howToPlayScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.levelSelectScreen) {
        this.elements.levelSelectScreen.classList.add("is-hidden");
        this.elements.levelSelectScreen.setAttribute("aria-hidden", "true");
      }
      if (this.elements.gameScreen) {
        this.elements.gameScreen.classList.remove("is-hidden");
        this.elements.gameScreen.setAttribute("aria-hidden", "false");
      }
      this._animateScreenEntrance(this.elements.gameScreen);
    }

    /**
     * Hides Game Over and Victory overlays and clears status pill mood classes.
     */
    hideOutcomeOverlays() {
      this.hidePauseOverlay();
      if (this.elements.gameOverOverlay) {
        this.elements.gameOverOverlay.classList.add("is-hidden");
        this.elements.gameOverOverlay.setAttribute("aria-hidden", "true");
      }
      if (this.elements.victoryOverlay) {
        this.elements.victoryOverlay.classList.add("is-hidden");
        this.elements.victoryOverlay.setAttribute("aria-hidden", "true");
      }
      if (this.elements.boardStatusPill) {
        this.elements.boardStatusPill.classList.remove("is-danger", "is-victory");
      }
    }

    /**
     * Shows the pause menu and moves keyboard focus to Resume.
     */
    showPauseOverlay() {
      if (!this.elements.pauseOverlay) return;
      this.elements.pauseOverlay.classList.remove("is-hidden");
      this.elements.pauseOverlay.setAttribute("aria-hidden", "false");
      if (this.elements.btnResume) {
        this.elements.btnResume.focus();
      }
    }

    /**
     * Hides the pause menu.
     */
    hidePauseOverlay(restoreFocus = false) {
      if (!this.elements.pauseOverlay) return;
      this.elements.pauseOverlay.classList.add("is-hidden");
      this.elements.pauseOverlay.setAttribute("aria-hidden", "true");
      if (restoreFocus && this.elements.btnPause) {
        this.elements.btnPause.focus();
      }
    }

    /**
     * Displays the Game Over overlay when a trap triggers or the countdown timer expires.
     * @param {{ score: number, moves: number }} stats
     * @param {object} level
     * @param {"trap"|"timeout"} [reason]
     */
    showGameOverOverlay(stats, level, reason = "trap") {
      this.hideOutcomeOverlays();

      const isTimeout = reason === "timeout";
      if (this.elements.gameOverBadge) {
        this.elements.gameOverBadge.textContent = isTimeout
          ? "Time Expired"
          : "Danger • Trap Triggered";
      }
      if (this.elements.gameOverTitle) {
        this.elements.gameOverTitle.textContent = isTimeout ? "Time's Up!" : "Game Over";
      }
      if (this.elements.gameOverLevel) {
        this.elements.gameOverLevel.textContent = `Level ${level.id} • ${level.name}`;
      }
      if (this.elements.gameOverScore) {
        this.elements.gameOverScore.textContent = String(stats.score);
      }
      if (this.elements.gameOverMoves) {
        this.elements.gameOverMoves.textContent = String(stats.moves);
      }
      if (this.elements.gameOverMessage) {
        this.elements.gameOverMessage.textContent = isTimeout
          ? `You ran out of time in Level ${level.id} (${level.name}). Retry to beat the clock!`
          : `You stepped on a hidden trap in Level ${level.id} (${level.name}). Retry or pick another level!`;
      }
      if (this.elements.boardStatusPill) {
        this.elements.boardStatusPill.classList.add("is-danger");
      }
      if (this.elements.boardStatusText && isTimeout) {
        this.elements.boardStatusText.textContent = "Time expired — Game Over";
      }
      if (this.elements.gameOverOverlay) {
        this.elements.gameOverOverlay.classList.remove("is-hidden");
        this.elements.gameOverOverlay.setAttribute("aria-hidden", "false");
      }
    }

    /**
     * Displays either the Level Victory overlay (Levels 1-4) or the
     * Final Completion screen (Level 5) when reaching the destination tile.
     * @param {{ score: number, moves: number }} stats
     * @param {object} level
     * @param {boolean} isFinalLevel
     */
    showVictoryOverlay(stats, level, isFinalLevel) {
      this.hideOutcomeOverlays();

      if (this.elements.victoryScore) {
        this.elements.victoryScore.textContent = String(stats.score);
      }
      if (this.elements.victoryMoves) {
        this.elements.victoryMoves.textContent = String(stats.moves);
      }
      const earnedStars = Math.max(0, Math.min(3, Math.floor(stats.stars || 0)));
      if (this.elements.victoryStars) {
        this.elements.victoryStars.textContent = formatStars(earnedStars);
        this.elements.victoryStars.setAttribute(
          "aria-label",
          `${earnedStars} out of 3 stars`
        );
      }
      if (this.elements.victoryLevel) {
        this.elements.victoryLevel.textContent = `Level ${level.id} • ${level.name}`;
      }

      if (this.elements.victoryCard) {
        this.elements.victoryCard.classList.toggle("is-final", isFinalLevel);
      }
      if (this.elements.btnVictoryLevels) {
        this.elements.btnVictoryLevels.classList.remove("is-hidden");
      }
      const victoryEmblem = this.elements.victoryCard
        ? this.elements.victoryCard.querySelector(".victory-emblem")
        : null;
      if (victoryEmblem) {
        victoryEmblem.textContent = isFinalLevel ? "🏆" : "★";
      }

      if (isFinalLevel) {
        if (this.elements.victoryBadge) {
          this.elements.victoryBadge.textContent = "Grandmaster • Level 5 Complete";
        }
        if (this.elements.victoryTitle) {
          this.elements.victoryTitle.textContent = "Congratulations!";
        }
        if (this.elements.victoryMessage) {
          this.elements.victoryMessage.textContent =
            "You conquered every challenge and mastered Tile Memory. You are a true Tile Memory champion!";
        }
        if (this.elements.btnVictoryContinue) {
          this.elements.btnVictoryContinue.classList.add("is-hidden");
        }
        if (this.elements.btnVictoryMenu) {
          this.elements.btnVictoryMenu.classList.remove("is-hidden");
        }
      } else {
        const nextLevelId = level.id + 1;
        if (this.elements.victoryBadge) {
          this.elements.victoryBadge.textContent = `Level ${level.id} Complete`;
        }

        if (this.elements.victoryTitle) {
          this.elements.victoryTitle.textContent = "Victory!";
        }
        if (this.elements.victoryMessage) {
          this.elements.victoryMessage.textContent = `You followed the safe path through ${level.name} and unlocked Level ${nextLevelId}!`;
        }
        if (this.elements.btnVictoryContinue) {
          this.elements.btnVictoryContinue.textContent = `Continue (Level ${nextLevelId})`;
          this.elements.btnVictoryContinue.classList.remove("is-hidden");
        }
        if (this.elements.btnVictoryMenu) {
          this.elements.btnVictoryMenu.classList.add("is-hidden");
        }
      }

      if (this.elements.boardStatusPill) {
        this.elements.boardStatusPill.classList.add("is-victory");
      }
      if (this.elements.victoryOverlay) {
        this.elements.victoryOverlay.classList.remove("is-hidden");
        this.elements.victoryOverlay.setAttribute("aria-hidden", "false");
      }
    }

    /**
     * Syncs Main Menu Play subtitle, HUD, sidebar specs, and active level cards.
     * @param {object} level
     */
    updateActiveLevel(level) {
      const { totalTiles, safeCount, trapCount, blockerCount } = this.getLevelMetrics(level);
      const totalLevels = this.levels.length;
      this.activeLevelId = level.id;

      this.hideOutcomeOverlays();

      if (this.elements.menuPlaySub) {
        this.elements.menuPlaySub.textContent = `Level ${level.id} • ${level.name} (${level.rows} × ${level.cols})`;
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
      this.updatePlayerProgress(0);
      if (this.elements.hudTime) {
        this.elements.hudTime.textContent = formatTime(level.timeLimitSec);
      }
      this.updateTimerDisplay({
        isTimed: typeof level.timeLimitSec === "number" && level.timeLimitSec > 0,
        remainingSec: level.timeLimitSec,
        ratio: 1,
      });

      if (this.elements.boardStatusText) {
        this.elements.boardStatusText.textContent = `Level ${level.id} (${level.name}) • Ready`;
      }

      if (this.elements.specGrid) {
        this.elements.specGrid.textContent = `${level.rows} × ${level.cols} (${totalTiles} tiles)`;
      }
      if (this.elements.specPairs) {
        this.elements.specPairs.textContent =
          blockerCount > 0
            ? `${safeCount} safe • ${trapCount} traps • ${blockerCount} blockers`
            : `${safeCount} safe • ${trapCount} traps`;
      }
      if (this.elements.specPreview) {
        this.elements.specPreview.textContent = `${(level.previewMs / 1000).toFixed(1)}s`;
      }
      if (this.elements.specTime) {
        this.elements.specTime.textContent =
          level.timeLimitSec == null ? "No Timer" : `${level.timeLimitSec}s`;
      }

      this._sidebarButtons.forEach(({ button }, id) => {
        const isActive = id === level.id;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-checked", isActive ? "true" : "false");
      });

      this._levelCards.forEach(({ card, stateBadge }, id) => {
        const isActive = id === level.id;
        card.classList.toggle("is-active", isActive);
        card.classList.toggle("is-current", isActive);
        card.setAttribute("aria-current", isActive ? "step" : "false");
        if (isActive && !card.disabled) {
          stateBadge.className = "level-state-badge is-current";
          stateBadge.textContent = card.classList.contains("is-completed")
            ? "Current • Complete"
            : "Current";
          stateBadge.setAttribute(
            "aria-label",
            card.classList.contains("is-completed")
              ? `Level ${id}, current and completed`
              : `Level ${id}, current`
          );
        } else if (!card.disabled && stateBadge.dataset.levelState) {
          stateBadge.className = `level-state-badge is-${stateBadge.dataset.levelState.toLowerCase()}`;
          stateBadge.textContent = stateBadge.dataset.levelState;
        }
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
        const ratio =
          previewTotalMs > 0
            ? Math.max(0, Math.min(1, previewRemainingMs / previewTotalMs))
            : 0;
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
     * @param {number} progressRatio
     */
    updateInteractionFeedback(stats, result, progressRatio = 0) {
      if (this.elements.hudMoves) {
        this.elements.hudMoves.textContent = String(stats.moves);
      }
      if (this.elements.hudScore) {
        this.elements.hudScore.textContent = String(stats.score);
      }
      this.updatePlayerProgress(progressRatio);

      if (!this.elements.boardStatusText || !result) return;

      if (result.accepted) {
        if (result.outcome === "safe") {
          this.elements.boardStatusText.textContent =
            "Safe tile! Keep moving toward GOAL";
        } else if (result.outcome === "goal") {
          this.elements.boardStatusText.textContent =
            "Destination reached! Level complete!";
        } else if (result.outcome === "trap") {
          this.elements.boardStatusText.textContent =
            "Danger! Trap triggered — Game Over";
        }
      } else if (result.reason === "blocked") {
        this.elements.boardStatusText.textContent =
          "Tile occupied by a moving blocker — wait for it to move!";
      } else if (result.reason === "not-adjacent") {
        this.elements.boardStatusText.textContent =
          "Move 1 tile up, down, left, or right (no diagonals or skipping)";
      }
    }

    /**
     * Updates route progress based on the player's distance from the destination.
     * @param {number} ratio
     */
    updatePlayerProgress(ratio) {
      const progress = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
      if (this.elements.hudProgressFill) {
        this.elements.hudProgressFill.style.transform = `scaleX(${progress / 100})`;
      }
      if (this.elements.hudProgressValue) {
        this.elements.hudProgressValue.textContent = `${progress}%`;
      }
      if (this.elements.hudProgressTrack) {
        this.elements.hudProgressTrack.setAttribute("aria-valuenow", String(progress));
      }
    }

    /**
     * Updates the HUD remaining time display, progress bar, and urgency colors.
     * @param {{ isTimed: boolean, remainingSec: number|null, ratio: number }} timerSnapshot
     */
    updateTimerDisplay(timerSnapshot) {
      const { isTimed, remainingSec, ratio } = timerSnapshot;

      if (this.elements.hudTime) {
        this.elements.hudTime.textContent = formatTime(isTimed ? remainingSec : null);
      }
      if (this.elements.hudTimeTrack) {
        this.elements.hudTimeTrack.classList.toggle("is-hidden", !isTimed);
      }
      if (this.elements.hudTimeCard) {
        this.elements.hudTimeCard.classList.toggle("is-hidden", !isTimed);
      }
      if (this.elements.hudTimeFill && isTimed) {
        this.elements.hudTimeFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
      }
      if (this.elements.hudTimeCard) {
        const isDanger = Boolean(isTimed && remainingSec !== null && remainingSec <= 7);
        const isWarning = Boolean(
          isTimed && remainingSec !== null && remainingSec <= 15 && !isDanger
        );
        this.elements.hudTimeCard.classList.toggle("is-warning", isWarning);
        this.elements.hudTimeCard.classList.toggle("is-danger", isDanger);
      }
    }

    /**
     * Shows or hides the level guidance banner (Tutorial, Blockers, Timer, or Finale).
     * @param {boolean} visible
     * @param {string} [message]
     * @param {{ badge?: string, variant?: "tutorial"|"blocker"|"timer"|"finale" }} [options]
     */
    updateTutorialHint(visible, message = "", options = {}) {
      if (!this.elements.tutorialBanner) return;
      const isBlocker = options.variant === "blocker";
      const isTimer = options.variant === "timer";
      const isFinale = options.variant === "finale";

      this.elements.tutorialBanner.classList.toggle("is-hidden", !visible);
      this.elements.tutorialBanner.classList.toggle("is-blocker", isBlocker);
      this.elements.tutorialBanner.classList.toggle("is-timer", isTimer);
      this.elements.tutorialBanner.classList.toggle("is-finale", isFinale);
      const ariaHidden = visible ? "false" : "true";
      if (this.elements.tutorialBanner.getAttribute("aria-hidden") !== ariaHidden) {
        this.elements.tutorialBanner.setAttribute("aria-hidden", ariaHidden);
      }

      if (this.elements.tutorialPill) {
        this.elements.tutorialPill.classList.toggle("is-blocker", isBlocker);
        this.elements.tutorialPill.classList.toggle("is-timer", isTimer);
        this.elements.tutorialPill.classList.toggle("is-finale", isFinale);
        const badge =
          options.badge ||
          (isFinale ? "Finale" : isBlocker ? "Blockers" : isTimer ? "Timed" : "Tutorial");
        if (this.elements.tutorialPill.textContent !== badge) {
          this.elements.tutorialPill.textContent = badge;
        }
      }

      if (
        visible &&
        message &&
        this.elements.tutorialText &&
        this.elements.tutorialText.textContent !== message
      ) {
        this.elements.tutorialText.textContent = message;
      }
    }

    /**
     * Controls whether a player can request a gameplay hint.
     * @param {boolean} visible
     */
    setHintButtonVisible(visible) {
      if (!this.elements.btnHint) return;
      const hidden = this.elements.btnHint.classList.contains("is-hidden");
      const shouldBeHidden = !visible;
      if (hidden !== shouldBeHidden) {
        this.elements.btnHint.classList.toggle("is-hidden", !visible);
      }
      const ariaHidden = visible ? "false" : "true";
      if (this.elements.btnHint.getAttribute("aria-hidden") !== ariaHidden) {
        this.elements.btnHint.setAttribute("aria-hidden", ariaHidden);
      }
      if (this.elements.btnHint.disabled !== shouldBeHidden) {
        this.elements.btnHint.disabled = !visible;
      }
    }
  }

  TileMemory.HudManager = HudManager;
})(window);
