(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Five prepared levels with progressively larger floor-tile grids,
   * planned safe/trap tile counts, optional moving blockers, preview windows, and time budgets.
   * Level 1 is an untimed beginner tutorial; Level 2 introduces predictable moving blockers.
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
      blockerCount: 0,
      minPathTurns: 1,
      previewMs: 4000,
      timeLimitSec: null,
      accentColor: "#34d399",
    }),
    Object.freeze({
      id: 2,
      name: "Steady Pace",
      difficulty: "Easy",
      difficultyKey: "normal",
      isTutorial: false,
      rows: 3,
      cols: 4,
      trapCount: 4,
      blockerCount: 2,
      minPathTurns: 2,
      previewMs: 3000,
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
      blockerCount: 0,
      minPathTurns: 2,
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
      blockerCount: 0,
      minPathTurns: 2,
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
      blockerCount: 0,
      minPathTurns: 3,
      previewMs: 1200,
      timeLimitSec: 120,
      accentColor: "#fb7185",
    }),
  ]);

  /**
   * Returns total tiles and planned safe/trap/blocker counts for a level config.
   * @param {object} level
   * @returns {{ totalTiles: number, safeCount: number, trapCount: number, blockerCount: number }}
   */
  function getLevelMetrics(level) {
    const totalTiles = level.rows * level.cols;
    const trapCount = Math.min(totalTiles, Math.max(0, level.trapCount || 0));
    return {
      totalTiles,
      safeCount: totalTiles - trapCount,
      trapCount,
      blockerCount: Math.max(0, level.blockerCount || 0),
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
