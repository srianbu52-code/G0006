(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const STORAGE_KEY_PROGRESSION = "tileMemory_progression";
  const LEGACY_KEY_UNLOCKED = "tileMemory_highestUnlockedLevel";

  /**
   * Manages level unlock & completion progression across all 5 levels:
   * - Initially only Level 1 is unlocked.
   * - Completing level N unlocks level N + 1 (up to totalLevels).
   * - Completing Level 5 marks the entire game as completed.
   * - Progress is preserved across menu navigation, restarts, and reloads.
   */
  class ProgressionManager {
    /**
     * @param {{
     *   totalLevels?: number,
     *   storage?: Storage|null
     * }} [options]
     */
    constructor(options = {}) {
      this.totalLevels = Math.max(
        1,
        options.totalLevels || (TileMemory.LEVELS ? TileMemory.LEVELS.length : 5)
      );
      this.storage =
        options.storage !== undefined
          ? options.storage
          : this._resolveStorage();

      this.highestUnlockedLevel = 1;
      this.completedLevels = new Set();
      this.bestScores = {};
      this.bestStars = {};
      this.gameCompleted = false;

      this.load();
    }

    /**
     * Safely resolves window.localStorage if accessible.
     * @returns {Storage|null}
     */
    _resolveStorage() {
      try {
        return global.localStorage || null;
      } catch (_err) {
        return null;
      }
    }

    /**
     * Loads persisted progression state, migrating legacy unlock data if present.
     */
    load() {
      this.highestUnlockedLevel = 1;
      this.completedLevels.clear();
      this.bestScores = {};
      this.bestStars = {};
      this.gameCompleted = false;

      if (!this.storage) {
        return;
      }

      try {
        const raw = this.storage.getItem(STORAGE_KEY_PROGRESSION);
        if (raw) {
          const parsed = JSON.parse(raw);
          const unlocked = Number.parseInt(parsed.highestUnlockedLevel, 10);
          if (Number.isFinite(unlocked) && unlocked >= 1) {
            this.highestUnlockedLevel = Math.min(this.totalLevels, unlocked);
          }

          if (Array.isArray(parsed.completedLevels)) {
            parsed.completedLevels.forEach((id) => {
              const num = Number.parseInt(id, 10);
              if (Number.isFinite(num) && num >= 1 && num <= this.totalLevels) {
                this.completedLevels.add(num);
              }
            });
          }

          if (parsed.bestScores && typeof parsed.bestScores === "object") {
            Object.entries(parsed.bestScores).forEach(([key, val]) => {
              const id = Number.parseInt(key, 10);
              const score = Number(val);
              if (
                Number.isFinite(id) &&
                id >= 1 &&
                id <= this.totalLevels &&
                Number.isFinite(score) &&
                score >= 0
              ) {
                this.bestScores[id] = score;
              }
            });
          }

          if (parsed.bestStars && typeof parsed.bestStars === "object") {
            Object.entries(parsed.bestStars).forEach(([key, val]) => {
              const id = Number.parseInt(key, 10);
              const stars = Number(val);
              if (
                Number.isFinite(id) &&
                id >= 1 &&
                id <= this.totalLevels &&
                Number.isInteger(stars) &&
                stars >= 0 &&
                stars <= 3
              ) {
                this.bestStars[id] = stars;
              }
            });
          }

          this.gameCompleted =
            Boolean(parsed.gameCompleted) ||
            this.completedLevels.has(this.totalLevels);
          return;
        }

        // Migrate legacy highestUnlockedLevel if found
        const legacyRaw = this.storage.getItem(LEGACY_KEY_UNLOCKED);
        const legacyUnlocked = Number.parseInt(legacyRaw, 10);
        if (Number.isFinite(legacyUnlocked) && legacyUnlocked >= 1) {
          this.highestUnlockedLevel = Math.min(this.totalLevels, legacyUnlocked);
          for (let id = 1; id < this.highestUnlockedLevel; id += 1) {
            this.completedLevels.add(id);
          }
          this.save();
        }
      } catch (_err) {
        // Fallback to clean Level 1 unlocked state if storage is malformed.
      }
    }

    /**
     * Persists current progression state to storage.
     */
    save() {
      if (!this.storage) return;
      try {
        const payload = {
          highestUnlockedLevel: this.highestUnlockedLevel,
          completedLevels: Array.from(this.completedLevels).sort((a, b) => a - b),
          bestScores: this.bestScores,
          bestStars: this.bestStars,
          gameCompleted: this.gameCompleted,
        };
        this.storage.setItem(STORAGE_KEY_PROGRESSION, JSON.stringify(payload));
        this.storage.setItem(
          LEGACY_KEY_UNLOCKED,
          String(this.highestUnlockedLevel)
        );
      } catch (_err) {
        // Ignore storage write failures in restricted contexts.
      }
    }

    /**
     * Returns true if levelId is unlocked and playable.
     * @param {number} levelId
     * @returns {boolean}
     */
    isUnlocked(levelId) {
      return levelId >= 1 && levelId <= this.highestUnlockedLevel;
    }

    /**
     * Returns true if levelId has been completed at least once.
     * @param {number} levelId
     * @returns {boolean}
     */
    isCompleted(levelId) {
      return this.completedLevels.has(levelId);
    }

    /**
     * Returns "completed", "unlocked", or "locked" for UI rendering.
     * @param {number} levelId
     * @returns {"completed"|"unlocked"|"locked"}
     */
    getLevelStatus(levelId) {
      if (!this.isUnlocked(levelId)) {
        return "locked";
      }
      if (this.isCompleted(levelId)) {
        return "completed";
      }
      return "unlocked";
    }

    /**
     * Returns the best recorded score for levelId, or 0 if not completed.
     * @param {number} levelId
     * @returns {number}
     */
    getBestScore(levelId) {
      return this.bestScores[levelId] || 0;
    }

    /**
     * Returns the best recorded star rating for levelId, or 0 if not completed.
     * @param {number} levelId
     * @returns {number}
     */
    getBestStars(levelId) {
      return this.bestStars[levelId] || 0;
    }

    /**
     * Marks levelId as completed, unlocks levelId + 1 (if levelId was the
     * frontier unlocked level and < totalLevels), records best score and stars,
     * and marks the entire game completed when Level 5 finishes.
     * @param {number} levelId
     * @param {number} [score]
     * @param {number} [stars]
     * @returns {{
     *   newlyCompleted: boolean,
     *   unlockedNextLevelId: number|null,
     *   gameCompleted: boolean
     * }}
     */
    completeLevel(levelId, score = 0, stars = 0) {
      if (!this.isUnlocked(levelId)) {
        return {
          newlyCompleted: false,
          unlockedNextLevelId: null,
          gameCompleted: this.gameCompleted,
        };
      }

      const newlyCompleted = !this.completedLevels.has(levelId);
      this.completedLevels.add(levelId);

      if (
        typeof score === "number" &&
        Number.isFinite(score) &&
        score > (this.bestScores[levelId] || 0)
      ) {
        this.bestScores[levelId] = score;
      }

      const validStars =
        typeof stars === "number" && Number.isInteger(stars)
          ? Math.max(0, Math.min(3, stars))
          : 0;
      if (validStars > (this.bestStars[levelId] || 0)) {
        this.bestStars[levelId] = validStars;
      }

      let unlockedNextLevelId = null;
      if (levelId < this.totalLevels && levelId + 1 > this.highestUnlockedLevel) {
        this.highestUnlockedLevel = levelId + 1;
        unlockedNextLevelId = this.highestUnlockedLevel;
      }

      if (levelId >= this.totalLevels) {
        this.gameCompleted = true;
      }

      this.save();

      return {
        newlyCompleted,
        unlockedNextLevelId,
        gameCompleted: this.gameCompleted,
      };
    }

    /**
     * Unlocks levels sequentially up to levelId (used by tests/progression helpers).
     * @param {number} levelId
     */
    unlockUpTo(levelId) {
      const clamped = Math.max(1, Math.min(this.totalLevels, levelId));
      if (clamped > this.highestUnlockedLevel) {
        this.highestUnlockedLevel = clamped;
        this.save();
      }
    }

    /**
     * Resets all progression back to initial state (only Level 1 unlocked).
     */
    resetProgress() {
      this.highestUnlockedLevel = 1;
      this.completedLevels.clear();
      this.bestScores = {};
      this.bestStars = {};
      this.gameCompleted = false;
      this.save();
    }

    /**
     * Returns a snapshot of overall game progression.
     * @returns {{
     *   highestUnlockedLevel: number,
     *   completedCount: number,
     *   totalLevels: number,
     *   gameCompleted: boolean,
     *   completedLevels: number[]
     * }}
     */
    getSummary() {
      return {
        highestUnlockedLevel: this.highestUnlockedLevel,
        completedCount: this.completedLevels.size,
        totalLevels: this.totalLevels,
        gameCompleted: this.gameCompleted,
        completedLevels: Array.from(this.completedLevels).sort((a, b) => a - b),
      };
    }
  }

  TileMemory.ProgressionManager = ProgressionManager;
})(window);
