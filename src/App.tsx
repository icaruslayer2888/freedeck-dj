import { useCallback, useEffect, useRef, useState } from 'react';
import { FreeDeckAudioEngine } from './audio/audioEngine';
import { clamp, computeBeatPhaseOffsetSec, computeBeatSyncRatio, pitchRateFromPercent } from './audio/dspMath';
import type {
  CrossfaderCurve,
  CueRoutingMode,
  DeckId,
  DeckState,
  FxType,
  HotCue,
  MixerState,
  PitchRange,
  SamplePad,
  TrackMetadata,
} from './audio/types';
import { analyzeAudioWithWorker } from './analysis/analysisWorker';
import {
  entriesFromFileList,
  makeTrackId,
  parseTrackFilename,
  scanDirectoryHandle,
  type LocalTrackEntry,
} from './library/fileAccess';
import { LibraryStore, type SortDirection, type SortField } from './library/libraryStore';
import {
  isEditableTarget,
  loadShortcuts,
  matchShortcutAction,
  resetShortcuts,
  saveShortcuts,
  type ShortcutBinding,
} from './keyboard/shortcuts';
import { HeaderBar } from './components/HeaderBar';
import { WaveformSection } from './components/WaveformSection';
import { DeckPanel } from './components/DeckPanel';
import { MixerPanel } from './components/MixerPanel';
import { LibraryDrawer } from './components/LibraryDrawer';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { ShortcutModal } from './components/ShortcutModal';

const HOT_CUE_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

function createInitialDeck(id: DeckId): DeckState {
  return {
    id,
    track: null,
    isLoading: false,
    error: null,
    isPlaying: false,
    positionSec: 0,
    durationSec: 0,
    bpm: 120,
    effectiveBpm: 120,
    beatOffsetSec: 0,
    pitchPercent: 0,
    pitchRange: 8,
    pitchBend: 1,
    keyLock: true,
    vinylMode: true,
    slipMode: false,
    cuePointSec: 0,
    hotCues: Array(8).fill(null),
    loop: { active: false, startSec: null, endSec: null, beats: null },
    trim: 0.5,
    eqHigh: 0.5,
    eqMid: 0.5,
    eqLow: 0.5,
    killHigh: false,
    killMid: false,
    killLow: false,
    filter: 0,
    fader: 1,
    pflCue: false,
    fxEnabled: false,
    fxType: 'delay',
    fxMix: 0.35,
    fxBeatDivision: 0.5,
    vuLevel: 0,
  };
}

function synthesizeDemoChannels(bpm: number, style: 'house' | 'techno', sampleRate = 44100): Float32Array[] {
  const durationSec = 32;
  const len = sampleRate * durationSec;
  const chL = new Float32Array(len);
  const chR = new Float32Array(len);
  const beatSec = 60 / bpm;
  const beatSamples = Math.floor(beatSec * sampleRate);

  const rootFreq = style === 'house' ? 110 : 98; // A2 or G2
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const beatIdx = Math.floor(i / beatSamples);
    const inBeatT = (i % beatSamples) / sampleRate;
    const inHalfBeatT = (i % Math.floor(beatSamples / 2)) / sampleRate;

    // Punchy four-on-the-floor kick
    const kickFreq = 45 + 125 * Math.exp(-inBeatT * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * inBeatT) * Math.exp(-inBeatT * 9.5) * 0.55;

    // Clap on 2 and 4
    const isClap = beatIdx % 2 === 1 && inBeatT < 0.14;
    const clap = isClap ? (Math.random() * 2 - 1) * Math.exp(-inBeatT * 24) * 0.25 : 0;

    // Offbeat crisp hi-hat
    const offbeatT = ((i + Math.floor(beatSamples / 2)) % beatSamples) / sampleRate;
    const hat = offbeatT < 0.06 ? (Math.random() * 2 - 1) * Math.exp(-offbeatT * 65) * 0.14 : 0;

    // Driving bass groove
    const bassFreq = style === 'house' && beatIdx % 4 === 3 ? rootFreq * 1.189 : rootFreq;
    const bassEnv = Math.exp(-inHalfBeatT * 5);
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv * 0.24;

    // Stereo chord stab on bar downbeats
    const barBeat = beatIdx % 4;
    const stabEnv = barBeat === 0 ? Math.exp(-inBeatT * 3.5) : 0;
    const padL =
      (Math.sin(2 * Math.PI * rootFreq * 2 * t) +
        Math.sin(2 * Math.PI * rootFreq * 2.378 * t)) *
      0.12 *
      stabEnv;
    const padR =
      (Math.sin(2 * Math.PI * rootFreq * 2 * t + 0.4) +
        Math.sin(2 * Math.PI * rootFreq * 3 * t)) *
      0.12 *
      stabEnv;

    chL[i] = clamp(kick + clap + hat + bass + padL, -0.95, 0.95);
    chR[i] = clamp(kick + clap + hat + bass + padR, -0.95, 0.95);
  }
  return [chL, chR];
}

