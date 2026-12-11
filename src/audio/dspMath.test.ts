import { describe, it, expect } from 'vitest';
import {
  calculateCrossfaderGains,
  eqKnobToDb,
  dbToGain,
  bipolarFilterParams,
  pitchRateFromPercent,
  computeBeatSyncRatio,
  clamp,
} from './dspMath';

describe('dspMath', () => {
  it('calculates smooth linear crossfader gains with optional reverse (hamster)', () => {
    expect(calculateCrossfaderGains(-1, 'smooth')).toEqual({ gainA: 1, gainB: 0 });
    expect(calculateCrossfaderGains(1, 'smooth')).toEqual({ gainA: 0, gainB: 1 });
    expect(calculateCrossfaderGains(0, 'smooth')).toEqual({ gainA: 0.5, gainB: 0.5 });

    // Reverse / Hamster mode swaps A and B
    expect(calculateCrossfaderGains(-1, 'smooth', true)).toEqual({ gainA: 0, gainB: 1 });
    expect(calculateCrossfaderGains(1, 'smooth', true)).toEqual({ gainA: 1, gainB: 0 });
  });

  it('calculates constant-power crossfader gains (~0.707 at center)', () => {
    const center = calculateCrossfaderGains(0, 'power');
    expect(center.gainA).toBeCloseTo(Math.SQRT1_2, 4);
    expect(center.gainB).toBeCloseTo(Math.SQRT1_2, 4);
    expect(calculateCrossfaderGains(-1, 'power').gainB).toBeCloseTo(0, 5);
    expect(calculateCrossfaderGains(1, 'power').gainA).toBeCloseTo(0, 5);
  });

  it('calculates sharp scratch-cut crossfader curve', () => {
    const nearLeft = calculateCrossfaderGains(-0.85, 'cut');
    expect(nearLeft.gainA).toBe(1);
    expect(nearLeft.gainB).toBeGreaterThan(0.5);

    const farLeft = calculateCrossfaderGains(-1, 'cut');
    expect(farLeft).toEqual({ gainA: 1, gainB: 0 });
  });

  it('maps EQ knob [0..1] to dB (-inf/kill at 0, 0dB at 0.5, +6dB at 1) and linear gain', () => {
    expect(eqKnobToDb(0)).toBe(-Infinity);
    expect(eqKnobToDb(0.5)).toBeCloseTo(0, 5);
    expect(eqKnobToDb(1)).toBeCloseTo(6, 5);
    expect(dbToGain(-Infinity)).toBe(0);
    expect(dbToGain(0)).toBeCloseTo(1, 5);
    expect(dbToGain(6)).toBeCloseTo(Math.pow(10, 6 / 20), 4);
  });

  it('maps bipolar filter [-1..1] to lowpass, bypass deadzone, and highpass', () => {
    expect(bipolarFilterParams(0).mode).toBe('bypass');
    expect(bipolarFilterParams(0.015).mode).toBe('bypass');

    const lp = bipolarFilterParams(-0.5);
    expect(lp.mode).toBe('lowpass');
    expect(lp.frequency).toBeGreaterThan(100);
    expect(lp.frequency).toBeLessThan(18000);

    const hp = bipolarFilterParams(0.5);
    expect(hp.mode).toBe('highpass');
    expect(hp.frequency).toBeGreaterThan(40);
    expect(hp.frequency).toBeLessThan(12000);
  });

  it('computes clamped playback rate from pitch percent and beat sync ratio', () => {
    expect(pitchRateFromPercent(0)).toBe(1);
    expect(pitchRateFromPercent(8)).toBeCloseTo(1.08, 5);
    expect(pitchRateFromPercent(-50)).toBeCloseTo(0.5, 5);
    expect(pitchRateFromPercent(-95)).toBeGreaterThanOrEqual(0.25);
    expect(computeBeatSyncRatio(120, 126)).toBeCloseTo(1.05, 5);
    expect(computeBeatSyncRatio(0, 128)).toBe(1);
    expect(clamp(NaN, 0, 1)).toBe(0);
  });
});
