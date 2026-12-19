(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Five prepared levels with fair, progressive difficulty:
   * - Level 1: Untimed beginner tutorial (2x3, L-path, 4.0s preview)
   * - Level 2: Predictable moving blockers (3x4, 2 blockers, 3.0s preview)
   * - Level 3: Timed countdown challenge with longer multi-pattern paths & 7 hidden traps (4x4, 45s)
   * - Level 4: Larger grid & faster preview (4x5, 60s)
   * - Level 5: Grandmaster challenge (6x6, 90s)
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
      minPathLength: 4,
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
      minPathLength: 6,
      previewMs: 3000,
      timeLimitSec: null,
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
      trapCount: 7,
      blockerCount: 0,
      minPathTurns: 3,
      minPathLength: 9,
      previewMs: 2200,
      timeLimitSec: 45,
      accentColor: "#fbbf24",
    }),
    Object.freeze({
      id: 4,
      name: "Deep Focus",
      difficulty: "Hard",
      difficultyKey: "hard",
      isTutorial: false,
      rows: 5,
      cols: 5,
      trapCount: 10,
      blockerCount: 3,
      blockerPatternMode: "dynamic",
      minPathTurns: 4,
      minPathLength: 12,
      previewMs: 1800,
      timeLimitSec: 65,
      accentColor: "#fb923c",
    }),
    Object.freeze({
      id: 5,
      name: "Grandmaster",
      difficulty: "Expert",
      difficultyKey: "expert",
      isTutorial: false,
      isFinalStage: true,
      rows: 6,
      cols: 6,
      trapCount: 16,
      blockerCount: 4,
      blockerPatternMode: "dynamic",
      blockerStepMs: 950,
      minPathTurns: 5,
      minPathLength: 16,
      previewMs: 1600,
      timeLimitSec: 75,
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
