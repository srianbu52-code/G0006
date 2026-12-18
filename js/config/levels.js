(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Five prepared levels with progressively larger floor-tile grids,
   * planned safe/trap tile counts, shorter preview windows, and time budgets.
   * Level 1 is a relaxed beginner tutorial with no timer and a long preview.
   */
  const LEVELS = Object.freeze([
    Object.freeze({
      id: 1,
      name: "Tutorial",
      difficulty: "Beginner",
      difficultyKey: "easy",
      isTutorial: true,
      rows: 2,
      cols: 3,
      trapCount: 2,
      previewMs: 4000,
      timeLimitSec: null,
      accentColor: "#34d399",
    }),
    Object.freeze({
      id: 2,
      name: "Steady Pace",
      difficulty: "Normal",
      difficultyKey: "normal",
      isTutorial: false,
      rows: 3,
      cols: 4,
      trapCount: 4,
      previewMs: 2200,
      timeLimitSec: 60,
      accentColor: "#22d3ee",
    }),
    Object.freeze({
      id: 3,
      name: "Sharp Mind",
      difficulty: "Medium",
      difficultyKey: "medium",
      isTutorial: false,
      rows: 4,
      cols: 4,
      trapCount: 6,
      previewMs: 1800,
      timeLimitSec: 75,
      accentColor: "#fbbf24",
    }),
    Object.freeze({
      id: 4,
      name: "Deep Focus",
      difficulty: "Hard",
      difficultyKey: "hard",
      isTutorial: false,
      rows: 4,
      cols: 5,
      trapCount: 8,
      previewMs: 1500,
      timeLimitSec: 90,
      accentColor: "#fb923c",
    }),
    Object.freeze({
      id: 5,
      name: "Grandmaster",
      difficulty: "Expert",
      difficultyKey: "expert",
      isTutorial: false,
      rows: 6,
      cols: 6,
      trapCount: 15,
      previewMs: 1200,
      timeLimitSec: 120,
      accentColor: "#fb7185",
    }),
  ]);

  /**
   * Returns total tiles and planned safe/trap counts for a level config.
   * @param {object} level
   * @returns {{ totalTiles: number, safeCount: number, trapCount: number }}
   */
  function getLevelMetrics(level) {
    const totalTiles = level.rows * level.cols;
    const trapCount = Math.min(totalTiles, Math.max(0, level.trapCount || 0));
    return {
      totalTiles,
      safeCount: totalTiles - trapCount,
      trapCount,
    };
  }

  /**
   * Finds a level configuration by 1-based id, defaulting to Level 1.
   * @param {number} levelId
   * @returns {object}
   */
  function getLevelById(levelId) {
    return LEVELS.find((lvl) => lvl.id === levelId) || LEVELS[0];
  }

  TileMemory.LEVELS = LEVELS;
  TileMemory.getLevelMetrics = getLevelMetrics;
  TileMemory.getLevelById = getLevelById;
})(window);
