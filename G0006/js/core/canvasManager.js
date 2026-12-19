(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});

  /**
   * Manages responsive sizing and HiDPI scaling for the 2D game canvas.
   */
  class CanvasManager {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {HTMLElement} container
     * @param {(size: { width: number, height: number, dpr: number }) => void} [onResize]
     */
    constructor(canvas, container, onResize) {
      if (!canvas || !container) {
        throw new Error("CanvasManager requires both canvas and container elements.");
      }

      this.canvas = canvas;
      this.container = container;
      this.ctx = canvas.getContext("2d");
      this.onResize = typeof onResize === "function" ? onResize : null;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this._resizeObserver = null;
      this._rafId = null;
      this._handleWindowResize = this._scheduleResize.bind(this);
    }

    /**
     * Starts observing container size changes and performs an initial resize.
     */
    init() {
      this.resize();

      if (typeof global.ResizeObserver === "function") {
        this._resizeObserver = new global.ResizeObserver(() => this._scheduleResize());
        this._resizeObserver.observe(this.container);
      } else {
        global.addEventListener("resize", this._handleWindowResize);
      }
    }

    /**
     * Defers resize work to the next animation frame to avoid ResizeObserver loops.
     */
    _scheduleResize() {
      if (this._rafId !== null) {
        return;
      }
      this._rafId = global.requestAnimationFrame(() => {
        this._rafId = null;
        this.resize();
      });
    }

    /**
     * Measures the container and updates backing store pixels + DPR transform scale.
     */
    resize() {
      const rect = this.container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(global.devicePixelRatio || 1, 2);

      if (width === this.width && height === this.height && dpr === this.dpr) {
        return;
      }

      this.width = width;
      this.height = height;
      this.dpr = dpr;

      this.canvas.width = Math.floor(width * dpr);
      this.canvas.height = Math.floor(height * dpr);

      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      if (this.onResize) {
        this.onResize({ width: this.width, height: this.height, dpr: this.dpr });
      }
    }

    /**
     * Cleans up resize listeners and any pending animation frame.
     */
    destroy() {
      if (this._rafId !== null) {
        global.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      global.removeEventListener("resize", this._handleWindowResize);
    }
  }

  TileMemory.CanvasManager = CanvasManager;
})(window);
