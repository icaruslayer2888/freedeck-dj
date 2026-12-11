import { clamp } from '../audio/dspMath';
import type { WaveformPeaks } from '../audio/types';

export interface TrackAnalysisResult {
  durationSec: number;
  bpm: number;
  beatOffsetSec: number;
  camelotKey: string;
  musicalKey: string;
  waveform: WaveformPeaks;
}

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];

function mixToMono(channels: Float32Array[]): Float32Array {
  const len = channels[0]?.length ?? 0;
  if (len === 0) return new Float32Array(0);
  if (channels.length === 1) return channels[0];
  const mono = new Float32Array(len);
  const c0 = channels[0];
  const c1 = channels[1];
  for (let i = 0; i < len; i++) {
    mono[i] = 0.5 * (c0[i] + c1[i]);
  }
  return mono;
}

function computeWaveformAndEnvelope(
  mono: Float32Array,
  sampleRate: number,
  binsPerSecond = 80,
): { waveform: WaveformPeaks; onsetEnv: Float32Array; envRate: number } {
  const len = mono.length;
  if (len === 0 || sampleRate <= 0) {
    return {
      waveform: {
        low: new Uint8Array(0),
        mid: new Uint8Array(0),
        high: new Uint8Array(0),
        binsPerSecond,
      },
      onsetEnv: new Float32Array(0),
      envRate: binsPerSecond,
    };
  }

  const samplesPerBin = Math.max(1, Math.floor(sampleRate / binsPerSecond));
  const numBins = Math.max(1, Math.ceil(len / samplesPerBin));
  const lowRaw = new Float32Array(numBins);
  const midRaw = new Float32Array(numBins);
  const highRaw = new Float32Array(numBins);
  const onsetEnv = new Float32Array(numBins);

  // One-pole lowpass (~250Hz) and highpass (~3000Hz) splitters
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 250) / sampleRate);
  const hpAlpha = Math.exp((-2 * Math.PI * 3000) / sampleRate);

  let lp = 0;
  let hp = 0;
  let prevSample = 0;
  let prevEnergy = 0;

  for (let b = 0; b < numBins; b++) {
    const start = b * samplesPerBin;
    const end = Math.min(len, start + samplesPerBin);
    let pkLow = 0;
    let pkMid = 0;
    let pkHigh = 0;
    let sumSq = 0;

    for (let i = start; i < end; i++) {
      const x = Number.isFinite(mono[i]) ? mono[i] : 0;
      lp += lpAlpha * (x - lp);
      hp = hpAlpha * (hp + x - prevSample);
      prevSample = x;
      const mid = x - lp - hp;

      const al = Math.abs(lp);
      const am = Math.abs(mid);
      const ah = Math.abs(hp);
      if (al > pkLow) pkLow = al;
      if (am > pkMid) pkMid = am;
      if (ah > pkHigh) pkHigh = ah;
      sumSq += lp * lp * 1.4 + x * x * 0.6;
    }

    lowRaw[b] = pkLow;
    midRaw[b] = pkMid;
    highRaw[b] = pkHigh;
    const energy = Math.sqrt(sumSq / Math.max(1, end - start));
    onsetEnv[b] = Math.max(0, energy - prevEnergy * 0.88);
    prevEnergy = energy;
  }

  // Normalize waveform peaks softly so tracks have crisp visual contrast
  let globalPeak = 0.001;
  for (let b = 0; b < numBins; b++) {
    const m = Math.max(lowRaw[b], midRaw[b], highRaw[b]);
    if (m > globalPeak) globalPeak = m;
  }
  const scale = 255 / Math.max(0.25, globalPeak);

  const low = new Uint8Array(numBins);
  const mid = new Uint8Array(numBins);
  const high = new Uint8Array(numBins);
  for (let b = 0; b < numBins; b++) {
    low[b] = Math.min(255, Math.round(lowRaw[b] * scale));
    mid[b] = Math.min(255, Math.round(midRaw[b] * scale));
    high[b] = Math.min(255, Math.round(highRaw[b] * scale));
  }

  return {
    waveform: { low, mid, high, binsPerSecond },
    onsetEnv,
    envRate: sampleRate / samplesPerBin,
  };
}

