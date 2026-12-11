# FreeDeck DJ

A completely free, zero-paywall, offline-capable DJ studio & mixer Progressive Web App (PWA) hosted on Cloudflare Pages (`https://freedeck-dj.pages.dev`).

All audio decoding, DSP, track analysis, and crate storage run 100% locally in your browser—no accounts, no uploads, and no backend servers.

## Features

- **Dual Pro Decks (A & B):** Play/Pause, momentary Cue (CUP), Beat Sync (tempo + phase alignment), Master Tempo / Key Lock (WSOLA time-stretching inside `AudioWorklet`), Pitch Fader (`±8%` / `±16%` / `±50%`), Pitch Bend, Vinyl Scratch & Slip Mode jog platters.
- **60fps RGB Waveforms & Beatgrids:** Bass/Mid/High frequency-colored scrolling waveforms, full-track overview seek bar, beatgrid markers, Hot Cue flags, and a live Beat Phase Alignment meter.
- **8 Hot Cues, Loops & Beat Jump:** Set/jump/clear 8 color-coded Hot Cues (persisted in IndexedDB), Auto-Loop (`1/2` to `16` beats), Manual Loop In/Out/Exit, Halve/Double (`÷2`/`×2`), and Beat Jump (`-4`/`-1`/`+1`/`+4`).
- **2-Channel Pro Mixer & FX:** Trim, 3-band EQ with Kill switches, Bipolar LP/HP Filter, Crossfader (`Smooth` / `Power` / `Cut` curves + Reverse/Hamster), Master Limiter, Stereo VU meters, per-deck beat-synced FX (`Delay`, `Reverb`, `Flanger`, `Lo-Fi Filter`), 4-slot Sampler, and local Master Mix Recorder.
- **Headphone Cue Routing Workarounds:** Standard Stereo, Dual-Device (`setSinkId`), Split-Mono DJ Cable (`Left = Master`, `Right = Cue`), and 4-Channel USB Audio Interface support.
- **Local PC Music Library:** Mount local folders with the File System Access API, drag & drop audio files, search/sort by Title, Artist, BPM, or Camelot Key, or test immediately with **Load Demo Beats**.
- **Mouse & Keyboard Parity:** Vertical drag + `Shift` fine-tune + double-click reset on all knobs/faders, plus full non-overlapping QWERTY shortcuts with an interactive key remapper (`?`).

## Development

```bash
npm install
npm run dev       # Local dev server
npm test          # Run Vitest unit & UI tests
npm run typecheck # TypeScript strict check
npm run build     # Production PWA build into dist/
```

## Deploy to Cloudflare Pages

```bash
npm run build
npx wrangler pages deploy dist --project-name freedeck-dj --branch main
```
