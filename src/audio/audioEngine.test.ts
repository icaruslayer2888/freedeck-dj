import { describe, it, expect, vi } from 'vitest';
import { encodeWavFromChannels } from './recorder';
import { computeBeatDelaySeconds } from './fxUnit';
import { FreeDeckAudioEngine } from './audioEngine';

function createMockAudioContext(maxChannels = 2) {
  const makeParam = (initial = 0) => ({
    value: initial,
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
  });

  const param = makeParam(1);
  const makeNode = (extra: Record<string, unknown> = {}) => {
    const node: Record<string, unknown> = {
      connect: vi.fn(() => node),
      disconnect: vi.fn(),
      ...extra,
    };
    return node;
  };

  const ctx = {
    sampleRate: 48000,
    currentTime: 0,
    state: 'running',
    resume: vi.fn(async () => {}),
    destination: makeNode({ maxChannelCount: maxChannels, channelCount: 2 }),
    audioWorklet: {
      addModule: vi.fn(async () => {}),
    },
    createGain: vi.fn(() => makeNode({ gain: makeParam(1) })),
    createBiquadFilter: vi.fn(() =>
      makeNode({ type: 'peaking', frequency: makeParam(1000), Q: makeParam(0.7), gain: makeParam(0) }),
    ),
    createDynamicsCompressor: vi.fn(() =>
      makeNode({
        threshold: makeParam(-1),
        knee: makeParam(4),
        ratio: makeParam(12),
        attack: makeParam(0.002),
        release: makeParam(0.1),
      }),
    ),
    createAnalyser: vi.fn(() =>
      makeNode({
        fftSize: 256,
        getFloatTimeDomainData: vi.fn(),
      }),
    ),
    createDelay: vi.fn(() => makeNode({ delayTime: makeParam(0.25) })),
    createConvolver: vi.fn(() => makeNode({ buffer: null })),
    createOscillator: vi.fn(() =>
      makeNode({ type: 'sine', frequency: makeParam(0.5), start: vi.fn() }),
    ),
    createChannelSplitter: vi.fn(() => makeNode()),
    createChannelMerger: vi.fn(() => makeNode()),
    createMediaStreamDestination: vi.fn(() => makeNode({ stream: {} })),
    createBuffer: vi.fn((ch: number, len: number, sr: number) => ({
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      getChannelData: vi.fn(() => new Float32Array(len)),
    })),
    createBufferSource: vi.fn(() =>
      makeNode({ buffer: null, start: vi.fn(), stop: vi.fn() }),
    ),
    decodeAudioData: vi.fn(),
  };

  return ctx;
}

describe('recorder WAV encoding', () => {
  it('encodes stereo Float32 channels into a valid 16-bit RIFF WAVE blob', async () => {
    const left = new Float32Array([0, 0.5, -0.5, 2.0, NaN]);
    const right = new Float32Array([0, -0.25, 0.25, -2.0, 0.1]);
    const blob = encodeWavFromChannels([left, right], 48000);

    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + left.length * 2 * 2);

    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const bytes = new Uint8Array(buf);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
  });
});

describe('fxUnit math', () => {
  it('computes beat-synced delay clamped safely for extreme BPMs', () => {
    expect(computeBeatDelaySeconds(120, 0.5)).toBeCloseTo(0.25, 5);
    expect(computeBeatDelaySeconds(0, 1)).toBeCloseTo(0.5, 5);
    expect(computeBeatDelaySeconds(10, 4)).toBeLessThanOrEqual(2.0);
  });
});

describe('FreeDeckAudioEngine routing modes', () => {
  it('configures standard, split-mono, dual-device setSinkId, and four-channel routing', async () => {
    const mockCtx = createMockAudioContext(4);
    const mockAudioEl = {
      srcObject: null as unknown,
      play: vi.fn(async () => {}),
      pause: vi.fn(),
      setSinkId: vi.fn(async () => {}),
    };

    const engine = new FreeDeckAudioEngine({
      contextFactory: () => mockCtx as unknown as AudioContext,
      cueAudioElementFactory: () => mockAudioEl as unknown as HTMLAudioElement,
      workletNodeFactory: () =>
        ({
          connect: vi.fn(),
          disconnect: vi.fn(),
          port: { postMessage: vi.fn(), onmessage: null },
        }) as unknown as AudioWorkletNode,
    });

    await engine.init();

    await engine.setRoutingMode('split-mono');
    expect(mockCtx.createChannelMerger).toHaveBeenCalledWith(2);
    expect(engine.getRoutingMode()).toBe('split-mono');

    await engine.setRoutingMode('dual-device', 'usb-phones-1');
    expect(mockAudioEl.setSinkId).toHaveBeenCalledWith('usb-phones-1');
    expect(engine.getRoutingMode()).toBe('dual-device');

    await engine.setRoutingMode('four-channel');
    expect(mockCtx.destination.channelCount).toBe(4);
    expect(mockCtx.createChannelMerger).toHaveBeenCalledWith(4);
    expect(engine.getRoutingMode()).toBe('four-channel');
  });
});