function estimateBpmAndOffset(
  onsetEnv: Float32Array,
  envRate: number,
): { bpm: number; beatOffsetSec: number } {
  if (onsetEnv.length < envRate * 2) {
    return { bpm: 120, beatOffsetSec: 0 };
  }

  let totalEnergy = 0;
  for (let i = 0; i < onsetEnv.length; i++) totalEnergy += onsetEnv[i];
  if (totalEnergy < 1e-4) {
    return { bpm: 120, beatOffsetSec: 0 };
  }

  // Scan candidate BPMs from 72 to 176 in 0.5 BPM increments
  let bestBpm = 120;
  let bestScore = -Infinity;
  const maxFrames = Math.min(onsetEnv.length, Math.floor(envRate * 45));

  for (let bpm = 72; bpm <= 176; bpm += 0.5) {
    const lag = (60 / bpm) * envRate;
    const lagFloor = Math.floor(lag);
    const lagFrac = lag - lagFloor;
    if (lagFloor < 4 || lagFloor + 1 >= maxFrames) continue;

    let corr = 0;
    const limit = maxFrames - lagFloor - 1;
    for (let i = 0; i < limit; i++) {
      const val = onsetEnv[i + lagFloor] * (1 - lagFrac) + onsetEnv[i + lagFloor + 1] * lagFrac;
      corr += onsetEnv[i] * val;
    }
    // Also reinforce 2-beat lag to sharpen tempo discrimination
    const lag2 = lag * 2;
    const lag2Floor = Math.floor(lag2);
    const lag2Frac = lag2 - lag2Floor;
    if (lag2Floor + 1 < maxFrames) {
      const limit2 = maxFrames - lag2Floor - 1;
      let corr2 = 0;
      for (let i = 0; i < limit2; i++) {
        const val2 = onsetEnv[i + lag2Floor] * (1 - lag2Frac) + onsetEnv[i + lag2Floor + 1] * lag2Frac;
        corr2 += onsetEnv[i] * val2;
      }
      corr = corr / limit + 0.65 * (corr2 / limit2);
    } else {
      corr = corr / limit;
    }

    // Gentle Gaussian prior favoring common DJ tempos around 124 BPM to avoid half/double octave flips
    const prior = Math.exp(-0.5 * Math.pow((bpm - 124) / 38, 2));
    const score = corr * (0.92 + 0.08 * prior);
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }

  // Find strongest downbeat phase within first beat period
  const beatFrames = Math.max(1, Math.round((60 / bestBpm) * envRate));
  let bestPhase = 0;
  let bestPhaseEnergy = -Infinity;
  for (let p = 0; p < beatFrames; p++) {
    let sum = 0;
    for (let idx = p; idx < maxFrames; idx += beatFrames) {
      sum += onsetEnv[idx];
    }
    if (sum > bestPhaseEnergy) {
      bestPhaseEnergy = sum;
      bestPhase = p;
    }
  }

  return {
    bpm: Math.round(bestBpm * 10) / 10,
    beatOffsetSec: bestPhase / envRate,
  };
}

function estimateKey(mono: Float32Array, sampleRate: number): { camelotKey: string; musicalKey: string } {
  if (mono.length < 4096 || sampleRate <= 0) {
    return { camelotKey: '8A', musicalKey: 'Am' };
  }

  // Analyze up to 6 seconds from the body of the track with Goertzel at pitches C3..B4 (MIDI 48..71)
  const start = Math.floor(mono.length * 0.2);
  const windowLen = Math.min(mono.length - start, Math.floor(sampleRate * 4));
  const step = Math.max(1, Math.floor(windowLen / 16384));
  const effSr = sampleRate / step;
  const samples = new Float32Array(Math.floor(windowLen / step));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = mono[start + i * step];
  }

  const chroma = new Float64Array(12);
  for (let midi = 48; midi < 72; midi++) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const omega = (2 * Math.PI * freq) / effSr;
    const coeff = 2 * Math.cos(omega);
    let q0 = 0;
    let q1 = 0;
    let q2 = 0;
    for (let i = 0; i < samples.length; i++) {
      q0 = coeff * q1 - q2 + samples[i];
      q2 = q1;
      q1 = q0;
    }
    const power = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
    chroma[midi % 12] += Math.max(0, power);
  }

  const total = chroma.reduce((a, b) => a + b, 0);
  if (total < 1e-6) {
    return { camelotKey: '8A', musicalKey: 'Am' };
  }

  let bestScore = -Infinity;
  let bestIdx = 9;
  let bestMinor = true;

  for (let root = 0; root < 12; root++) {
    let majScore = 0;
    let minScore = 0;
    for (let i = 0; i < 12; i++) {
      const c = chroma[(root + i) % 12];
      majScore += c * MAJOR_PROFILE[i];
      minScore += c * MINOR_PROFILE[i];
    }
    if (majScore > bestScore) {
      bestScore = majScore;
      bestIdx = root;
      bestMinor = false;
    }
    if (minScore > bestScore) {
      bestScore = minScore;
      bestIdx = root;
      bestMinor = true;
    }
  }

  return {
    musicalKey: `${NOTE_NAMES[bestIdx]}${bestMinor ? 'm' : ''}`,
    camelotKey: bestMinor ? CAMELOT_MINOR[bestIdx] : CAMELOT_MAJOR[bestIdx],
  };
}

export function analyzeAudioPcm(channels: Float32Array[], sampleRate: number): TrackAnalysisResult {
  const mono = mixToMono(channels);
  const durationSec = sampleRate > 0 ? mono.length / sampleRate : 0;
  const { waveform, onsetEnv, envRate } = computeWaveformAndEnvelope(mono, sampleRate, 80);
  const { bpm, beatOffsetSec } = estimateBpmAndOffset(onsetEnv, envRate);
  const { camelotKey, musicalKey } = estimateKey(mono, sampleRate);

  return {
    durationSec: clamp(durationSec, 0, 86400),
    bpm,
    beatOffsetSec,
    camelotKey,
    musicalKey,
    waveform,
  };
}
