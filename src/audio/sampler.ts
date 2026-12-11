import type { SamplePad } from './types';

function createSynthBuffer(ctx: AudioContext, kind: 'kick' | 'clap' | 'hat' | 'riser'): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = kind === 'riser' ? 0.9 : kind === 'clap' ? 0.25 : kind === 'kick' ? 0.35 : 0.12;
  const len = Math.max(1, Math.floor(sr * dur));
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = 0;
    if (kind === 'kick') {
      const freq = 48 + 130 * Math.exp(-t * 28);
      const env = Math.exp(-t * 10);
      s = Math.sin(2 * Math.PI * freq * t) * env * 0.9;
    } else if (kind === 'clap') {
      const burst = t < 0.045 ? Math.sin(t * 220) * 0.5 + 0.5 : 1;
      const env = Math.exp(-t * 16) * burst;
      s = (Math.random() * 2 - 1) * env * 0.75;
    } else if (kind === 'hat') {
      const env = Math.exp(-t * 42);
      const metallic = Math.sin(2 * Math.PI * 6200 * t) + (Math.random() * 2 - 1);
      s = metallic * 0.38 * env;
    } else {
      const freq = 220 + (t / dur) * 1400;
      const env = Math.sin((Math.PI * t) / dur);
      s = Math.sin(2 * Math.PI * freq * t) * env * 0.55;
    }
    L[i] = s;
    R[i] = s;
  }
  return buf;
}

export class SamplerBank {
  public readonly output: GainNode;
  private readonly ctx: AudioContext;
  private buffers: (AudioBuffer | null)[] = [null, null, null, null];
  private pads: SamplePad[] = [
    { index: 0, name: '808 KICK', color: '#06b6d4', isLoaded: true, isPlaying: false },
    { index: 1, name: 'CLAP HIT', color: '#8b5cf6', isLoaded: true, isPlaying: false },
    { index: 2, name: 'HI-HAT', color: '#f59e0b', isLoaded: true, isPlaying: false },
    { index: 3, name: 'SYNTH RISE', color: '#ec4899', isLoaded: true, isPlaying: false },
  ];

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 0.85;
    this.buffers = [
      createSynthBuffer(ctx, 'kick'),
      createSynthBuffer(ctx, 'clap'),
      createSynthBuffer(ctx, 'hat'),
      createSynthBuffer(ctx, 'riser'),
    ];
  }

  getPads(): SamplePad[] {
    return this.pads.map((p) => ({ ...p }));
  }

  async loadPadFromBuffer(index: number, name: string, arrayBuffer: ArrayBuffer): Promise<void> {
    if (index < 0 || index >= 4) return;
    const decoded = await this.ctx.decodeAudioData(arrayBuffer);
    this.buffers[index] = decoded;
    this.pads[index] = {
      ...this.pads[index],
      name: name.replace(/\.[^.]+$/, '').slice(0, 14).toUpperCase(),
      isLoaded: true,
    };
  }

  trigger(index: number, onEnd?: () => void): void {
    const buf = this.buffers[index];
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.output);
    this.pads[index] = { ...this.pads[index], isPlaying: true };
    src.onended = () => {
      this.pads[index] = { ...this.pads[index], isPlaying: false };
      onEnd?.();
    };
    src.start();
  }
}
