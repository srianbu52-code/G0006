(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Draws a rounded rectangle path compatible across all Canvas 2D engines.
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
   * Renders the Tile Memory stage, board frame, and level-sized tile slot layout.
   * Deliberately contains presentation logic only (no gameplay state yet).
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
    }

    /**
     * Draws a complete frame for the given viewport size and active level config.
     * @param {{ width: number, height: number }} viewport
     * @param {object} level
     */
    render(viewport, level) {
      const { width, height } = viewport;
      if (width <= 0 || height <= 0 || !level) {
        return;
      }

      const ctx = this.ctx;
      ctx.clearRect(0, 0, width, height);

      this._drawBackground(width, height, level.accentColor);
      this._drawBoardPreview(width, height, level);
    }

    /**
     * Paints the subtle radial backdrop and architectural dot grid.
     * @param {number} width
     * @param {number} height
     * @param {string} accentColor
     */
    _drawBackground(width, height, accentColor) {
      const ctx = this.ctx;

      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#0d1425");
      bgGrad.addColorStop(1, "#080c17");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        10,
        width * 0.5,
        height * 0.45,
        Math.max(width, height) * 0.6
      );
      glow.addColorStop(0, `${accentColor}1c`);
      glow.addColorStop(1, "rgba(8, 12, 23, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Subtle reference dot grid
      ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
      const spacing = 28;
      for (let x = spacing; x < width; x += spacing) {
        for (let y = spacing; y < height; y += spacing) {
          ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
        }
      }
    }

    /**
     * Computes responsive tile geometry and draws placeholder tile slots.
     * @param {number} width
     * @param {number} height
     * @param {object} level
     */
    _drawBoardPreview(width, height, level) {
      const ctx = this.ctx;
      const { rows, cols, accentColor } = level;

      const stagePadding = Math.max(20, Math.min(width, height) * 0.08);
      const headerHeight = 36;
      const availWidth = Math.max(120, width - stagePadding * 2);
      const availHeight = Math.max(120, height - stagePadding * 2 - headerHeight);

      const gap = Math.max(8, Math.min(18, Math.min(availWidth, availHeight) * 0.035));
      const maxTileWidth = (availWidth - gap * (cols - 1)) / cols;
      const maxTileHeight = (availHeight - gap * (rows - 1)) / rows;
      const tileSize = Math.max(24, Math.floor(Math.min(maxTileWidth, maxTileHeight)));

      const gridWidth = tileSize * cols + gap * (cols - 1);
      const gridHeight = tileSize * rows + gap * (rows - 1);
      const startX = Math.floor((width - gridWidth) / 2);
      const startY = Math.floor((height - gridHeight + headerHeight * 0.5) / 2);

      // Board container frame
      const framePad = Math.max(12, gap);
      traceRoundedRect(
        ctx,
        startX - framePad,
        startY - framePad,
        gridWidth + framePad * 2,
        gridHeight + framePad * 2,
        16
      );
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
      ctx.stroke();

      // Stage caption above board
      ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
      ctx.font = '600 13px "Inter", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(
        `Level ${level.id}: ${level.name} • ${rows} × ${cols} Board Layout`,
        width / 2,
        startY - framePad - 10
      );

      // Placeholder tile slots
      const tileRadius = Math.max(6, Math.min(14, tileSize * 0.14));
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = startX + c * (tileSize + gap);
          const y = startY + r * (tileSize + gap);
          this._drawPlaceholderTile(x, y, tileSize, tileRadius, accentColor);
        }
      }
    }

    /**
     * Draws an individual inactive placeholder tile slot.
     * @param {number} x
     * @param {number} y
     * @param {number} size
     * @param {number} radius
     * @param {string} accentColor
     */
    _drawPlaceholderTile(x, y, size, radius, accentColor) {
      const ctx = this.ctx;

      traceRoundedRect(ctx, x, y, size, size, radius);
      const tileGrad = ctx.createLinearGradient(x, y, x, y + size);
      tileGrad.addColorStop(0, "#1e293b");
      tileGrad.addColorStop(1, "#131c2e");
      ctx.fillStyle = tileGrad;
      ctx.fill();

      ctx.lineWidth = 1.25;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.stroke();

      // Subtle inner emblem showing tile slot readiness
      const emblemSize = Math.max(8, size * 0.24);
      const cx = x + size / 2;
      const cy = y + size / 2;
      traceRoundedRect(
        ctx,
        cx - emblemSize / 2,
        cy - emblemSize / 2,
        emblemSize,
        emblemSize,
        Math.max(3, emblemSize * 0.25)
      );
      ctx.fillStyle = `${accentColor}26`;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = `${accentColor}66`;
      ctx.stroke();
    }
  }

  TileMemory.Renderer = Renderer;
})(window);
