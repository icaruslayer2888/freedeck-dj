import { clamp } from './dspMath';
import type { FxType } from './types';

export function computeBeatDelaySeconds(bpm: number, beatDivision: number): number {
  const safeBpm = bpm > 0 && Number.isFinite(bpm) ? clamp(bpm, 40, 240) : 120;
  const safeDiv = beatDivision > 0 && Number.isFinite(beatDivision) ? beatDivision : 0.5;
  return clamp((60 / safeBpm) * safeDiv, 0.02, 2.0);
}

function createReverbImpulse(ctx: AudioContext, durationSec = 1.8, decay = 2.4): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return buffer;
}

export class FxUnit {
  public readonly input: GainNode;
  public readonly output: GainNode;

  private readonly dryGain: GainNode;
  private readonly wetGain: GainNode;
  private readonly delayNode: DelayNode;
  private readonly delayFeedback: GainNode;
  private readonly reverbNode: ConvolverNode;
  private readonly flangerDelay: DelayNode;
  private readonly flangerFeedback: GainNode;
  private readonly flangerLfo: OscillatorNode;
  private readonly flangerDepth: GainNode;
  private readonly crushFilter: BiquadFilterNode;

  private activeType: FxType = 'delay';
  private enabled = false;
  private mix = 0.35;
  private beatDivision = 0.5;
  private bpm = 120;
  private readonly ctx: AudioContext;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();

    // Delay path
    this.delayNode = ctx.createDelay(2.0);
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.42;
    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);

    // Reverb path
    this.reverbNode = ctx.createConvolver();
    this.reverbNode.buffer = createReverbImpulse(ctx);

    // Flanger path
    this.flangerDelay = ctx.createDelay(0.05);
    this.flangerDelay.delayTime.value = 0.004;
    this.flangerFeedback = ctx.createGain();
    this.flangerFeedback.gain.value = 0.55;
    this.flangerLfo = ctx.createOscillator();
    this.flangerLfo.type = 'sine';
    this.flangerLfo.frequency.value = 0.35;
    this.flangerDepth = ctx.createGain();
    this.flangerDepth.gain.value = 0.0025;
    this.flangerLfo.connect(this.flangerDepth);
    this.flangerDepth.connect(this.flangerDelay.delayTime);
    this.flangerDelay.connect(this.flangerFeedback);
    this.flangerFeedback.connect(this.flangerDelay);
    this.flangerLfo.start();

    // Resonant lo-fi / crush filter path
    this.crushFilter = ctx.createBiquadFilter();
    this.crushFilter.type = 'bandpass';
    this.crushFilter.frequency.value = 1800;
    this.crushFilter.Q.value = 3.5;

    // Default wiring
    this.input.connect(this.dryGain);
    this.dryGain.connect(this.output);
    this.wetGain.connect(this.output);

    this.rewireWetPath();
    this.applyLevels();
  }

  private rewireWetPath(): void {
    try {
      this.input.disconnect(this.delayNode);
      this.input.disconnect(this.reverbNode);
      this.input.disconnect(this.flangerDelay);
      this.input.disconnect(this.crushFilter);
      this.delayNode.disconnect(this.wetGain);
      this.reverbNode.disconnect(this.wetGain);
      this.flangerDelay.disconnect(this.wetGain);
      this.crushFilter.disconnect(this.wetGain);
    } catch {
      // Ignore unconnected disconnects in mocks/initial state
    }

    switch (this.activeType) {
      case 'delay':
        this.input.connect(this.delayNode);
        this.delayNode.connect(this.wetGain);
        break;
      case 'reverb':
        this.input.connect(this.reverbNode);
        this.reverbNode.connect(this.wetGain);
        break;
      case 'flanger':
        this.input.connect(this.flangerDelay);
        this.flangerDelay.connect(this.wetGain);
        break;
      case 'crush':
        this.input.connect(this.crushFilter);
        this.crushFilter.connect(this.wetGain);
        break;
    }
  }

  private applyLevels(): void {
    const now = this.ctx.currentTime;
    const wet = this.enabled ? clamp(this.mix, 0, 1) : 0;
    const dry = this.enabled ? 1 - wet * 0.45 : 1;
    this.dryGain.gain.setTargetAtTime(dry, now, 0.015);
    this.wetGain.gain.setTargetAtTime(wet, now, 0.015);

    const delayTime = computeBeatDelaySeconds(this.bpm, this.beatDivision);
    this.delayNode.delayTime.setTargetAtTime(delayTime, now, 0.02);
    this.flangerLfo.frequency.setTargetAtTime(clamp(1 / (delayTime * 4), 0.1, 4), now, 0.02);
    this.crushFilter.frequency.setTargetAtTime(600 + clamp(this.mix, 0, 1) * 3200, now, 0.02);
  }

  setParams(params: {
    enabled?: boolean;
    type?: FxType;
    mix?: number;
    beatDivision?: number;
    bpm?: number;
  }): void {
    if (params.type && params.type !== this.activeType) {
      this.activeType = params.type;
      this.rewireWetPath();
    }
    if (params.enabled !== undefined) this.enabled = params.enabled;
    if (params.mix !== undefined) this.mix = clamp(params.mix, 0, 1);
    if (params.beatDivision !== undefined) this.beatDivision = params.beatDivision;
    if (params.bpm !== undefined) this.bpm = params.bpm;
    this.applyLevels();
  }
}
