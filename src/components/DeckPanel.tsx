import React, { useState } from 'react';
import { Play, Pause, RotateCcw, Lock, Disc, Upload, Repeat, Sparkles } from 'lucide-react';
import type { DeckId, DeckState, FxType, PitchRange } from '../audio/types';
import { JogWheel } from './JogWheel';
import { RotaryKnob } from './RotaryKnob';
import { VerticalFader } from './VerticalFader';

interface DeckPanelProps {
  deck: DeckState;
  isFocused: boolean;
  onFocus: () => void;
  onLoadFile: (file: File) => void;
  onPlayPause: () => void;
  onCuePress: () => void;
  onCueRelease: () => void;
  onSync: () => void;
  onPitchChange: (percent: number) => void;
  onPitchRangeChange: (range: PitchRange) => void;
  onPitchBend: (mult: number) => void;
  onToggleKeyLock: () => void;
  onToggleVinyl: () => void;
  onToggleSlip: () => void;
  onScratch: (active: boolean, velocity: number) => void;
  onHotCueTrigger: (index: number, shiftDelete: boolean) => void;
  onAutoLoop: (beats: number) => void;
  onLoopHalveDouble: (factor: 0.5 | 2) => void;
  onLoopIn: () => void;
  onLoopOut: () => void;
  onLoopExit: () => void;
  onBeatJump: (beats: number) => void;
  onFxChange: (patch: { enabled?: boolean; type?: FxType; mix?: number; beatDivision?: number }) => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

const HOT_CUE_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

export const DeckPanel: React.FC<DeckPanelProps> = ({
  deck,
  isFocused,
  onFocus,
  onLoadFile,
  onPlayPause,
  onCuePress,
  onCueRelease,
  onSync,
  onPitchChange,
  onPitchRangeChange,
  onPitchBend,
  onToggleKeyLock,
  onToggleVinyl,
  onToggleSlip,
  onScratch,
  onHotCueTrigger,
  onAutoLoop,
  onLoopHalveDouble,
  onLoopIn,
  onLoopOut,
  onLoopExit,
  onBeatJump,
  onFxChange,
}) => {
  const [showRemaining, setShowRemaining] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const accent = deck.id === 'A' ? '#06b6d4' : '#f97316';
  const playbackRate = 1 + deck.pitchPercent / 100;

  const displayTime = showRemaining
    ? `-${formatTime(Math.max(0, deck.durationSec - deck.positionSec))}`
    : formatTime(deck.positionSec);

  const cycleRange = () => {
    const next: PitchRange = deck.pitchRange === 8 ? 16 : deck.pitchRange === 16 ? 50 : 8;
    onPitchRangeChange(next);
  };

  return (
    <section
      data-testid={`deck-${deck.id}`}
      className={`deck-panel deck-${deck.id.toLowerCase()} ${isFocused ? 'is-focused' : ''} ${isDragOver ? 'is-dragover' : ''}`}
      onMouseDown={onFocus}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onLoadFile(file);
      }}
    >
      {/* Header / Track Readout */}
      <div className="deck-header">
        <div className="deck-badge" style={{ background: accent }}>
          {deck.id}
        </div>
        <div className="deck-title-box">
          <div className="deck-title" title={deck.track?.title ?? 'Empty Deck'}>
            {deck.isLoading ? 'Decoding & analyzing...' : deck.track?.title ?? 'No Track Loaded'}
          </div>
          <div className="deck-artist">
            {deck.track ? `${deck.track.artist} • ${deck.track.camelotKey} (${deck.track.musicalKey})` : 'Drop audio file or load from Crate'}
          </div>
        </div>
        <label className="load-file-btn" title={`Load local audio file to Deck ${deck.id}`}>
          <Upload size={14} />
          <span>Load</span>
          <input
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onLoadFile(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {deck.error && (
        <div className="deck-error" role="alert">
          {deck.error}
        </div>
      )}

      {/* Telemetry Row */}
      <div className="deck-telemetry">
        <button
          type="button"
          className="time-readout"
          onClick={() => setShowRemaining((r) => !r)}
          title="Click to toggle Elapsed / Remaining time"
        >
          {displayTime}
        </button>
        <div className="bpm-readout">
          <span className="bpm-val">{deck.effectiveBpm.toFixed(1)}</span>
          <span className="bpm-sub">BPM ({deck.pitchPercent >= 0 ? '+' : ''}{deck.pitchPercent.toFixed(1)}%)</span>
        </div>
        <div className="mode-pills">
          <button
            type="button"
            className={`pill-btn ${deck.vinylMode ? 'active' : ''}`}
            onClick={onToggleVinyl}
            title="Vinyl Scratch Mode"
          >
            <Disc size={12} /> VINYL
          </button>
          <button
            type="button"
            className={`pill-btn ${deck.slipMode ? 'active-amber' : ''}`}
            onClick={onToggleSlip}
            title="Slip Mode (ghost playhead continues while scratching/looping)"
          >
            SLIP
          </button>
          <button
            type="button"
            className={`pill-btn ${deck.keyLock ? 'active' : ''}`}
            onClick={onToggleKeyLock}
            title="Master Tempo / Key Lock"
          >
            <Lock size={12} /> KEY
          </button>
        </div>
      </div>

      {/* Platter + Pitch Section */}
      <div className="deck-center">
        <JogWheel
          deckId={deck.id as DeckId}
          isPlaying={deck.isPlaying}
          positionSec={deck.positionSec}
          durationSec={deck.durationSec}
          playbackRate={playbackRate}
          vinylMode={deck.vinylMode}
          slipMode={deck.slipMode}
          accentColor={accent}
          onScratch={onScratch}
          onPitchBend={onPitchBend}
        />

        <div className="pitch-column">
          <div className="pitch-controls-top">
            <button type="button" className="mini-btn" onClick={cycleRange} title="Cycle Tempo Range">
              ±{deck.pitchRange}%
            </button>
            <div className="bend-group">
              <button
                type="button"
                className="mini-btn"
                onMouseDown={() => onPitchBend(0.96)}
                onMouseUp={() => onPitchBend(1)}
                onMouseLeave={() => onPitchBend(1)}
                title="Pitch Bend -"
              >
                -
              </button>
              <button
                type="button"
                className="mini-btn"
                onMouseDown={() => onPitchBend(1.04)}
                onMouseUp={() => onPitchBend(1)}
                onMouseLeave={() => onPitchBend(1)}
                title="Pitch Bend +"
              >
                +
              </button>
            </div>
          </div>

          <VerticalFader
            label="TEMPO"
            value={deck.pitchPercent}
            min={-deck.pitchRange}
            max={deck.pitchRange}
            defaultValue={0}
            inverted
            centerDetent
            accentColor={accent}
            height={118}
            onChange={onPitchChange}
          />
        </div>
      </div>

      {/* Transport Row */}
      <div className="transport-row">
        <button
          type="button"
          className={`transport-btn play-btn ${deck.isPlaying ? 'playing' : ''}`}
          onClick={onPlayPause}
          aria-label={`Deck ${deck.id} Play Pause`}
        >
          {deck.isPlaying ? <Pause size={18} /> : <Play size={18} />}
          <span>{deck.isPlaying ? 'PAUSE' : 'PLAY'}</span>
          <kbd>{deck.id === 'A' ? 'Q' : 'P'}</kbd>
        </button>

        <button
          type="button"
          className="transport-btn cue-btn"
          onMouseDown={onCuePress}
          onMouseUp={onCueRelease}
          onMouseLeave={onCueRelease}
          aria-label={`Deck ${deck.id} Cue`}
        >
          <RotateCcw size={16} />
          <span>CUE</span>
          <kbd>{deck.id === 'A' ? 'W' : 'O'}</kbd>
        </button>

        <button
          type="button"
          className="transport-btn sync-btn"
          onClick={onSync}
          aria-label={`Deck ${deck.id} Sync`}
        >
          <span>SYNC</span>
          <kbd>{deck.id === 'A' ? 'E' : 'I'}</kbd>
        </button>
      </div>

      {/* 8 Hot Cue Pads */}
      <div className="pads-header">
        <span>HOT CUES</span>
        <span className="hint-muted">Click: Set / Jump • Shift+Click: Clear</span>
      </div>
      <div className="hotcue-grid">
        {Array.from({ length: 8 }).map((_, idx) => {
          const cue = deck.hotCues[idx];
          const color = cue?.color ?? HOT_CUE_COLORS[idx];
          return (
            <button
              key={idx}
              type="button"
              className={`hotcue-pad ${cue ? 'is-set' : ''}`}
              style={
                cue
                  ? { borderColor: color, background: `${color}28`, color: '#f8fafc' }
                  : { borderColor: 'rgba(148,163,184,0.2)' }
              }
              onClick={(e) => onHotCueTrigger(idx, e.shiftKey)}
              onContextMenu={(e) => {
                e.preventDefault();
                onHotCueTrigger(idx, true);
              }}
              title={
                cue
                  ? `Hot Cue ${idx + 1} (${formatTime(cue.timeSec)}) — Shift+Click or Right-click to clear`
                  : `Set Hot Cue ${idx + 1}`
              }
            >
              <span className="pad-num">{idx + 1}</span>
              <span className="pad-time">{cue ? formatTime(cue.timeSec).slice(0, 5) : 'EMPTY'}</span>
            </button>
          );
        })}
      </div>

      {/* Loop & Beat Jump */}
      <div className="loop-section">
        <div className="loop-row">
          <Repeat size={13} className="text-slate-400" />
          {[0.5, 1, 2, 4, 8, 16].map((beats) => {
            const active = deck.loop.active && deck.loop.beats === beats;
            return (
              <button
                key={beats}
                type="button"
                className={`loop-btn ${active ? 'active' : ''}`}
                onClick={() => onAutoLoop(beats)}
              >
                {beats < 1 ? `1/${1 / beats}` : beats}
              </button>
            );
          })}
          <button type="button" className="loop-btn" onClick={() => onLoopHalveDouble(0.5)} title="Halve Loop">
            ÷2
          </button>
          <button type="button" className="loop-btn" onClick={() => onLoopHalveDouble(2)} title="Double Loop">
            ×2
          </button>
        </div>

        <div className="loop-row">
          <button type="button" className="mini-btn" onClick={onLoopIn}>
            IN
          </button>
          <button type="button" className="mini-btn" onClick={onLoopOut}>
            OUT
          </button>
          <button
            type="button"
            className={`mini-btn ${deck.loop.active ? 'active-green' : ''}`}
            onClick={onLoopExit}
          >
            EXIT
          </button>
          <span className="divider-v" />
          {[-4, -1, 1, 4].map((jump) => (
            <button
              key={jump}
              type="button"
              className="mini-btn"
              onClick={() => onBeatJump(jump)}
              title={`Beat Jump ${jump > 0 ? '+' : ''}${jump} beats`}
            >
              {jump > 0 ? `+${jump}` : jump}
            </button>
          ))}
        </div>
      </div>

      {/* Deck FX Strip */}
      <div className="fx-strip">
        <button
          type="button"
          className={`fx-power-btn ${deck.fxEnabled ? 'active' : ''}`}
          onClick={() => onFxChange({ enabled: !deck.fxEnabled })}
        >
          <Sparkles size={13} />
          FX {deck.fxEnabled ? 'ON' : 'OFF'}
        </button>

        <select
          aria-label={`Deck ${deck.id} FX Type`}
          className="fx-select"
          value={deck.fxType}
          onChange={(e) => onFxChange({ type: e.target.value as FxType })}
        >
          <option value="delay">Echo / Delay</option>
          <option value="reverb">Space Reverb</option>
          <option value="flanger">Jet Flanger</option>
          <option value="crush">Lo-Fi Filter</option>
        </select>

        <select
          aria-label={`Deck ${deck.id} FX Beat Division`}
          className="fx-select"
          value={deck.fxBeatDivision}
          onChange={(e) => onFxChange({ beatDivision: Number(e.target.value) })}
        >
          <option value={0.25}>1/4 Beat</option>
          <option value={0.5}>1/2 Beat</option>
          <option value={1}>1 Beat</option>
          <option value={2}>2 Beats</option>
        </select>

        <RotaryKnob
          label="WET/DRY"
          value={deck.fxMix}
          min={0}
          max={1}
          defaultValue={0.35}
          size={36}
          accentColor={accent}
          onChange={(mix) => onFxChange({ mix })}
        />
      </div>
    </section>
  );
};
