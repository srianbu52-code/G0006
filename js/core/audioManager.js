(function (global) {
  "use strict";

  const TileMemory = (global.TileMemory = global.TileMemory || {});
  const MAX_SFX_VOICES = 6;
  const MUSIC_INTERVAL_MS = 520;
  const MUSIC_MELODY = Object.freeze([
    523.25, 659.25, 587.33, 523.25, 440, 392, 440, 523.25,
    659.25, 783.99, 659.25, 523.25, 587.33, 523.25, 440, 392,
  ]);
  const MUSIC_BASS = Object.freeze([130.81, 146.83, 110, 130.81]);

  /**
   * Generates lightweight game sounds and background music with the Web Audio API.
   * The audio context is created only after a user gesture.
   */
  class AudioManager {
    constructor(settingsManager) {
      this.settingsManager = settingsManager;
      this._readSettings();
      this.isSupported = Boolean(global.AudioContext || global.webkitAudioContext);
      this.context = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this._musicTimerId = null;
      this._musicStep = 0;
      this._activeSfxVoices = 0;
    }

    /**
     * Binds synchronized audio toggles and button feedback.
     */
    init() {
      const toggles = document.querySelectorAll("[data-audio-toggle]");
      toggles.forEach((button) => {
        button.addEventListener("click", () => {
          this.toggle(button.dataset.audioToggle);
        });
      });

      document.addEventListener("click", (event) => {
        const target = event.target;
        const button =
          target && typeof target.closest === "function"
            ? target.closest("button")
            : null;
        if (!button) {
          return;
        }

        this._ensureAudio();
        if (this.sfxEnabled) {
          this._playSound("button");
        }
      });

      this._updateToggleButtons();
    }

    /**
     * Toggles background music or sound effects.
     * @param {"music"|"sfx"} channel
     */
    toggle(channel) {
      if (!this.isSupported || (channel !== "music" && channel !== "sfx")) {
        return;
      }

      const setting = channel === "music" ? "musicEnabled" : "sfxEnabled";
      this.settingsManager.set(setting, !this.settingsManager.get(setting));
      this.applySettings();
    }

    applySettings() {
      this._readSettings();
      this._updateToggleButtons();
      if (this.context) {
        this._setGain(this.masterGain, this.masterVolume / 100, 0.06);
        this._setGain(
          this.sfxGain,
          this.sfxEnabled ? this.sfxVolume / 100 : 0,
          0.05
        );
        if (this.musicEnabled) {
          this._setGain(this.musicGain, this.musicVolume / 100, 0.08);
          this._startMusic();
        } else {
          this._stopMusic();
        }
      } else if (this.musicEnabled || this.sfxEnabled) {
        this._ensureAudio();
      }
    }

    /**
     * Plays a named game sound when effects are enabled.
     * @param {"tileSelect"|"safeMove"|"trap"|"levelComplete"|"gameOver"} sound
     */
    play(sound) {
      if (!this.sfxEnabled || !this._ensureAudio()) {
        return;
      }
      this._playSound(sound);
    }

    _ensureAudio() {
      if (!this.isSupported) {
        return false;
      }

      if (!this.context) {
        const AudioContextConstructor =
          global.AudioContext || global.webkitAudioContext;
        this.context = new AudioContextConstructor();
        this.masterGain = this.context.createGain();
        this.musicGain = this.context.createGain();
        this.sfxGain = this.context.createGain();
        this.masterGain.gain.value = 0;
        this.musicGain.gain.value = 0;
        this.sfxGain.gain.value = 0;
        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.context.destination);
      }

      if (this.context.state === "suspended") {
        const resumeRequest = this.context.resume();
        if (resumeRequest && typeof resumeRequest.catch === "function") {
          resumeRequest.catch((error) => {
            console.warn("Tile Memory audio could not start:", error);
          });
        }
      }

      this._setGain(this.masterGain, this.masterVolume / 100, 0.06);
      this._setGain(
        this.sfxGain,
        this.sfxEnabled ? this.sfxVolume / 100 : 0,
        0.05
      );
      if (this.musicEnabled) {
        this._setGain(this.musicGain, this.musicVolume / 100, 0.08);
        this._startMusic();
      } else {
        this._stopMusic();
      }
      return true;
    }

    _readSettings() {
      this.musicEnabled = this.settingsManager.get("musicEnabled");
      this.sfxEnabled = this.settingsManager.get("sfxEnabled");
      this.masterVolume = this.settingsManager.get("masterVolume");
      this.musicVolume = this.settingsManager.get("musicVolume");
      this.sfxVolume = this.settingsManager.get("sfxVolume");
    }

    _updateToggleButtons() {
      document.querySelectorAll("[data-audio-toggle]").forEach((button) => {
        const channel = button.dataset.audioToggle;
        const enabled = channel === "music" ? this.musicEnabled : this.sfxEnabled;
        const state = button.querySelector("[data-audio-state]");
        const label = channel === "music" ? "background music" : "sound effects";

        button.disabled = !this.isSupported;
        button.setAttribute("aria-pressed", String(enabled));
        button.title = this.isSupported
          ? `${enabled ? "Mute" : "Enable"} ${label}`
          : "Audio is not supported in this browser";
        if (state) {
          state.textContent = this.isSupported ? (enabled ? "On" : "Off") : "Unavailable";
        }
      });
    }

    _setGain(gainNode, value, timeConstant) {
      if (!gainNode || !this.context) {
        return;
      }
      const now = this.context.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setTargetAtTime(value, now, timeConstant);
    }

    _startMusic() {
      if (!this.musicEnabled || !this.context || this._musicTimerId !== null) {
        return;
      }
      this._setGain(this.musicGain, this.musicVolume / 100, 0.12);
      this._scheduleMusicNote();
    }

    _stopMusic() {
      if (this._musicTimerId !== null) {
        global.clearTimeout(this._musicTimerId);
        this._musicTimerId = null;
      }
      this._setGain(this.musicGain, 0, 0.04);
    }

    _scheduleMusicNote() {
      if (!this.musicEnabled || !this.context) {
        this._musicTimerId = null;
        return;
      }

      const step = this._musicStep % MUSIC_MELODY.length;
      this._playTone(
        MUSIC_MELODY[step],
        0.43,
        0.13,
        "triangle",
        this.musicGain,
        0.02,
        null,
        false
      );
      if (step % 4 === 0) {
        this._playTone(
          MUSIC_BASS[Math.floor(step / 4)],
          1.35,
          0.075,
          "sine",
          this.musicGain,
          0.02,
          null,
          false
        );
      }

      this._musicStep += 1;
      this._musicTimerId = global.setTimeout(() => {
        this._musicTimerId = null;
        this._scheduleMusicNote();
      }, MUSIC_INTERVAL_MS);
    }

    _playSound(sound) {
      switch (sound) {
        case "button":
          this._playTone(740, 0.065, 0.12, "sine", this.sfxGain, 0, null, true);
          break;
        case "tileSelect":
          this._playTone(880, 0.045, 0.1, "triangle", this.sfxGain, 0, null, true);
          break;
        case "safeMove":
          this._playSequence(
            [523.25, 659.25],
            0.075,
            0.15,
            0.12,
            "sine",
            this.sfxGain
          );
          break;
        case "trap":
          this._playTone(190, 0.16, 0.16, "sawtooth", this.sfxGain, 0, 105, true);
          break;
        case "levelComplete":
          this._playSequence(
            [523.25, 659.25, 783.99, 1046.5],
            0.105,
            0.24,
            0.13,
            "triangle",
            this.sfxGain
          );
          break;
        case "gameOver":
          this._playSequence(
            [392, 293.66, 220],
            0.14,
            0.24,
            0.12,
            "sine",
            this.sfxGain
          );
          break;
        default:
          break;
      }
    }

    _playSequence(frequencies, interval, duration, volume, waveform, output) {
      frequencies.forEach((frequency, index) => {
        this._playTone(
          frequency,
          duration,
          volume,
          waveform,
          output,
          index * interval,
          null,
          true
        );
      });
    }

    _playTone(
      frequency,
      duration,
      volume,
      waveform,
      output,
      startDelay,
      endFrequency,
      isSoundEffect
    ) {
      if (!this.context || !output) {
        return;
      }
      if (isSoundEffect && this._activeSfxVoices >= MAX_SFX_VOICES) {
        return;
      }

      const startAt = this.context.currentTime + startDelay;
      const oscillator = this.context.createOscillator();
      const envelope = this.context.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, startAt);
      if (endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(
          endFrequency,
          startAt + duration * 0.7
        );
      }
      envelope.gain.setValueAtTime(0.0001, startAt);
      envelope.gain.exponentialRampToValueAtTime(volume, startAt + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      oscillator.connect(envelope);
      envelope.connect(output);
      if (isSoundEffect) {
        this._activeSfxVoices += 1;
      }
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
        if (isSoundEffect) {
          this._activeSfxVoices = Math.max(0, this._activeSfxVoices - 1);
        }
      };
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.02);
    }
  }

  TileMemory.AudioManager = AudioManager;
})(window);
