import { clamp } from './dspMath';

const WSOLA_WIN = 1024;
const WSOLA_HOP = 512;
const WSOLA_SEARCH = 128;

export class DeckKernel {
  private channels: Float32Array[] = [];
  private sampleLength = 0;
  private trackSampleRate = 48000;
  private contextSampleRate: number;

  public isPlaying = false;
  public positionSamples = 0;
  public ghostSamples = 0;
  public playbackRate = 1;
  public pitchBendMultiplier = 1;
  public keyLock = false;
  public slipMode = false;

  public loopEnabled = false;
  public loopStartSamples = 0;
  public loopEndSamples = 0;

  public isScratching = false;
  public scratchVelocity = 0;

  // WSOLA state for Key Lock
  private wsolaOutputL = new Float32Array(WSOLA_WIN * 2);
  private wsolaOutputR = new Float32Array(WSOLA_WIN * 2);
  private wsolaWritePos = 0;
  private wsolaReadPos = 0;
  private wsolaAvailable = 0;
  private wsolaSourcePos = 0;
  private hannWindow = new Float32Array(WSOLA_WIN);

  constructor(contextSampleRate = 48000) {
    this.contextSampleRate = contextSampleRate;
    for (let i = 0; i < WSOLA_WIN; i++) {
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / WSOLA_WIN));
    }
  }

  load(channels: Float32Array[], trackSampleRate: number): void {
    this.channels = channels;
    this.sampleLength = channels[0]?.length ?? 0;
    this.trackSampleRate = trackSampleRate > 0 ? trackSampleRate : this.contextSampleRate;
    this.positionSamples = 0;
    this.ghostSamples = 0;
    this.isPlaying = false;
    this.loopEnabled = false;
    this.loopStartSamples = 0;
    this.loopEndSamples = 0;
    this.isScratching = false;
    this.scratchVelocity = 0;
    this.resetWsola(0);
  }

  private resetWsola(sourcePos: number): void {
    this.wsolaOutputL.fill(0);
    this.wsolaOutputR.fill(0);
    this.wsolaWritePos = 0;
    this.wsolaReadPos = 0;
    this.wsolaAvailable = 0;
    this.wsolaSourcePos = sourcePos;
  }

  setPlaying(playing: boolean): void {
    if (playing && this.sampleLength > 0 && this.positionSamples >= this.sampleLength) {
      this.positionSamples = 0;
      this.ghostSamples = 0;
    }
    this.isPlaying = playing && this.sampleLength > 0;
    if (this.isPlaying) {
      this.resetWsola(this.positionSamples);
    }
  }

  seekSamples(pos: number): void {
    const clamped = clamp(pos, 0, this.sampleLength);
    this.positionSamples = clamped;
    if (!this.slipMode || !this.isScratching) {
      this.ghostSamples = clamped;
    }
    this.resetWsola(clamped);
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = clamp(rate, 0.25, 2.0);
  }

  setPitchBend(mult: number): void {
    this.pitchBendMultiplier = clamp(mult, 0.85, 1.15);
  }

  setKeyLock(enabled: boolean): void {
    if (this.keyLock !== enabled) {
      this.keyLock = enabled;
      this.resetWsola(this.positionSamples);
    }
  }

  setSlipMode(enabled: boolean): void {
    this.slipMode = enabled;
    if (!enabled) {
      this.ghostSamples = this.positionSamples;
    }
  }

  setLoop(enabled: boolean, startSamples: number, endSamples: number): void {
    const start = clamp(startSamples, 0, this.sampleLength);
    const end = clamp(endSamples, 0, this.sampleLength);
    if (enabled && end > start + 16) {
      this.loopEnabled = true;
      this.loopStartSamples = start;
      this.loopEndSamples = end;
    } else {
      const wasLooping = this.loopEnabled;
      this.loopEnabled = false;
      if (wasLooping && this.slipMode) {
        this.positionSamples = clamp(this.ghostSamples, 0, this.sampleLength);
        this.resetWsola(this.positionSamples);
      }
    }
  }

  setScratch(active: boolean, velocity: number): void {
    const wasScratching = this.isScratching;
    this.isScratching = active;
    this.scratchVelocity = clamp(velocity, -6, 6);
    if (wasScratching && !active) {
      if (this.slipMode) {
        this.positionSamples = clamp(this.ghostSamples, 0, this.sampleLength);
      }
      this.resetWsola(this.positionSamples);
    }
  }

  private sampleAt(chIndex: number, pos: number): number {
    const ch = this.channels[chIndex] ?? this.channels[0];
    if (!ch || pos < 0 || pos >= this.sampleLength) return 0;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const i1 = Math.min(this.sampleLength - 1, i0 + 1);
    return ch[i0] * (1 - frac) + ch[i1] * frac;
  }

  private wrapLoop(pos: number): number {
    if (!this.loopEnabled || this.loopEndSamples <= this.loopStartSamples) {
      return pos;
    }
    const len = this.loopEndSamples - this.loopStartSamples;
    if (pos >= this.loopEndSamples) {
      return this.loopStartSamples + ((pos - this.loopStartSamples) % len);
    }
    if (pos < this.loopStartSamples && this.isScratching) {
      return pos;
    }
    return pos;
  }

  private synthesizeWsolaHop(stepPerSample: number): void {
    const bufSize = this.wsolaOutputL.length;
    const chL = this.channels[0];
    const chR = this.channels[1] ?? this.channels[0];
    if (!chL) return;

    // Find best phase-aligned offset within +/- WSOLA_SEARCH around target source pos
    const targetPos = Math.floor(this.wsolaSourcePos);
    let bestOffset = 0;

    if (this.wsolaAvailable >= WSOLA_HOP) {
      let bestCorr = -Infinity;
      const tailStart = (this.wsolaWritePos - WSOLA_HOP + bufSize) % bufSize;
      for (let d = -WSOLA_SEARCH; d <= WSOLA_SEARCH; d += 4) {
        const candStart = targetPos + d;
        if (candStart < 0 || candStart + WSOLA_WIN >= this.sampleLength) continue;
        let corr = 0;
        for (let i = 0; i < 64; i++) {
          const idx = i * 4;
          const refSample = this.wsolaOutputL[(tailStart + idx) % bufSize];
          corr += refSample * chL[candStart + idx];
        }
        if (corr > bestCorr) {
          bestCorr = corr;
          bestOffset = d;
        }
      }
    }

    const srcStart = targetPos + bestOffset;
    for (let i = 0; i < WSOLA_WIN; i++) {
      const idx = (this.wsolaWritePos + i) % bufSize;
      const w = this.hannWindow[i];
      let sPos = srcStart + i * (this.trackSampleRate / this.contextSampleRate);
      if (this.loopEnabled && sPos >= this.loopEndSamples) {
        sPos = this.wrapLoop(sPos);
      }
      const sL = sPos >= 0 && sPos < this.sampleLength ? this.sampleAt(0, sPos) : 0;
      const sR = sPos >= 0 && sPos < this.sampleLength ? (chR === chL ? sL : this.sampleAt(1, sPos)) : 0;
      if (i < WSOLA_HOP) {
        this.wsolaOutputL[idx] += sL * w;
        this.wsolaOutputR[idx] += sR * w;
      } else {
        this.wsolaOutputL[idx] = sL * w;
        this.wsolaOutputR[idx] = sR * w;
      }
    }

    this.wsolaWritePos = (this.wsolaWritePos + WSOLA_HOP) % bufSize;
    this.wsolaAvailable += WSOLA_HOP;
    this.wsolaSourcePos += WSOLA_HOP * stepPerSample;
    if (this.loopEnabled && this.wsolaSourcePos >= this.loopEndSamples) {
      this.wsolaSourcePos = this.wrapLoop(this.wsolaSourcePos);
    }
  }

  processBlock(outL: Float32Array, outR: Float32Array): void {
    const frames = outL.length;
    outL.fill(0);
    outR.fill(0);

    if (this.sampleLength === 0 || (!this.isPlaying && !this.isScratching)) {
      return;
    }

    const srRatio = this.trackSampleRate / this.contextSampleRate;
    const effectiveRate = this.isScratching
      ? this.scratchVelocity
      : this.playbackRate * this.pitchBendMultiplier;
    const stepPerSample = effectiveRate * srRatio;

    // Advance slip ghost playhead when playing
    if (this.slipMode && this.isPlaying) {
      const ghostStep = this.playbackRate * this.pitchBendMultiplier * srRatio;
      this.ghostSamples = Math.min(this.sampleLength, this.ghostSamples + frames * ghostStep);
    }

    // Use WSOLA only for normal non-scratch playback when Key Lock is on and rate deviates > 0.5%
    const useWsola =
      this.keyLock && !this.isScratching && Math.abs(effectiveRate - 1) > 0.005;

    if (useWsola) {
      const bufSize = this.wsolaOutputL.length;
      for (let i = 0; i < frames; i++) {
        if (this.positionSamples >= this.sampleLength) {
          this.positionSamples = this.sampleLength;
          this.isPlaying = false;
          break;
        }
        while (this.wsolaAvailable < WSOLA_WIN) {
          this.synthesizeWsolaHop(stepPerSample);
        }
        outL[i] = this.wsolaOutputL[this.wsolaReadPos];
        outR[i] = this.wsolaOutputR[this.wsolaReadPos];
        this.wsolaOutputL[this.wsolaReadPos] = 0;
        this.wsolaOutputR[this.wsolaReadPos] = 0;
        this.wsolaReadPos = (this.wsolaReadPos + 1) % bufSize;
        this.wsolaAvailable--;

        this.positionSamples += stepPerSample;
        if (this.loopEnabled && this.positionSamples >= this.loopEndSamples) {
          this.positionSamples = this.wrapLoop(this.positionSamples);
        }
      }
      if (!this.slipMode || !this.isScratching) {
        this.ghostSamples = this.positionSamples;
      }
      return;
    }

    // Direct interpolated playback (supports forward, backward scratch, loops)
    for (let i = 0; i < frames; i++) {
      if (this.positionSamples >= this.sampleLength) {
        if (!this.isScratching) {
          this.positionSamples = this.sampleLength;
          this.isPlaying = false;
          break;
        }
        this.positionSamples = this.sampleLength - 1;
      }
      if (this.positionSamples < 0) {
        this.positionSamples = 0;
        if (!this.isScratching) {
          this.isPlaying = false;
          break;
        }
      }

      outL[i] = this.sampleAt(0, this.positionSamples);
      outR[i] = this.channels.length > 1 ? this.sampleAt(1, this.positionSamples) : outL[i];

      this.positionSamples += stepPerSample;
      if (this.loopEnabled && !this.isScratching && this.positionSamples >= this.loopEndSamples) {
        this.positionSamples = this.wrapLoop(this.positionSamples);
      }
    }

    if (!this.slipMode || (!this.isScratching && !this.loopEnabled)) {
      this.ghostSamples = this.positionSamples;
    }
  }
}
