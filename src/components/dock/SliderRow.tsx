import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface SliderRowProps {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  rose?: boolean;
  locked?: boolean;
  testAction?: {
    label: string;
    onClick: () => void;
  };
  onChange: (val: number) => void;
}

export const SliderRow: React.FC<SliderRowProps> = React.memo(
  ({
    label,
    description,
    value,
    min,
    max,
    step,
    unit = '',
    rose,
    locked = false,
    testAction,
    onChange,
  }) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const draggingRef = useRef(false);
    const rafRef = useRef<number | null>(null);
    const pendingXRef = useRef<number | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const span = Math.max(1e-6, max - min);
    const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));

    const commitClientX = useCallback(
      (clientX: number) => {
        if (!trackRef.current || locked) return;
        const rect = trackRef.current.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const rawVal = min + ratio * span;
        const steps = Math.round((rawVal - min) / step);
        const snapped = Math.max(min, Math.min(max, Number((min + steps * step).toFixed(6))));
        onChange(snapped);
      },
      [locked, max, min, onChange, span, step]
    );

    const scheduleMove = useCallback(
      (clientX: number) => {
        pendingXRef.current = clientX;
        if (rafRef.current !== null) return;
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (pendingXRef.current !== null) {
            commitClientX(pendingXRef.current);
          }
        });
      },
      [commitClientX]
    );

    useEffect(() => {
      return () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
        }
      };
    }, []);

    // Only holding & dragging the slider thumb button moves the slider (prevents accidental track clicks/scroll touches)
    const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (locked) return;
      e.preventDefault();
      e.stopPropagation();
      draggingRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    };

    const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current || locked) return;
      e.preventDefault();
      scheduleMove(e.clientX);
    };

    const handleThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setIsDragging(false);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      commitClientX(e.clientX);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    };

    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="neon-ui truncate pr-1 font-medium">{label}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {testAction && (
              <button
                type="button"
                onClick={testAction.onClick}
                className={`pointer-events-auto px-2 py-0.5 rounded-md text-[10px] font-semibold border active:scale-95 transition-transform ${
                  rose
                    ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/50 neon-pink'
                    : 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 neon-cyan'
                }`}
              >
                {testAction.label}
              </button>
            )}
            <span className={`font-mono-tabular ${rose ? 'neon-pink' : 'neon-cyan'}`}>
              {Number.isInteger(step) ? value : value.toFixed(2)}
              {unit}
            </span>
          </div>
        </div>

        <div
          ref={trackRef}
          className={`relative w-full h-8 flex items-center select-none touch-pan-y ${
            locked ? 'opacity-55 pointer-events-none' : ''
          }`}
        >
          <div className={`w-full h-2 rounded-full pointer-events-none ${rose ? 'bg-rose-500/25' : 'bg-cyan-500/25'}`}>
            <div
              className={`h-full rounded-full ${rose ? 'bg-rose-400' : 'bg-cyan-400'}`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {/* Dedicated 36x32 touch-safe thumb grip: must hold this button to drag */}
          <div
            onPointerDown={handleThumbPointerDown}
            onPointerMove={handleThumbPointerMove}
            onPointerUp={handleThumbPointerUp}
            onPointerCancel={handleThumbPointerUp}
            className="absolute top-1/2 -translate-y-1/2 w-9 h-8 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
            style={{ left: `calc(${pct}% - 18px)`, willChange: isDragging ? 'left' : undefined }}
          >
            <div
              className={`w-5 h-5 rounded-full border-2 border-[#060912] shadow-md transition-transform duration-100 ${
                isDragging ? 'scale-125 ring-2 ring-cyan-300' : ''
              } ${rose ? 'bg-rose-400' : 'bg-cyan-400'}`}
            />
          </div>
        </div>

        {description && <div className="text-[10px] text-white/50 leading-tight">{description}</div>}
      </div>
    );
  }
);