export default function App() {
  const engineRef = useRef<FreeDeckAudioEngine | null>(null);
  const storeRef = useRef<LibraryStore>(new LibraryStore());
  const localEntriesRef = useRef<Map<string, LocalTrackEntry>>(new Map());
  const demoBuffersRef = useRef<Map<string, { channels: Float32Array[]; sampleRate: number }>>(new Map());

  const [decks, setDecks] = useState<Record<DeckId, DeckState>>({
    A: createInitialDeck('A'),
    B: createInitialDeck('B'),
  });
  const decksRef = useRef(decks);
  decksRef.current = decks;

  const [focusedDeck, setFocusedDeck] = useState<DeckId>('A');
  const focusedDeckRef = useRef(focusedDeck);
  focusedDeckRef.current = focusedDeck;

  const [mixer, setMixer] = useState<MixerState>({
    crossfader: 0,
    crossfaderCurve: 'power',
    crossfaderReverse: false,
    masterVolume: 0.85,
    cueVolume: 0.8,
    cueMix: 0.25,
    masterVuL: 0,
    masterVuR: 0,
    routingMode: 'standard',
    cueDeviceId: '',
    isRecording: false,
    recordingDurationSec: 0,
  });
  const mixerRef = useRef(mixer);
  mixerRef.current = mixer;

  const [samplerPads, setSamplerPads] = useState<SamplePad[]>([
    { index: 0, name: '808 KICK', color: '#06b6d4', isLoaded: true, isPlaying: false },
    { index: 1, name: 'CLAP HIT', color: '#8b5cf6', isLoaded: true, isPlaying: false },
    { index: 2, name: 'HI-HAT', color: '#f59e0b', isLoaded: true, isPlaying: false },
    { index: 3, name: 'SYNTH RISE', color: '#ec4899', isLoaded: true, isPlaying: false },
  ]);

  const [tracks, setTracks] = useState<TrackMetadata[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('title');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(() => loadShortcuts());
  const [showAudioModal, setShowAudioModal] = useState(false);
  const [showShortcutModal, setShowShortcutModal] = useState(false);

  const cueReturnRef = useRef<Record<DeckId, { wasPlaying: boolean; tempPlaying: boolean }>>({
    A: { wasPlaying: false, tempPlaying: false },
    B: { wasPlaying: false, tempPlaying: false },
  });

  const installPromptRef = useRef<Event & { prompt?: () => Promise<void> } | null>(null);
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const recordStartRef = useRef<number>(0);

  const ensureEngine = useCallback(async () => {
    if (!engineRef.current) {
      const eng = new FreeDeckAudioEngine();
      eng.setRuntimeListener((ev) => {
        setDecks((prev) => {
          const cur = prev[ev.deckId];
          if (
            Math.abs(cur.positionSec - ev.positionSec) < 0.008 &&
            cur.isPlaying === ev.isPlaying
          ) {
            return prev;
          }
          return {
            ...prev,
            [ev.deckId]: {
              ...cur,
              positionSec: ev.positionSec,
              isPlaying: ev.isPlaying,
            },
          };
        });
      });
      engineRef.current = eng;
    }
    await engineRef.current.init();
    return engineRef.current;
  }, []);

  useEffect(() => {
    storeRef.current.init().then(async () => {
      const saved = await storeRef.current.getAllTracks();
      if (saved.length > 0) setTracks(saved);
    });

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e as Event & { prompt?: () => Promise<void> };
      setCanInstallPwa(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  // 60fps VU & Recording Clock Loop
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const eng = engineRef.current;
      if (eng) {
        const vu = eng.sampleVuLevels();
        setDecks((prev) => {
          if (Math.abs(prev.A.vuLevel - vu.deckA) < 0.02 && Math.abs(prev.B.vuLevel - vu.deckB) < 0.02) {
            return prev;
          }
          return {
            A: { ...prev.A, vuLevel: vu.deckA },
            B: { ...prev.B, vuLevel: vu.deckB },
          };
        });
        setMixer((prev) => {
          const recDur = prev.isRecording ? (Date.now() - recordStartRef.current) / 1000 : 0;
          if (
            Math.abs(prev.masterVuL - vu.masterL) < 0.02 &&
            Math.abs(prev.masterVuR - vu.masterR) < 0.02 &&
            !prev.isRecording
          ) {
            return prev;
          }
          return {
            ...prev,
            masterVuL: vu.masterL,
            masterVuR: vu.masterR,
            recordingDurationSec: recDur,
          };
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const updateDeck = useCallback((id: DeckId, updater: (cur: DeckState) => DeckState) => {
    setDecks((prev) => ({ ...prev, [id]: updater(prev[id]) }));
  }, []);

  const indexLocalEntries = useCallback(async (entries: LocalTrackEntry[]) => {
    const newMetas: TrackMetadata[] = [];
    for (const entry of entries) {
      localEntriesRef.current.set(entry.id, entry);
      const existing = await storeRef.current.getTrack(entry.id);
      if (existing) {
        newMetas.push(existing);
      } else {
        const meta: TrackMetadata = {
          id: entry.id,
          name: entry.name,
          title: entry.title,
          artist: entry.artist,
          durationSec: 0,
          bpm: 120,
          beatOffsetSec: 0,
          camelotKey: '--',
          musicalKey: '--',
          fileSize: entry.fileSize,
          mimeType: entry.mimeType,
          hotCues: Array(8).fill(null),
          addedAt: Date.now(),
        };
        await storeRef.current.upsertTrack(meta);
        newMetas.push(meta);
      }
    }
    const all = await storeRef.current.getAllTracks();
    setTracks(all);
  }, []);

  const loadDecodedToDeck = useCallback(
    async (
      deckId: DeckId,
      meta: TrackMetadata,
      channels: Float32Array[],
      sampleRate: number,
      audioBuffer?: AudioBuffer,
    ) => {
      const eng = await ensureEngine();
      const analysis = await analyzeAudioWithWorker(channels, sampleRate);
      const updatedMeta: TrackMetadata = {
        ...meta,
        durationSec: analysis.durationSec,
        bpm: analysis.bpm,
        beatOffsetSec: analysis.beatOffsetSec,
        camelotKey: analysis.camelotKey,
        musicalKey: analysis.musicalKey,
        waveform: analysis.waveform,
      };
      await storeRef.current.upsertTrack(updatedMeta);
      const all = await storeRef.current.getAllTracks();
      setTracks(all);

      const ctx = eng.getContext()!;
      const buf =
        audioBuffer ??
        (() => {
          const ab = ctx.createBuffer(channels.length, channels[0].length, sampleRate);
          channels.forEach((c, idx) => ab.copyToChannel(new Float32Array(c), idx));
          return ab;
        })();

      eng.loadDeckBuffer(deckId, buf, updatedMeta.bpm);

      const curDeck = decksRef.current[deckId];
      const rate = pitchRateFromPercent(curDeck.pitchPercent);
      eng.setDeckPitch(deckId, curDeck.pitchPercent);
      eng.setDeckKeyLock(deckId, curDeck.keyLock);
      eng.setDeckSlipMode(deckId, curDeck.slipMode);

      updateDeck(deckId, (d) => ({
        ...d,
        track: updatedMeta,
        isLoading: false,
        error: null,
        isPlaying: false,
        positionSec: 0,
        durationSec: updatedMeta.durationSec,
        bpm: updatedMeta.bpm,
        effectiveBpm: updatedMeta.bpm * rate,
        beatOffsetSec: updatedMeta.beatOffsetSec,
        cuePointSec: 0,
        hotCues: updatedMeta.hotCues ?? Array(8).fill(null),
        loop: { active: false, startSec: null, endSec: null, beats: null },
      }));
    },
    [ensureEngine, updateDeck],
  );

  const handleLoadFileToDeck = useCallback(
    async (file: File, deckId: DeckId) => {
      updateDeck(deckId, (d) => ({ ...d, isLoading: true, error: null }));
      try {
        const eng = await ensureEngine();
        const arrayBuf = await file.arrayBuffer();
        const decoded = await eng.decodeAudioFile(arrayBuf);
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
          decoded.getChannelData(i),
        );
        const id = makeTrackId(file.name, file.size);
        const existing = await storeRef.current.getTrack(id);
        const parsed = parseTrackFilename(file.name);
        const meta: TrackMetadata = existing ?? {
          id,
          name: file.name,
          title: parsed.title,
          artist: parsed.artist,
          durationSec: decoded.duration,
          bpm: 120,
          beatOffsetSec: 0,
          camelotKey: '--',
          musicalKey: '--',
          fileSize: file.size,
          mimeType: file.type || 'audio/mpeg',
          hotCues: Array(8).fill(null),
          addedAt: Date.now(),
        };
        localEntriesRef.current.set(id, {
          id,
          file,
          name: file.name,
          title: meta.title,
          artist: meta.artist,
          fileSize: file.size,
          mimeType: meta.mimeType,
        });
        await loadDecodedToDeck(deckId, meta, channels, decoded.sampleRate, decoded);
      } catch (err) {
        updateDeck(deckId, (d) => ({
          ...d,
          isLoading: false,
          error: err instanceof Error ? `Cannot decode "${file.name}": ${err.message}` : `Failed to load "${file.name}"`,
        }));
      }
    },
    [ensureEngine, loadDecodedToDeck, updateDeck],
  );

  const handleLoadTrackIdToDeck = useCallback(
    async (trackId: string, deckId: DeckId) => {
      const demo = demoBuffersRef.current.get(trackId);
      const existing = await storeRef.current.getTrack(trackId);
      if (demo && existing) {
        updateDeck(deckId, (d) => ({ ...d, isLoading: true, error: null }));
        await loadDecodedToDeck(deckId, existing, demo.channels, demo.sampleRate);
        return;
      }

      const entry = localEntriesRef.current.get(trackId);
      if (entry?.file) {
        await handleLoadFileToDeck(entry.file, deckId);
        return;
      }
      if (entry?.handle) {
        const file = await entry.handle.getFile();
        await handleLoadFileToDeck(file, deckId);
        return;
      }
      updateDeck(deckId, (d) => ({
        ...d,
        error: 'File handle expired after browser reload — please re-mount your music folder or drop the file again.',
      }));
    },
    [handleLoadFileToDeck, loadDecodedToDeck, updateDeck],
  );

  const handleLoadDemoTracks = useCallback(async () => {
    const demos: Array<{ id: string; title: string; artist: string; bpm: number; style: 'house' | 'techno'; key: string; camelot: string }> = [
      { id: 'demo-house-124', title: 'Midnight Analog (Demo)', artist: 'FreeDeck Synth', bpm: 124, style: 'house', key: 'Am', camelot: '8A' },
      { id: 'demo-techno-128', title: 'Warehouse Pulse (Demo)', artist: 'FreeDeck Synth', bpm: 128, style: 'techno', key: 'Gm', camelot: '6A' },
    ];
    for (const d of demos) {
      const channels = synthesizeDemoChannels(d.bpm, d.style, 44100);
      demoBuffersRef.current.set(d.id, { channels, sampleRate: 44100 });
      const meta: TrackMetadata = {
        id: d.id,
        name: `${d.artist} - ${d.title}.wav`,
        title: d.title,
        artist: d.artist,
        durationSec: 32,
        bpm: d.bpm,
        beatOffsetSec: 0,
        camelotKey: d.camelot,
        musicalKey: d.key,
        fileSize: channels[0].length * 4,
        mimeType: 'audio/wav',
        hotCues: Array(8).fill(null),
        addedAt: Date.now(),
      };
      await storeRef.current.upsertTrack(meta);
    }
    const all = await storeRef.current.getAllTracks();
    setTracks(all);
    await handleLoadTrackIdToDeck('demo-house-124', 'A');
    await handleLoadTrackIdToDeck('demo-techno-128', 'B');
  }, [handleLoadTrackIdToDeck]);

  const handleMountFolder = useCallback(async () => {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) return;
    try {
      const dirHandle = await picker();
      await storeRef.current.saveDirectoryHandle('lastMusicFolder', dirHandle);
      const entries = await scanDirectoryHandle(dirHandle);
      await indexLocalEntries(entries);
    } catch {
      // User cancelled picker
    }
  }, [indexLocalEntries]);

  const handleAddFiles = useCallback(
    async (files: FileList) => {
      const entries = entriesFromFileList(files);
      await indexLocalEntries(entries);
    },
    [indexLocalEntries],
  );

  // Deck Actions
  const togglePlayPause = useCallback(
    async (id: DeckId) => {
      const d = decksRef.current[id];
      if (!d.track) return;
      const eng = await ensureEngine();
      const next = !d.isPlaying;
      eng.setDeckPlaying(id, next);
      updateDeck(id, (cur) => ({ ...cur, isPlaying: next }));
    },
    [ensureEngine, updateDeck],
  );

  const handleCuePress = useCallback(
    async (id: DeckId) => {
      const d = decksRef.current[id];
      if (!d.track) return;
      const eng = await ensureEngine();
      if (d.isPlaying) {
        cueReturnRef.current[id] = { wasPlaying: true, tempPlaying: false };
        eng.setDeckPlaying(id, false);
        eng.seekDeck(id, d.cuePointSec);
        updateDeck(id, (cur) => ({ ...cur, isPlaying: false, positionSec: cur.cuePointSec }));
      } else if (Math.abs(d.positionSec - d.cuePointSec) > 0.08) {
        // Set new cue point at paused playhead
        cueReturnRef.current[id] = { wasPlaying: false, tempPlaying: false };
        updateDeck(id, (cur) => ({ ...cur, cuePointSec: cur.positionSec }));
      } else {
        // Momentary cue preview while held
        cueReturnRef.current[id] = { wasPlaying: false, tempPlaying: true };
        eng.setDeckPlaying(id, true);
        updateDeck(id, (cur) => ({ ...cur, isPlaying: true }));
      }
    },
    [ensureEngine, updateDeck],
  );

  const handleCueRelease = useCallback(
    (id: DeckId) => {
      const st = cueReturnRef.current[id];
      if (!st.tempPlaying) return;
      cueReturnRef.current[id] = { wasPlaying: false, tempPlaying: false };
      const d = decksRef.current[id];
      engineRef.current?.setDeckPlaying(id, false);
      engineRef.current?.seekDeck(id, d.cuePointSec);
      updateDeck(id, (cur) => ({ ...cur, isPlaying: false, positionSec: cur.cuePointSec }));
    },
    [updateDeck],
  );

  const handlePitchChange = useCallback(
    (id: DeckId, percent: number) => {
      const d = decksRef.current[id];
      const clamped = clamp(percent, -d.pitchRange, d.pitchRange);
      const rate = pitchRateFromPercent(clamped);
      engineRef.current?.setDeckPitch(id, clamped);
      updateDeck(id, (cur) => ({
        ...cur,
        pitchPercent: clamped,
        effectiveBpm: cur.bpm * rate,
      }));
    },
    [updateDeck],
  );

  const handleSync = useCallback(
    (id: DeckId) => {
      const otherId: DeckId = id === 'A' ? 'B' : 'A';
      const self = decksRef.current[id];
      const other = decksRef.current[otherId];
      if (!self.track || !other.track || self.bpm <= 0 || other.effectiveBpm <= 0) return;

      const ratio = computeBeatSyncRatio(self.bpm, other.effectiveBpm);
      const neededPitch = (ratio - 1) * 100;
      const newRange: PitchRange =
        Math.abs(neededPitch) > 16 ? 50 : Math.abs(neededPitch) > 8 ? 16 : self.pitchRange;

      const clampedPitch = clamp(neededPitch, -newRange, newRange);
      engineRef.current?.setDeckPitch(id, clampedPitch);

      // Phase align beatgrid if other deck is playing
      let nextPos = self.positionSec;
      if (other.isPlaying) {
        const delta = computeBeatPhaseOffsetSec(
          other.positionSec,
          other.beatOffsetSec,
          other.effectiveBpm,
          self.positionSec,
          self.beatOffsetSec,
          other.effectiveBpm,
        );
        nextPos = clamp(self.positionSec + delta, 0, self.durationSec);
        engineRef.current?.seekDeck(id, nextPos);
      }

      updateDeck(id, (cur) => ({
        ...cur,
        pitchRange: newRange,
        pitchPercent: clampedPitch,
        effectiveBpm: cur.bpm * pitchRateFromPercent(clampedPitch),
        positionSec: nextPos,
      }));
    },
    [updateDeck],
  );

  const handleSeek = useCallback(
    (id: DeckId, seconds: number) => {
      const d = decksRef.current[id];
      const clamped = clamp(seconds, 0, d.durationSec || 0);
      engineRef.current?.seekDeck(id, clamped);
      updateDeck(id, (cur) => ({ ...cur, positionSec: clamped }));
    },
    [updateDeck],
  );

  const handleHotCue = useCallback(
    async (id: DeckId, index: number, shiftDelete: boolean) => {
      const d = decksRef.current[id];
      if (!d.track) return;
      const existing = d.hotCues[index];
      if (shiftDelete) {
        if (!existing) return;
        const nextCues = [...d.hotCues];
        nextCues[index] = null;
        updateDeck(id, (cur) => ({ ...cur, hotCues: nextCues }));
        await storeRef.current.deleteHotCue(d.track.id, index);
        return;
      }
      if (existing) {
        handleSeek(id, existing.timeSec);
      } else {
        const newCue: HotCue = {
          index,
          timeSec: d.positionSec,
          label: `CUE ${index + 1}`,
          color: HOT_CUE_COLORS[index],
        };
        const nextCues = [...d.hotCues];
        nextCues[index] = newCue;
        updateDeck(id, (cur) => ({ ...cur, hotCues: nextCues }));
        await storeRef.current.saveHotCue(d.track.id, newCue);
      }
    },
    [handleSeek, updateDeck],
  );

  const handleAutoLoop = useCallback(
    (id: DeckId, beats: number) => {
      const d = decksRef.current[id];
      if (!d.track || d.bpm <= 0) return;
      if (d.loop.active && d.loop.beats === beats) {
        engineRef.current?.setDeckLoop(id, false, null, null);
        updateDeck(id, (cur) => ({
          ...cur,
          loop: { active: false, startSec: null, endSec: null, beats: null },
        }));
        return;
      }
      const start = d.positionSec;
      const lenSec = (60 / d.bpm) * beats;
      const end = Math.min(d.durationSec, start + lenSec);
      engineRef.current?.setDeckLoop(id, true, start, end);
      updateDeck(id, (cur) => ({
        ...cur,
        loop: { active: true, startSec: start, endSec: end, beats },
      }));
    },
    [updateDeck],
  );

  const handleLoopHalveDouble = useCallback(
    (id: DeckId, factor: 0.5 | 2) => {
      const d = decksRef.current[id];
      if (!d.loop.active || d.loop.startSec === null || d.loop.endSec === null) return;
      const newLen = Math.max(0.05, (d.loop.endSec - d.loop.startSec) * factor);
      const end = Math.min(d.durationSec, d.loop.startSec + newLen);
      const beats = d.loop.beats ? d.loop.beats * factor : null;
      engineRef.current?.setDeckLoop(id, true, d.loop.startSec, end);
      updateDeck(id, (cur) => ({
        ...cur,
        loop: { active: true, startSec: d.loop.startSec, endSec: end, beats },
      }));
    },
    [updateDeck],
  );

  const handleBeatJump = useCallback(
    (id: DeckId, beats: number) => {
      const d = decksRef.current[id];
      if (!d.track || d.bpm <= 0) return;
      const delta = (60 / d.bpm) * beats;
      handleSeek(id, d.positionSec + delta);
    },
    [handleSeek],
  );

  const handleEqChange = useCallback(
    (id: DeckId, band: 'high' | 'mid' | 'low', val: number) => {
      const d = decksRef.current[id];
      const kill = band === 'high' ? d.killHigh : band === 'mid' ? d.killMid : d.killLow;
      engineRef.current?.setDeckEq(id, band, val, kill);
      updateDeck(id, (cur) => ({
        ...cur,
        ...(band === 'high' ? { eqHigh: val } : band === 'mid' ? { eqMid: val } : { eqLow: val }),
      }));
    },
    [updateDeck],
  );

  const handleEqKillToggle = useCallback(
    (id: DeckId, band: 'high' | 'mid' | 'low') => {
      const d = decksRef.current[id];
      const nextKill = !(band === 'high' ? d.killHigh : band === 'mid' ? d.killMid : d.killLow);
      const knobVal = band === 'high' ? d.eqHigh : band === 'mid' ? d.eqMid : d.eqLow;
      engineRef.current?.setDeckEq(id, band, knobVal, nextKill);
      updateDeck(id, (cur) => ({
        ...cur,
        ...(band === 'high'
          ? { killHigh: nextKill }
          : band === 'mid'
            ? { killMid: nextKill }
            : { killLow: nextKill }),
      }));
    },
    [updateDeck],
  );

  const handleCrossfader = useCallback((pos: number) => {
    const clamped = clamp(pos, -1, 1);
    const m = mixerRef.current;
    engineRef.current?.setCrossfader(clamped, m.crossfaderCurve, m.crossfaderReverse);
    setMixer((prev) => ({ ...prev, crossfader: clamped }));
  }, []);

  const handleTriggerSampler = useCallback(
    async (idx: number) => {
      const eng = await ensureEngine();
      if (!eng.sampler) return;
      setSamplerPads((prev) => prev.map((p, i) => (i === idx ? { ...p, isPlaying: true } : p)));
      eng.sampler.trigger(idx, () => {
        setSamplerPads((prev) => prev.map((p, i) => (i === idx ? { ...p, isPlaying: false } : p)));
      });
    },
    [ensureEngine],
  );

  const handleToggleRecord = useCallback(async () => {
    const eng = await ensureEngine();
    if (!mixerRef.current.isRecording) {
      try {
        eng.recorder.start();
        recordStartRef.current = Date.now();
        setMixer((prev) => ({ ...prev, isRecording: true, recordingDurationSec: 0 }));
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Unable to start recording');
      }
    } else {
      const { blob, extension } = await eng.recorder.stop();
      setMixer((prev) => ({ ...prev, isRecording: false, recordingDurationSec: 0 }));
      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `freedeck-mix-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${extension}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    }
  }, [ensureEngine]);

  // Global Keyboard Shortcut Listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Escape') {
        setShowAudioModal(false);
        setShowShortcutModal(false);
        return;
      }
      if (showAudioModal || showShortcutModal) return;

      const action = matchShortcutAction(e, shortcuts);
      if (!action) return;
      e.preventDefault();

      switch (action) {
        case 'deckA.playPause':
          void togglePlayPause('A');
          break;
        case 'deckA.cue':
          void handleCuePress('A');
          break;
        case 'deckA.sync':
          handleSync('A');
          break;
        case 'deckA.pfl':
          updateDeck('A', (d) => {
            const next = !d.pflCue;
            engineRef.current?.setDeckPflCue('A', next);
            return { ...d, pflCue: next };
          });
          break;
        case 'deckA.keyLock':
          updateDeck('A', (d) => {
            const next = !d.keyLock;
            engineRef.current?.setDeckKeyLock('A', next);
            return { ...d, keyLock: next };
          });
          break;
        case 'deckA.jumpBack':
          handleBeatJump('A', -4);
          break;
        case 'deckA.jumpForward':
          handleBeatJump('A', 4);
          break;
        case 'deckA.loopToggle':
          handleAutoLoop('A', 4);
          break;
        case 'deckA.killLow':
          handleEqKillToggle('A', 'low');
          break;
        case 'deckA.killMid':
          handleEqKillToggle('A', 'mid');
          break;
        case 'deckA.tempoDown':
          handlePitchChange('A', decksRef.current.A.pitchPercent - 0.5);
          break;
        case 'deckA.tempoUp':
          handlePitchChange('A', decksRef.current.A.pitchPercent + 0.5);
          break;
        case 'deckA.fxToggle':
          updateDeck('A', (d) => {
            const next = !d.fxEnabled;
            engineRef.current?.setDeckFx('A', { enabled: next });
            return { ...d, fxEnabled: next };
          });
          break;
        case 'deckA.hotCue1':
        case 'deckA.hotCue2':
        case 'deckA.hotCue3':
        case 'deckA.hotCue4':
          void handleHotCue('A', Number(action.slice(-1)) - 1, false);
          break;
        case 'deckA.delCue1':
        case 'deckA.delCue2':
        case 'deckA.delCue3':
        case 'deckA.delCue4':
          void handleHotCue('A', Number(action.slice(-1)) - 1, true);
          break;

        case 'deckB.playPause':
          void togglePlayPause('B');
          break;
        case 'deckB.cue':
          void handleCuePress('B');
          break;
        case 'deckB.sync':
          handleSync('B');
          break;
        case 'deckB.pfl':
          updateDeck('B', (d) => {
            const next = !d.pflCue;
            engineRef.current?.setDeckPflCue('B', next);
            return { ...d, pflCue: next };
          });
          break;
        case 'deckB.keyLock':
          updateDeck('B', (d) => {
            const next = !d.keyLock;
            engineRef.current?.setDeckKeyLock('B', next);
            return { ...d, keyLock: next };
          });
          break;
        case 'deckB.jumpBack':
          handleBeatJump('B', -4);
          break;
        case 'deckB.jumpForward':
          handleBeatJump('B', 4);
          break;
        case 'deckB.loopToggle':
          handleAutoLoop('B', 4);
          break;
        case 'deckB.killLow':
          handleEqKillToggle('B', 'low');
          break;
        case 'deckB.killMid':
          handleEqKillToggle('B', 'mid');
          break;
        case 'deckB.tempoDown':
          handlePitchChange('B', decksRef.current.B.pitchPercent - 0.5);
          break;
        case 'deckB.tempoUp':
          handlePitchChange('B', decksRef.current.B.pitchPercent + 0.5);
          break;
        case 'deckB.fxToggle':
          updateDeck('B', (d) => {
            const next = !d.fxEnabled;
            engineRef.current?.setDeckFx('B', { enabled: next });
            return { ...d, fxEnabled: next };
          });
          break;
        case 'deckB.hotCue1':
        case 'deckB.hotCue2':
        case 'deckB.hotCue3':
        case 'deckB.hotCue4':
          void handleHotCue('B', Number(action.slice(-1)) - 1, false);
          break;
        case 'deckB.delCue1':
        case 'deckB.delCue2':
        case 'deckB.delCue3':
        case 'deckB.delCue4':
          void handleHotCue('B', Number(action.slice(-1)) - 1, true);
          break;

        case 'mixer.crossfadeLeft':
          handleCrossfader(mixerRef.current.crossfader - 0.12);
          break;
        case 'mixer.crossfadeRight':
          handleCrossfader(mixerRef.current.crossfader + 0.12);
          break;
        case 'mixer.crossfadeFullA':
          handleCrossfader(-1);
          break;
        case 'mixer.crossfadeFullB':
          handleCrossfader(1);
          break;
        case 'mixer.crossfadeCenter':
          handleCrossfader(0);
          break;

        case 'sampler.pad1':
          void handleTriggerSampler(0);
          break;
        case 'sampler.pad2':
          void handleTriggerSampler(1);
          break;
        case 'sampler.pad3':
          void handleTriggerSampler(2);
          break;
        case 'sampler.pad4':
          void handleTriggerSampler(3);
          break;

        case 'global.focusPlayPause':
          void togglePlayPause(focusedDeckRef.current);
          break;
        case 'global.toggleFocusDeck':
          setFocusedDeck((d) => (d === 'A' ? 'B' : 'A'));
          break;
        case 'global.toggleShortcuts':
          setShowShortcutModal((s) => !s);
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const action = matchShortcutAction(e, shortcuts);
      if (action === 'deckA.cue') handleCueRelease('A');
      if (action === 'deckB.cue') handleCueRelease('B');
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    handleAutoLoop,
    handleBeatJump,
    handleCrossfader,
    handleCuePress,
    handleCueRelease,
    handleEqKillToggle,
    handleHotCue,
    handlePitchChange,
    handleSync,
    handleTriggerSampler,
    shortcuts,
    showAudioModal,
    showShortcutModal,
    togglePlayPause,
    updateDeck,
  ]);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

  const makeDeckProps = (id: DeckId) => ({
    deck: decks[id],
    isFocused: focusedDeck === id,
    onFocus: () => setFocusedDeck(id),
    onLoadFile: (file: File) => void handleLoadFileToDeck(file, id),
    onPlayPause: () => void togglePlayPause(id),
    onCuePress: () => void handleCuePress(id),
    onCueRelease: () => handleCueRelease(id),
    onSync: () => handleSync(id),
    onPitchChange: (pct: number) => handlePitchChange(id, pct),
    onPitchRangeChange: (range: PitchRange) =>
      updateDeck(id, (d) => {
        const clamped = clamp(d.pitchPercent, -range, range);
        engineRef.current?.setDeckPitch(id, clamped);
        return {
          ...d,
          pitchRange: range,
          pitchPercent: clamped,
          effectiveBpm: d.bpm * pitchRateFromPercent(clamped),
        };
      }),
    onPitchBend: (mult: number) => {
      engineRef.current?.setDeckPitchBend(id, mult);
      updateDeck(id, (d) => ({ ...d, pitchBend: mult }));
    },
    onToggleKeyLock: () =>
      updateDeck(id, (d) => {
        const next = !d.keyLock;
        engineRef.current?.setDeckKeyLock(id, next);
        return { ...d, keyLock: next };
      }),
    onToggleVinyl: () => updateDeck(id, (d) => ({ ...d, vinylMode: !d.vinylMode })),
    onToggleSlip: () =>
      updateDeck(id, (d) => {
        const next = !d.slipMode;
        engineRef.current?.setDeckSlipMode(id, next);
        return { ...d, slipMode: next };
      }),
    onScratch: (active: boolean, velocity: number) =>
      engineRef.current?.setDeckScratch(id, active, velocity),
    onHotCueTrigger: (idx: number, shiftDel: boolean) => void handleHotCue(id, idx, shiftDel),
    onAutoLoop: (beats: number) => handleAutoLoop(id, beats),
    onLoopHalveDouble: (factor: 0.5 | 2) => handleLoopHalveDouble(id, factor),
    onLoopIn: () =>
      updateDeck(id, (d) => ({
        ...d,
        loop: { ...d.loop, startSec: d.positionSec, active: false },
      })),
    onLoopOut: () =>
      updateDeck(id, (d) => {
        const start = d.loop.startSec ?? Math.max(0, d.positionSec - 2);
        const end = Math.max(start + 0.1, d.positionSec);
        engineRef.current?.setDeckLoop(id, true, start, end);
        return {
          ...d,
          loop: { active: true, startSec: start, endSec: end, beats: null },
        };
      }),
    onLoopExit: () => {
      engineRef.current?.setDeckLoop(id, false, null, null);
      updateDeck(id, (d) => ({
        ...d,
        loop: { active: false, startSec: null, endSec: null, beats: null },
      }));
    },
    onBeatJump: (beats: number) => handleBeatJump(id, beats),
    onFxChange: (patch: { enabled?: boolean; type?: FxType; mix?: number; beatDivision?: number }) => {
      engineRef.current?.setDeckFx(id, patch);
      updateDeck(id, (d) => ({
        ...d,
        fxEnabled: patch.enabled ?? d.fxEnabled,
        fxType: patch.type ?? d.fxType,
        fxMix: patch.mix ?? d.fxMix,
        fxBeatDivision: patch.beatDivision ?? d.fxBeatDivision,
      }));
    },
  });

  return (
    <div className="freedeck-shell">
      <HeaderBar
        routingMode={mixer.routingMode}
        isRecording={mixer.isRecording}
        recordingDurationSec={mixer.recordingDurationSec}
        canInstallPwa={canInstallPwa}
        onToggleRecord={() => void handleToggleRecord()}
        onOpenAudioSettings={() => {
          void ensureEngine().catch(() => {});
          setShowAudioModal(true);
        }}
        onOpenShortcuts={() => setShowShortcutModal(true)}
        onInstallPwa={() => {
          void installPromptRef.current?.prompt?.();
          setCanInstallPwa(false);
        }}
      />

      <WaveformSection deckA={decks.A} deckB={decks.B} onSeek={handleSeek} />

      <main className="console-grid">
        <DeckPanel {...makeDeckProps('A')} />
        <MixerPanel
          deckA={decks.A}
          deckB={decks.B}
          mixer={mixer}
          samplerPads={samplerPads}
          onTrimChange={(id, v) => {
            engineRef.current?.setDeckTrim(id, v);
            updateDeck(id, (d) => ({ ...d, trim: v }));
          }}
          onEqChange={handleEqChange}
          onEqKillToggle={handleEqKillToggle}
          onFilterChange={(id, v) => {
            engineRef.current?.setDeckFilter(id, v);
            updateDeck(id, (d) => ({ ...d, filter: v }));
          }}
          onFaderChange={(id, v) => {
            engineRef.current?.setDeckFader(id, v);
            updateDeck(id, (d) => ({ ...d, fader: v }));
          }}
          onPflToggle={(id) =>
            updateDeck(id, (d) => {
              const next = !d.pflCue;
              engineRef.current?.setDeckPflCue(id, next);
              return { ...d, pflCue: next };
            })
          }
          onCrossfaderChange={handleCrossfader}
          onCrossfaderCurveChange={(curve: CrossfaderCurve) => {
            engineRef.current?.setCrossfader(mixer.crossfader, curve, mixer.crossfaderReverse);
            setMixer((m) => ({ ...m, crossfaderCurve: curve }));
          }}
          onCrossfaderReverseToggle={() => {
            const rev = !mixer.crossfaderReverse;
            engineRef.current?.setCrossfader(mixer.crossfader, mixer.crossfaderCurve, rev);
            setMixer((m) => ({ ...m, crossfaderReverse: rev }));
          }}
          onMasterVolumeChange={(v) => {
            engineRef.current?.setMasterVolume(v);
            setMixer((m) => ({ ...m, masterVolume: v }));
          }}
          onCueVolumeChange={(v) => {
            engineRef.current?.setCueControls(v, mixer.cueMix);
            setMixer((m) => ({ ...m, cueVolume: v }));
          }}
          onCueMixChange={(mix) => {
            engineRef.current?.setCueControls(mixer.cueVolume, mix);
            setMixer((m) => ({ ...m, cueMix: mix }));
          }}
          onTriggerPad={(idx) => void handleTriggerSampler(idx)}
        />
        <DeckPanel {...makeDeckProps('B')} />
      </main>

      <LibraryDrawer
        tracks={tracks}
        searchQuery={searchQuery}
        sortBy={sortBy}
        sortDir={sortDir}
        supportsDirectoryPicker={supportsDirectoryPicker}
        onSearchChange={setSearchQuery}
        onSortChange={(field) => {
          if (sortBy === field) {
            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
          } else {
            setSortBy(field);
            setSortDir('asc');
          }
        }}
        onMountFolder={() => void handleMountFolder()}
        onAddFiles={(files) => void handleAddFiles(files)}
        onLoadDemoTracks={() => void handleLoadDemoTracks()}
        onLoadTrackToDeck={(trackId, deckId) => void handleLoadTrackIdToDeck(trackId, deckId)}
      />

      <AudioSettingsModal
        open={showAudioModal}
        routingMode={mixer.routingMode}
        cueDeviceId={mixer.cueDeviceId}
        maxOutputChannels={engineRef.current?.getMaxOutputChannels() ?? 2}
        onClose={() => setShowAudioModal(false)}
        onApplyRouting={(mode: CueRoutingMode, deviceId: string) => {
          void ensureEngine().then((eng) => eng.setRoutingMode(mode, deviceId));
          setMixer((m) => ({ ...m, routingMode: mode, cueDeviceId: deviceId }));
        }}
      />

      <ShortcutModal
        open={showShortcutModal}
        bindings={shortcuts}
        onClose={() => setShowShortcutModal(false)}
        onUpdateBindings={(next) => {
          setShortcuts(next);
          saveShortcuts(next);
        }}
        onResetDefaults={() => {
          const def = resetShortcuts();
          setShortcuts(def);
        }}
      />
    </div>
  );
}
