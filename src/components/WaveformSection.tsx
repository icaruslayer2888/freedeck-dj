import React, { useEffect, useRef, useState } from 'react';
import type { DeckState } from '../audio/types';

interface WaveformSectionProps {
  deckA: DeckState;
  deckB: DeckState;
  onSeek: (deckId: 'A' | 'B', seconds: number) => void;
}

function drawScrollingWaveform(
  canvas: HTMLCanvasElement,
  deck: DeckState,
  accent: string,
  zoomSeconds: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 72;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Background grid
  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, w, h);
  const midY = h / 2;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(w, midY);
  ctx.stroke();

  const peaks = deck.track?.waveform;
  const playheadX = w * 0.35;
  const pxPerSec = w / zoomSeconds;
  const startSec = deck.positionSec - playheadX / pxPerSec;
  const endSec = startSec + zoomSeconds;

  // Active loop highlight
  if (deck.loop.active && deck.loop.startSec !== null && deck.loop.endSec !== null) {
    const lx1 = (deck.loop.startSec - startSec) * pxPerSec;
    const lx2 = (deck.loop.endSec - startSec) * pxPerSec;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fillRect(lx1, 0, Math.max(2, lx2 - lx1), h);
  }

  // Draw RGB frequency-colored waveform
  if (peaks && peaks.low.length > 0) {
    const bps = peaks.binsPerSecond;
    for (let x = 0; x < w; x += 2) {
      const t = startSec + x / pxPerSec;
      if (t < 0 || t >= deck.durationSec) continue;
      const bin = Math.min(peaks.low.length - 1, Math.max(0, Math.floor(t * bps)));
      const low = peaks.low[bin] / 255;
      const mid = peaks.mid[bin] / 255;
      const high = peaks.high[bin] / 255;
      const energy = Math.min(1, Math.max(low, mid * 0.9, high * 0.8));
      const amp = energy * (h * 0.44);

      const r = Math.min(255, Math.round(low * 255 + high * 140));
      const g = Math.min(255, Math.round(mid * 225 + high * 170));
      const b = Math.min(255, Math.round(high * 255 + mid * 150));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, midY - amp, 1.8, Math.max(2, amp * 2));
    }
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      deck.track ? 'Analyzing waveform...' : `Drop audio file or load from Crate -> Deck ${deck.id}`,
      w / 2,
      midY + 4,
    );
  }

  // Beatgrid ticks
  if (deck.track && deck.bpm > 0) {
    const beatDur = 60 / deck.bpm;
    const firstBeatIdx = Math.floor((startSec - deck.beatOffsetSec) / beatDur);
    const lastBeatIdx = Math.ceil((endSec - deck.beatOffsetSec) / beatDur);
    for (let b = firstBeatIdx; b <= lastBeatIdx; b++) {
      const bt = deck.beatOffsetSec + b * beatDur;
      if (bt < 0 || bt > deck.durationSec) continue;
      const bx = (bt - startSec) * pxPerSec;
      const isDownbeat = ((b % 4) + 4) % 4 === 0;
      ctx.strokeStyle = isDownbeat ? 'rgba(248, 250, 252, 0.45)' : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = isDownbeat ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, h);
      ctx.stroke();
    }
  }

  // Hot cue flags
  for (const cue of deck.hotCues) {
    if (!cue) continue;
    const cx = (cue.timeSec - startSec) * pxPerSec;
    if (cx < -10 || cx > w + 10) continue;
    ctx.strokeStyle = cue.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();
    ctx.fillStyle = cue.color;
    ctx.fillRect(cx, 0, 14, 13);
    ctx.fillStyle = '#090b10';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(cue.index + 1), cx + 4, 10);
  }

  // Center playhead cursor
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playheadX, 0);
  ctx.lineTo(playheadX, h);
  ctx.stroke();
}

function drawOverview(canvas: HTMLCanvasElement, deck: DeckState, accent: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 22;
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b0e16';
  ctx.fillRect(0, 0, w, h);

  const peaks = deck.track?.waveform;
  if (peaks && peaks.low.length > 0) {
    for (let x = 0; x < w; x++) {
      const bin = Math.min(peaks.low.length - 1, Math.floor((x / w) * peaks.low.length));
      const energy = Math.max(peaks.low[bin], peaks.mid[bin], peaks.high[bin]) / 255;
      const barH = Math.max(2, energy * (h - 4));
      const played = deck.durationSec > 0 && x / w <= deck.positionSec / deck.durationSec;
      ctx.fillStyle = played ? accent : 'rgba(148, 163, 184, 0.45)';
      ctx.fillRect(x, (h - barH) / 2, 1, barH);
    }
  }

  if (deck.durationSec > 0) {
    const px = (deck.positionSec / deck.durationSec) * w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 1, 0, 2, h);
  }
}

