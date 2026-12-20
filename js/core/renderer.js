(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  const BACKDROP_PALETTES = Object.freeze({
    1: Object.freeze({
      top: "#10231f",
      bottom: "#070d14",
      dots: "rgba(110, 231, 183, 0.12)",
    }),
    2: Object.freeze({
      top: "#0d1f2c",
      bottom: "#070b15",
      dots: "rgba(103, 232, 249, 0.12)",
    }),
    3: Object.freeze({
      top: "#211b16",
      bottom: "#0c0c14",
      dots: "rgba(251, 191, 36, 0.12)",
    }),
    4: Object.freeze({
      top: "#21170f",
      bottom: "#0d0b12",
      dots: "rgba(251, 146, 60, 0.12)",
    }),
    5: Object.freeze({
      top: "#19152d",
      bottom: "#080a17",
      dots: "rgba(196, 181, 253, 0.14)",
    }),
  });

  /**
   * Traces a rounded rectangle path compatible across all Canvas 2D contexts.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @param {number} radius
   */
  function traceRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /**
   * Renders the Tile Memory floor board, opposite-side Start and Destination anchors,
   * and tiles prepared for Safe/Trap classification.
   */
  class Renderer {
    /**
     * @param {CanvasRenderingContext2D} ctx
     */
    constructor(ctx) {
      if (!ctx) {
        throw new Error("Renderer requires a valid 2D rendering context.");
      }
      this.ctx = ctx;
      this.lastLayout = null;
    }

    /**
     * Draws a complete frame for the viewport size and active BoardGrid.
     * @param {{ width: number, height: number }} viewport
     * @param {object} boardGrid
     * @param {{
     *   showSafePathTrace?: boolean,
     *   validTileIds?: Set<string>,
     *   movableTileIds?: Set<string>,
     *   blockedTileIds?: Set<string>,
     *   incomingBlockerIds?: Set<string>,
     *   hoveredTileId?: string|null,
     *   currentPos?: { row: number, col: number }|null,
     *   playerCharacter?: object|null,
     *   blockers?: Array<object>|null,
     *   timeMs?: number,
     *   previewElapsedMs?: number|null,
     *   tileFeedback?: { tileId: string, outcome: string, startedAtMs: number }|null,
     *   celebrationElapsedMs?: number|null
     * }} [renderOptions]
     */
    render(viewport, boardGrid, renderOptions = {}) {
      const { width, height } = viewport;
      if (width <= 0 || height <= 0 || !boardGrid) {
        return;
      }

      const ctx = this.ctx;
      ctx.clearRect(0, 0, width, height);

      this._drawBackground(width, height, boardGrid.level, renderOptions.timeMs || 0);

      const layout = this._computeBoardLayout(width, height, boardGrid);
      this.lastLayout = layout;

      this._drawCaption(width, layout, boardGrid.level);
      this._drawBoardFrame(layout, boardGrid.level, renderOptions.timeMs || 0);
      this._drawAnchorsAndConnectors(layout, boardGrid);
      this._drawTiles(layout, boardGrid, renderOptions);

      if (renderOptions.showSafePathTrace) {
        this._drawSafePathTrace(layout, boardGrid, renderOptions.previewElapsedMs);
      }

      if (Array.isArray(renderOptions.blockers) && renderOptions.blockers.length > 0) {
        this._drawBlockers(layout, renderOptions.blockers, renderOptions.timeMs || 0);
      }

      if (renderOptions.playerCharacter) {
        renderOptions.playerCharacter.draw(ctx, layout, renderOptions.timeMs);
      }

      if (
        typeof renderOptions.celebrationElapsedMs === "number" &&
        renderOptions.celebrationElapsedMs >= 0
      ) {
        this._drawCelebrationParticles(
          layout,
          boardGrid,
          renderOptions.celebrationElapsedMs
        );
      }
    }

    /**
     * Resolves logical canvas coordinates (x, y) to the matching tile in boardGrid,
     * returning null if the point falls in a gap, margin, or outside the grid.
     * @param {number} x
     * @param {number} y
     * @param {object} boardGrid
     * @returns {object|null}
     */
    getTileAtPoint(x, y, boardGrid) {
      if (!this.lastLayout || !boardGrid) {
        return null;
      }

      const { gridX, gridY, tileSize, gap } = this.lastLayout;
      const relX = x - gridX;
      const relY = y - gridY;
      if (relX < 0 || relY < 0) {
        return null;
      }

      const stride = tileSize + gap;
      const col = Math.floor(relX / stride);
      const row = Math.floor(relY / stride);

      if (col < 0 || col >= boardGrid.cols || row < 0 || row >= boardGrid.rows) {
        return null;
      }

      const inTileX = relX - col * stride;
      const inTileY = relY - row * stride;
      if (inTileX > tileSize || inTileY > tileSize) {
        return null;
      }

      return boardGrid.getTile(row, col);
    }

    /**
     * Paints the level palette, environmental details, and Grandmaster finale glow.
     * @param {number} width
     * @param {number} height
     * @param {object} level
     * @param {number} [timeMs]
     */
    _drawBackground(width, height, level, timeMs = 0) {
      const ctx = this.ctx;
      const accentColor = level.accentColor || "#6366f1";
      const palette = BACKDROP_PALETTES[level.id] || BACKDROP_PALETTES[1];

      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, palette.top);
      bgGrad.addColorStop(1, palette.bottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        12,
        width * 0.5,
        height * 0.48,
        Math.max(width, height) * 0.62
      );
      glow.addColorStop(0, `${accentColor}${level.isFinalStage ? "28" : "1a"}`);
      glow.addColorStop(1, "rgba(7, 11, 20, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      this._drawLevelAtmosphere(width, height, level.id);

      if (level.isFinalStage) {
        const finalePulse = 0.5 + 0.5 * Math.sin((timeMs / 1000) * 2.2);
        const cornerGlow = ctx.createRadialGradient(
          width * 0.85,
          height * 0.16,
          8,
          width * 0.85,
          height * 0.16,
          Math.max(width, height) * 0.42
        );
        cornerGlow.addColorStop(
          0,
          `rgba(251, 191, 36, ${(0.08 + finalePulse * 0.08).toFixed(3)})`
        );
        cornerGlow.addColorStop(1, "rgba(7, 11, 20, 0)");
        ctx.fillStyle = cornerGlow;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.fillStyle = palette.dots;
      const spacing = 28;
      for (let x = spacing; x < width; x += spacing) {
        for (let y = spacing; y < height; y += spacing) {
          ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
        }
      }
    }

    /**
     * Adds a restrained, static environmental motif behind the board for each level.
     * @param {number} width
     * @param {number} height
     * @param {number} levelId
     */
    _drawLevelAtmosphere(width, height, levelId) {
      const ctx = this.ctx;
      ctx.save();
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (levelId === 1) {
        ctx.strokeStyle = "rgba(52, 211, 153, 0.2)";
        const leafW = Math.max(7, Math.min(16, width * 0.024));
        const leafH = Math.max(10, Math.min(22, height * 0.032));
        for (let i = 0; i < 5; i += 1) {
          const y = height * (0.14 + i * 0.18);
          for (const side of [-1, 1]) {
            const x = side < 0 ? width * 0.055 : width * 0.945;
            const tilt = side * (i % 2 === 0 ? 0.45 : -0.45);
            ctx.beginPath();
            ctx.ellipse(x, y, leafW, leafH, tilt, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x - leafW * 0.55, y - leafH * 0.45);
            ctx.lineTo(x + leafW * 0.55, y + leafH * 0.45);
            ctx.stroke();
          }
        }
      } else if (levelId === 2) {
        ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
        const waveCount = 5;
        for (let i = 0; i < waveCount; i += 1) {
          const y = height * 0.76 + i * Math.max(9, height * 0.025);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(width * 0.22, y - 18, width * 0.34, y + 18, width * 0.56, y);
          ctx.bezierCurveTo(width * 0.76, y - 18, width * 0.84, y + 18, width, y);
          ctx.stroke();
        }
        const radius = Math.min(width, height) * 0.16;
        for (let i = 0; i < 4; i += 1) {
          ctx.beginPath();
          ctx.arc(
            width * 0.94,
            height * 0.2,
            radius + i * 12,
            Math.PI * 0.52,
            Math.PI * 1.48
          );
          ctx.stroke();
        }
      } else if (levelId === 3) {
        ctx.strokeStyle = "rgba(251, 191, 36, 0.18)";
        const sunX = width * 0.9;
        const sunY = height * 0.18;
        const sunRadius = Math.max(14, Math.min(width, height) * 0.055);
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunRadius * 1.45, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 4; i += 1) {
          const y = height * 0.78 + i * Math.max(10, height * 0.035);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width * 0.22, y - height * 0.07);
          ctx.lineTo(width * 0.48, y);
          ctx.lineTo(width * 0.72, y - height * 0.045);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(width * 0.045, height * 0.28);
        ctx.lineTo(width * 0.1, height * 0.2);
        ctx.lineTo(width * 0.155, height * 0.28);
        ctx.closePath();
        ctx.stroke();
      } else if (levelId === 4) {
        ctx.strokeStyle = "rgba(251, 146, 60, 0.17)";
        const railY = [0.16, 0.34, 0.66, 0.84];
        railY.forEach((position, index) => {
          const y = height * position;
          const direction = index % 2 === 0 ? 1 : -1;
          const edgeX = direction > 0 ? 0 : width;
          const turnX = width * (direction > 0 ? 0.12 : 0.88);
          ctx.beginPath();
          ctx.moveTo(edgeX, y);
          ctx.lineTo(turnX, y);
          ctx.lineTo(turnX, y + height * (index % 2 === 0 ? 0.08 : -0.08));
          ctx.lineTo(
            turnX + direction * width * 0.08,
            y + height * (index % 2 === 0 ? 0.08 : -0.08)
          );
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(turnX, y, 2.5, 0, Math.PI * 2);
          ctx.stroke();
        });
        const hexRadius = Math.max(5, Math.min(9, Math.min(width, height) * 0.022));
        for (const x of [width * 0.08, width * 0.92]) {
          for (const y of [height * 0.08, height * 0.92]) {
            ctx.beginPath();
            for (let i = 0; i < 6; i += 1) {
              const angle = (i * Math.PI) / 3;
              const px = x + Math.cos(angle) * hexRadius;
              const py = y + Math.sin(angle) * hexRadius;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      } else if (levelId === 5) {
        ctx.fillStyle = "rgba(221, 214, 254, 0.42)";
        for (let i = 0; i < 30; i += 1) {
          const x = (((i * 73 + 19) % 101) / 101) * width;
          const y = (((i * 47 + 31) % 97) / 97) * height;
          const radius = i % 5 === 0 ? 1.7 : 1;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(196, 181, 253, 0.16)";
        ctx.beginPath();
        ctx.ellipse(
          width * 0.5,
          height * 0.46,
          width * 0.43,
          height * 0.17,
          -0.2,
          0,
          Math.PI * 2
        );
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(
          width * 0.5,
          height * 0.46,
          width * 0.34,
          height * 0.12,
          0.2,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }

      ctx.restore();
    }

    /**
     * Computes responsive square tile geometry and Start/Destination anchor rects
     * ensuring every tile and both anchors fit inside the canvas without clipping.
     * @param {number} width
     * @param {number} height
     * @param {object} boardGrid
     * @returns {object}
     */
    _computeBoardLayout(width, height, boardGrid) {
      const { rows, cols } = boardGrid;
      const isHorizontal = width >= height * 0.92 || width >= 540;

      const outerPadX = Math.max(14, Math.round(width * 0.035));
      const hasGuideBanner = Boolean(
        boardGrid.level.isTutorial ||
          boardGrid.level.isFinalStage ||
          (boardGrid.level.blockerCount || 0) > 0 ||
          boardGrid.level.id === 3 ||
          boardGrid.level.id === 4
      );
      const topReserve = hasGuideBanner ? 92 : 42;
      const bottomReserve = 48;

      const availW = Math.max(160, width - outerPadX * 2);
      const availH = Math.max(160, height - topReserve - bottomReserve);

      // Estimate gap ratio and anchor pad size, then solve exact square tileSize.
      const gapRatio = 0.14;
      const framePadRatio = 0.16;

      let tileSize;
      let gap;
      let framePad;
      let anchorW;
      let anchorH;
      let connector;

      if (isHorizontal) {
        // Horizontal: [Start Pad] -- [Grid] -- [Goal Pad]
        const widthUnits = cols + (cols - 1) * gapRatio + framePadRatio * 2 + 2.2;
        const heightUnits = rows + (rows - 1) * gapRatio + framePadRatio * 2;
        tileSize = Math.floor(Math.min(availW / widthUnits, availH / heightUnits));
        tileSize = Math.max(22, Math.min(92, tileSize));

        gap = Math.max(5, Math.min(16, Math.round(tileSize * gapRatio)));
        framePad = Math.max(8, Math.min(18, Math.round(tileSize * framePadRatio)));
        anchorW = Math.max(48, Math.min(84, Math.round(tileSize * 0.95)));
        anchorH = Math.max(46, Math.min(84, tileSize));
        connector = Math.max(8, Math.min(18, Math.round(tileSize * 0.2)));

        // Clamp down if rounded values exceed available bounds.
        const maxTileW = Math.floor(
          (availW - (anchorW + connector) * 2 - framePad * 2 - gap * (cols - 1)) / cols
        );
        const maxTileH = Math.floor((availH - framePad * 2 - gap * (rows - 1)) / rows);
        tileSize = Math.max(20, Math.min(tileSize, maxTileW, maxTileH));
        anchorH = Math.max(40, Math.min(anchorH, tileSize * rows + gap * (rows - 1)));
      } else {
        // Portrait narrow screens: [Goal Pad] / [Grid] / [Start Pad]
        const widthUnits = cols + (cols - 1) * gapRatio + framePadRatio * 2;
        const heightUnits = rows + (rows - 1) * gapRatio + framePadRatio * 2 + 2.1;
        tileSize = Math.floor(Math.min(availW / widthUnits, availH / heightUnits));
        tileSize = Math.max(22, Math.min(82, tileSize));

        gap = Math.max(5, Math.min(14, Math.round(tileSize * gapRatio)));
        framePad = Math.max(8, Math.min(16, Math.round(tileSize * framePadRatio)));
        anchorW = Math.max(66, Math.min(104, Math.round(tileSize * 1.3)));
        anchorH = Math.max(38, Math.min(54, Math.round(tileSize * 0.85)));
        connector = Math.max(8, Math.min(14, Math.round(tileSize * 0.18)));

        const maxTileW = Math.floor((availW - framePad * 2 - gap * (cols - 1)) / cols);
        const maxTileH = Math.floor(
          (availH - (anchorH + connector) * 2 - framePad * 2 - gap * (rows - 1)) / rows
        );
        tileSize = Math.max(20, Math.min(tileSize, maxTileW, maxTileH));
      }

      const gridW = tileSize * cols + gap * (cols - 1);
      const gridH = tileSize * rows + gap * (rows - 1);
      const frameW = gridW + framePad * 2;
      const frameH = gridH + framePad * 2;

      let frameX;
      let frameY;
      let startRect;
      let goalRect;

      if (isHorizontal) {
        const totalBandW = frameW + (anchorW + connector) * 2;
        const bandX = Math.floor((width - totalBandW) / 2);
        frameX = bandX + anchorW + connector;
        frameY = Math.floor(topReserve + (availH - frameH) / 2);

        const gridX = frameX + framePad;
        const gridY = frameY + framePad;

        const startTileY = gridY + boardGrid.start.row * (tileSize + gap);
        const goalTileY = gridY + boardGrid.destination.row * (tileSize + gap);

        startRect = {
          x: bandX,
          y: Math.round(startTileY + (tileSize - anchorH) / 2),
          width: anchorW,
          height: anchorH,
          connectFrom: { x: bandX + anchorW, y: Math.round(startTileY + tileSize / 2) },
          connectTo: { x: gridX, y: Math.round(startTileY + tileSize / 2) },
        };

        goalRect = {
          x: frameX + frameW + connector,
          y: Math.round(goalTileY + (tileSize - anchorH) / 2),
          width: anchorW,
          height: anchorH,
          connectFrom: { x: gridX + gridW, y: Math.round(goalTileY + tileSize / 2) },
          connectTo: {
            x: frameX + frameW + connector,
            y: Math.round(goalTileY + tileSize / 2),
          },
        };
      } else {
        const totalBandH = frameH + (anchorH + connector) * 2;
        const bandY = Math.floor(topReserve + (availH - totalBandH) / 2);
        frameX = Math.floor((width - frameW) / 2);
        frameY = bandY + anchorH + connector;

        const gridX = frameX + framePad;
        const gridY = frameY + framePad;

        const startTileX = gridX + boardGrid.start.col * (tileSize + gap);
        const goalTileX = gridX + boardGrid.destination.col * (tileSize + gap);

        goalRect = {
          x: Math.max(
            outerPadX,
            Math.min(width - outerPadX - anchorW, Math.round(goalTileX + (tileSize - anchorW) / 2))
          ),
          y: bandY,
          width: anchorW,
          height: anchorH,
          connectFrom: { x: Math.round(goalTileX + tileSize / 2), y: gridY },
          connectTo: { x: Math.round(goalTileX + tileSize / 2), y: bandY + anchorH },
        };

        startRect = {
          x: Math.max(
            outerPadX,
            Math.min(width - outerPadX - anchorW, Math.round(startTileX + (tileSize - anchorW) / 2))
          ),
          y: frameY + frameH + connector,
          width: anchorW,
          height: anchorH,
          connectFrom: {
            x: Math.round(startTileX + tileSize / 2),
            y: frameY + frameH + connector,
          },
          connectTo: { x: Math.round(startTileX + tileSize / 2), y: gridY + gridH },
        };
      }

      return {
        isHorizontal,
        tileSize,
        gap,
        framePad,
        gridX: frameX + framePad,
        gridY: frameY + framePad,
        gridW,
        gridH,
        frameX,
        frameY,
        frameW,
        frameH,
        startRect,
        goalRect,
      };
    }

    /**
     * Draws the level caption above the board frame.
     * @param {number} width
     * @param {object} layout
     * @param {object} level
     */
    _drawCaption(width, layout, level) {
      const ctx = this.ctx;
      const captionY = layout.isHorizontal ? layout.frameY - 12 : layout.goalRect.y - 10;

      ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
      ctx.font = '600 13px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(
        `Level ${level.id}: ${level.name} • ${level.rows} × ${level.cols} Floor Board`,
        width / 2,
        Math.max(22, captionY)
      );
    }

    /**
     * Draws the main board tray framing the square floor tiles.
     * @param {object} layout
     * @param {object} level
     * @param {number} [timeMs]
     */
    _drawBoardFrame(layout, level, timeMs = 0) {
      const ctx = this.ctx;
      const { frameX, frameY, frameW, frameH } = layout;
      const isFinal = Boolean(level && level.isFinalStage);

      ctx.save();
      ctx.shadowColor = isFinal ? "rgba(251, 113, 133, 0.24)" : "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = isFinal ? 30 : 24;
      ctx.shadowOffsetY = 10;

      traceRoundedRect(ctx, frameX, frameY, frameW, frameH, 18);
      const trayGrad = ctx.createLinearGradient(frameX, frameY, frameX, frameY + frameH);
      trayGrad.addColorStop(0, isFinal ? "rgba(28, 21, 48, 0.96)" : "rgba(18, 27, 46, 0.95)");
      trayGrad.addColorStop(1, "rgba(11, 17, 32, 0.96)");
      ctx.fillStyle = trayGrad;
      ctx.fill();
      ctx.restore();

      traceRoundedRect(ctx, frameX, frameY, frameW, frameH, 18);
      ctx.lineWidth = isFinal ? 2 : 1.5;
      if (isFinal) {
        const pulse = 0.5 + 0.5 * Math.sin((timeMs / 1000) * 3.0);
        const borderGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
        borderGrad.addColorStop(0, `rgba(251, 113, 133, ${(0.55 + pulse * 0.25).toFixed(3)})`);
        borderGrad.addColorStop(0.5, "rgba(168, 85, 247, 0.55)");
        borderGrad.addColorStop(1, `rgba(251, 191, 36, ${(0.6 + pulse * 0.25).toFixed(3)})`);
        ctx.strokeStyle = borderGrad;
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
      }
      ctx.stroke();
    }

    /**
     * Draws the opposite-side Start and Destination anchors and their path connectors.
     * @param {object} layout
     * @param {object} boardGrid
     */
    _drawAnchorsAndConnectors(layout, boardGrid) {
      this._drawConnector(layout.startRect.connectFrom, layout.startRect.connectTo, "#34d399");
      this._drawConnector(layout.goalRect.connectFrom, layout.goalRect.connectTo, "#fbbf24");

      this._drawAnchorPad(layout.startRect, {
        label: boardGrid.start.label,
        primary: "#10b981",
        glow: "#34d399",
        icon: "start",
      });

      this._drawAnchorPad(layout.goalRect, {
        label: boardGrid.level.isFinalStage ? "FINALE" : boardGrid.destination.label,
        primary: "#d97706",
        glow: "#fbbf24",
        icon: "goal",
      });
    }

    /**
     * Draws a glowing dashed connector line between an anchor pad and its edge tile.
     * @param {{ x: number, y: number }} from
     * @param {{ x: number, y: number }} to
     * @param {string} color
     */
    _drawConnector(from, to, color) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.strokeStyle = `${color}aa`;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.restore();
    }

    /**
     * Draws a distinct Start or Destination pad with icon and label.
     * @param {{ x: number, y: number, width: number, height: number }} rect
     * @param {{ label: string, primary: string, glow: string, icon: "start"|"goal" }} style
     */
    _drawAnchorPad(rect, style) {
      const ctx = this.ctx;
      const { x, y, width, height } = rect;
      const cx = x + width / 2;
      const cy = y + height / 2;

      ctx.save();
      ctx.shadowColor = `${style.glow}45`;
      ctx.shadowBlur = 16;
      traceRoundedRect(ctx, x, y, width, height, 14);
      const padGrad = ctx.createLinearGradient(x, y, x, y + height);
      padGrad.addColorStop(0, `${style.primary}38`);
      padGrad.addColorStop(1, "rgba(15, 23, 42, 0.94)");
      ctx.fillStyle = padGrad;
      ctx.fill();
      ctx.restore();

      traceRoundedRect(ctx, x, y, width, height, 14);
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = `${style.glow}cc`;
      ctx.stroke();

      const compact = height < 48;
      const iconY = compact ? cy - 6 : cy - 9;

      // Icon emblem
      ctx.save();
      ctx.fillStyle = style.glow;
      ctx.strokeStyle = style.glow;
      if (style.icon === "start") {
        // Play / Origin arrow badge
        const r = compact ? 6 : 8;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.5, iconY - r * 0.75);
        ctx.lineTo(cx + r * 0.85, iconY);
        ctx.lineTo(cx - r * 0.5, iconY + r * 0.75);
        ctx.closePath();
        ctx.fill();
      } else {
        // Destination diamond star / target emblem
        const r = compact ? 6.5 : 8.5;
        ctx.beginPath();
        ctx.moveTo(cx, iconY - r);
        ctx.lineTo(cx + r, iconY);
        ctx.lineTo(cx, iconY + r);
        ctx.lineTo(cx - r, iconY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Label
      ctx.fillStyle = "#f8fafc";
      ctx.font = `700 ${compact ? 10 : 11}px "Inter", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(style.label, cx, compact ? cy + 10 : cy + 13);
    }

    /**
     * Draws every square floor tile in the grid with spacing, borders, and type-ready styling.
     * @param {object} layout
     * @param {object} boardGrid
     * @param {object} renderOptions
     */
    _drawTiles(layout, boardGrid, renderOptions) {
      const { tileSize, gap, gridX, gridY } = layout;
      const radius = Math.max(5, Math.min(14, Math.round(tileSize * 0.16)));
      const validTileIds = renderOptions.validTileIds || null;
      const movableTileIds = renderOptions.movableTileIds || null;
      const blockedTileIds = renderOptions.blockedTileIds || null;
      const incomingBlockerIds = renderOptions.incomingBlockerIds || null;
      const hoveredTileId = renderOptions.hoveredTileId || null;
      const currentPos = renderOptions.currentPos || null;
      const timeMs = typeof renderOptions.timeMs === "number" ? renderOptions.timeMs : 0;
      const previewElapsedMs =
        typeof renderOptions.previewElapsedMs === "number"
          ? Math.max(0, renderOptions.previewElapsedMs)
          : null;
      const tileFeedback = renderOptions.tileFeedback || null;
      const safePathOrder = new Map();
      if (previewElapsedMs !== null) {
        boardGrid.getSafePath().forEach((step, index) => {
          safePathOrder.set(`${step.row}-${step.col}`, index);
        });
      }

      boardGrid.forEachTile((tile) => {
        const x = gridX + tile.col * (tileSize + gap);
        const y = gridY + tile.row * (tileSize + gap);
        const isValidNext = Boolean(validTileIds && validTileIds.has(tile.id));
        const isMovable = Boolean(movableTileIds && movableTileIds.has(tile.id));
        const isBlockerOccupied = Boolean(blockedTileIds && blockedTileIds.has(tile.id));
        const isBlockerIncoming = Boolean(
          incomingBlockerIds && incomingBlockerIds.has(tile.id)
        );
        const isHovered = hoveredTileId === tile.id;
        const isCurrent = Boolean(
          currentPos && currentPos.row === tile.row && currentPos.col === tile.col
        );
        const pathIndex = safePathOrder.get(tile.id);
        const revealProgress =
          previewElapsedMs !== null &&
          tile.state === TileMemory.TILE_STATES.REVEALED &&
          typeof pathIndex === "number"
            ? Math.max(0, Math.min(1, (previewElapsedMs - pathIndex * 36) / 260))
            : 1;
        if (revealProgress <= 0) {
          return;
        }

        const feedbackElapsedMs =
          tileFeedback && tileFeedback.tileId === tile.id
            ? timeMs - tileFeedback.startedAtMs
            : -1;
        const easedReveal =
          revealProgress < 1 ? 1 - Math.pow(1 - revealProgress, 3) : 1;
        this.ctx.save();
        if (revealProgress < 1) {
          this.ctx.globalAlpha *= easedReveal;
          this.ctx.translate(x + tileSize / 2, y + tileSize / 2);
          this.ctx.scale(0.9 + easedReveal * 0.1, 0.9 + easedReveal * 0.1);
          this.ctx.translate(-(x + tileSize / 2), -(y + tileSize / 2));
        }
        this._drawFloorTile(x, y, tileSize, radius, tile, {
          isValidNext,
          isMovable,
          isBlockerOccupied,
          isBlockerIncoming,
          isHovered,
          isCurrent,
          currentPos,
          timeMs,
          feedbackOutcome:
            feedbackElapsedMs >= 0 &&
            feedbackElapsedMs < (tileFeedback.outcome === "trap" ? 700 : 520)
              ? tileFeedback.outcome
              : null,
          feedbackElapsedMs,
        });
        this.ctx.restore();
      });
    }

    /**
     * Renders celebratory golden & emerald particles bursting from the destination tile.
     * @param {object} layout
     * @param {object} boardGrid
     * @param {number} elapsedMs
     */
    _drawCelebrationParticles(layout, boardGrid, elapsedMs) {
      const ctx = this.ctx;
      const { gridX, gridY, tileSize, gap } = layout;
      const stride = tileSize + gap;
      const originX = gridX + boardGrid.destination.col * stride + tileSize / 2;
      const originY = gridY + boardGrid.destination.row * stride + tileSize / 2;

      const isFinal = Boolean(boardGrid.level && boardGrid.level.isFinalStage);
      const durationMs = isFinal ? 3200 : 2400;
      const progress = Math.min(1, elapsedMs / durationMs);
      if (progress >= 1) return;

      const colors = isFinal
        ? ["#fbbf24", "#fb7185", "#34d399", "#38bdf8", "#c084fc", "#fde68a"]
        : ["#34d399", "#fbbf24", "#38bdf8", "#a7f3d0", "#fde68a"];
      const particleCount = isFinal ? 44 : 26;
      const maxSpread = Math.max(
        tileSize * (isFinal ? 2.6 : 1.9),
        Math.min(layout.gridW, layout.gridH) * (isFinal ? 0.85 : 0.7)
      );

      ctx.save();
      // Expanding celebration shockwave ring(s) around the destination tile
      const ringAlpha = Math.max(0, 1 - progress * 1.25);
      const glowRadius = tileSize * (0.65 + progress * 2.4);
      const glow = ctx.createRadialGradient(
        originX,
        originY,
        tileSize * 0.15,
        originX,
        originY,
        glowRadius
      );
      glow.addColorStop(0, `rgba(251, 191, 36, ${(0.3 * (1 - progress)).toFixed(3)})`);
      glow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(originX, originY, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      if (ringAlpha > 0) {
        ctx.beginPath();
        ctx.arc(originX, originY, tileSize * (0.45 + progress * 1.35), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(2, 4 * (1 - progress));
        ctx.strokeStyle = `rgba(251, 191, 36, ${ringAlpha.toFixed(3)})`;
        ctx.stroke();
      }
      if (isFinal && progress > 0.12) {
        const ring2Progress = Math.min(1, (progress - 0.12) / 0.88);
        const ring2Alpha = Math.max(0, 1 - ring2Progress * 1.3);
        ctx.beginPath();
        ctx.arc(originX, originY, tileSize * (0.35 + ring2Progress * 1.8), 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1.5, 3 * (1 - ring2Progress));
        ctx.strokeStyle = `rgba(251, 113, 133, ${ring2Alpha.toFixed(3)})`;
        ctx.stroke();
      }

      for (let i = 0; i < particleCount; i += 1) {
        const angle = (i / particleCount) * Math.PI * 2 + (i % 3) * 0.22;
        const speedScale = 0.55 + ((i * 37) % 10) / 15;
        const eased = 1 - Math.pow(1 - progress, 2.2);
        const dist = eased * maxSpread * speedScale;
        const gravity = progress * progress * tileSize * 0.75;

        const px = originX + Math.cos(angle) * dist;
        const py = originY + Math.sin(angle) * dist + gravity;
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.6));
        const pSize = Math.max(2.5, tileSize * 0.08 * (1 - progress * 0.45));

        ctx.globalAlpha = alpha;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        if (i % 2 === 0) {
          ctx.arc(px, py, pSize, 0, Math.PI * 2);
        } else {
          ctx.rect(px - pSize, py - pSize, pSize * 2, pSize * 2);
        }
        ctx.fill();
      }
      ctx.restore();
    }

    /**
     * Renders predictable patrol track markers and animated moving blockers.
     * @param {object} layout
     * @param {Array<object>} blockers
     * @param {number} timeMs
     */
    _drawBlockers(layout, blockers, timeMs) {
      const ctx = this.ctx;
      const { gridX, gridY, tileSize, gap } = layout;
      const stride = tileSize + gap;
      const pulse = 0.5 + 0.5 * Math.sin((timeMs / 1000) * 4.5);

      ctx.save();

      // 1. Draw subtle multi-point patrol tracks so players can predict each blocker's route.
      for (const blocker of blockers) {
        if (!blocker.track || blocker.track.length < 2) continue;
        const pts = blocker.track.map((node) => ({
          x: gridX + node.col * stride + tileSize / 2,
          y: gridY + node.row * stride + tileSize / 2,
        }));

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.lineWidth = Math.max(2, tileSize * 0.05);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(251, 146, 60, 0.44)";
        ctx.stroke();
        ctx.setLineDash([]);

        for (const pt of pts) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(3, tileSize * 0.07), 0, Math.PI * 2);
          ctx.fillStyle = "rgba(251, 146, 60, 0.4)";
          ctx.fill();
        }
      }

      // 2. Draw each moving blocker shield centered on its visual tile coordinates.
      for (const blocker of blockers) {
        const cx = gridX + blocker.visualCol * stride + tileSize / 2;
        const cy = gridY + blocker.visualRow * stride + tileSize / 2;
        const size = Math.max(18, tileSize * 0.56);
        const half = size / 2;
        const r = Math.max(5, size * 0.24);

        if (blocker.isSliding && blocker.sequence && blocker.sequence.length > 1) {
          const previous =
            blocker.sequence[
              (blocker.stepIndex - 1 + blocker.sequence.length) %
                blocker.sequence.length
            ];
          const motionX = (blocker.visualCol - previous.col) * stride;
          const motionY = (blocker.visualRow - previous.row) * stride;
          const motionLength = Math.hypot(motionX, motionY);
          if (motionLength > 0) {
            const trailLength = size * 0.55;
            ctx.save();
            ctx.strokeStyle = `rgba(251, 146, 60, ${(0.2 + pulse * 0.12).toFixed(3)})`;
            ctx.lineWidth = Math.max(3, size * 0.2);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(
              cx - (motionX / motionLength) * trailLength,
              cy - (motionY / motionLength) * trailLength
            );
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.save();
        ctx.shadowColor = `rgba(251, 146, 60, ${(0.35 + pulse * 0.25).toFixed(3)})`;
        ctx.shadowBlur = 14;
        traceRoundedRect(ctx, cx - half, cy - half, size, size, r);
        const grad = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
        grad.addColorStop(0, "#f97316");
        grad.addColorStop(1, "#c2410c");
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        traceRoundedRect(ctx, cx - half, cy - half, size, size, r);
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#fed7aa";
        ctx.stroke();

        // Inner barrier bars
        ctx.strokeStyle = "rgba(255, 247, 237, 0.9)";
        ctx.lineWidth = Math.max(2, size * 0.09);
        ctx.lineCap = "round";
        const barW = size * 0.26;
        ctx.beginPath();
        ctx.moveTo(cx - barW, cy - barW * 0.55);
        ctx.lineTo(cx + barW, cy - barW * 0.55);
        ctx.moveTo(cx - barW, cy + barW * 0.55);
        ctx.lineTo(cx + barW, cy + barW * 0.55);
        ctx.stroke();

        // Subtle next-direction indicator chevron when stationary
        if (!blocker.isSliding && typeof blocker.nextRow === "number") {
          const dr = Math.sign(blocker.nextRow - Math.round(blocker.visualRow));
          const dc = Math.sign(blocker.nextCol - Math.round(blocker.visualCol));
          if (dr !== 0 || dc !== 0) {
            const tipDist = half + Math.max(4, tileSize * 0.09);
            const tx = cx + dc * tipDist;
            const ty = cy + dr * tipDist;
            ctx.fillStyle = "#fdba74";
            ctx.beginPath();
            ctx.arc(tx, ty, Math.max(2.2, tileSize * 0.045), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }

    /**
     * Draws a glowing route overlay along the guaranteed safe path during Preview.
     * @param {object} layout
     * @param {object} boardGrid
     */
    _drawSafePathTrace(layout, boardGrid, previewElapsedMs = null) {
      const path = boardGrid.getSafePath();
      if (!path || path.length === 0) return;

      const ctx = this.ctx;
      const { tileSize, gap, gridX, gridY } = layout;

      const points = path.map((step, index) => ({
        x: gridX + step.col * (tileSize + gap) + tileSize / 2,
        y: gridY + step.row * (tileSize + gap) + tileSize / 2,
        isRevealed:
          typeof previewElapsedMs !== "number" ||
          previewElapsedMs > index * 36,
      }));
      const visiblePoints = points.filter((point) => point.isRevealed);
      if (visiblePoints.length === 0) return;

      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // Soft outer glow stroke
      ctx.beginPath();
      ctx.moveTo(visiblePoints[0].x, visiblePoints[0].y);
      for (let i = 1; i < visiblePoints.length; i += 1) {
        ctx.lineTo(visiblePoints[i].x, visiblePoints[i].y);
      }
      ctx.lineWidth = Math.max(6, Math.round(tileSize * 0.14));
      ctx.strokeStyle = "rgba(52, 211, 153, 0.28)";
      ctx.stroke();

      // Crisp inner path line
      ctx.beginPath();
      ctx.moveTo(visiblePoints[0].x, visiblePoints[0].y);
      for (let i = 1; i < visiblePoints.length; i += 1) {
        ctx.lineTo(visiblePoints[i].x, visiblePoints[i].y);
      }
      ctx.lineWidth = Math.max(3, Math.round(tileSize * 0.065));
      ctx.strokeStyle = "#6ee7b7";
      ctx.stroke();

      // Node markers on each step of the memorized path
      const dotR = Math.max(4, Math.min(9, tileSize * 0.13));
      visiblePoints.forEach((pt, idx) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
        const isGoal = idx === visiblePoints.length - 1 && visiblePoints.length === points.length;
        ctx.fillStyle = isGoal ? "#fbbf24" : "#a7f3d0";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#064e3b";
        ctx.stroke();
      });

      ctx.restore();
    }

    /**
     * Draws an individual square floor tile, styled for floor, safe, trap, or frontier states.
     * @param {number} x
     * @param {number} y
     * @param {number} size
     * @param {number} radius
     * @param {object} tile
     * @param {{ isValidNext: boolean, isHovered: boolean, isCurrent: boolean }} flags
     */
    _drawFloorTile(x, y, size, radius, tile, flags) {
      const ctx = this.ctx;
      const { TILE_TYPES, TILE_STATES } = TileMemory;
      const isRevealedOrActive = tile.state !== TILE_STATES.DEFAULT;
      const isCheckerAlt = (tile.row + tile.col) % 2 === 1;

      let topColor = isCheckerAlt ? "#25334f" : "#2b3b5c";
      let bottomColor = isCheckerAlt ? "#182338" : "#1c2841";
      let borderColor = "rgba(148, 163, 184, 0.34)";
      let borderWidth = 1.4;
      let accentPip = "rgba(129, 140, 248, 0.42)";
      let glowColor = "rgba(0, 0, 0, 0.4)";

      if (isRevealedOrActive && tile.type === TILE_TYPES.SAFE) {
        topColor = tile.state === TILE_STATES.VISITED ? "#15805d" : "#115e4b";
        bottomColor = tile.state === TILE_STATES.VISITED ? "#0b4b37" : "#0a3b30";
        borderColor = "#34d399";
        borderWidth = tile.state === TILE_STATES.VISITED ? 2.2 : 1.8;
        accentPip = "#6ee7b7";
        const safePulse = 0.5 + 0.5 * Math.sin(((flags.timeMs || 0) / 1000) * 4.2);
        glowColor = `rgba(52, 211, 153, ${(0.36 + safePulse * 0.16).toFixed(3)})`;
      } else if (isRevealedOrActive && tile.type === TILE_TYPES.TRAP) {
        const pulse = 0.5 + 0.5 * Math.sin(((flags.timeMs || 0) / 1000) * 6.5);
        topColor = "#b91c1c";
        bottomColor = "#580a1e";
        borderColor = `rgba(251, 113, 133, ${(0.72 + pulse * 0.28).toFixed(3)})`;
        borderWidth = 2.4;
        accentPip = "#fecdd3";
        glowColor = `rgba(244, 63, 94, ${(0.35 + pulse * 0.3).toFixed(3)})`;
      } else if (flags.isValidNext) {
        topColor = flags.isHovered ? "#334873" : "#2d3f64";
        bottomColor = flags.isHovered ? "#213050" : "#1d2b47";
        borderColor = flags.isHovered ? "#67e8f9" : "rgba(56, 189, 248, 0.72)";
        borderWidth = flags.isHovered ? 2.2 : 1.75;
        accentPip = flags.isHovered ? "#67e8f9" : "rgba(103, 232, 249, 0.7)";
      } else if (tile.isStartAdjacent) {
        borderColor = "rgba(52, 211, 153, 0.58)";
        borderWidth = 1.8;
        accentPip = "rgba(52, 211, 153, 0.55)";
      } else if (tile.isGoalAdjacent) {
        const goalPulse = 0.5 + 0.5 * Math.sin(((flags.timeMs || 0) / 1000) * 3.8);
        topColor = flags.isHovered ? "#453a1e" : "#352e1e";
        bottomColor = flags.isHovered ? "#2a2211" : "#221d14";
        borderColor = `rgba(251, 191, 36, ${(0.68 + goalPulse * 0.3).toFixed(3)})`;
        borderWidth = flags.isHovered ? 2.6 : 2.1;
        accentPip = "#fbbf24";
        glowColor = `rgba(251, 191, 36, ${(0.22 + goalPulse * 0.22).toFixed(3)})`;
      }

      // Tile drop shadow / state glow
      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur =
        isRevealedOrActive && tile.type === TILE_TYPES.SAFE
          ? 16 + 3 * (0.5 + 0.5 * Math.sin(((flags.timeMs || 0) / 1000) * 4.2))
          : isRevealedOrActive
            ? 14
            : 8;
      ctx.shadowOffsetY = 3;
      traceRoundedRect(ctx, x, y, size, size, radius);
      const tileGrad = ctx.createLinearGradient(x, y, x, y + size);
      tileGrad.addColorStop(0, topColor);
      tileGrad.addColorStop(1, bottomColor);
      ctx.fillStyle = tileGrad;
      ctx.fill();
      ctx.restore();

      // Outer tile border
      traceRoundedRect(ctx, x, y, size, size, radius);
      ctx.lineWidth = borderWidth;
      ctx.strokeStyle = borderColor;
      ctx.stroke();

      // Clear visual indicator on tiles currently occupied by or receiving a blocker
      if (flags.isBlockerOccupied) {
        ctx.save();
        traceRoundedRect(ctx, x + 2, y + 2, size - 4, size - 4, Math.max(3, radius - 2));
        ctx.fillStyle = "rgba(249, 115, 22, 0.18)";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = "rgba(251, 146, 60, 0.85)";
        ctx.stroke();
        ctx.restore();
      } else if (flags.isBlockerIncoming && !flags.isCurrent) {
        ctx.save();
        traceRoundedRect(ctx, x + 3, y + 3, size - 6, size - 6, Math.max(3, radius - 3));
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(251, 146, 60, 0.5)";
        ctx.stroke();
        ctx.restore();
      }

      // Directional open-move indicator showing where the player can currently step
      if (flags.isMovable && flags.currentPos) {
        const dr = tile.row - flags.currentPos.row;
        const dc = tile.col - flags.currentPos.col;
        const pulseMove = 0.55 + 0.45 * Math.sin(((flags.timeMs || 0) / 1000) * 4.2);
        const arrowX = x + size / 2 - dc * (size * 0.34);
        const arrowY = y + size / 2 - dr * (size * 0.34);
        const arrowSize = Math.max(3.5, Math.min(6, size * 0.095));

        ctx.save();
        if (tile.state === TileMemory.TILE_STATES.VISITED) {
          traceRoundedRect(ctx, x + 2, y + 2, size - 4, size - 4, Math.max(3, radius - 2));
          ctx.lineWidth = flags.isHovered ? 2.2 : 1.5;
          ctx.strokeStyle = flags.isHovered
            ? "#67e8f9"
            : `rgba(103, 232, 249, ${(0.45 * pulseMove).toFixed(3)})`;
          ctx.stroke();
        }
        ctx.fillStyle = flags.isHovered
          ? "#67e8f9"
          : `rgba(103, 232, 249, ${(0.65 + 0.25 * pulseMove).toFixed(3)})`;
        ctx.beginPath();
        ctx.translate(arrowX, arrowY);
        ctx.rotate(Math.atan2(dr, dc));
        ctx.moveTo(arrowSize, 0);
        ctx.lineTo(-arrowSize * 0.6, -arrowSize * 0.72);
        ctx.lineTo(-arrowSize * 0.6, arrowSize * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Crisp inner bevel highlight
      const inset = Math.max(3, Math.round(size * 0.08));
      if (size > 26) {
        traceRoundedRect(
          ctx,
          x + inset,
          y + inset,
          size - inset * 2,
          size - inset * 2,
          Math.max(3, radius - 2)
        );
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
        ctx.stroke();
      }

      // Center floor emblem (safe checkmark / trap warning / hidden socket)
      const cx = x + size / 2;
      const cy = y + size / 2;
      const emblemR = Math.max(4, Math.min(10, size * 0.14));

      ctx.save();
      if (isRevealedOrActive && tile.type === TILE_TYPES.TRAP) {
        if (tile.state === TILE_STATES.TRIGGERED) {
          ctx.fillStyle = "#fff1f2";
          ctx.font = `800 ${Math.max(14, Math.round(size * 0.44))}px "Inter", "Segoe UI", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("!", cx, cy);
        } else {
          ctx.strokeStyle = accentPip;
          ctx.lineWidth = Math.max(2.2, size * 0.065);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(cx - emblemR, cy - emblemR);
          ctx.lineTo(cx + emblemR, cy + emblemR);
          ctx.moveTo(cx + emblemR, cy - emblemR);
          ctx.lineTo(cx - emblemR, cy + emblemR);
          ctx.stroke();
        }
      } else if (isRevealedOrActive && tile.type === TILE_TYPES.SAFE) {
        if (tile.state === TILE_STATES.VISITED) {
          if (!flags.isCurrent) {
            // Crisp checkmark on previously traversed safe tiles
            ctx.strokeStyle = "#ecfdf5";
            ctx.lineWidth = Math.max(2.2, size * 0.065);
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            ctx.moveTo(cx - emblemR * 0.9, cy + emblemR * 0.05);
            ctx.lineTo(cx - emblemR * 0.2, cy + emblemR * 0.75);
            ctx.lineTo(cx + emblemR * 1.0, cy - emblemR * 0.7);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = accentPip;
          ctx.beginPath();
          ctx.arc(cx, cy, emblemR * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (tile.isGoalAdjacent) {
        // Easy-to-identify golden destination target & GOAL badge on the exit tile
        const starOuter = emblemR * 1.15;
        const starInner = emblemR * 0.5;
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const r = i % 2 === 0 ? starOuter : starInner;
          const a = (i * Math.PI) / 4 - Math.PI / 2;
          const px = cx + Math.cos(a) * r;
          const py = cy - (size >= 48 ? size * 0.08 : 0) + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        if (size >= 48) {
          ctx.fillStyle = "#fde68a";
          ctx.font = `700 ${Math.max(8, Math.round(size * 0.13))}px "Inter", "Segoe UI", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("GOAL", cx, cy + size * 0.22);
        }
      } else {
        // Subtle diamond floor tile socket
        ctx.fillStyle = accentPip;
        ctx.beginPath();
        ctx.moveTo(cx, cy - emblemR);
        ctx.lineTo(cx + emblemR, cy);
        ctx.lineTo(cx, cy + emblemR);
        ctx.lineTo(cx - emblemR, cy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (flags.feedbackOutcome) {
        const isTrap = flags.feedbackOutcome === "trap";
        const feedbackDuration = isTrap ? 700 : 520;
        const feedbackProgress = Math.min(1, flags.feedbackElapsedMs / feedbackDuration);
        const feedbackAlpha = 1 - feedbackProgress;
        const feedbackRadius = size * (0.2 + feedbackProgress * 0.62);
        ctx.save();
        ctx.globalAlpha = feedbackAlpha;
        ctx.strokeStyle = isTrap
          ? "#fb7185"
          : flags.feedbackOutcome === "goal"
            ? "#fbbf24"
            : "#6ee7b7";
        ctx.lineWidth = Math.max(2, size * 0.055 * feedbackAlpha);
        ctx.beginPath();
        ctx.arc(cx, cy, feedbackRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  TileMemory.Renderer = Renderer;
})(window);
