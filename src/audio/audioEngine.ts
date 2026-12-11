import {
  bipolarFilterParams,
  calculateCrossfaderGains,
  clamp,
  dbToGain,
  eqKnobToDb,
  pitchRateFromPercent,
  trimKnobToGain,
} from './dspMath';
import { FxUnit } from './fxUnit';
import { MixRecorder } from './recorder';
import { SamplerBank } from './sampler';
import type { CrossfaderCurve, CueRoutingMode, DeckId, FxType } from './types';

interface EngineDeps {
  contextFactory?: () => AudioContext;
  cueAudioElementFactory?: () => HTMLAudioElement;
  workletNodeFactory?: (ctx: AudioContext, id: DeckId) => AudioWorkletNode;
}

interface DeckGraph {
  id: DeckId;
  worklet: AudioWorkletNode;
  trimGain: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  filter: BiquadFilterNode;
  fx: FxUnit;
  channelFader: GainNode;
  crossfaderGain: GainNode;
  cueGain: GainNode;
  analyser: AnalyserNode;
  analyserBuf: Float32Array;
  sampleRate: number;
  bpm: number;
  pitchPercent: number;
  faderValue: number;
  eqHighVal: number;
  eqMidVal: number;
  eqLowVal: number;
  killHigh: boolean;
  killMid: boolean;
  killLow: boolean;
  pflCue: boolean;
}

export interface DeckRuntimeEvent {
  deckId: DeckId;
  positionSec: number;
  ghostSec: number;
  isPlaying: boolean;
}

export class FreeDeckAudioEngine {
  private ctx: AudioContext | null = null;
  private initialized = false;
  private deps: EngineDeps;

  private decks: Record<DeckId, DeckGraph> | null = null;
  private masterSum: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterOutGain: GainNode | null = null;
  private masterMonitorCueGain: GainNode | null = null;

  private cueSum: GainNode | null = null;
  private cueOutGain: GainNode | null = null;
  private cueStreamDest: MediaStreamAudioDestinationNode | null = null;
  private cueAudioEl: HTMLAudioElement | null = null;

  private masterSplitter: ChannelSplitterNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterBufL = new Float32Array(256);
  private masterBufR = new Float32Array(256);

  private activeOutputNodes: AudioNode[] = [];
  private routingMode: CueRoutingMode = 'standard';
  private cueDeviceId = '';

  private crossfaderPos = 0;
  private crossfaderCurve: CrossfaderCurve = 'power';
  private crossfaderReverse = false;
  private masterVolume = 0.85;
  private cueVolume = 0.8;
  private cueMix = 0.25;

  public sampler: SamplerBank | null = null;
  public recorder = new MixRecorder();
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private onDeckRuntime: ((ev: DeckRuntimeEvent) => void) | null = null;

  constructor(deps: EngineDeps = {}) {
    this.deps = deps;
  }

  setRuntimeListener(cb: (ev: DeckRuntimeEvent) => void): void {
    this.onDeckRuntime = cb;
  }

