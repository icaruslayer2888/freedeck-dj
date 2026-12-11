import React from 'react';
import { Headphones, Volume2 } from 'lucide-react';
import type { CrossfaderCurve, DeckId, DeckState, MixerState, SamplePad } from '../audio/types';
import { RotaryKnob } from './RotaryKnob';
import { VerticalFader } from './VerticalFader';

interface MixerPanelProps {
  deckA: DeckState;
  deckB: DeckState;
  mixer: MixerState;
  samplerPads: SamplePad[];
  onTrimChange: (deckId: DeckId, val: number) => void;
  onEqChange: (deckId: DeckId, band: 'high' | 'mid' | 'low', val: number) => void;
  onEqKillToggle: (deckId: DeckId, band: 'high' | 'mid' | 'low') => void;
  onFilterChange: (deckId: DeckId, val: number) => void;
  onFaderChange: (deckId: DeckId, val: number) => void;
  onPflToggle: (deckId: DeckId) => void;
  onCrossfaderChange: (val: number) => void;
  onCrossfaderCurveChange: (curve: CrossfaderCurve) => void;
  onCrossfaderReverseToggle: () => void;
  onMasterVolumeChange: (val: number) => void;
  onCueVolumeChange: (val: number) => void;
  onCueMixChange: (val: number) => void;
  onTriggerPad: (index: number) => void;
}

const VuMeter: React.FC<{ level: number; label?: string }> = ({ level, label }) => {
  const segments = 12;
  const activeCount = Math.round(Math.min(1, Math.max(0, level * 1.35)) * segments);
  return (
    <div className="vu-meter" aria-label={label ?? 'VU Meter'}>
      {Array.from({ length: segments }).map((_, i) => {
        const idxFromBottom = segments - 1 - i;
        const lit = idxFromBottom < activeCount;
        const color =
          idxFromBottom >= 10 ? '#ef4444' : idxFromBottom >= 7 ? '#f59e0b' : '#10b981';
        return (
          <div
            key={i}
            className="vu-seg"
            style={{ background: lit ? color : 'rgba(148,163,184,0.14)' }}
          />
        );
      })}
    </div>
  );
};

