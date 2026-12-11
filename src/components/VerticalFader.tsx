import React, { useCallback, useRef } from 'react';
import { clamp } from '../audio/dspMath';

interface VerticalFaderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  inverted?: boolean;
  centerDetent?: boolean;
  accentColor?: string;
  height?: number;
  readout?: string;
  onChange: (next: number) => void;
}

export const VerticalFader: React.FC<VerticalFaderProps> = ({
  label,
  value,
  min = 0,
  max = 1,
  defaultValue = 1,
  inverted = false,
  centerDetent = false,
  accentColor = '#06b6d4',
  height = 112,
  readout,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const norm = clamp((value - min) / (max - min || 1), 0, 1);
  // visual top% (0% = top, 100% = bottom). Normally max is at top unless inverted (like DJ pitch fader: + at bottom!)
  const visualRatio = inverted ? norm : 1 - norm;

  const updateFromClientY = useCallback(
    (clientY: number, fine: boolean) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const raw = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      const valNorm = inverted ? raw : 1 - raw;
      let next = min + valNorm * (max - min);
      if (centerDetent && !fine) {
        const mid = (min + max) / 2;
        if (Math.abs(next - mid) < (max - min) * 0.025) {
          next = mid;
        }
      }
      onChange(clamp(next, min, max));
    },
    [centerDetent, inverted, max, min, onChange],
  );

  return (
    <div className="vfader-wrap" title={`${label} (Double-click to reset)`}>
      {readout && <span className="vfader-readout">{readout}</span>}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(3))}
        className="vfader-track"
        style={{ height }}
        onPointerDown={(e) => {
          e.preventDefault();
          dragging.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateFromClientY(e.clientY, e.shiftKey);
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          updateFromClientY(e.clientY, e.shiftKey);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={(e) => {
          e.preventDefault();
          const step = (max - min) * (e.shiftKey ? 0.01 : 0.04);
          const dir = e.deltaY < 0 ? (inverted ? -1 : 1) : inverted ? 1 : -1;
          onChange(clamp(value + dir * step, min, max));
        }}
      >
        <div className="vfader-rail" />
        {centerDetent && <div className="vfader-center-tick" />}
        <div
          className="vfader-fill"
          style={
            centerDetent
              ? {
                  top: `${Math.min(50, visualRatio * 100)}%`,
                  height: `${Math.abs(visualRatio * 100 - 50)}%`,
                  background: accentColor,
                }
              : {
                  top: `${visualRatio * 100}%`,
                  bottom: 0,
                  background: accentColor,
                }
          }
        />
        <div className="vfader-cap" style={{ top: `calc(${visualRatio * 100}% - 10px)` }}>
          <span className="vfader-cap-line" />
        </div>
      </div>
      <span className="vfader-label">{label}</span>
    </div>
  );
};