export const WaveformSection: React.FC<WaveformSectionProps> = ({ deckA, deckB, onSeek }) => {
  const waveARef = useRef<HTMLCanvasElement | null>(null);
  const waveBRef = useRef<HTMLCanvasElement | null>(null);
  const overARef = useRef<HTMLCanvasElement | null>(null);
  const overBRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomSeconds, setZoomSeconds] = useState(8);

  useEffect(() => {
    if (waveARef.current) drawScrollingWaveform(waveARef.current, deckA, '#06b6d4', zoomSeconds);
    if (waveBRef.current) drawScrollingWaveform(waveBRef.current, deckB, '#f97316', zoomSeconds);
    if (overARef.current) drawOverview(overARef.current, deckA, '#06b6d4');
    if (overBRef.current) drawOverview(overBRef.current, deckB, '#f97316');
  }, [deckA, deckB, zoomSeconds]);

  // Phase alignment calculation
  const phaseFor = (d: DeckState) => {
    if (!d.track || d.effectiveBpm <= 0) return 0;
    const beatLen = 60 / d.effectiveBpm;
    return (((d.positionSec - d.beatOffsetSec) / beatLen) % 1 + 1) % 1;
  };
  const phaseA = phaseFor(deckA);
  const phaseB = phaseFor(deckB);
  let phaseDiff = phaseA - phaseB;
  if (phaseDiff > 0.5) phaseDiff -= 1;
  if (phaseDiff < -0.5) phaseDiff += 1;

  const handleOverviewClick = (deckId: 'A' | 'B', duration: number, e: React.MouseEvent<HTMLCanvasElement>) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(deckId, ratio * duration);
  };

  return (
    <section className="waveform-section" aria-label="Dual Deck Waveforms">
      <div className="phase-bar">
        <span className="phase-tag phase-a">A: {deckA.effectiveBpm.toFixed(1)} BPM</span>
        <div className="phase-meter" title="Beat Phase Alignment Meter">
          <div className="phase-center-line" />
          <div
            className="phase-dot"
            style={{
              left: `${50 + phaseDiff * 80}%`,
              background: Math.abs(phaseDiff) < 0.06 ? '#10b981' : '#f59e0b',
            }}
          />
        </div>
        <div className="waveform-zoom-controls">
          <button type="button" className="mini-btn" onClick={() => setZoomSeconds((z) => Math.max(3, z - 2))}>
            Zoom +
          </button>
          <button type="button" className="mini-btn" onClick={() => setZoomSeconds((z) => Math.min(20, z + 2))}>
            Zoom -
          </button>
        </div>
        <span className="phase-tag phase-b">B: {deckB.effectiveBpm.toFixed(1)} BPM</span>
      </div>

      <div className="waveform-stack">
        <canvas
          ref={waveARef}
          className="wave-canvas"
          onWheel={(e) => {
            if (deckA.durationSec <= 0) return;
            const delta = (e.deltaY / 100) * 0.25;
            onSeek('A', Math.min(deckA.durationSec, Math.max(0, deckA.positionSec + delta)));
          }}
        />
        <canvas
          ref={waveBRef}
          className="wave-canvas"
          onWheel={(e) => {
            if (deckB.durationSec <= 0) return;
            const delta = (e.deltaY / 100) * 0.25;
            onSeek('B', Math.min(deckB.durationSec, Math.max(0, deckB.positionSec + delta)));
          }}
        />
      </div>

      <div className="overview-grid">
        <canvas
          ref={overARef}
          className="overview-canvas"
          title="Click to seek Deck A"
          onClick={(e) => handleOverviewClick('A', deckA.durationSec, e)}
        />
        <canvas
          ref={overBRef}
          className="overview-canvas"
          title="Click to seek Deck B"
          onClick={(e) => handleOverviewClick('B', deckB.durationSec, e)}
        />
      </div>
    </section>
  );
};