export const MixerPanel: React.FC<MixerPanelProps> = ({
  deckA,
  deckB,
  mixer,
  samplerPads,
  onTrimChange,
  onEqChange,
  onEqKillToggle,
  onFilterChange,
  onFaderChange,
  onPflToggle,
  onCrossfaderChange,
  onCrossfaderCurveChange,
  onCrossfaderReverseToggle,
  onMasterVolumeChange,
  onCueVolumeChange,
  onCueMixChange,
  onTriggerPad,
}) => {
  const renderChannelStrip = (deck: DeckState, color: string) => (
    <div className="channel-strip" key={deck.id}>
      <div className="channel-title" style={{ color }}>
        CH {deck.id}
      </div>

      <RotaryKnob
        label="TRIM"
        value={deck.trim}
        min={0}
        max={1}
        defaultValue={0.5}
        accentColor={color}
        size={40}
        onChange={(v) => onTrimChange(deck.id, v)}
      />

      {/* 3-Band EQ + Kill Switches */}
      <div className="eq-block">
        <div className="eq-row">
          <RotaryKnob
            label="HIGH"
            value={deck.eqHigh}
            min={0}
            max={1}
            defaultValue={0.5}
            accentColor={color}
            size={40}
            onChange={(v) => onEqChange(deck.id, 'high', v)}
          />
          <button
            type="button"
            className={`kill-btn ${deck.killHigh ? 'active' : ''}`}
            onClick={() => onEqKillToggle(deck.id, 'high')}
            title="Kill High EQ"
          >
            K
          </button>
        </div>

        <div className="eq-row">
          <RotaryKnob
            label="MID"
            value={deck.eqMid}
            min={0}
            max={1}
            defaultValue={0.5}
            accentColor={color}
            size={40}
            onChange={(v) => onEqChange(deck.id, 'mid', v)}
          />
          <button
            type="button"
            className={`kill-btn ${deck.killMid ? 'active' : ''}`}
            onClick={() => onEqKillToggle(deck.id, 'mid')}
            title="Kill Mid EQ"
          >
            K
          </button>
        </div>

        <div className="eq-row">
          <RotaryKnob
            label="LOW"
            value={deck.eqLow}
            min={0}
            max={1}
            defaultValue={0.5}
            accentColor={color}
            size={40}
            onChange={(v) => onEqChange(deck.id, 'low', v)}
          />
          <button
            type="button"
            className={`kill-btn ${deck.killLow ? 'active' : ''}`}
            onClick={() => onEqKillToggle(deck.id, 'low')}
            title="Kill Low EQ"
          >
            K
          </button>
        </div>
      </div>

      <RotaryKnob
        label="FILTER"
        value={deck.filter}
        min={-1}
        max={1}
        defaultValue={0}
        bipolar
        accentColor="#a855f7"
        size={42}
        formatValue={(v) =>
          Math.abs(v) < 0.03 ? 'OFF' : v < 0 ? `LPF ${Math.round(Math.abs(v) * 100)}%` : `HPF ${Math.round(v * 100)}%`
        }
        onChange={(v) => onFilterChange(deck.id, v)}
      />

      <button
        type="button"
        className={`pfl-btn ${deck.pflCue ? 'active' : ''}`}
        onClick={() => onPflToggle(deck.id)}
        title={`Send Deck ${deck.id} to Headphone Cue`}
      >
        <Headphones size={13} />
        CUE {deck.id}
      </button>

      <div className="fader-and-vu">
        <VerticalFader
          label={`VOL ${deck.id}`}
          value={deck.fader}
          min={0}
          max={1}
          defaultValue={1}
          accentColor={color}
          height={98}
          onChange={(v) => onFaderChange(deck.id, v)}
        />
        <VuMeter level={deck.vuLevel} label={`Channel ${deck.id} VU`} />
      </div>
    </div>
  );

  return (
    <section data-testid="mixer-panel" className="mixer-panel" aria-label="2-Channel DJ Mixer">
      {/* Master & Headphone Cue Section */}
      <div className="mixer-top-row">
        <RotaryKnob
          label="MASTER"
          value={mixer.masterVolume}
          min={0}
          max={1}
          defaultValue={0.85}
          accentColor="#10b981"
          size={42}
          onChange={onMasterVolumeChange}
        />

        <div className="master-vu-pair" title="Master Stereo L/R Level">
          <Volume2 size={12} className="text-slate-400" />
          <div className="vu-pair-bars">
            <VuMeter level={mixer.masterVuL} label="Master Left VU" />
            <VuMeter level={mixer.masterVuR} label="Master Right VU" />
          </div>
        </div>

        <RotaryKnob
          label="CUE MIX"
          value={mixer.cueMix}
          min={0}
          max={1}
          defaultValue={0.25}
          accentColor="#38bdf8"
          size={38}
          formatValue={(v) => `${Math.round((1 - v) * 100)}C / ${Math.round(v * 100)}M`}
          onChange={onCueMixChange}
        />

        <RotaryKnob
          label="CUE VOL"
          value={mixer.cueVolume}
          min={0}
          max={1}
          defaultValue={0.8}
          accentColor="#38bdf8"
          size={38}
          onChange={onCueVolumeChange}
        />
      </div>

      {/* Dual Channel Strips */}
      <div className="channels-grid">
        {renderChannelStrip(deckA, '#06b6d4')}
        {renderChannelStrip(deckB, '#f97316')}
      </div>

      {/* Crossfader Section */}
      <div className="crossfader-box">
        <div className="crossfader-controls">
          <div className="curve-group" role="group" aria-label="Crossfader Curve">
            {(['smooth', 'power', 'cut'] as CrossfaderCurve[]).map((curve) => (
              <button
                key={curve}
                type="button"
                className={`mini-btn ${mixer.crossfaderCurve === curve ? 'active' : ''}`}
                onClick={() => onCrossfaderCurveChange(curve)}
              >
                {curve.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`mini-btn ${mixer.crossfaderReverse ? 'active-amber' : ''}`}
            onClick={onCrossfaderReverseToggle}
            title="Reverse (Hamster) Crossfader"
          >
            REV
          </button>
        </div>

        <div className="crossfader-slider-wrap">
          <span className="cf-end">A</span>
          <input
            type="range"
            aria-label="Crossfader"
            className="crossfader-input"
            min={-1}
            max={1}
            step={0.01}
            value={mixer.crossfader}
            onChange={(e) => onCrossfaderChange(Number(e.target.value))}
            onDoubleClick={() => onCrossfaderChange(0)}
          />
          <span className="cf-end">B</span>
        </div>
      </div>

      {/* Compact 4-Slot Sampler Bank */}
      <div className="sampler-box">
        <div className="pads-header">
          <span>SAMPLER</span>
          <span className="hint-muted">Keys V / B / N / M</span>
        </div>
        <div className="sampler-grid">
          {samplerPads.map((pad) => (
            <button
              key={pad.index}
              type="button"
              className={`sampler-pad ${pad.isPlaying ? 'playing' : ''}`}
              style={{ borderColor: pad.color }}
              onClick={() => onTriggerPad(pad.index)}
            >
              {pad.name}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
