# FreeDeck DJ — Design Specification

**Date:** 2026-12-11
**Status:** Approved for implementation (`/goal`)

## 1. Intent & Why

Build a completely free, zero-paywall, pro-grade DJ application hosted on Cloudflare Workers Static Assets and installable as an offline-ready Progressive Web App (PWA). Every user can load audio directly from files or folders on their own computer and mix with professional DJ controls using either a mouse/trackpad or keyboard shortcuts—with no accounts, no subscriptions, no server uploads, and zero backend cost.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **100% Client-Side & Free Forever:** All audio decoding, analysis, DSP, and storage run locally in the browser. Hosting uses Cloudflare Workers Static Assets (`not_found_handling: "single-page-application"`) with zero Worker invocations for normal traffic.
- **PWA Installable & Offline-Capable:** Full Web App Manifest, custom icons, and Service Worker precaching via `vite-plugin-pwa` so users can "Add to Home Screen" / install as a standalone desktop or mobile app and DJ completely offline.
- **Local PC File Access:**
  - Folder mounting via File System Access API (`window.showDirectoryPicker`) to browse local music crates recursively (MP3, WAV, FLAC, OGG, AAC/M4A, AIFF/WebM as supported by the browser).
  - Universal drag-and-drop and `<input type="file" multiple>` fallback for browsers without File System Access API (e.g., Firefox, Safari).
  - Local persistence in IndexedDB: track metadata, analyzed BPM/beatgrid/Camelot key, 3-band RGB waveform overview peaks, 8 Hot Cues per track, saved loops, and directory handles.
- **Pro-Level 2-Deck DJ Controls:**
  - **Decks A & B:** Play/Pause, Cue (CUP / momentary preview), Sync (tempo + beat-phase alignment), Master Tempo / Key Lock (WSOLA time-stretching in `AudioWorklet`), Pitch Fader (±8%, ±16%, ±50% range toggle), Pitch Bend (`-` / `+`), Vinyl / Slip Mode toggle, Jog Wheel (center top platter = scratch/scrub; outer ring = smooth tempo nudge/bend).
  - **Waveforms & Beatgrid:** 60fps Canvas 2D dual-deck zoomed scrolling 3-band RGB waveforms (low = warm red/orange, mid = emerald/cyan, high = crisp white/blue), full-track overview strip with click-to-seek, beatgrid bar/beat markers, and a top phase-alignment meter.
  - **Hot Cues & Loops:** 8 color-coded Hot Cue pads per deck (set, jump, delete with Shift/right-click), Auto-Loop (`1/8` to `32` beats), Manual Loop In/Out/Exit, Loop Halve/Double (`÷2` / `×2`), Beat Jump (`-4`, `-1`, `+1`, `+4` beats).
  - **2-Channel Pro Mixer:** Channel Trim/Gain, 3-Band EQ (High, Mid, Low) with dedicated **Kill** switches, Bipolar Filter (LPF ↔ HPF), Channel Volume Fader, Crossfader with selectable curve (Smooth Blend, Constant Power, Scratch Cut) and Reverse (Hamster) toggle, per-channel & Master stereo peak/RMS LED meters, Master Volume + transparent safety Master Limiter.
  - **Headphone Cueing (PFL) & Routing Workarounds:** Per-deck PFL Cue buttons, Cue/Master blend knob, Cue Volume, and 3 routing modes in Audio Settings:
    1. *Standard Stereo* (Master only / Cue preview blend)
    2. *Dual-Device (`setSinkId`)* (single `AudioContext` master clock; Cue routed via `MediaStreamAudioDestinationNode` to `<audio>.setSinkId(cueDeviceId)` in Chromium)
    3. *Split-Mono DJ Cable* (`ChannelMergerNode(2)`: Left = Mono Master, Right = Mono Cue)
    *(Plus automatic detection/support for 4-channel USB interfaces when `destination.maxChannelCount >= 4`.)*
  - **FX Rack (Per-Deck Assignable):** Beat-synced Delay/Echo, Space Reverb, Flanger, and Bitcrusher/Resonant Filter with Wet/Dry mix and beat division (`1/4`, `1/2`, `1`, `2` beats).
  - **4-Slot Sample Pad Bank & Mix Recorder:** 4 built-in synthesized/loadable one-shot percussion/airhorn/riser pads routed through Master, plus 1-click local Mix Recording (Master bus recorded to downloadable `.webm`/`.wav` file).
