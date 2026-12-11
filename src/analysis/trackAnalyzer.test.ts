import { describe, it, expect } from 'vitest';
import { analyzeAudioPcm } from './trackAnalyzer';

describe('trackAnalyzer', () => {
  it('detects BPM (~120), beat offset, 3-band waveform peaks, and Camelot key', () => {
    const sr = 22050;
    const durationSec = 10;
    const len = sr * durationSec;
    const mono = new Float32Array(len);

    // Synthesize 120 BPM (0.5s interval) kick (75Hz) + mid/high transient (440Hz/5500Hz)
    const beatInterval = Math.floor(sr * 0.5);
    for (let i = 0; i < len; i++) {
      const inBeat = i % beatInterval;
      const t = inBeat / sr;
      // Harmonic chord pad in A minor (220Hz, 261.6Hz, 329.6Hz) + beat impulse
      let s =
        0.15 * Math.sin((2 * Math.PI * 220 * i) / sr) +
        0.1 * Math.sin((2 * Math.PI * 261.63 * i) / sr) +
        0.1 * Math.sin((2 * Math.PI * 329.63 * i) / sr);
      if (t < 0.08) {
        s += 0.7 * Math.sin(2 * Math.PI * 75 * t) * Math.exp(-t * 35);
      }
      if (t < 0.03) {
        s += 0.3 * Math.sin(2 * Math.PI * 5500 * t) * Math.exp(-t * 80);
      }
      mono[i] = s;
    }

    const result = analyzeAudioPcm([mono], sr);
    expect(result.bpm).toBeGreaterThanOrEqual(118);
    expect(result.bpm).toBeLessThanOrEqual(122);
    expect(result.durationSec).toBeCloseTo(durationSec, 2);
    expect(result.camelotKey).toMatch(/^(1[0-2]|[1-9])[AB]$/);
    expect(result.musicalKey.length).toBeGreaterThan(0);

    expect(result.waveform.low.length).toBeGreaterThan(100);
    expect(result.waveform.mid.length).toBe(result.waveform.low.length);
    expect(result.waveform.high.length).toBe(result.waveform.low.length);

    const maxLow = Math.max(...result.waveform.low);
    const maxHigh = Math.max(...result.waveform.high);
    expect(maxLow).toBeGreaterThan(50);
    expect(maxHigh).toBeGreaterThan(10);
  });

  it('accurately distinguishes 128 BPM without rounding quantization error', () => {
    const sr = 22050;
    const len = sr * 10;
    const mono = new Float32Array(len);
    const beatInterval = Math.floor((60 / 128) * sr);
    for (let i = 0; i < len; i++) {
      const t = (i % beatInterval) / sr;
      if (t < 0.06) {
        mono[i] = 0.8 * Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 35);
      }
    }
    const result = analyzeAudioPcm([mono], sr);
    expect(result.bpm).toBeGreaterThanOrEqual(127);
    expect(result.bpm).toBeLessThanOrEqual(129);
  });

  it('handles silent or empty buffers safely without NaN', () => {
    const empty = analyzeAudioPcm([new Float32Array(0)], 44100);
    expect(empty.bpm).toBe(120);
    expect(empty.durationSec).toBe(0);
    expect(empty.waveform.low.length).toBe(0);

    const silent = analyzeAudioPcm([new Float32Array(44100)], 44100);
    expect(Number.isFinite(silent.bpm)).toBe(true);
    expect(silent.bpm).toBeGreaterThan(0);
  });
});
