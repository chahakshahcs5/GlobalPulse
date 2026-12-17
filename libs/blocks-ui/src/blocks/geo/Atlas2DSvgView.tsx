'use client';

import React from 'react';

export interface Atlas2DSvgViewProps {
  svgMarkup: string;
  height?: number;
  theme?: 'dark' | 'light';
}

/**
 * Interactive 2D vector cartographic viewport with smooth pan/zoom controls and
 * region-level hover tooltips over `data-geo-name` / `data-geo-value` SVG shapes.
 */
export const Atlas2DSvgView: React.FC<Atlas2DSvgViewProps> = ({
  svgMarkup,
  height = 460,
  theme = 'dark',
}) => {
  const [zoomScale, setZoomScale] = React.useState(1);
  const [pan, setPan] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = React.useState(false);
  const dragOriginRef = React.useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );
  const [hoverInfo, setHoverInfo] = React.useState<{
    name: string;
    value?: string;
    x: number;
    y: number;
  } | null>(null);

  const isDark = theme !== 'light';

  const handleMouseMove = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (dragging && dragOriginRef.current) {
      const dx = ev.clientX - dragOriginRef.current.x;
      const dy = ev.clientY - dragOriginRef.current.y;
      setPan({ x: dragOriginRef.current.panX + dx, y: dragOriginRef.current.panY + dy });
      return;
    }

    const target = ev.target as Element | null;
    const geoEl = target?.closest?.('[data-geo-name]');
    if (geoEl) {
      const rect = ev.currentTarget.getBoundingClientRect();
      setHoverInfo({
        name: geoEl.getAttribute('data-geo-name') || '',
        value: geoEl.getAttribute('data-geo-value') || undefined,
        x: Math.min(rect.width - 170, Math.max(12, ev.clientX - rect.left + 12)),
        y: Math.max(12, ev.clientY - rect.top - 36),
      });
    } else if (hoverInfo) {
      setHoverInfo(null);
    }
  };

  const resetView = () => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div
      data-atlas-2d=""
      className="relative w-full select-none overflow-hidden"
      style={{ height: `${height}px`, cursor: dragging ? 'grabbing' : 'grab' }}
      onMouseDown={(ev) => {
        setDragging(true);
        dragOriginRef.current = { x: ev.clientX, y: ev.clientY, panX: pan.x, panY: pan.y };
      }}
      onMouseUp={() => {
        setDragging(false);
        dragOriginRef.current = null;
      }}
      onMouseLeave={() => {
        setDragging(false);
        dragOriginRef.current = null;
        setHoverInfo(null);
      }}
      onMouseMove={handleMouseMove}
    >
      <div
        className="h-full w-full transition-transform duration-75"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomScale})`,
          transformOrigin: 'center center',
        }}
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />

      {/* Top-right 2D Zoom/Reset Controls */}
      <div
        className={`absolute right-3 top-3 z-20 flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[11px] font-bold shadow ${
          isDark
            ? 'border-slate-700/70 bg-slate-950/85 text-slate-200'
            : 'border-slate-300 bg-white/90 text-slate-800'
        }`}
      >
        <button
          type="button"
          aria-label="Zoom in 2D map"
          onClick={(e) => {
            e.stopPropagation();
            setZoomScale((s) => Math.min(6, Number((s + 0.4).toFixed(2))));
          }}
          className="rounded px-1.5 py-0.5 hover:bg-sky-500/20"
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out 2D map"
          onClick={(e) => {
            e.stopPropagation();
            setZoomScale((s) => Math.max(0.75, Number((s - 0.4).toFixed(2))));
          }}
          className="rounded px-1.5 py-0.5 hover:bg-sky-500/20"
        >
          −
        </button>
        {(zoomScale !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            aria-label="Reset 2D map view"
            onClick={(e) => {
              e.stopPropagation();
              resetView();
            }}
            className="rounded px-1.5 py-0.5 text-[10px] hover:bg-sky-500/20"
          >
            Reset
          </button>
        )}
      </div>

      {/* Hover Tooltip */}
      {hoverInfo && hoverInfo.name && (
        <div
          className="pointer-events-none absolute z-30 rounded-lg border border-sky-400/40 bg-slate-950/95 px-2.5 py-1 text-xs text-slate-100 shadow-lg"
          style={{ left: `${hoverInfo.x}px`, top: `${hoverInfo.y}px` }}
        >
          <span className="font-bold">{hoverInfo.name}</span>
          {hoverInfo.value && <span className="ml-2 text-sky-300">{hoverInfo.value}</span>}
        </div>
      )}
    </div>
  );
};
