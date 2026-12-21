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
   * Application shell controller managing screens, level progression/unlocking,
   * board generation, memory preview/countdown, movement, trap Game Over,
   * and destination Victory celebration.
   */
  class TileMemoryApp {
    constructor() {
      this.progressionManager = new TileMemory.ProgressionManager({
        totalLevels: TileMemory.LEVELS.length,
      });
      this.activeLevel = TileMemory.getLevelById(1);
      this.tileGenerator = new TileMemory.TileGenerator();
      this.blockerSystem = new TileMemory.BlockerSystem();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.tileInteraction = new TileMemory.TileInteraction();
      this.playerCharacter = new TileMemory.PlayerCharacter();
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.settingsManager = new TileMemory.SettingsManager();
      this.audioManager = new TileMemory.AudioManager(this.settingsManager);
      this.animationsEnabled = this.settingsManager.get("animationsEnabled");

      this.currentScreen = "menu";
      this.isPaused = false;
      this._pausedAtMs = null;
      this._pausedDurationMs = 0;
      this.hoveredTileId = null;
      this._animRafId = null;
      this._animTimeoutId = null;
      this._outcomeTimerId = null;
      this._celebrationStartMs = null;
      this._tileFeedback = null;
      this._pinnedHint = null;
      this._completionScored = false;

      this.canvasManager = null;
      this.renderer = null;
      this.hudManager = null;
      this.previewController = null;
      this.levelTimer = null;
    }

    /**
     * Current highest unlocked level ID (1..5).
     * @returns {number}
     */
    get highestUnlockedLevel() {
      return this.progressionManager.highestUnlockedLevel;
    }

    /**
     * True once Level 5 has been completed.
     * @returns {boolean}
     */
    get gameCompleted() {
      return this.progressionManager.gameCompleted;
    }

    /**
     * Unlocks up to the requested level ID (clamped to the 5 available levels).
     * @param {number} levelId
     */
    unlockUpTo(levelId) {
      this.progressionManager.unlockUpTo(levelId);
      if (this.hudManager) {
        this.hudManager.updateProgressionState(this.progressionManager);
      }
    }

    /**
     * Resets all level progression back to initial state (only Level 1 unlocked).
     */
    resetProgression() {
      this.progressionManager.resetProgress();
      this.selectLevel(1);
      if (this.hudManager) {
        this.hudManager.updateProgressionState(this.progressionManager);
      }
    }

    /**
     * Builds a BoardGrid for the given level and populates hidden safe/trap tiles
     * with a guaranteed reachable path from Start to Destination.
     * @param {object} level
     * @returns {object}
     */
    _createPopulatedBoard(level) {
      const board = new TileMemory.BoardGrid(level);
      this.tileGenerator.populateBoard(board);
      if (this.blockerSystem) {
        this.blockerSystem.generateForBoard(board);
      }
      return board;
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
        onShowSettings: () => this.openSettingsScreen(),
        onStartGame: () => this.openGameScreen(),
        onReturnToMenu: () => this.openMenuScreen(),
        onShowLevelSelect: () => this.openLevelSelectScreen(),
        onPause: () => this.pauseGame(),
        onResume: () => this.resumeGame(),
        onRequestHint: () => this._showGameplayHint(),
        onRestartLevel: () => this.restartLevel(),
        onContinueNextLevel: () => this.continueToNextLevel(),
        onResetProgress: () => this.resetProgression(),
      });

      this.previewController = new TileMemory.PreviewController({
        onStateChange: (snapshot) => this._handlePhaseChange(snapshot),
      });

      this.levelTimer = new TileMemory.LevelTimer({
        onTick: (timerSnapshot) => {
          if (this.hudManager) {
            this.hudManager.updateTimerDisplay(timerSnapshot);
          }
        },
        onExpire: () => this._handleTimeExpired(),
      });

      this._bindCanvasEvents(canvas);
      this._bindKeyboardEvents(canvas);
      this.audioManager.init();
      this._bindSettingsControls();
      this.hudManager.init(this.activeLevel, this.progressionManager);
      this.canvasManager.init();
      this._syncSettingsControls();
    }

    /**
     * Binds persistent settings inputs and their live application behavior.
     */
    _bindSettingsControls() {
      document.querySelectorAll("[data-setting]").forEach((input) => {
        const eventName = input.type === "checkbox" ? "change" : "input";
        input.addEventListener(eventName, () => {
          const value =
            input.type === "checkbox" ? input.checked : Number(input.value);
          const setting = input.dataset.setting;
          this.settingsManager.set(setting, value);

          const output = document.querySelector(
            `[data-setting-output="${setting}"]`
          );
          if (output) {
            output.textContent = `${value}%`;
          }

          if (
            setting === "musicEnabled" ||
            setting === "sfxEnabled" ||
            setting === "masterVolume" ||
            setting === "musicVolume" ||
            setting === "sfxVolume"
          ) {
            this.audioManager.applySettings();
          } else if (setting === "animationsEnabled") {
            this._applyAnimationPreference();
          }
        });
      });

      const resetButton = document.getElementById("btn-settings-reset");
      if (resetButton) {
        resetButton.addEventListener("click", () => {
          this.settingsManager.reset();
          this._syncSettingsControls();
          this.audioManager.applySettings();
        });
      }
    }

    _syncSettingsControls() {
      document.querySelectorAll("[data-setting]").forEach((input) => {
        const value = this.settingsManager.get(input.dataset.setting);
        if (input.type === "checkbox") {
          input.checked = value;
        } else {
          input.value = String(value);
        }
      });
      document.querySelectorAll("[data-setting-output]").forEach((output) => {
        output.textContent = `${this.settingsManager.get(
          output.dataset.settingOutput
        )}%`;
      });
      this._applyAnimationPreference();
    }

    openSettingsScreen() {
      if (
        this.currentScreen !== "menu" ||
        !this.hudManager ||
        this.hudManager.isBusy
      ) {
        return;
      }
      this._syncSettingsControls();
      this.hudManager.showSettingsScreen();
    }

    _applyAnimationPreference() {
      const prefersReducedMotion =
        typeof global.matchMedia === "function" &&
        global.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const preferenceEnabled = this.settingsManager.get("animationsEnabled");
      this.animationsEnabled = preferenceEnabled && !prefersReducedMotion;
      document.body.classList.toggle("animations-disabled", !preferenceEnabled);
      this.playerCharacter.setAnimationsEnabled(this.animationsEnabled);
      this.blockerSystem.setAnimationsEnabled(this.animationsEnabled);

      const isRenderLoopActive =
        this._animRafId !== null || this._animTimeoutId !== null;
      if (isRenderLoopActive) {
        this._stopRenderLoop();
        this._startRenderLoop();
      } else if (this.currentScreen === "game") {
        this.render();
      }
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

        if (
          this.isPaused ||
          event.repeat ||
          (this.hudManager && this.hudManager.isBusy)
        ) {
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
      if (
        this.currentScreen !== "game" ||
        this.isPaused ||
        (this.hudManager && this.hudManager.isBusy) ||
        !this.renderer ||
        !this.previewController
      ) {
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
        this.isPaused ||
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
     * Handles safe continuation, trap Game Over, and destination Victory.
     * @param {object|null} tile
     * @param {HTMLCanvasElement} canvas
     */
    _attemptMoveToTile(tile, canvas) {
      const nowMs = performance.now();
      const gameTimeMs = this._getGameTime(nowMs);
      if (
        tile &&
        this.tileInteraction.status === TileMemory.ATTEMPT_STATUS.PLAYING &&
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.ACTIVE
      ) {
        this.audioManager.play("tileSelect");
      }
      const isTileBlocked = Boolean(
        tile && this.blockerSystem && this.blockerSystem.isTileBlocked(tile.row, tile.col)
      );
      const result = this.tileInteraction.selectTile(
        tile,
        this.boardGrid,
        this.previewController.phase,
        nowMs,
        this.playerCharacter.isMoving(),
        isTileBlocked
      );

      const position = this.tileInteraction.currentPos;
      const destination = this.boardGrid.destination;
      const maxDistance =
        Math.abs(this.boardGrid.start.row - destination.row) +
        Math.abs(this.boardGrid.start.col - destination.col);
      const remainingDistance = position
        ? Math.abs(position.row - destination.row) +
          Math.abs(position.col - destination.col)
        : maxDistance;
      const progressRatio =
        maxDistance > 0 ? 1 - remainingDistance / maxDistance : 0;

      this.hudManager.updateInteractionFeedback(
        {
          moves: this.tileInteraction.moves,
          score: this.tileInteraction.score,
        },
        result,
        progressRatio
      );

      if (!result.accepted) {
        return;
      }

      this._tileFeedback = {
        tileId: result.tile.id,
        outcome: result.outcome,
        startedAtMs: gameTimeMs,
      };

      if (result.outcome === "safe") {
        this.audioManager.play("safeMove");
        this.playerCharacter.moveTo(result.tile.row, result.tile.col, gameTimeMs);
        this._syncTutorialHint(this.previewController.phase, result);
      } else if (result.outcome === "trap") {
        this.audioManager.play("trap");
        this._syncTutorialHint(this.previewController.phase, result);
        this._handleTrapTriggered();
      } else if (result.outcome === "goal") {
        this.playerCharacter.moveTo(result.tile.row, result.tile.col, gameTimeMs);
        this._syncTutorialHint(this.previewController.phase, result);
        this._handleDestinationReached(gameTimeMs);
      }

      this._updateHoverCursor(canvas, tile);
      this.render(nowMs);
    }

    /**
     * Stops movement and shows the Game Over overlay after a trap is triggered.
     */
    _handleTrapTriggered() {
      this._clearOutcomeTimer();
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      if (this.blockerSystem) {
        this.blockerSystem.stop();
      }
      const stats = {
        score: this.tileInteraction.score,
        moves: this.tileInteraction.moves,
      };
      const level = this.activeLevel;

      this._outcomeTimerId = global.setTimeout(() => {
        this._outcomeTimerId = null;
        if (this.currentScreen === "game") {
          this.audioManager.play("gameOver");
          this.hudManager.showGameOverOverlay(stats, level, "trap");
        }
      }, 260);
    }

    /**
     * Stops movement and shows the Time's Up Game Over overlay when the countdown reaches 0.
     */
    _handleTimeExpired() {
      if (!this.tileInteraction.expireTime()) {
        return;
      }

      this._clearOutcomeTimer();
      if (this.blockerSystem) {
        this.blockerSystem.stop();
      }

      const canvas = document.getElementById("game-canvas");
      this.hoveredTileId = null;
      if (canvas) {
        canvas.style.cursor = "default";
      }

      const stats = {
        score: this.tileInteraction.score,
        moves: this.tileInteraction.moves,
      };

      if (this.currentScreen === "game") {
        this.audioManager.play("gameOver");
        this.hudManager.showGameOverOverlay(stats, this.activeLevel, "timeout");
        this.render();
      }
    }

    /**
     * Triggers the destination celebration, unlocks the next level (if any),
     * and presents the Victory or Final Completion screen.
     * @param {number} nowMs
     */
    _handleDestinationReached(nowMs) {
      if (
        this._completionScored ||
        this.tileInteraction.status !== TileMemory.ATTEMPT_STATUS.COMPLETED
      ) {
        return;
      }
      this._completionScored = true;

      this._clearOutcomeTimer();
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      if (this.blockerSystem) {
        this.blockerSystem.stop();
      }
      this._celebrationStartMs = nowMs;

      const totalLevels = TileMemory.LEVELS.length;
      const isFinalLevel = this.activeLevel.id >= totalLevels;
      const scoreRules = TileMemory.SCORE_RULES;
      const optimalMoves = Math.max(1, this.boardGrid.getSafePath().length - 1);
      const extraMoves = Math.max(0, this.tileInteraction.moves - optimalMoves);
      const efficiencyBonus = Math.max(
        0,
        scoreRules.EFFICIENCY_BONUS -
          extraMoves * scoreRules.EXTRA_MOVE_PENALTY
      );
      const isCleanRun = this.tileInteraction.mistakes === 0;
      const cleanRunBonus = isCleanRun ? scoreRules.CLEAN_RUN_BONUS : 0;

      const timeBonus =
        this.levelTimer && this.levelTimer.isTimed
          ? (this.levelTimer.getRemainingSeconds() || 0) *
            scoreRules.TIME_BONUS_PER_SECOND
          : 0;
      const grandmasterBonus = isFinalLevel ? scoreRules.FINAL_LEVEL_BONUS : 0;
      this.tileInteraction.score +=
        efficiencyBonus + cleanRunBonus + timeBonus + grandmasterBonus;

      const twoStarMoveLimit = Math.max(2, Math.ceil(optimalMoves * 0.25));
      let stars = 1;
      if (isCleanRun && extraMoves <= 1) {
        stars = 3;
      } else if (isCleanRun && extraMoves <= twoStarMoveLimit) {
        stars = 2;
      }

      if (this.hudManager && this.hudManager.elements.hudScore) {
        this.hudManager.elements.hudScore.textContent = String(this.tileInteraction.score);
      }

      this.progressionManager.completeLevel(
        this.activeLevel.id,
        this.tileInteraction.score,
        stars
      );
      if (this.hudManager) {
        this.hudManager.updateProgressionState(this.progressionManager);
      }

      const stats = {
        score: this.tileInteraction.score,
        moves: this.tileInteraction.moves,
        stars,
      };
      const level = this.activeLevel;

      this._outcomeTimerId = global.setTimeout(() => {
        this._outcomeTimerId = null;
        if (this.currentScreen === "game") {
          this.audioManager.play("levelComplete");
          this.hudManager.showVictoryOverlay(stats, level, isFinalLevel);
        }
      }, 320);
    }

    /**
     * Cancels any pending Game Over / Victory display timeout.
     */
    _clearOutcomeTimer() {
      if (this._outcomeTimerId !== null) {
        global.clearTimeout(this._outcomeTimerId);
        this._outcomeTimerId = null;
      }
    }

    /**
     * Updates hover highlight and pointer cursor for valid neighboring tiles.
     * @param {MouseEvent} event
     * @param {HTMLCanvasElement} canvas
     */
    _handleCanvasHover(event, canvas) {
      if (
        this.currentScreen !== "game" ||
        this.isPaused ||
        !this.renderer ||
        !this.previewController
      ) {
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
      const isBlocked = Boolean(
        tile && this.blockerSystem && this.blockerSystem.isTileBlocked(tile.row, tile.col)
      );
      const canSelect =
        this.tileInteraction.status === ATTEMPT_STATUS.PLAYING &&
        !this.playerCharacter.isMoving() &&
        !isBlocked &&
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
     * Updates animated visuals smoothly or at a lower rate when animations are disabled.
     */
    _startRenderLoop() {
      if (this._animRafId !== null || this._animTimeoutId !== null) {
        return;
      }
      const tick = () => {
        this._animRafId = null;
        this._animTimeoutId = null;
        if (this.currentScreen !== "game" || this.isPaused) {
          return;
        }
        const nowMs = performance.now();
        this.playerCharacter.update(this._getGameTime(nowMs));
        if (this.blockerSystem) {
          this.blockerSystem.update(nowMs, this.playerCharacter.getOccupiedTiles());
        }
        this.render(nowMs);
        if (this.animationsEnabled) {
          this._animRafId = global.requestAnimationFrame(tick);
        } else {
          this._animTimeoutId = global.setTimeout(tick, 100);
        }
      };
      if (this.animationsEnabled) {
        this._animRafId = global.requestAnimationFrame(tick);
      } else {
        this._animTimeoutId = global.setTimeout(tick, 100);
      }
    }

    /**
     * Stops the animation loop when leaving the Game Screen.
     */
    _stopRenderLoop() {
      if (this._animRafId !== null) {
        global.cancelAnimationFrame(this._animRafId);
        this._animRafId = null;
      }
      if (this._animTimeoutId !== null) {
        global.clearTimeout(this._animTimeoutId);
        this._animTimeoutId = null;
      }
    }

    /**
     * Returns game animation time with paused intervals removed.
     * @param {number} [nowMs]
     * @returns {number}
     */
    _getGameTime(nowMs = performance.now()) {
      const currentPauseMs =
        this._pausedAtMs === null ? 0 : nowMs - this._pausedAtMs;
      return nowMs - this._pausedDurationMs - currentPauseMs;
    }

    /**
     * Pauses gameplay systems without resetting the current level attempt.
     * @returns {boolean}
     */
    pauseGame() {
      const status = this.tileInteraction.status;
      if (
        this.currentScreen !== "game" ||
        this.isPaused ||
        (status !== TileMemory.ATTEMPT_STATUS.IDLE &&
          status !== TileMemory.ATTEMPT_STATUS.PLAYING)
      ) {
        return false;
      }

      if (this.levelTimer) {
        this.levelTimer.pause();
      }
      const nextStatus = this.tileInteraction.status;
      if (
        nextStatus !== TileMemory.ATTEMPT_STATUS.IDLE &&
        nextStatus !== TileMemory.ATTEMPT_STATUS.PLAYING
      ) {
        return false;
      }

      const nowMs = performance.now();
      const gameTimeMs = this._getGameTime(nowMs);
      if (this.previewController) {
        this.previewController.pause();
      }
      this.playerCharacter.update(gameTimeMs);
      if (this.blockerSystem) {
        this.blockerSystem.pause(nowMs, this.playerCharacter.getOccupiedTiles());
      }
      this.render(nowMs);

      this._pausedAtMs = nowMs;
      this.isPaused = true;
      this._stopRenderLoop();
      this.hudManager.showPauseOverlay();
      return true;
    }

    /**
     * Resumes paused gameplay at the exact preview, timer, and animation state.
     * @returns {boolean}
     */
    resumeGame() {
      if (this.currentScreen !== "game" || !this.isPaused) {
        return false;
      }

      const nowMs = performance.now();
      if (this._pausedAtMs !== null) {
        this._pausedDurationMs += nowMs - this._pausedAtMs;
        this._pausedAtMs = null;
      }
      this.isPaused = false;
      this.hudManager.hidePauseOverlay(true);

      if (this.previewController.phase === TileMemory.GAME_PHASES.IDLE) {
        if (this.canvasManager) {
          this.canvasManager.resize();
        }
        this.blockerSystem.start(nowMs);
        this.previewController.start(this.boardGrid);
      } else {
        this.previewController.resume();
        this.levelTimer.resume();
        this.blockerSystem.resume(nowMs);
      }

      this._startRenderLoop();
      this.render(nowMs);
      return true;
    }

    /**
     * Clears pause state when restarting or leaving gameplay.
     */
    _clearPauseState() {
      if (this._pausedAtMs !== null) {
        this._pausedDurationMs += performance.now() - this._pausedAtMs;
        this._pausedAtMs = null;
      }
      this.isPaused = false;
      if (this.hudManager) {
        this.hudManager.hidePauseOverlay();
      }
    }

    /**
     * Starts the blocker patrol, memory preview, and game animation loop.
     */
    _startLevelFlow() {
      this._pinnedHint = null;
      this.blockerSystem.start(performance.now());
      this.previewController.start(this.boardGrid);
      this._startRenderLoop();
    }

    /**
     * Transitions from the Main Menu to the Game Screen, places character at start,
     * sizes the canvas, and starts the memory preview + 3, 2, 1 countdown.
     */
    openGameScreen() {
      if (
        this.currentScreen === "game" ||
        (this.hudManager && this.hudManager.isBusy)
      ) {
        return;
      }

      this.hudManager.showLoading();
      this._clearPauseState();
      this._clearOutcomeTimer();
      this._celebrationStartMs = null;
      this._completionScored = false;
      this.currentScreen = "game";
      this.tileInteraction.reset();
      if (this.levelTimer) {
        this.levelTimer.reset(this.activeLevel.timeLimitSec);
      }
      this.hoveredTileId = null;
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);
      if (!this.activeLevel.isTutorial && (this.activeLevel.blockerCount || 0) === 0 && this.activeLevel.id !== 3 && this.activeLevel.id !== 4 && !this.activeLevel.isFinalStage) {
        this.hudManager.updateTutorialHint(false);
      }
      this.hudManager.showGameScreen();

      // Re-measure canvas once the Game Screen container becomes visible,
      // then start the preview and character animation loop.
      global.requestAnimationFrame(() => {
        if (this.currentScreen !== "game" || this.isPaused) {
          return;
        }
        if (this.canvasManager) {
          this.canvasManager.resize();
        }
        if (this.previewController.phase === TileMemory.GAME_PHASES.IDLE) {
          this._startLevelFlow();
        } else {
          this._startRenderLoop();
        }
        this.hudManager.hideLoading();
      });
    }

    /**
     * Returns from the Game Screen back to the Main Menu and stops pending timers.
     */
    openMenuScreen() {
      if (this.hudManager && this.hudManager.isBusy) {
        return;
      }
      this._clearPauseState();
      this._clearOutcomeTimer();
      this._celebrationStartMs = null;
      this._completionScored = false;
      this.currentScreen = "menu";
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this._stopRenderLoop();
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      if (this.blockerSystem) {
        this.blockerSystem.stop();
      }
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hudManager.updateTutorialHint(false);
      this.hudManager.updateProgressionState(this.progressionManager);
      this.hudManager.showMenuScreen();
    }

    /**
     * Opens Level Selection and pauses any active gameplay systems.
     */
    openLevelSelectScreen() {
      if (this.hudManager && this.hudManager.isBusy) {
        return;
      }
      this._clearPauseState();
      this._clearOutcomeTimer();
      this._celebrationStartMs = null;
      this._completionScored = false;
      this.currentScreen = "levels";
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this._stopRenderLoop();
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      if (this.blockerSystem) {
        this.blockerSystem.stop();
      }
      if (this.previewController) {
        this.previewController.stop();
      }
      this.hudManager.updateTutorialHint(false);
      this.hudManager.updateProgressionState(this.progressionManager);
      this.hudManager.showLevelSelectScreen();
    }

    /**
     * Switches the active unlocked level configuration, generates a valid board,
     * places the character at the starting tile, and runs preview if on Game Screen.
     * @param {number} levelId
     * @returns {boolean}
     */
    selectLevel(levelId) {
      if (!this.progressionManager.isUnlocked(levelId)) {
        return false;
      }
      if (this.hudManager && this.hudManager.isBusy) {
        return false;
      }
      const preparingInGame = this.currentScreen === "game";
      if (preparingInGame) {
        this.hudManager.showLoading("Preparing the next level…");
      }

      this._pinnedHint = null;
      this._clearPauseState();
      this._clearOutcomeTimer();
      this._celebrationStartMs = null;
      this._completionScored = false;
      if (this.previewController) {
        this.previewController.stop();
      }
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this.activeLevel = TileMemory.getLevelById(levelId);
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);
      if (this.levelTimer) {
        this.levelTimer.reset(this.activeLevel.timeLimitSec);
      }
      if (!this.activeLevel.isTutorial && (this.activeLevel.blockerCount || 0) === 0 && this.activeLevel.id !== 3 && this.activeLevel.id !== 4 && !this.activeLevel.isFinalStage) {
        this.hudManager.updateTutorialHint(false);
      }

      if (this.currentScreen === "game") {
        this.blockerSystem.start(performance.now());
        this.previewController.start(this.boardGrid);
        this.hudManager.hideLoading();
      }
      return true;
    }

    /**
     * Opens the next unlocked level from the Victory overlay (Levels 1-4).
     * Does nothing if Level 5 is active or if the next level is still locked.
     * @returns {boolean}
     */
    continueToNextLevel() {
      const nextLevelId = this.activeLevel.id + 1;
      if (
        nextLevelId > TileMemory.LEVELS.length ||
        !this.progressionManager.isUnlocked(nextLevelId)
      ) {
        return false;
      }

      return this.selectLevel(nextLevelId);
    }

    /**
     * Generates a fresh board for the current level, resets the character to start,
     * and runs its preview + countdown.
     */
    restartLevel() {
      if (this.hudManager && this.hudManager.isBusy) {
        return;
      }
      const preparingInGame = this.currentScreen === "game";
      if (preparingInGame) {
        this.hudManager.showLoading("Preparing your level…");
      }
      this._pinnedHint = null;
      this._clearPauseState();
      this._clearOutcomeTimer();
      this._celebrationStartMs = null;
      this._completionScored = false;
      if (this.previewController) {
        this.previewController.stop();
      }
      if (this.levelTimer) {
        this.levelTimer.stop();
      }
      this.hoveredTileId = null;
      this.tileInteraction.reset();
      this.boardGrid = this._createPopulatedBoard(this.activeLevel);
      this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
      this.hudManager.updateActiveLevel(this.activeLevel);
      if (this.levelTimer) {
        this.levelTimer.reset(this.activeLevel.timeLimitSec);
      }
      if (!this.activeLevel.isTutorial && (this.activeLevel.blockerCount || 0) === 0 && this.activeLevel.id !== 3 && this.activeLevel.id !== 4 && !this.activeLevel.isFinalStage) {
        this.hudManager.updateTutorialHint(false);
      }

      if (this.currentScreen === "game") {
        this.blockerSystem.start(performance.now());
        this.previewController.start(this.boardGrid);
        this._startRenderLoop();
        this.hudManager.hideLoading();
      }
    }

    /**
     * Handles phase transitions from PreviewController and refreshes UI + canvas.
     * @param {object} snapshot
     */
    _handlePhaseChange(snapshot) {
      if (snapshot.phase === TileMemory.GAME_PHASES.PREVIEW) {
        this._tileFeedback = null;
      }

      if (snapshot.phase === TileMemory.GAME_PHASES.ACTIVE) {
        this.tileInteraction.beginAttempt(this.boardGrid);
        this.playerCharacter.placeAt(this.boardGrid.start.row, this.boardGrid.start.col);
        if (this.levelTimer) {
          this.levelTimer.start(this.activeLevel.timeLimitSec);
        }
      } else if (this.levelTimer && snapshot.phase === TileMemory.GAME_PHASES.PREVIEW) {
        this.levelTimer.reset(this.activeLevel.timeLimitSec);
      }

      if (this.hudManager) {
        this.hudManager.updatePhaseState(snapshot, this.activeLevel);
        this._syncTutorialHint(snapshot.phase);
      }
      if (this.currentScreen === "game") {
        this.render();
      }
    }

    /**
     * Shows non-spoiling advice for the current level phase without changing game state.
     */
    _showGameplayHint() {
      if (
        !this.hudManager ||
        !this.settingsManager.get("showTutorialHints") ||
        this.currentScreen !== "game" ||
        this.isPaused
      ) {
        return;
      }

      const { GAME_PHASES, ATTEMPT_STATUS } = TileMemory;
      const phase = this.previewController && this.previewController.phase;
      const canShowDuringPhase =
        phase === GAME_PHASES.PREVIEW ||
        phase === GAME_PHASES.COUNTDOWN ||
        phase === GAME_PHASES.ACTIVE;
      const isFinishedAttempt = [
        ATTEMPT_STATUS.TRAPPED,
        ATTEMPT_STATUS.TIMED_OUT,
        ATTEMPT_STATUS.COMPLETED,
      ].includes(this.tileInteraction.status);
      if (!canShowDuringPhase || isFinishedAttempt) return;

      let message;
      let variant = "tutorial";
      if (phase === GAME_PHASES.PREVIEW) {
        message = this.activeLevel.id === 2
          ? "Remember the turns on the route to GOAL; hidden traps and blockers need care."
          : "Watch the route from START to GOAL. Notice its turns and remember it in short sections.";
        if (this.activeLevel.id === 2) variant = "blocker";
      } else if (phase === GAME_PHASES.COUNTDOWN) {
        message = this.activeLevel.id === 2
          ? "Recall the next turn and watch the blockers; move only when your next tile is clear."
          : "Replay the route in your mind, then choose one adjacent tile at a time.";
        if (this.activeLevel.id === 2) variant = "blocker";
      } else if (this.activeLevel.id === 1) {
        message = this.tileInteraction.moves === 0
          ? "Start with one adjacent step you remember from the preview; avoid guessing."
          : "Pause at each safe tile and recall the next turn from the preview.";
      } else if (this.activeLevel.id === 2) {
        message = this.tileInteraction.moves === 0
          ? "Take one remembered adjacent step when clear; avoid guessing where traps may hide."
          : "Think in route sections; avoid guessing at turns and wait for blockers to clear.";
        variant = "blocker";
      } else if (this.activeLevel.blockerCount > 0) {
        message = "Take your time: wait until the next tile is clear, then follow the route you remember.";
        variant = "blocker";
      } else if (typeof this.activeLevel.timeLimitSec === "number") {
        message = "Stay calm and move one adjacent step at a time using the route you memorized.";
        variant = "timer";
      } else {
        message = "Recall the route a section at a time and only move to an adjacent tile.";
      }

      this.hudManager.updateTutorialHint(true, message, {
        badge: "Hint",
        variant,
      });
      this._pinnedHint = {
        levelId: this.activeLevel.id,
        phase,
        moves: this.tileInteraction.moves,
        message,
        variant,
      };
    }

    /**
     * Keeps phase- and level-specific gameplay guidance synchronized with current state.
     * @param {string} phase
     * @param {{ outcome?: string }} [result]
     */
    _syncTutorialHint(phase, result) {
      if (!this.hudManager) return;
      const { GAME_PHASES } = TileMemory;
      const hintsEnabled = this.settingsManager.get("showTutorialHints");
      const phaseAllowsHint =
        phase === GAME_PHASES.PREVIEW ||
        phase === GAME_PHASES.COUNTDOWN ||
        phase === GAME_PHASES.ACTIVE;
      const attemptIsAvailable = ![
        TileMemory.ATTEMPT_STATUS.TRAPPED,
        TileMemory.ATTEMPT_STATUS.TIMED_OUT,
        TileMemory.ATTEMPT_STATUS.COMPLETED,
      ].includes(this.tileInteraction.status);
      this.hudManager.setHintButtonVisible(
        hintsEnabled && phaseAllowsHint && attemptIsAvailable
      );

      if (!hintsEnabled) {
        this._pinnedHint = null;
        this.hudManager.updateTutorialHint(false);
        return;
      }

      if (this._pinnedHint) {
        const hintIsCurrent =
          this._pinnedHint.levelId === this.activeLevel.id &&
          this._pinnedHint.phase === phase &&
          this._pinnedHint.moves === this.tileInteraction.moves;
        if (hintIsCurrent) {
          this.hudManager.updateTutorialHint(true, this._pinnedHint.message, {
            badge: "Hint",
            variant: this._pinnedHint.variant,
          });
          return;
        }
        this._pinnedHint = null;
      }

      const hasBlockers = (this.activeLevel.blockerCount || 0) > 0;
      const isTimedIntro = this.activeLevel.id === 3 && typeof this.activeLevel.timeLimitSec === "number";
      const isFinalStage = Boolean(this.activeLevel.isFinalStage);
      const isEarlyLevel = this.activeLevel.id <= 2;

      if (!isEarlyLevel && !hasBlockers && !isTimedIntro && !isFinalStage) {
        this.hudManager.updateTutorialHint(false);
        return;
      }

      if (isFinalStage) {
        let finalMsg = `Grandmaster (${this.activeLevel.timeLimitSec}s): 16 hidden traps & 4 blockers — reach the golden FINALE!`;
        if (result && result.outcome === "goal") {
          finalMsg = "GRANDMASTER COMPLETE! You conquered the final board!";
        } else if (result && result.outcome === "trap") {
          finalMsg = "Hidden trap triggered in the finale! Retry and trust your memory.";
        } else if (phase === GAME_PHASES.PREVIEW) {
          finalMsg = `Final Challenge (${(this.activeLevel.previewMs / 1000).toFixed(1)}s preview): Memorize the winding route past 16 traps!`;
        } else if (phase === GAME_PHASES.COUNTDOWN) {
          finalMsg = `Get ready! 4 dynamic blockers patrol the 6 × 6 arena (${this.activeLevel.timeLimitSec}s timer).`;
        }
        this.hudManager.updateTutorialHint(true, finalMsg, {
          badge: "Final Stage",
          variant: "finale",
        });
        return;
      }

      if (this.activeLevel.id === 4) {
        let l4Msg = `Dynamic Blockers (${this.activeLevel.timeLimitSec}s): Watch 3-tile sweeps — cyan arrows show open moves.`;
        if (result && result.outcome === "goal") {
          l4Msg = "Outstanding focus! You mastered the changing blocker patterns.";
        } else if (result && result.outcome === "trap") {
          l4Msg = "Hidden trap triggered! Click Retry Level to try again.";
        } else if (phase === GAME_PHASES.PREVIEW) {
          l4Msg = `Memorize the longer route (${(this.activeLevel.previewMs / 1000).toFixed(1)}s) — 3 blockers sweep along dashed lanes!`;
        } else if (phase === GAME_PHASES.COUNTDOWN) {
          l4Msg = `Get ready! Track the changing blocker lanes (${this.activeLevel.timeLimitSec}s timer).`;
        }
        this.hudManager.updateTutorialHint(true, l4Msg, {
          badge: "3 Blockers",
          variant: "blocker",
        });
        return;
      }

      if (isTimedIntro) {
        let timerMsg = `Countdown Challenge (${this.activeLevel.timeLimitSec}s): Recall the safe route and avoid the 7 hidden traps!`;
        if (result && result.outcome === "goal") {
          timerMsg = "Awesome! You beat the countdown and reached GOAL safely.";
        } else if (result && result.outcome === "trap") {
          timerMsg = "That tile was a hidden trap! Click Retry Level to try again.";
        } else if (phase === GAME_PHASES.PREVIEW) {
          timerMsg = `Memorize the longer safe path carefully — the ${this.activeLevel.timeLimitSec}s timer starts after the preview!`;
        } else if (phase === GAME_PHASES.COUNTDOWN) {
          timerMsg = `Get ready! Timer (${this.activeLevel.timeLimitSec}s) starts right after the countdown.`;
        }
        this.hudManager.updateTutorialHint(true, timerMsg, {
          badge: `${this.activeLevel.timeLimitSec}s Timer`,
          variant: "timer",
        });
        return;
      }

      if (this.activeLevel.id === 2) {
        let levelTwoMessage = "Remember the turns on the route to GOAL; hidden traps and blockers need care.";
        if (result && result.outcome === "trap") {
          levelTwoMessage = "That was a hidden trap. On retry, focus on where the route became uncertain and watch blocker timing.";
        } else if (result && result.outcome === "goal") {
          levelTwoMessage = "Great memory and timing! You followed the route to the destination.";
        } else if (phase === GAME_PHASES.COUNTDOWN) {
          levelTwoMessage = "Recall the next turn, beware hidden traps, and wait for a clear tile.";
        } else if (phase === GAME_PHASES.ACTIVE) {
          levelTwoMessage = this.tileInteraction.moves === 0
            ? "Take one remembered adjacent step when clear; pause before guessing at a turn."
            : "Think in route sections; hidden traps reward careful memory, not guesses.";
        }
        this.hudManager.updateTutorialHint(true, levelTwoMessage, {
          badge: "Level 2",
          variant: "blocker",
        });
        return;
      }

      if (hasBlockers) {
        let blockerMsg =
          "Orange blockers patrol back and forth predictably. Wait for a tile to clear before stepping!";
        if (result && result.outcome === "goal") {
          blockerMsg = "Great timing! You cleared the blockers and reached GOAL.";
        } else if (result && result.outcome === "trap") {
          blockerMsg = "Watch out for hidden traps! Click Retry Level to try again.";
        } else if (phase === GAME_PHASES.PREVIEW) {
          blockerMsg =
            "Memorize the green route! Orange blockers slide along dashed lanes — they pause at each tile.";
        } else if (phase === GAME_PHASES.COUNTDOWN) {
          blockerMsg = "Watch the blockers' patrol rhythm and get ready to move!";
        }
        this.hudManager.updateTutorialHint(true, blockerMsg, {
          badge: "Blockers",
          variant: "blocker",
        });
        return;
      }

      let message = "Watch and memorize the glowing green path to the golden GOAL tile.";

      if (result && result.outcome === "trap") {
        message = "That tile was a hidden trap! Click Retry Level and follow the 4s green path.";
      } else if (result && result.outcome === "goal") {
        message = "Great job! You reached the golden GOAL tile safely.";
      } else if (phase === GAME_PHASES.PREVIEW) {
        message =
          "Step 1: Memorize this simple green route to the golden GOAL tile (no timer!).";
      } else if (phase === GAME_PHASES.COUNTDOWN) {
        message = "Get ready! Remember the safe path — traps are hidden on the other tiles.";
      } else if (phase === GAME_PHASES.ACTIVE) {
        if (this.tileInteraction.moves === 0) {
          message =
            "Step 2: Choose one adjacent tile at a time using the route you memorized.";
        } else {
          message =
            "Nice move! Follow remembered safe steps to GOAL; unremembered tiles may hide traps.";
        }
      }

      this.hudManager.updateTutorialHint(true, message, {
        badge: "Tutorial",
        variant: "tutorial",
      });
    }

    /**
     * Draws the current BoardGrid, moving blockers, player character, and celebration particles.
     * @param {number} [timeMs]
     */
    render(timeMs = performance.now()) {
      if (!this.renderer || !this.canvasManager || !this.boardGrid) return;
      const gameTimeMs = this._getGameTime(timeMs);
      const visualTimeMs = this.animationsEnabled ? gameTimeMs : 0;
      const isPreview =
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.PREVIEW;
      const isActive =
        this.previewController &&
        this.previewController.phase === TileMemory.GAME_PHASES.ACTIVE;

      const celebrationElapsedMs =
        this.animationsEnabled && this._celebrationStartMs !== null
          ? Math.max(0, gameTimeMs - this._celebrationStartMs)
          : null;
      const previewElapsedMs = isPreview && this.animationsEnabled
        ? Math.max(
            0,
            this.previewController.previewTotalMs -
              this.previewController.previewRemainingMs
          )
        : null;

      this.renderer.render(
        {
          width: this.canvasManager.width,
          height: this.canvasManager.height,
        },
        this.boardGrid,
        {
          showSafePathTrace: isPreview,
          validTileIds: isActive
            ? this.tileInteraction.getValidNextTileIds(this.boardGrid, this.blockerSystem)
            : null,
          movableTileIds: isActive
            ? this.tileInteraction.getMovableTileIds(this.boardGrid, this.blockerSystem)
            : null,
          blockedTileIds: this.blockerSystem ? this.blockerSystem.getBlockedTileIds() : null,
          incomingBlockerIds: this.blockerSystem
            ? this.blockerSystem.getIncomingTileIds()
            : null,
          hoveredTileId: isActive ? this.hoveredTileId : null,
          currentPos: isActive ? this.tileInteraction.currentPos : null,
          playerCharacter: this.playerCharacter,
          blockers: this.blockerSystem ? this.blockerSystem.getBlockers() : null,
          timeMs: visualTimeMs,
          previewElapsedMs,
          tileFeedback: this.animationsEnabled ? this._tileFeedback : null,
          celebrationElapsedMs,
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