  async init(): Promise<void> {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const ctx = this.deps.contextFactory
      ? this.deps.contextFactory()
      : new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;

    if (!this.deps.workletNodeFactory) {
      await ctx.audioWorklet.addModule('/worklets/deck-processor.js');
    }

    this.masterSum = ctx.createGain();
    this.masterLimiter = ctx.createDynamicsCompressor();
    this.masterLimiter.threshold.value = -1.5;
    this.masterLimiter.knee.value = 4;
    this.masterLimiter.ratio.value = 12;
    this.masterLimiter.attack.value = 0.002;
    this.masterLimiter.release.value = 0.12;

    this.masterOutGain = ctx.createGain();
    this.masterOutGain.gain.value = this.masterVolume;

    this.masterMonitorCueGain = ctx.createGain();
    this.cueSum = ctx.createGain();
    this.cueOutGain = ctx.createGain();
    this.cueOutGain.gain.value = this.cueVolume;

    this.masterSum.connect(this.masterLimiter);
    this.masterLimiter.connect(this.masterOutGain);
    this.masterLimiter.connect(this.masterMonitorCueGain);
    this.masterMonitorCueGain.connect(this.cueSum);
    this.cueSum.connect(this.cueOutGain);

    // Master L/R metering
    this.masterSplitter = ctx.createChannelSplitter(2);
    this.masterAnalyserL = ctx.createAnalyser();
    this.masterAnalyserR = ctx.createAnalyser();
    this.masterAnalyserL.fftSize = 256;
    this.masterAnalyserR.fftSize = 256;
    this.masterOutGain.connect(this.masterSplitter);
    this.masterSplitter.connect(this.masterAnalyserL, 0);
    this.masterSplitter.connect(this.masterAnalyserR, 1);

    // Sampler + Recorder tap
    this.sampler = new SamplerBank(ctx);
    this.sampler.output.connect(this.masterSum);

    this.recordDest = ctx.createMediaStreamDestination();
    this.masterOutGain.connect(this.recordDest);
    this.recorder.attachDestination(this.recordDest);

    const buildDeck = (id: DeckId): DeckGraph => {
      const worklet = this.deps.workletNodeFactory
        ? this.deps.workletNodeFactory(ctx, id)
        : new AudioWorkletNode(ctx, 'deck-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });

      const trimGain = ctx.createGain();
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 250;
      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 1000;
      eqMid.Q.value = 0.9;
      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 3500;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 0.707;

      const fx = new FxUnit(ctx);
      const channelFader = ctx.createGain();
      const crossfaderGain = ctx.createGain();
      const cueGain = ctx.createGain();
      cueGain.gain.value = 0;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      worklet.connect(trimGain);
      trimGain.connect(eqLow);
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(filter);
      filter.connect(fx.input);
      fx.output.connect(analyser);
      fx.output.connect(channelFader);
      fx.output.connect(cueGain);
      channelFader.connect(crossfaderGain);
      crossfaderGain.connect(this.masterSum!);
      cueGain.connect(this.cueSum!);

      worklet.port.onmessage = (e) => {
        const msg = e.data;
        if (msg?.type === 'state') {
          this.onDeckRuntime?.({
            deckId: id,
            positionSec: msg.positionSec ?? 0,
            ghostSec: msg.ghostSec ?? 0,
            isPlaying: Boolean(msg.isPlaying),
          });
        }
      };

      return {
        id,
        worklet,
        trimGain,
        eqLow,
        eqMid,
        eqHigh,
        filter,
        fx,
        channelFader,
        crossfaderGain,
        cueGain,
        analyser,
        analyserBuf: new Float32Array(256),
        sampleRate: ctx.sampleRate,
        bpm: 120,
        pitchPercent: 0,
        faderValue: 1,
        eqHighVal: 0.5,
        eqMidVal: 0.5,
        eqLowVal: 0.5,
        killHigh: false,
        killMid: false,
        killLow: false,
        pflCue: false,
      };
    };

    this.decks = {
      A: buildDeck('A'),
      B: buildDeck('B'),
    };

    this.applyCrossfader();
    this.applyCueMix();
    await this.setRoutingMode(this.routingMode, this.cueDeviceId);
    this.initialized = true;
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  getMaxOutputChannels(): number {
    return this.ctx?.destination.maxChannelCount ?? 2;
  }

  getRoutingMode(): CueRoutingMode {
    return this.routingMode;
  }

  private clearOutputRouting(): void {
    for (const node of this.activeOutputNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }
    this.activeOutputNodes = [];
    try {
      this.masterOutGain?.disconnect(this.ctx!.destination);
    } catch {
      // Ignore
    }
    try {
      this.cueOutGain?.disconnect();
    } catch {
      // Ignore
    }
    if (this.cueAudioEl) {
      this.cueAudioEl.pause();
      this.cueAudioEl.srcObject = null;
    }
  }

  async setRoutingMode(mode: CueRoutingMode, cueDeviceId = ''): Promise<void> {
    this.routingMode = mode;
    this.cueDeviceId = cueDeviceId;
    if (!this.ctx || !this.masterOutGain || !this.cueOutGain) return;

    const ctx = this.ctx;
    this.clearOutputRouting();

    if (mode === 'standard') {
      ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount || 2);
      this.masterOutGain.connect(ctx.destination);
      // In standard mode, cue can still preview softly if user turns up cueMix or leaves PFL off
      this.applyCueMix();
      return;
    }

    if (mode === 'split-mono') {
      ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount || 2);
      const merger = ctx.createChannelMerger(2);
      const masterMono = ctx.createGain();
      masterMono.channelCount = 1;
      masterMono.channelCountMode = 'explicit';
      const cueMono = ctx.createGain();
      cueMono.channelCount = 1;
      cueMono.channelCountMode = 'explicit';

      this.masterOutGain.connect(masterMono);
      this.cueOutGain.connect(cueMono);
      masterMono.connect(merger, 0, 0); // Left = Master Mono
      cueMono.connect(merger, 0, 1); // Right = Cue Mono
      merger.connect(ctx.destination);
      this.activeOutputNodes.push(merger, masterMono, cueMono);
      return;
    }

    if (mode === 'dual-device') {
      ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount || 2);
      this.masterOutGain.connect(ctx.destination);

      this.cueStreamDest = ctx.createMediaStreamDestination();
      this.cueOutGain.connect(this.cueStreamDest);
      this.activeOutputNodes.push(this.cueStreamDest);

      const audioEl = this.deps.cueAudioElementFactory
        ? this.deps.cueAudioElementFactory()
        : document.createElement('audio');
      audioEl.srcObject = this.cueStreamDest.stream;
      const setSink = (audioEl as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }).setSinkId;
      if (cueDeviceId && typeof setSink === 'function') {
        await setSink.call(audioEl, cueDeviceId);
      }
      await audioEl.play().catch(() => {});
      this.cueAudioEl = audioEl;
      return;
    }

    if (mode === 'four-channel') {
      if ((ctx.destination.maxChannelCount || 2) < 4) {
        // Fallback safely to standard if hardware lacks 4 outputs
        this.routingMode = 'standard';
        this.masterOutGain.connect(ctx.destination);
        return;
      }
      ctx.destination.channelCount = 4;
      const merger = ctx.createChannelMerger(4);
      const splitM = ctx.createChannelSplitter(2);
      const splitC = ctx.createChannelSplitter(2);
      this.masterOutGain.connect(splitM);
      this.cueOutGain.connect(splitC);
      splitM.connect(merger, 0, 0);
      splitM.connect(merger, 1, 1);
      splitC.connect(merger, 0, 2);
      splitC.connect(merger, 1, 3);
      merger.connect(ctx.destination);
      this.activeOutputNodes.push(merger, splitM, splitC);
    }
  }

  async decodeAudioFile(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    await this.init();
    return this.ctx!.decodeAudioData(arrayBuffer);
  }

  loadDeckBuffer(id: DeckId, buffer: AudioBuffer, bpm: number): void {
    if (!this.decks) return;
    const deck = this.decks[id];
    const chL = new Float32Array(buffer.getChannelData(0));
    const chR = buffer.numberOfChannels > 1 ? new Float32Array(buffer.getChannelData(1)) : new Float32Array(chL);
    deck.sampleRate = buffer.sampleRate;
    deck.bpm = bpm;
    deck.worklet.port.postMessage(
      {
        type: 'load',
        channels: [chL, chR],
        sampleRate: buffer.sampleRate,
      },
      [chL.buffer, chR.buffer],
    );
    deck.fx.setParams({ bpm });
  }

  unloadDeck(id: DeckId): void {
    this.decks?.[id].worklet.port.postMessage({ type: 'unload' });
  }

  setDeckPlaying(id: DeckId, playing: boolean): void {
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
    this.decks?.[id].worklet.port.postMessage({ type: 'play', playing });
  }

  seekDeck(id: DeckId, seconds: number): void {
    const deck = this.decks?.[id];
    if (!deck) return;
    deck.worklet.port.postMessage({ type: 'seek', samples: Math.max(0, seconds * deck.sampleRate) });
  }

  setDeckPitch(id: DeckId, pitchPercent: number): void {
    const deck = this.decks?.[id];
    if (!deck) return;
    deck.pitchPercent = pitchPercent;
    const rate = pitchRateFromPercent(pitchPercent);
    deck.worklet.port.postMessage({ type: 'rate', rate });
    deck.fx.setParams({ bpm: deck.bpm * rate });
  }

  setDeckPitchBend(id: DeckId, multiplier: number): void {
    this.decks?.[id].worklet.port.postMessage({ type: 'bend', multiplier });
  }

  setDeckKeyLock(id: DeckId, enabled: boolean): void {
    this.decks?.[id].worklet.port.postMessage({ type: 'keyLock', enabled });
  }

  setDeckSlipMode(id: DeckId, enabled: boolean): void {
    this.decks?.[id].worklet.port.postMessage({ type: 'slipMode', enabled });
  }

  setDeckLoop(id: DeckId, enabled: boolean, startSec: number | null, endSec: number | null): void {
    const deck = this.decks?.[id];
    if (!deck) return;
    deck.worklet.port.postMessage({
      type: 'loop',
      enabled,
      startSamples: (startSec ?? 0) * deck.sampleRate,
      endSamples: (endSec ?? 0) * deck.sampleRate,
    });
  }

  setDeckScratch(id: DeckId, active: boolean, velocity: number): void {
    this.decks?.[id].worklet.port.postMessage({ type: 'scratch', active, velocity });
  }

  setDeckTrim(id: DeckId, normalized: number): void {
    const deck = this.decks?.[id];
    if (!deck || !this.ctx) return;
    deck.trimGain.gain.setTargetAtTime(trimKnobToGain(normalized), this.ctx.currentTime, 0.015);
  }

  setDeckEq(
    id: DeckId,
    band: 'high' | 'mid' | 'low',
    normalized: number,
    kill: boolean,
  ): void {
    const deck = this.decks?.[id];
    if (!deck || !this.ctx) return;
    const db = kill ? -42 : clamp(eqKnobToDb(normalized), -42, 6);
    const now = this.ctx.currentTime;
    if (band === 'high') {
      deck.eqHighVal = normalized;
      deck.killHigh = kill;
      deck.eqHigh.gain.setTargetAtTime(db, now, 0.015);
    } else if (band === 'mid') {
      deck.eqMidVal = normalized;
      deck.killMid = kill;
      deck.eqMid.gain.setTargetAtTime(db, now, 0.015);
    } else {
      deck.eqLowVal = normalized;
      deck.killLow = kill;
      deck.eqLow.gain.setTargetAtTime(db, now, 0.015);
    }
  }

  setDeckFilter(id: DeckId, normalized: number): void {
    const deck = this.decks?.[id];
    if (!deck || !this.ctx) return;
    const params = bipolarFilterParams(normalized);
    const now = this.ctx.currentTime;
    if (params.mode === 'bypass') {
      deck.filter.type = 'lowpass';
      deck.filter.frequency.setTargetAtTime(20000, now, 0.015);
      deck.filter.Q.setTargetAtTime(0.707, now, 0.015);
    } else {
      deck.filter.type = params.mode;
      deck.filter.frequency.setTargetAtTime(params.frequency, now, 0.015);
      deck.filter.Q.setTargetAtTime(params.q, now, 0.015);
    }
  }

  setDeckFader(id: DeckId, value: number): void {
    const deck = this.decks?.[id];
    if (!deck || !this.ctx) return;
    deck.faderValue = clamp(value, 0, 1);
    deck.channelFader.gain.setTargetAtTime(deck.faderValue, this.ctx.currentTime, 0.012);
  }

  setDeckPflCue(id: DeckId, enabled: boolean): void {
    const deck = this.decks?.[id];
    if (!deck || !this.ctx) return;
    deck.pflCue = enabled;
    this.applyCueMix();
  }

  setDeckFx(
    id: DeckId,
    params: { enabled?: boolean; type?: FxType; mix?: number; beatDivision?: number },
  ): void {
    this.decks?.[id].fx.setParams(params);
  }

  setCrossfader(pos: number, curve: CrossfaderCurve, reverse: boolean): void {
    this.crossfaderPos = clamp(pos, -1, 1);
    this.crossfaderCurve = curve;
    this.crossfaderReverse = reverse;
    this.applyCrossfader();
  }

  private applyCrossfader(): void {
    if (!this.decks || !this.ctx) return;
    const { gainA, gainB } = calculateCrossfaderGains(
      this.crossfaderPos,
      this.crossfaderCurve,
      this.crossfaderReverse,
    );
    const now = this.ctx.currentTime;
    this.decks.A.crossfaderGain.gain.setTargetAtTime(gainA, now, 0.01);
    this.decks.B.crossfaderGain.gain.setTargetAtTime(gainB, now, 0.01);
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = clamp(vol, 0, 1);
    if (this.masterOutGain && this.ctx) {
      this.masterOutGain.gain.setTargetAtTime(dbToGain((this.masterVolume - 0.85) * 20), this.ctx.currentTime, 0.015);
    }
  }

  setCueControls(volume: number, mix: number): void {
    this.cueVolume = clamp(volume, 0, 1);
    this.cueMix = clamp(mix, 0, 1);
    this.applyCueMix();
  }

  private applyCueMix(): void {
    if (!this.ctx || !this.decks || !this.cueOutGain || !this.masterMonitorCueGain) return;
    const now = this.ctx.currentTime;
    const pflScale = 1 - clamp(this.cueMix, 0, 1);
    const masterScale = clamp(this.cueMix, 0, 1);
    this.cueOutGain.gain.setTargetAtTime(this.cueVolume, now, 0.015);
    this.masterMonitorCueGain.gain.setTargetAtTime(masterScale, now, 0.015);
    this.decks.A.cueGain.gain.setTargetAtTime(this.decks.A.pflCue ? pflScale : 0, now, 0.015);
    this.decks.B.cueGain.gain.setTargetAtTime(this.decks.B.pflCue ? pflScale : 0, now, 0.015);
  }

  sampleVuLevels(): { deckA: number; deckB: number; masterL: number; masterR: number } {
    if (!this.decks || !this.masterAnalyserL || !this.masterAnalyserR) {
      return { deckA: 0, deckB: 0, masterL: 0, masterR: 0 };
    }
    const peakOf = (analyser: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
      }
      return clamp(peak, 0, 1);
    };
    return {
      deckA: peakOf(this.decks.A.analyser, this.decks.A.analyserBuf as Float32Array<ArrayBuffer>),
      deckB: peakOf(this.decks.B.analyser, this.decks.B.analyserBuf as Float32Array<ArrayBuffer>),
      masterL: peakOf(this.masterAnalyserL, this.masterBufL as Float32Array<ArrayBuffer>),
      masterR: peakOf(this.masterAnalyserR, this.masterBufR as Float32Array<ArrayBuffer>),
    };
  }
}
