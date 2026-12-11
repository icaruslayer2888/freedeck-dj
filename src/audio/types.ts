export type DeckId = 'A' | 'B';

export type CrossfaderCurve = 'smooth' | 'power' | 'cut';

export type CueRoutingMode = 'standard' | 'dual-device' | 'split-mono' | 'four-channel';

export type FxType = 'delay' | 'reverb' | 'flanger' | 'crush';

export type PitchRange = 8 | 16 | 50;

export interface HotCue {
  index: number;
  timeSec: number;
  label: string;
  color: string;
}

export interface LoopState {
  active: boolean;
  startSec: number | null;
  endSec: number | null;
  beats: number | null;
}

export interface WaveformPeaks {
  /** 0..255 quantized energy per bin */
  low: Uint8Array;
  mid: Uint8Array;
  high: Uint8Array;
  binsPerSecond: number;
}

export interface TrackMetadata {
  id: string;
  name: string;
  title: string;
  artist: string;
  durationSec: number;
  bpm: number;
  beatOffsetSec: number;
  camelotKey: string;
  musicalKey: string;
  fileSize: number;
  mimeType: string;
  waveform?: WaveformPeaks;
  hotCues: (HotCue | null)[];
  addedAt: number;
}

export interface DeckState {
  id: DeckId;
  track: TrackMetadata | null;
  isLoading: boolean;
  error: string | null;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  bpm: number;
  effectiveBpm: number;
  beatOffsetSec: number;
  pitchPercent: number;
  pitchRange: PitchRange;
  pitchBend: number;
  keyLock: boolean;
  vinylMode: boolean;
  slipMode: boolean;
  cuePointSec: number;
  hotCues: (HotCue | null)[];
  loop: LoopState;
  trim: number; // 0..1 (0.5 = unity)
  eqHigh: number; // 0..1 (0.5 = 0dB)
  eqMid: number;
  eqLow: number;
  killHigh: boolean;
  killMid: boolean;
  killLow: boolean;
  filter: number; // -1..1 (0 = bypass)
  fader: number; // 0..1
  pflCue: boolean;
  fxEnabled: boolean;
  fxType: FxType;
  fxMix: number; // 0..1
  fxBeatDivision: number; // 0.25 | 0.5 | 1 | 2
  vuLevel: number; // 0..1
}

export interface MixerState {
  crossfader: number; // -1..1
  crossfaderCurve: CrossfaderCurve;
  crossfaderReverse: boolean;
  masterVolume: number; // 0..1
  cueVolume: number; // 0..1
  cueMix: number; // 0..1 (0 = PFL cue only, 1 = Master only)
  masterVuL: number;
  masterVuR: number;
  routingMode: CueRoutingMode;
  cueDeviceId: string;
  isRecording: boolean;
  recordingDurationSec: number;
}

export interface SamplePad {
  index: number;
  name: string;
  color: string;
  isLoaded: boolean;
  isPlaying: boolean;
}
