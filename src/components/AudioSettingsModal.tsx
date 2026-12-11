import React, { useEffect, useState } from 'react';
import { X, Headphones } from 'lucide-react';
import type { CueRoutingMode } from '../audio/types';

interface AudioSettingsModalProps {
  open: boolean;
  routingMode: CueRoutingMode;
  cueDeviceId: string;
  maxOutputChannels: number;
  onClose: () => void;
  onApplyRouting: (mode: CueRoutingMode, deviceId: string) => void;
}

export const AudioSettingsModal: React.FC<AudioSettingsModalProps> = ({
  open,
  routingMode,
  cueDeviceId,
  maxOutputChannels,
  onClose,
  onApplyRouting,
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMode, setSelectedMode] = useState<CueRoutingMode>(routingMode);
  const [selectedDevice, setSelectedDevice] = useState(cueDeviceId);
  const [permError, setPermError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedMode(routingMode);
    setSelectedDevice(cueDeviceId);
  }, [cueDeviceId, routingMode, open]);

  useEffect(() => {
    if (!open || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        setDevices(list.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const supportsDualSink =
    typeof HTMLMediaElement !== 'undefined' &&
    'setSinkId' in HTMLMediaElement.prototype;

  const requestOutputDevices = async () => {
    setPermError(null);
    try {
      const md = navigator.mediaDevices as MediaDevices & {
        selectAudioOutput?: () => Promise<MediaDeviceInfo>;
      };
      if (typeof md.selectAudioOutput === 'function') {
        const picked = await md.selectAudioOutput();
        setSelectedDevice(picked.deviceId);
        const list = await navigator.mediaDevices.enumerateDevices();
        setDevices(list.filter((d) => d.kind === 'audiooutput'));
      } else {
        const list = await navigator.mediaDevices.enumerateDevices();
        setDevices(list.filter((d) => d.kind === 'audiooutput'));
      }
    } catch (err) {
      setPermError(err instanceof Error ? err.message : 'Unable to enumerate audio outputs');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Audio Routing Settings">
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title-row">
            <Headphones size={18} />
            <h2>Audio &amp; Headphone Cue Routing</h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="routing-options">
            <label className={`routing-card ${selectedMode === 'standard' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="routingMode"
                checked={selectedMode === 'standard'}
                onChange={() => setSelectedMode('standard')}
              />
              <div>
                <strong>Standard Stereo (Default)</strong>
                <p>Master stereo output on your main speakers. Use Cue Mix knob to blend PFL cueing.</p>
              </div>
            </label>

            <label className={`routing-card ${selectedMode === 'dual-device' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="routingMode"
                disabled={!supportsDualSink}
                checked={selectedMode === 'dual-device'}
                onChange={() => setSelectedMode('dual-device')}
              />
              <div>
                <strong>Dual-Device Routing (`setSinkId`){!supportsDualSink ? ' — Chrome/Edge only' : ''}</strong>
                <p>Send Master to main speakers and Headphone Cue to a second USB/jack audio output.</p>
              </div>
            </label>

            {selectedMode === 'dual-device' && (
              <div className="device-picker-box">
                <select
                  aria-label="Cue Output Device"
                  value={selectedDevice}
                  onChange={(e) => setSelectedDevice(e.target.value)}
                >
                  <option value="">Default Output</option>
                  {devices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Audio Output ${idx + 1}`}
                    </option>
                  ))}
                </select>
                <button type="button" className="mini-btn" onClick={requestOutputDevices}>
                  Detect Outputs
                </button>
                {permError && <p className="text-danger">{permError}</p>}
              </div>
            )}

            <label className={`routing-card ${selectedMode === 'split-mono' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="routingMode"
                checked={selectedMode === 'split-mono'}
                onChange={() => setSelectedMode('split-mono')}
              />
              <div>
                <strong>Split-Mono DJ Cable (Zero Latency)</strong>
                <p>Left channel = Mono Master (Speakers), Right channel = Mono Cue (Headphones).</p>
              </div>
            </label>

            <label className={`routing-card ${selectedMode === 'four-channel' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="routingMode"
                disabled={maxOutputChannels < 4}
                checked={selectedMode === 'four-channel'}
                onChange={() => setSelectedMode('four-channel')}
              />
              <div>
                <strong>
                  4-Channel USB Audio Interface ({maxOutputChannels} channels detected)
                </strong>
                <p>Stereo Master on channels 1–2, Stereo Headphone Cue on channels 3–4.</p>
              </div>
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="action-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="action-btn primary"
            onClick={() => {
              onApplyRouting(selectedMode, selectedDevice);
              onClose();
            }}
          >
            Apply Audio Routing
          </button>
        </div>
      </div>
    </div>
  );
};
