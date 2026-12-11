import React, { useCallback, useRef } from 'react';
import { clamp } from '../audio/dspMath';

interface RotaryKnobProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  bipolar?: boolean;
  accentColor?: string;
  size?: number;
  formatValue?: (val: number) => string;
  onChange: (next: number) => void;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min = 0,
  max = 1,
  defaultValue = 0.5,
  bipolar = false,
  accentColor = '#06b6d4',
  size = 46,
  formatValue,
  onChange,
}) => {
  const dragState = useRef<{ startY: number; startVal: number } | null>(null);
  const norm = clamp((value - min) / (max - min || 1), 0, 1);

  // Angle span: -135deg to +135deg (270 degrees total)
  const startAngle = -135;
  const endAngle = 135;
  const angle = startAngle + norm * (endAngle - startAngle);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragState.current = { startY: e.clientY, startVal: value };
    },
    [value],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragState.current) return;
      const dy = dragState.current.startY - e.clientY;
      const sensitivity = e.shiftKey ? 450 : 140;
      const delta = (dy / sensitivity) * (max - min);
      onChange(clamp(dragState.current.startVal + delta, min, max));
    },
    [max, min, onChange],
  );

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (dragState.current) {
      dragState.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const step = (max - min) * (e.shiftKey ? 0.01 : 0.04);
      const dir = e.deltaY < 0 ? 1 : -1;
      onChange(clamp(value + dir * step, min, max));
    },
    [max, min, onChange, value],
  );

  const r = 18;
  const cx = 24;
  const cy = 24;

  const polarToCartesian = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };

  const describeArc = (fromDeg: number, toDeg: number) => {
    const a = Math.min(fromDeg, toDeg);
    const b = Math.max(fromDeg, toDeg);
    if (b - a < 0.5) return '';
    const start = polarToCartesian(a);
    const end = polarToCartesian(b);
    const largeArc = b - a > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
  };

  const valueArc = bipolar
    ? describeArc(0, angle)
    : describeArc(startAngle, angle);

  const displayText = formatValue
    ? formatValue(value)
    : bipolar
      ? `${Math.round(value * 100)}`
      : `${Math.round(norm * 100)}%`;

  return (
    <div className="knob-wrap" title={`${label}: ${displayText} (Double-click to reset, Shift+Drag for fine)`}>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(3))}
        className="knob-control"
        style={{ width: size, height: size }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(clamp(value + (max - min) * 0.05, min, max));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(clamp(value - (max - min) * 0.05, min, max));
          }
        }}
      >
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <path
            d={describeArc(startAngle, endAngle)}
            fill="none"
            stroke="rgba(148, 163, 184, 0.18)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          {valueArc && (
            <path
              d={valueArc}
              fill="none"
              stroke={accentColor}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          )}
          <circle cx={cx} cy={cy} r="13.5" fill="#171d2b" stroke="rgba(255,255,255,0.12)" strokeWidth="1.2" />
          <g transform={`rotate(${angle} ${cx} ${cy})`}>
            <line
              x1={cx}
              y1={cy - 4}
              x2={cx}
              y2={cy - 12}
              stroke="#f8fafc"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>
      <span className="knob-label">{label}</span>
    </div>
  );
};
