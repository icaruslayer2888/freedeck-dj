import type { CrossfaderCurve } from './types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function calculateCrossfaderGains(
  position: number,
  curve: CrossfaderCurve,
  reverse = false,
): { gainA: number; gainB: number } {
  const pos = clamp(position, -1, 1);
  const t = (pos + 1) * 0.5; // 0 = full A, 1 = full B

  let gainA: number;
  let gainB: number;

  switch (curve) {
    case 'smooth':
      gainA = 1 - t;
      gainB = t;
      break;
    case 'power':
      gainA = Math.cos(t * Math.PI * 0.5);
      gainB = Math.sin(t * Math.PI * 0.5);
      break;
    case 'cut': {
      // Sharp club/scratch curve: rapid fade-in in the outer 10% of travel
      const sharpness = 0.1;
      gainA = t >= 1 - sharpness ? Math.max(0, (1 - t) / sharpness) : 1;
      gainB = t <= sharpness ? Math.max(0, t / sharpness) : 1;
      break;
    }
  }

  gainA = clamp(gainA, 0, 1);
  gainB = clamp(gainB, 0, 1);

  return reverse ? { gainA: gainB, gainB: gainA } : { gainA, gainB };
}

export function eqKnobToDb(normalized: number): number {
  const v = clamp(normalized, 0, 1);
  if (v <= 0.001) return -Infinity;
  if (v < 0.5) {
    // Smooth -36dB to 0dB curve in lower half
    const ratio = v / 0.5;
    return -36 * Math.pow(1 - ratio, 1.4);
  }
  // 0dB to +6dB in upper half
  return ((v - 0.5) / 0.5) * 6;
}

export function dbToGain(db: number): number {
  if (!Number.isFinite(db) && db < 0) return 0;
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, clamp(db, -60, 18) / 20);
}

export function trimKnobToGain(normalized: number): number {
  const v = clamp(normalized, 0, 1);
  if (v <= 0.001) return 0;
  // 0.5 -> 0dB (1.0), 0 -> -24dB, 1 -> +12dB
  const db = v < 0.5 ? -24 * (1 - v / 0.5) : ((v - 0.5) / 0.5) * 12;
  return dbToGain(db);
}

export function bipolarFilterParams(normalized: number): {
  mode: 'bypass' | 'lowpass' | 'highpass';
  frequency: number;
  q: number;
} {
  const v = clamp(normalized, -1, 1);
  if (Math.abs(v) < 0.03) {
    return { mode: 'bypass', frequency: 20000, q: 0.707 };
  }
  if (v < 0) {
    // Lowpass sweep: 0 -> 18000Hz down to -1 -> 90Hz (exponential)
    const amount = Math.abs(v);
    const frequency = 18000 * Math.pow(90 / 18000, amount);
    const q = 0.8 + amount * 3.2;
    return { mode: 'lowpass', frequency, q };
  }
  // Highpass sweep: 0 -> 30Hz up to +1 -> 9500Hz (exponential)
  const frequency = 30 * Math.pow(9500 / 30, v);
  const q = 0.8 + v * 3.2;
  return { mode: 'highpass', frequency, q };
}

export function pitchRateFromPercent(percent: number): number {
  const p = clamp(percent, -75, 100);
  return clamp(1 + p / 100, 0.25, 2.0);
}

export function computeBeatSyncRatio(deckBpm: number, targetBpm: number): number {
  if (!Number.isFinite(deckBpm) || !Number.isFinite(targetBpm) || deckBpm <= 0 || targetBpm <= 0) {
    return 1;
  }
  return clamp(targetBpm / deckBpm, 0.25, 2.0);
}

export function computeBeatPhaseOffsetSec(
  masterPosSec: number,
  masterBeatOffsetSec: number,
  masterBpm: number,
  followerPosSec: number,
  followerBeatOffsetSec: number,
  followerBpm: number,
): number {
  if (masterBpm <= 0 || followerBpm <= 0) return 0;
  const masterBeatLen = 60 / masterBpm;
  const followerBeatLen = 60 / followerBpm;
  const masterPhase = (((masterPosSec - masterBeatOffsetSec) / masterBeatLen) % 1 + 1) % 1;
  const followerPhase = (((followerPosSec - followerBeatOffsetSec) / followerBeatLen) % 1 + 1) % 1;
  let delta = masterPhase - followerPhase;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  return delta * followerBeatLen;
}
