# FreeDeck DJ PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline execution with TDD, RED->GREEN per step, and final whole-branch verification). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a completely free, zero-paywall, offline-capable DJ PWA hosted on Cloudflare Workers Static Assets, accessing local PC audio files with full pro-level mouse and keyboard controls.

**Architecture:** Vite + React + TypeScript SPA with `vite-plugin-pwa` and Cloudflare Workers Static Assets (`wrangler.jsonc`). A custom `AudioWorklet` handles sample-accurate deck playback, vinyl scratch physics, WSOLA Key Lock time-stretching, loops, and slip mode; a Web Worker analyzes 3-band RGB waveforms, BPM, beatgrid, and Camelot key; IndexedDB persists crates, hot cues, and directory handles locally.

**Tech Stack:** React 19, TypeScript, Vite, `vite-plugin-pwa`, Vitest, `@testing-library/react`, Web Audio API (`AudioWorklet`), Canvas 2D, File System Access API, IndexedDB, Cloudflare Workers Static Assets (`wrangler.jsonc`).

**Spec:** [docs/superpowers/specs/2026-12-11-dj-pwa-design.md](../specs/2026-12-11-dj-pwa-design.md)

## Global Constraints

- 100% client-side execution: zero backend servers, zero paywalls, zero external audio uploads.
- Cloudflare Workers Static Assets (`wrangler.jsonc`) with `"directory": "./dist"` and `"not_found_handling": "single-page-application"`.
- Full PWA installability (Web App Manifest, custom SVG/PNG icons, offline service worker precaching including `worklets/deck-processor.js`).
- Dual input parity: every major DJ control works via mouse/touch AND keyboard shortcuts (suppressed when focus is inside `<input>`/`<textarea>`/`<select>`).
- Audio cueing supports Standard, Dual-Device (`setSinkId`), Split-Mono (`ChannelMergerNode`), and 4-Channel USB interfaces.
- Every production module is built test-first (TDD) and verified with `npm test`, `npm run typecheck`, and `npm run build`.

## Review Focus

- Rapid crossfader slam or rotary knob drag (`Shift+drag`, double-click reset) must never produce `NaN`, out-of-range gain (`< 0`), or audio clicks/zipper noise.
- Loading corrupt, zero-length, or unsupported local files must surface a clear non-crashing deck error banner while keeping the opposite deck playing uninterrupted.
- Keyboard shortcuts (`Space`, `J`/`K`/`L`, etc.) must not fire when the user is typing in the Crate search input or editing a custom shortcut binding.
- Loop exit or Slip Mode release while AudioWorklet is scrubbing/looping must stay clamped to `[0, sampleLength)` and never leave the ghost playhead desynced.
- Offline PWA cache must include the `AudioWorklet` script (`/worklets/deck-processor.js`) so the DJ engine still boots when offline from the Home Screen app.

---

### Task 1: Project Scaffold, PWA Config, and Cloudflare Workers Static Assets

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc`, `index.html`, `.gitignore`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon.svg`
- Create: `src/main.tsx`, `src/App.tsx`, `src/test/setup.ts`

**Interfaces:**
- Produces: runnable `npm test` (Vitest + jsdom), `npm run typecheck`, `npm run build` producing `dist/` with PWA manifest + `sw.js`, and valid `wrangler.jsonc`.

