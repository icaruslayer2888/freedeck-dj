import React, { useEffect, useRef } from 'react';
import type { DeckId } from '../audio/types';

interface JogWheelProps {
  deckId: DeckId;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  playbackRate: number;
  vinylMode: boolean;
  slipMode: boolean;
  accentColor: string;
  onScratch: (active: boolean, velocity: number) => void;
  onPitchBend: (multiplier: number) => void;
}

export const JogWheel: React.FC<JogWheelProps> = ({
  deckId,
  isPlaying,
  positionSec,
  durationSec,
  playbackRate,
  vinylMode,
  slipMode,
  accentColor,
  onScratch,
  onPitchBend,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragMode = useRef<'none' | 'scratch' | 'nudge'>('none');
  const lastAngle = useRef(0);
  const lastTime = useRef(0);
  const decayTimer = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const size = 168;
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const outerR = size / 2 - 4;

    // Outer metallic platter rim
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = '#0f141e';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isPlaying ? accentColor : 'rgba(148, 163, 184, 0.25)';
    ctx.stroke();

    // Progress ring
    const progress = durationSec > 0 ? Math.min(1, Math.max(0, positionSec / durationSec)) : 0;
    if (progress > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR - 4, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Vinyl grooves
    for (let r = 34; r <= 66; r += 6) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Spinning marker needle (33.33 RPM => 1.8s per revolution)
    const revAngle = (positionSec / 1.8) * Math.PI * 2 - Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(revAngle);
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(outerR - 10, 0);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Center cap
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#171d2b';
    ctx.fill();
    ctx.strokeStyle = slipMode ? '#f59e0b' : accentColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(deckId, cx, cy - 4);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px monospace';
    ctx.fillText(`${playbackRate.toFixed(2)}x`, cx, cy + 8);
  }, [accentColor, deckId, durationSec, isPlaying, playbackRate, positionSec, slipMode]);

  const angleFromPointer = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    return {
      angle: Math.atan2(dy, dx),
      distRatio: Math.hypot(dx, dy) / (rect.width / 2),
    };
  };

  return (
    <div className="jog-container">
      <canvas
        ref={canvasRef}
        className="jog-canvas"
        aria-label={`Deck ${deckId} Jog Wheel`}
        title="Center platter: Vinyl Scratch | Outer rim: Pitch Bend"
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          const { angle, distRatio } = angleFromPointer(e);
          lastAngle.current = angle;
          lastTime.current = performance.now();
          if (vinylMode && distRatio < 0.72) {
            dragMode.current = 'scratch';
            onScratch(true, 0);
          } else {
            dragMode.current = 'nudge';
          }
        }}
        onPointerMove={(e) => {
          if (dragMode.current === 'none') return;
          const { angle } = angleFromPointer(e);
          let da = angle - lastAngle.current;
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          const now = performance.now();
          const dt = Math.max(0.004, (now - lastTime.current) / 1000);
          lastAngle.current = angle;
          lastTime.current = now;

          // 1 full rev = 1.8s of audio -> angular velocity scaled to playback speed
          const angularVel = (da / (Math.PI * 2)) * (1.8 / dt);

          if (dragMode.current === 'scratch') {
            onScratch(true, angularVel);
            if (decayTimer.current) window.clearTimeout(decayTimer.current);
            decayTimer.current = window.setTimeout(() => {
              if (dragMode.current === 'scratch') onScratch(true, 0);
            }, 60);
          } else {
            const bend = 1 + Math.max(-0.1, Math.min(0.1, angularVel * 0.04));
            onPitchBend(bend);
          }
        }}
        onPointerUp={(e) => {
          if (decayTimer.current) window.clearTimeout(decayTimer.current);
          if (dragMode.current === 'scratch') {
            onScratch(false, 0);
          } else if (dragMode.current === 'nudge') {
            onPitchBend(1);
          }
          dragMode.current = 'none';
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }}
        onPointerCancel={() => {
          if (dragMode.current === 'scratch') onScratch(false, 0);
          if (dragMode.current === 'nudge') onPitchBend(1);
          dragMode.current = 'none';
        }}
      />
    </div>
  );
};