- **Mouse & Keyboard First-Class Control:**
  - **Mouse:** Vertical drag on rotary knobs & faders, `Shift + drag` for 5× fine precision, double-click to reset to center/default, mouse-wheel fine adjustment, drag-and-drop track loading onto Deck A/B.
  - **Keyboard:** Complete non-overlapping layout (Left hand = Deck A transport/cues/loops/EQ kills; Right hand = Deck B transport/cues/loops/EQ kills; Bottom/Center = Crossfader left/center/right/step, Sync, FX, Sampler; `?` opens interactive Shortcut Cheat-Sheet & Custom Key Mapper persisted in `localStorage`). Automatically suppressed when typing in search/input fields.

### Non-Goals / Anti-Goals
- **No Cloud Storage or User Accounts:** Never upload user audio files or require login.
- **No AI Stem Separation in v1:** Downloading 100MB+ neural models hurts the instant-load offline PWA experience.
- **No Paywalled or Locked Features:** Every control, FX, cue slot, and export works unlocked out of the box.

## 3. Approaches Considered

1. **Approach 1 (Selected): React + TypeScript + Canvas 2D + Pure Web Audio / AudioWorklet Engine**
   - Vite + React + TypeScript + `vite-plugin-pwa` + Cloudflare Workers Static Assets (`wrangler.jsonc`).
   - Custom `AudioWorklet` deck processor handling variable-speed playback, vinyl scratch physics, WSOLA Key Lock, Slip Mode, and sample-accurate loops.
   - Web Worker for non-blocking BPM/beatgrid/key detection and 3-band RGB waveform generation.
   - *Why chosen:* Zero WASM/C++ toolchain fragility, no `SharedArrayBuffer`/COOP-COEP header friction, small offline PWA footprint, and full testability in Vitest.
2. **Approach 2: Hybrid AudioWorklet + WASM DSP (Rubber Band / SoundTouch WASM)**
   - Higher fidelity on extreme pitch shifts, but adds heavier bundle size, C++ build pipeline complexity, and cross-origin isolation constraints. Deferred cleanly behind an `AudioWorklet` interface.
3. **Approach 3: Vanilla JS + Tone.js**
   - Rejected because Tone.js lacks vinyl-style jog scrubbing, DJ beatgrid sync, and flexible dual-sink/split-mono cue routing, while vanilla DOM state becomes brittle across two pro decks and custom key remapping.

## 4. Architecture & Module Boundaries

- `src/audio/`:
  - `types.ts`: Shared audio types (`DeckId`, `DeckState`, `MixerState`, `CueRoutingMode`, `CrossfaderCurve`, `FxType`, `HotCue`, `LoopState`).
  - `dspMath.ts`: Pure math utilities (crossfader gain curves, bipolar filter frequency/Q mapping, EQ dB-to-gain, BPM pitch ratio, WSOLA windowing helpers, beat-phase alignment math) — 100% unit-testable in Node/Vitest.
  - `deckProcessorCode.ts` / `public/worklets/deck-processor.js`: `AudioWorkletProcessor` running on the Web Audio rendering thread, managing audio ring/buffer playback, vinyl scratch velocity & inertia, Key Lock WSOLA time-stretching, loop wrapping, slip-mode ghost playhead, and sample-accurate position reporting.
  - `audioEngine.ts`: Single-`AudioContext` graph orchestrating Deck A & B `AudioWorkletNode`s → Trim → 3-band Biquad EQ (with kill gains) → Bipolar Filter → FX Send/Insert → Channel Fader → Crossfader → Master Bus + Master Limiter (`DynamicsCompressorNode`) + Analyzer/VU meters + Recorder tap + PFL Cue Bus with `standard` / `dual-device` (`setSinkId`) / `split-mono` / `4ch` routing.
  - `fxUnit.ts`: Per-deck FX routing (Delay, Algorithmic Reverb IR, Flanger LFO, Crusher/Filter) synced to deck BPM.
  - `sampler.ts`: 4-pad sampler synthesizing crisp default DJ hits (Kick, Clap, Hi-Hat, Synth Riser) via `OfflineAudioContext`/AudioBuffers or user-dropped WAV/MP3 samples.
  - `recorder.ts`: Master bus recorder using `MediaRecorder` (with WAV PCM fallback encoder in pure TS for universal lossless export).
