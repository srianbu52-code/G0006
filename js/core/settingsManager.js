(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});
  const STORAGE_KEY = "tileMemory_settings";
  const DEFAULT_SETTINGS = Object.freeze({
    musicEnabled: true,
    sfxEnabled: true,
    masterVolume: 80,
    musicVolume: 45,
    sfxVolume: 90,
    animationsEnabled: true,
    showTutorialHints: true,
  });
  const BOOLEAN_SETTINGS = new Set([
    "musicEnabled",
    "sfxEnabled",
    "animationsEnabled",
    "showTutorialHints",
  ]);
  const VOLUME_SETTINGS = new Set(["masterVolume", "musicVolume", "sfxVolume"]);

  /**
   * Loads and persists validated game preferences.
   */
  class SettingsManager {
    constructor() {
      this.storage = this._resolveStorage();
      this.values = { ...DEFAULT_SETTINGS };
      this._load();
    }

    get(key) {
      return this.values[key];
    }

    getAll() {
      return { ...this.values };
    }

    set(key, value) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
        throw new RangeError(`Unknown Tile Memory setting: ${key}`);
      }

      let normalizedValue = value;
      if (BOOLEAN_SETTINGS.has(key)) {
        if (typeof value !== "boolean") {
          throw new TypeError(`${key} must be a boolean`);
        }
      } else if (VOLUME_SETTINGS.has(key)) {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          throw new TypeError(`${key} must be a finite number`);
        }
        normalizedValue = Math.round(Math.max(0, Math.min(100, value)));
      }

      if (this.values[key] === normalizedValue) {
        return normalizedValue;
      }
      this.values[key] = normalizedValue;
      this._save();
      return normalizedValue;
    }

    reset() {
      this.values = { ...DEFAULT_SETTINGS };
      this._save();
      return this.getAll();
    }

    _resolveStorage() {
      try {
        return global.localStorage || null;
      } catch (error) {
        console.warn("Tile Memory settings could not access local storage:", error);
        return null;
      }
    }

    _load() {
      if (!this.storage) {
        return;
      }

      let raw;
      try {
        raw = this.storage.getItem(STORAGE_KEY);
      } catch (error) {
        console.warn("Tile Memory settings could not be loaded:", error);
        return;
      }
      if (!raw) {
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        console.warn("Tile Memory settings contain invalid saved data:", error);
        return;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        console.warn("Tile Memory settings must be a saved object.");
        return;
      }

      Object.keys(DEFAULT_SETTINGS).forEach((key) => {
        const value = parsed[key];
        if (BOOLEAN_SETTINGS.has(key) && typeof value === "boolean") {
          this.values[key] = value;
        } else if (
          VOLUME_SETTINGS.has(key) &&
          typeof value === "number" &&
          Number.isFinite(value)
        ) {
          this.values[key] = Math.round(Math.max(0, Math.min(100, value)));
        } else if (value !== undefined) {
          console.warn(`Ignoring invalid saved Tile Memory setting: ${key}`);
        }
      });
    }

    _save() {
      if (!this.storage) {
        return;
      }
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.values));
      } catch (error) {
        console.warn("Tile Memory settings could not be saved:", error);
      }
    }
  }

  TileMemory.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  TileMemory.SettingsManager = SettingsManager;
})(window);
