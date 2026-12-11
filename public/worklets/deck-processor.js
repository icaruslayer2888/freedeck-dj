const WSOLA_WIN = 1024;
const WSOLA_HOP = 512;
const WSOLA_SEARCH = 128;

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

class DeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channels = [];
    this.sampleLength = 0;
    this.trackSampleRate = sampleRate;
    this.isPlaying = false;
    this.positionSamples = 0;
    this.ghostSamples = 0;
    this.playbackRate = 1;
    this.pitchBendMultiplier = 1;
    this.keyLock = false;
    this.slipMode = false;
    this.loopEnabled = false;
    this.loopStartSamples = 0;
    this.loopEndSamples = 0;
    this.isScratching = false;
    this.scratchVelocity = 0;
    this.frameCounter = 0;

    this.wsolaOutputL = new Float32Array(WSOLA_WIN * 2);
    this.wsolaOutputR = new Float32Array(WSOLA_WIN * 2);
    this.wsolaWritePos = 0;
    this.wsolaReadPos = 0;
    this.wsolaAvailable = 0;
    this.wsolaSourcePos = 0;
    this.hannWindow = new Float32Array(WSOLA_WIN);
    for (let i = 0; i < WSOLA_WIN; i++) {
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / WSOLA_WIN));
    }

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg || !msg.type) return;
      switch (msg.type) {
        case 'load':
          this.channels = msg.channels || [];
          this.sampleLength = this.channels[0] ? this.channels[0].length : 0;
          this.trackSampleRate = msg.sampleRate || sampleRate;
          this.positionSamples = 0;
          this.ghostSamples = 0;
          this.isPlaying = false;
          this.loopEnabled = false;
          this.isScratching = false;
          this.resetWsola(0);
          this.emitState();
          break;
        case 'unload':
          this.channels = [];
          this.sampleLength = 0;
          this.isPlaying = false;
          this.positionSamples = 0;
          this.ghostSamples = 0;
          this.emitState();
          break;
        case 'play':
          if (msg.playing && this.sampleLength > 0 && this.positionSamples >= this.sampleLength) {
            this.positionSamples = 0;
            this.ghostSamples = 0;
          }
          this.isPlaying = Boolean(msg.playing) && this.sampleLength > 0;
          if (this.isPlaying) this.resetWsola(this.positionSamples);
          this.emitState();
          break;
        case 'seek':
          this.positionSamples = clamp(msg.samples, 0, this.sampleLength);
          if (!this.slipMode || !this.isScratching) {
            this.ghostSamples = this.positionSamples;
          }
          this.resetWsola(this.positionSamples);
          this.emitState();
          break;
        case 'rate':
          this.playbackRate = clamp(msg.rate, 0.25, 2.0);
          break;
        case 'bend':
          this.pitchBendMultiplier = clamp(msg.multiplier, 0.85, 1.15);
          break;
        case 'keyLock':
          if (this.keyLock !== Boolean(msg.enabled)) {
            this.keyLock = Boolean(msg.enabled);
            this.resetWsola(this.positionSamples);
          }
          break;
        case 'slipMode':
          this.slipMode = Boolean(msg.enabled);
          if (!this.slipMode) this.ghostSamples = this.positionSamples;
          break;
        case 'loop': {
          const start = clamp(msg.startSamples || 0, 0, this.sampleLength);
          const end = clamp(msg.endSamples || 0, 0, this.sampleLength);
          if (msg.enabled && end > start + 16) {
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
          break;
        }
        case 'scratch': {
          const wasScratching = this.isScratching;
          this.isScratching = Boolean(msg.active);
          this.scratchVelocity = clamp(msg.velocity || 0, -6, 6);
          if (wasScratching && !this.isScratching) {
            if (this.slipMode) {
              this.positionSamples = clamp(this.ghostSamples, 0, this.sampleLength);
            }
            this.resetWsola(this.positionSamples);
          }
          break;
        }
      }
    };
  }

  resetWsola(sourcePos) {
    this.wsolaOutputL.fill(0);
    this.wsolaOutputR.fill(0);
    this.wsolaWritePos = 0;
    this.wsolaReadPos = 0;
    this.wsolaAvailable = 0;
    this.wsolaSourcePos = sourcePos;
  }

  sampleAt(chIndex, pos) {
    const ch = this.channels[chIndex] || this.channels[0];
    if (!ch || pos < 0 || pos >= this.sampleLength) return 0;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const i1 = Math.min(this.sampleLength - 1, i0 + 1);
    return ch[i0] * (1 - frac) + ch[i1] * frac;
  }

  wrapLoop(pos) {
    if (!this.loopEnabled || this.loopEndSamples <= this.loopStartSamples) return pos;
    const len = this.loopEndSamples - this.loopStartSamples;
    if (pos >= this.loopEndSamples) {
      return this.loopStartSamples + ((pos - this.loopStartSamples) % len);
    }
    return pos;
  }

  synthesizeWsolaHop(stepPerSample) {
    const bufSize = this.wsolaOutputL.length;
    const chL = this.channels[0];
    const chR = this.channels[1] || this.channels[0];
    if (!chL) return;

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
          corr += this.wsolaOutputL[(tailStart + idx) % bufSize] * chL[candStart + idx];
        }
        if (corr > bestCorr) {
          bestCorr = corr;
          bestOffset = d;
        }
      }
    }

    const srcStart = targetPos + bestOffset;
    const srRatio = this.trackSampleRate / sampleRate;
    for (let i = 0; i < WSOLA_WIN; i++) {
      const idx = (this.wsolaWritePos + i) % bufSize;
      const w = this.hannWindow[i];
      let sPos = srcStart + i * srRatio;
      if (this.loopEnabled && sPos >= this.loopEndSamples) sPos = this.wrapLoop(sPos);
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

  emitState() {
    this.port.postMessage({
      type: 'state',
      positionSec: this.trackSampleRate > 0 ? this.positionSamples / this.trackSampleRate : 0,
      ghostSec: this.trackSampleRate > 0 ? this.ghostSamples / this.trackSampleRate : 0,
      isPlaying: this.isPlaying,
    });
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output[1] || output[0];
    const frames = outL.length;
    outL.fill(0);
    if (outR !== outL) outR.fill(0);

    if (this.sampleLength === 0 || (!this.isPlaying && !this.isScratching)) {
      return true;
    }

    const srRatio = this.trackSampleRate / sampleRate;
    const effectiveRate = this.isScratching
      ? this.scratchVelocity
      : this.playbackRate * this.pitchBendMultiplier;
    const stepPerSample = effectiveRate * srRatio;

    if (this.slipMode && this.isPlaying) {
      const ghostStep = this.playbackRate * this.pitchBendMultiplier * srRatio;
      this.ghostSamples = Math.min(this.sampleLength, this.ghostSamples + frames * ghostStep);
    }

    const useWsola = this.keyLock && !this.isScratching && Math.abs(effectiveRate - 1) > 0.005;

    if (useWsola) {
      const bufSize = this.wsolaOutputL.length;
      for (let i = 0; i < frames; i++) {
        if (this.positionSamples >= this.sampleLength) {
          this.positionSamples = this.sampleLength;
          this.isPlaying = false;
          this.emitState();
          break;
        }
        while (this.wsolaAvailable < WSOLA_WIN) {
          this.synthesizeWsolaHop(stepPerSample);
        }
        outL[i] = this.wsolaOutputL[this.wsolaReadPos];
        if (outR !== outL) outR[i] = this.wsolaOutputR[this.wsolaReadPos];
        this.wsolaOutputL[this.wsolaReadPos] = 0;
        this.wsolaOutputR[this.wsolaReadPos] = 0;
        this.wsolaReadPos = (this.wsolaReadPos + 1) % bufSize;
        this.wsolaAvailable--;

        this.positionSamples += stepPerSample;
        if (this.loopEnabled && this.positionSamples >= this.loopEndSamples) {
          this.positionSamples = this.wrapLoop(this.positionSamples);
        }
      }
    } else {
      for (let i = 0; i < frames; i++) {
        if (this.positionSamples >= this.sampleLength) {
          if (!this.isScratching) {
            this.positionSamples = this.sampleLength;
            this.isPlaying = false;
            this.emitState();
            break;
          }
          this.positionSamples = this.sampleLength - 1;
        }
        if (this.positionSamples < 0) {
          this.positionSamples = 0;
          if (!this.isScratching) {
            this.isPlaying = false;
            this.emitState();
            break;
          }
        }
        const sL = this.sampleAt(0, this.positionSamples);
        outL[i] = sL;
        if (outR !== outL) {
          outR[i] = this.channels.length > 1 ? this.sampleAt(1, this.positionSamples) : sL;
        }
        this.positionSamples += stepPerSample;
        if (this.loopEnabled && !this.isScratching && this.positionSamples >= this.loopEndSamples) {
          this.positionSamples = this.wrapLoop(this.positionSamples);
        }
      }
    }

    if (!this.slipMode || (!this.isScratching && !this.loopEnabled)) {
      this.ghostSamples = this.positionSamples;
    }

    this.frameCounter++;
    if (this.frameCounter % 8 === 0) {
      this.emitState();
    }
    return true;
  }
}

registerProcessor('deck-processor', DeckProcessor);
