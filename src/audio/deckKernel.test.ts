import { describe, it, expect } from 'vitest';
import { DeckKernel } from './deckKernel';

function makeRampBuffer(length: number): Float32Array[] {
  const ch = new Float32Array(length);
  for (let i = 0; i < length; i++) ch[i] = i / length;
  return [ch, new Float32Array(ch)];
}

describe('DeckKernel', () => {
  it('advances playback sample-accurately and stops cleanly at track end', () => {
    const kernel = new DeckKernel(48000);
    kernel.load(makeRampBuffer(1000), 48000);
    kernel.setPlaying(true);

    const outL = new Float32Array(128);
    const outR = new Float32Array(128);
    kernel.processBlock(outL, outR);

    expect(kernel.positionSamples).toBeCloseTo(128, 3);
    expect(outL[0]).toBeCloseTo(0, 4);
    expect(outL[127]).toBeCloseTo(127 / 1000, 4);

    // Advance past end
    kernel.seekSamples(950);
    kernel.processBlock(outL, outR);
    expect(kernel.isPlaying).toBe(false);
    expect(kernel.positionSamples).toBe(1000);
    expect(outL[127]).toBe(0);
  });

  it('wraps playback cleanly within active loop boundaries', () => {
    const kernel = new DeckKernel(48000);
    kernel.load(makeRampBuffer(48000), 48000);
    kernel.setLoop(true, 100, 200);
    kernel.seekSamples(180);
    kernel.setPlaying(true);

    const outL = new Float32Array(64);
    const outR = new Float32Array(64);
    kernel.processBlock(outL, outR);

    expect(kernel.positionSamples).toBeGreaterThanOrEqual(100);
    expect(kernel.positionSamples).toBeLessThan(200);
    expect(kernel.positionSamples).toBeCloseTo(144, 2);
  });

  it('tracks ghost playhead during slip mode and snaps back on release', () => {
    const kernel = new DeckKernel(48000);
    kernel.load(makeRampBuffer(48000), 48000);
    kernel.setSlipMode(true);
    kernel.setPlaying(true);
    kernel.seekSamples(1000);

    // Start scratching backwards while slip ghost continues forward
    kernel.setScratch(true, -0.5);
    const outL = new Float32Array(256);
    const outR = new Float32Array(256);
    kernel.processBlock(outL, outR);

    expect(kernel.positionSamples).toBeLessThan(1000);
    expect(kernel.ghostSamples).toBeCloseTo(1256, 2);

    // Release scratch -> snaps playhead to ghost position
    kernel.setScratch(false, 0);
    expect(kernel.positionSamples).toBeCloseTo(1256, 2);
  });

  it('preserves time duration at shifted playback rates when Key Lock is enabled', () => {
    const kernel = new DeckKernel(48000);
    // 1 second 440Hz sine wave
    const len = 48000;
    const sine = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sine[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);
    }
    kernel.load([sine, new Float32Array(sine)], 48000);
    kernel.setKeyLock(true);
    kernel.setPlaybackRate(1.25);
    kernel.setPlaying(true);

    const outL = new Float32Array(2048);
    const outR = new Float32Array(2048);
    for (let b = 0; b < 4; b++) {
      kernel.processBlock(outL, outR);
    }

    // Playhead advances at 1.25x speed
    expect(kernel.positionSamples).toBeCloseTo(2048 * 4 * 1.25, 1);
    // Output contains non-zero valid audio without NaN
    let rms = 0;
    for (let i = 0; i < outL.length; i++) {
      expect(Number.isFinite(outL[i])).toBe(true);
      rms += outL[i] * outL[i];
    }
    expect(Math.sqrt(rms / outL.length)).toBeGreaterThan(0.2);
  });
});