- [ ] **Step 1:** Initialize git repository and scaffold `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc`, `index.html`, and PWA icons.
- [ ] **Step 2:** Install dependencies (`react`, `react-dom`, `lucide-react`, `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `typescript`, `@types/react`, `@types/react-dom`).
- [ ] **Step 3:** Write smoke test `src/App.test.tsx` expecting the FreeDeck DJ studio shell to render, verify it fails before `App.tsx` exists, implement minimal `App.tsx`, verify it passes, and verify `npm run build` emits `dist/manifest.webmanifest` and `dist/sw.js`.
- [ ] **Step 4:** Commit scaffold.

---

### Task 2: Pure DSP Math & AudioWorklet Deck Engine

**Files:**
- Create: `src/audio/types.ts`
- Create: `src/audio/dspMath.ts`
- Create: `src/audio/dspMath.test.ts`
- Create: `src/audio/deckKernel.ts`
- Create: `src/audio/deckKernel.test.ts`
- Create: `public/worklets/deck-processor.js`

**Interfaces:**
- Produces:
  - `calculateCrossfaderGains(position: number, curve: CrossfaderCurve, reverse?: boolean): { gainA: number; gainB: number }`
  - `eqKnobToDb(normalized: number): number` and `dbToGain(db: number): number`
  - `bipolarFilterParams(normalized: number): { mode: 'bypass' | 'lowpass' | 'highpass'; frequency: number; q: number }`
  - `pitchRateFromPercent(percent: number): number`
  - `computeBeatSyncRatio(deckBpm: number, targetBpm: number): number`
  - `DeckKernel` pure-TS playback/WSOLA/loop/scratch/slip-mode kernel shared/mirrored with `public/worklets/deck-processor.js`.

- [ ] **Step 1 (RED):** Write `src/audio/dspMath.test.ts` covering crossfader curves (`smooth`, `power`, `cut`, `reverse`), EQ kill/dB curve, bipolar filter mapping, pitch ratio clamping, and beat sync math. Run `npx vitest run src/audio/dspMath.test.ts` -> verify FAIL.
- [ ] **Step 2 (GREEN):** Implement `src/audio/types.ts` and `src/audio/dspMath.ts`. Run tests -> verify PASS.
- [ ] **Step 3 (RED):** Write `src/audio/deckKernel.test.ts` testing sample playback advance, loop wrapping `[loopStart, loopEnd)`, slip-mode ghost playhead catching up on release, scratch velocity scrubbing, and WSOLA Key Lock buffer framing. Run -> verify FAIL.
- [ ] **Step 4 (GREEN):** Implement `src/audio/deckKernel.ts` and `public/worklets/deck-processor.js` implementing the AudioWorkletProcessor with those exact behaviors. Run tests -> verify PASS.
- [ ] **Step 5:** Commit.

---

### Task 3: Web Audio Graph, Cue Routing (`setSinkId` / Split-Mono / 4ch), FX Rack, Sampler & Mix Recorder

**Files:**
- Create: `src/audio/fxUnit.ts`
- Create: `src/audio/sampler.ts`
- Create: `src/audio/recorder.ts`
- Create: `src/audio/audioEngine.ts`
- Create: `src/audio/audioEngine.test.ts`

**Interfaces:**
- Produces:
  - `FreeDeckAudioEngine` managing `AudioContext`, Deck A & B channels (Trim, 3-band EQ + Kill, Bipolar Filter, FX Insert, Channel Fader, PFL Cue), Crossfader, Master Limiter, VU metering, `setRoutingMode(mode, cueDeviceId?)` (`'standard' | 'dual-device' | 'split-mono' | 'four-channel'`), 4-pad `SamplerBank`, and `MixRecorder` (`start()`, `stop(): Promise<Blob>`, WAV encoder `encodeWavFromChannels()`).

- [ ] **Step 1 (RED):** Write `src/audio/audioEngine.test.ts` testing WAV PCM encoding (`encodeWavFromChannels`), routing mode switching (`standard`, `split-mono` channel merger wiring, `dual-device` `setSinkId` delegation), FX parameter clamping, and deck state updates against a mocked Web Audio graph. Run -> verify FAIL.
- [ ] **Step 2 (GREEN):** Implement `fxUnit.ts`, `sampler.ts`, `recorder.ts`, and `audioEngine.ts`. Run tests -> verify PASS.
- [ ] **Step 3:** Commit.

---

### Task 4: Track Analyzer (RGB Waveform, BPM, Beatgrid, Camelot Key) & Local Library Store

**Files:**
- Create: `src/analysis/trackAnalyzer.ts`
- Create: `src/analysis/trackAnalyzer.test.ts`
- Create: `src/analysis/analysisWorker.ts`
- Create: `src/library/fileAccess.ts`
- Create: `src/library/libraryStore.ts`
- Create: `src/library/library.test.ts`

**Interfaces:**
- Produces:
  - `analyzeAudioPcm(channels: Float32Array[], sampleRate: number): TrackAnalysis` (returns `bpm`, `beatOffsetSec`, `camelotKey`, `musicalKey`, `durationSec`, `waveformPeaks`: `{ low: Uint8Array; mid: Uint8Array; high: Uint8Array }`)
  - `parseTrackFilename(filename: string): { title: string; artist: string }`
  - `LibraryStore` (IndexedDB persistence for tracks, hot cues, saved loops, and directory handles with in-memory fallback for environments without IndexedDB)
  - `scanDirectoryHandle(handle)` + `filesFromDropOrInput(fileList)`

- [ ] **Step 1 (RED):** Write `src/analysis/trackAnalyzer.test.ts` synthesizing a 120 BPM click track + 440Hz/80Hz test signal and asserting accurate BPM detection (~120 BPM), non-zero low/mid/high waveform energy separation, and valid Camelot key output. Run -> verify FAIL.
- [ ] **Step 2 (GREEN):** Implement `trackAnalyzer.ts` and `analysisWorker.ts`. Run tests -> verify PASS.
- [ ] **Step 3 (RED):** Write `src/library/library.test.ts` testing filename metadata parsing (`Artist - Track.mp3`), audio file filtering, sorting/searching, and Hot Cue / Loop persistence in `LibraryStore`. Run -> verify FAIL.
- [ ] **Step 4 (GREEN):** Implement `fileAccess.ts` and `libraryStore.ts`. Run tests -> verify PASS.
- [ ] **Step 5:** Commit.

---

### Task 5: Keyboard Shortcut Engine & Interactive DJ Hardware Components

**Files:**
- Create: `src/keyboard/shortcuts.ts`
- Create: `src/keyboard/shortcuts.test.ts`
- Create: `src/components/RotaryKnob.tsx`
- Create: `src/components/VerticalFader.tsx`
- Create: `src/components/JogWheel.tsx`
- Create: `src/components/WaveformSection.tsx`
- Create: `src/components/DeckPanel.tsx`
- Create: `src/components/MixerPanel.tsx`
- Create: `src/components/LibraryDrawer.tsx`
- Create: `src/components/AudioSettingsModal.tsx`
- Create: `src/components/ShortcutModal.tsx`
- Create: `src/components/HeaderBar.tsx`
- Modify: `src/App.tsx`, `src/index.css`

**Interfaces:**
- Produces:
  - `DEFAULT_SHORTCUTS`, `loadShortcuts()`, `saveShortcuts()`, `matchShortcutEvent(e, bindings)` with input-element suppression and custom key remapping.
  - Complete tactile dark studio DJ UI with mouse drag/wheel/Shift-fine-tune/double-click-reset on all knobs & faders, 60fps Canvas 2D RGB waveforms & spinning jog platters, 8 Hot Cues, Auto-Loops, Beat Jump, 3-band EQ + Kills, Bipolar Filter, Crossfader + Curve/Hamster, PFL Cueing + Audio Routing Modal, FX Rack, 4-Pad Sampler, Mix Recorder, Local Crate Browser, and PWA Install prompt.

- [ ] **Step 1 (RED):** Write `src/keyboard/shortcuts.test.ts` testing default bindings for Deck A, Deck B, Mixer Crossfader, input-field suppression (`<input>` target ignored), and custom remapping persistence. Run -> verify FAIL.
- [ ] **Step 2 (GREEN):** Implement `src/keyboard/shortcuts.ts`. Run tests -> verify PASS.
- [ ] **Step 3:** Build `RotaryKnob.tsx`, `VerticalFader.tsx`, `JogWheel.tsx`, `WaveformSection.tsx`, `DeckPanel.tsx`, `MixerPanel.tsx`, `LibraryDrawer.tsx`, `AudioSettingsModal.tsx`, `ShortcutModal.tsx`, `HeaderBar.tsx`, and wire the full studio in `App.tsx` + `src/index.css`.
- [ ] **Step 4 (RED/GREEN):** Write UI & integration tests in `src/App.test.tsx` verifying Deck A/B controls, Hot Cue & EQ Kill interaction, Keyboard shortcuts (`Space` / `Q` / `P` / `?` modal), Audio Settings routing modal, and Library search/filter. Run `npm test` -> verify PASS.
- [ ] **Step 5:** Commit.

---

### Task 6: Final Whole-App Verification, PWA Audit & Cloudflare Packaging Check

**Files:**
- Verify: `wrangler.jsonc`, `vite.config.ts`, `dist/`

- [ ] **Step 1:** Run `npm run typecheck` -> 0 errors.
- [ ] **Step 2:** Run `npm test` -> all tests pass, 0 skipped.
- [ ] **Step 3:** Run `npm run build` -> verify `dist/index.html`, `dist/manifest.webmanifest`, `dist/sw.js`, `dist/worklets/deck-processor.js` are all present and precached.
- [ ] **Step 4:** Perform live runtime check via `vite preview` + headless browser / browser subagent (if available) or curl asset checks, verifying zero runtime errors and interactive rendering.
- [ ] **Step 5:** Review entire codebase against spec & Review Focus checklist, commit any final fixes, and present clear deployment instructions (`npx wrangler deploy` / Cloudflare Workers Static Assets).