- `src/analysis/`:
  - `trackAnalyzer.ts`: Pure-TS DSP pipeline computing 3-band RGB waveform peaks (low `<250Hz`, mid `250Hz–4kHz`, high `>4kHz`), onset-envelope autocorrelation BPM estimation, first-beat phase offset, and chromagram Camelot key estimation. Runs in a Web Worker (`analysisWorker.ts`) with synchronous fallback for tests.
- `src/library/`:
  - `libraryStore.ts`: IndexedDB wrapper (`idb` or clean promise wrapper) storing tracks, waveforms, cues, loops, crates, and directory handles.
  - `fileAccess.ts`: File System Access API recursive scanner (`showDirectoryPicker`) + `<input>` / Drag-and-Drop file loader + ID3/metadata filename parser.
- `src/keyboard/`:
  - `shortcuts.ts`: Default pro DJ keymap, action dispatcher, conflict detector, and customizable binding persistence.
- `src/components/`:
  - `HeaderBar.tsx`: Brand, Master Clock/Sync readout, CPU/Audio status, Mix Recorder button, Audio Routing & Settings modal trigger, Keyboard Shortcuts modal trigger, PWA Install button.
  - `WaveformSection.tsx`: Top stacked dual-deck Canvas 2D scrolling RGB waveforms + beat phase alignment meter + overview scrub bars.
  - `DeckPanel.tsx`: Jog wheel (Canvas 2D platter with needle marker, touch-scratch vs edge-bend), Transport (Play/Pause, Cue, Sync), Pitch fader + range + Key Lock + Bend, 8 Hot Cue pads, Auto-Loop & Beat-Jump bar, Slip/Vinyl toggles.
  - `MixerPanel.tsx`: 2-channel Trim, 3-band EQ knobs + Kill buttons, Bipolar Filter, Channel faders, Crossfader + Curve/Reverse toggles, Dual VU meters, PFL Cue toggles + Cue/Master Mix + Master/Cue knobs, compact FX rack & 4-pad Sampler.
  - `LibraryDrawer.tsx`: Local folder mount, drag-drop zone, search, sort, BPM/Key/Duration columns, click/drag to load Deck A or B, crate history.
  - `AudioSettingsModal.tsx` & `ShortcutModal.tsx`: Cue routing selector (Standard / Dual-Device `setSinkId` with device picker / Split-Mono / 4-Channel), latency/buffer options, and full interactive keyboard map editor.
- `wrangler.jsonc`: Cloudflare Workers Static Assets configuration (`./dist`, `single-page-application`).
- `vite.config.ts`: React + `vite-plugin-pwa` manifest & Workbox offline precaching.

## 5. Verification Strategy

- **Unit & Integration Tests (Vitest):** Pure DSP math (`dspMath.ts`), track BPM/key/RGB waveform analyzer (`trackAnalyzer.ts`), WSOLA/playhead loop & slip-mode state machine, library metadata/IndexedDB persistence, keyboard shortcut dispatcher & remapper, and core React component interactions (`@testing-library/react`).
- **Build & Deployment Verification:** `tsc --noEmit`, `npm test`, `npm run build` (verifying PWA service worker & manifest generation in `dist/`), and live verification in headless browser (`npm run preview`) checking zero console errors, interactive controls, and keyboard shortcuts.
