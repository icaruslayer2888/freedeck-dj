import React from 'react';
import { Disc3, Keyboard, Headphones, CircleDot, Download } from 'lucide-react';
import type { CueRoutingMode } from '../audio/types';

interface HeaderBarProps {
  routingMode: CueRoutingMode;
  isRecording: boolean;
  recordingDurationSec: number;
  canInstallPwa: boolean;
  onToggleRecord: () => void;
  onOpenAudioSettings: () => void;
  onOpenShortcuts: () => void;
  onInstallPwa: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  routingMode,
  isRecording,
  recordingDurationSec,
  canInstallPwa,
  onToggleRecord,
  onOpenAudioSettings,
  onOpenShortcuts,
  onInstallPwa,
}) => {
  const mins = Math.floor(recordingDurationSec / 60);
  const secs = Math.floor(recordingDurationSec % 60);

  const routingBadge =
    routingMode === 'dual-device'
      ? 'Dual Output'
      : routingMode === 'split-mono'
        ? 'Split-Mono Cue'
        : routingMode === 'four-channel'
          ? '4-Ch Interface'
          : 'Standard Stereo';

  return (
    <header className="header-bar">
      <div className="brand-group">
        <Disc3 size={22} className="brand-icon" />
        <div>
          <h1 className="brand-title">FreeDeck DJ</h1>
          <span className="brand-subtitle">100% Free Local Web Studio • Zero Paywalls</span>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className={`hdr-btn ${isRecording ? 'is-recording' : ''}`}
          onClick={onToggleRecord}
          title="Record Master Mix locally to your PC"
        >
          <CircleDot size={14} />
          {isRecording
            ? `REC ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
            : 'Record Mix'}
        </button>

        <button
          type="button"
          className="hdr-btn"
          onClick={onOpenAudioSettings}
          title="Configure Headphone Cue Audio Routing"
        >
          <Headphones size={14} />
          <span>Audio: {routingBadge}</span>
        </button>

        <button
          type="button"
          className="hdr-btn"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts & Custom Mapper (?)"
        >
          <Keyboard size={14} />
          <span>Shortcuts (?)</span>
        </button>

        {canInstallPwa && (
          <button type="button" className="hdr-btn install-btn" onClick={onInstallPwa}>
            <Download size={14} />
            <span>Install App</span>
          </button>
        )}
      </div>
    </header>
  );
};
