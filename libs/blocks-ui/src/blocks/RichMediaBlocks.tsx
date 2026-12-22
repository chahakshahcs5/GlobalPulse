'use client';

import React from 'react';
import type {
  AudiogramCardBlock,
  BentoShowcaseBlock,
  HotspotTourBlock,
  Product360Block,
  VideoAbSyncBlock,
  VoiceDispatchBlock,
  XrayRevealBlock,
} from '@ai-news/schemas';

const RICH_MEDIA_CSS = `
@keyframes gpEqPulse {
  0%, 100% { transform: scaleY(0.28); opacity: 0.72; }
  50% { transform: scaleY(1); opacity: 1; }
}
@keyframes gpVinylSpin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes gpHotspotPing {
  0% { transform: scale(0.92); box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.55); }
  70% { transform: scale(1); box-shadow: 0 0 0 12px rgba(56, 189, 248, 0); }
  100% { transform: scale(0.92); box-shadow: 0 0 0 0 rgba(56, 189, 248, 0); }
}
.gp-eq-bar {
  transform-origin: bottom center;
  animation: gpEqPulse 1.15s ease-in-out infinite;
}
.gp-vinyl-spin {
  animation: gpVinylSpin 8s linear infinite;
}
.gp-hotspot-ping {
  animation: gpHotspotPing 2.2s ease-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-eq-bar,
  .gp-vinyl-spin,
  .gp-hotspot-ping {
    animation: none !important;
  }
}
`;

function safeMediaUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (/^(https?:\/\/|\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function formatClockSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function aspectClass(ratio: '16:9' | '4:3' | '1:1' | undefined): string {
  if (ratio === '4:3') return 'aspect-[4/3]';
  if (ratio === '1:1') return 'aspect-square';
  return 'aspect-video';
}

/* ============================================================================
 * 1. Bento Showcase (`bento_showcase`)
 * ========================================================================== */

export const BentoShowcaseBlockView: React.FC<{
  data: BentoShowcaseBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'hero_mosaic';
  const accent = data.accentColor ?? '#38bdf8';
  const gapPx = data.gapPx ?? 14;
  const tiles = data.tiles ?? [];
  const isDark = theme === 'dark';

  const containerCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  const spanClassFor = (span?: 'hero' | 'wide' | 'tall' | 'standard', index = 0): string => {
    if (layout === 'polaroid_scrapbook') {
      return span === 'hero' || index === 0 ? 'sm:col-span-2' : 'col-span-1';
    }
    if (span === 'hero') return 'sm:col-span-2 sm:row-span-2 min-h-[260px]';
    if (span === 'wide') return 'sm:col-span-2 min-h-[160px]';
    if (span === 'tall') return 'sm:row-span-2 min-h-[240px]';
    return 'min-h-[150px]';
  };

  return (
    <figure
      className={`my-8 rounded-2xl border p-5 sm:p-6 transition-colors ${containerCls}`}
      data-layout={layout}
    >
      {(data.eyebrow || data.title || data.subtitle) && (
        <header className="mb-5">
          {data.eyebrow && (
            <div className="mb-1.5 flex items-center gap-2">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: accent }}
              />
              <span
                className="text-[11px] font-bold uppercase tracking-[0.2em]"
                style={{ color: accent }}
              >
                {data.eyebrow}
              </span>
            </div>
          )}
          {data.title && (
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight">{data.title}</h3>
          )}
          {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
        </header>
      )}

      <div
        className={`grid grid-cols-1 ${
          layout === 'editorial_grid' ? 'sm:grid-cols-3' : 'sm:grid-cols-3 auto-rows-fr'
        }`}
        style={{ gap: `${gapPx}px` }}
      >
        {tiles.map((tile, idx) => {
          const tileAccent = tile.accentColor ?? accent;
          const mediaSrc = safeMediaUrl(tile.mediaUrl);
          const posterSrc = safeMediaUrl(tile.posterUrl);
          const isScrapbook = layout === 'polaroid_scrapbook';
          const tiltDeg = isScrapbook ? (idx % 2 === 0 ? -1.2 : 1.1) : 0;

          return (
            <div
              key={tile.id}
              data-tile-kind={tile.mediaKind}
              className={`group relative overflow-hidden rounded-xl border transition-all duration-300 ${spanClassFor(
                tile.span,
                idx
              )} ${
                isScrapbook
                  ? isDark
                    ? 'bg-slate-900 border-slate-700 p-2.5 shadow-lg'
                    : 'bg-amber-50/70 border-stone-300 p-2.5 shadow-md'
                  : isDark
                    ? 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
              }`}
              style={isScrapbook ? { transform: `rotate(${tiltDeg}deg)` } : undefined}
            >
              {tile.mediaKind === 'image' && mediaSrc && (
                <div
                  className={isScrapbook ? 'h-44 overflow-hidden rounded-lg' : 'absolute inset-0'}
                >
                  <img
                    src={mediaSrc}
                    alt={tile.altText ?? tile.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                  {!isScrapbook && (
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(2,6,23,0.08) 25%, rgba(2,6,23,0.84) 100%)',
                      }}
                    />
                  )}
                </div>
              )}

              {tile.mediaKind === 'video' && mediaSrc && (
                <div
                  className={isScrapbook ? 'h-44 overflow-hidden rounded-lg' : 'absolute inset-0'}
                >
                  <video
                    src={mediaSrc}
                    poster={posterSrc}
                    muted
                    loop
                    playsInline
                    autoPlay
                    aria-label={tile.altText ?? tile.title}
                    className="h-full w-full object-cover"
                  />
                  {!isScrapbook && (
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(2,6,23,0.1) 20%, rgba(2,6,23,0.86) 100%)',
                      }}
                    />
                  )}
                </div>
              )}

              {tile.mediaKind === 'stat' && (
                <div
                  className="flex h-full flex-col justify-between p-4"
                  style={{
                    background: isDark
                      ? `radial-gradient(circle at top right, ${tileAccent}24, transparent 70%)`
                      : `radial-gradient(circle at top right, ${tileAccent}18, transparent 70%)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    {tile.badge && (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${tileAccent}22`,
                          color: tileAccent,
                        }}
                      >
                        {tile.badge}
                      </span>
                    )}
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: tileAccent }}
                    />
                  </div>
                  <div className="my-2">
                    <div
                      className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums"
                      style={{ color: tileAccent }}
                    >
                      {tile.statValue ?? tile.title}
                    </div>
                    <div className="mt-1 text-sm font-semibold">{tile.title}</div>
                    {tile.caption && <p className={`mt-1 text-xs ${subTextCls}`}>{tile.caption}</p>}
                  </div>
                </div>
              )}

              {tile.mediaKind === 'quote' && (
                <div className="flex h-full flex-col justify-between p-4">
                  {tile.badge && (
                    <span
                      className="self-start rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                      style={{
                        backgroundColor: `${tileAccent}1f`,
                        color: tileAccent,
                      }}
                    >
                      {tile.badge}
                    </span>
                  )}
                  <blockquote className="my-2 text-sm sm:text-base font-semibold italic leading-snug">
                    “{tile.statValue ?? tile.title}”
                  </blockquote>
                  <div>
                    <div className="text-xs font-bold">{tile.title}</div>
                    {tile.caption && (
                      <div className={`text-[11px] ${subTextCls}`}>{tile.caption}</div>
                    )}
                  </div>
                </div>
              )}

              {(tile.mediaKind === 'image' || tile.mediaKind === 'video') && (
                <div
                  className={
                    isScrapbook
                      ? 'pt-2.5 px-1 pb-1'
                      : 'relative z-10 flex h-full flex-col justify-end p-4 text-white'
                  }
                >
                  {tile.badge && (
                    <span
                      className="mb-1.5 self-start rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm"
                      style={{
                        backgroundColor: isScrapbook ? `${tileAccent}20` : 'rgba(15, 23, 42, 0.72)',
                        color: isScrapbook ? tileAccent : '#f8fafc',
                        border: `1px solid ${tileAccent}66`,
                      }}
                    >
                      {tile.badge}
                    </span>
                  )}
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-sm sm:text-base font-bold leading-tight">{tile.title}</h4>
                    {tile.statValue && (
                      <span
                        className="text-xs font-extrabold tabular-nums"
                        style={{ color: tileAccent }}
                      >
                        {tile.statValue}
                      </span>
                    )}
                  </div>
                  {tile.caption && (
                    <p
                      className={`mt-1 text-xs leading-snug ${
                        isScrapbook ? subTextCls : 'text-slate-200/90'
                      }`}
                    >
                      {tile.caption}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 2. Guided Hotspot Pan-and-Zoom Tour (`hotspot_tour`)
 * ========================================================================== */

export const HotspotTourBlockView: React.FC<{
  data: HotspotTourBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const stops = data.stops ?? [];
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);
  const layout = data.layout ?? 'guided_pan_zoom';
  const accent = data.accentColor ?? '#38bdf8';
  const stepDurationMs = data.stepDurationMs ?? 3200;
  const autoplay = data.autoplay ?? layout === 'ken_burns_reel';

  const [activeIndex, setActiveIndex] = React.useState(0);
  const [playing, setPlaying] = React.useState(autoplay && canAnimate && stops.length > 1);

  React.useEffect(() => {
    if (!playing || !canAnimate || stops.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % stops.length);
    }, stepDurationMs);
    return () => window.clearInterval(id);
  }, [playing, canAnimate, stops.length, stepDurationMs]);

  const safeIdx = Math.min(Math.max(0, activeIndex), Math.max(0, stops.length - 1));
  const currentStop = stops[safeIdx];
  const imgSrc = safeMediaUrl(data.imageUrl);
  const zoom = currentStop?.zoom ?? 1.85;
  const panX = currentStop ? (50 - currentStop.xPercent) * 0.45 : 0;
  const panY = currentStop ? (50 - currentStop.yPercent) * 0.45 : 0;

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      <style>{RICH_MEDIA_CSS}</style>
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          {stops.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent }}
              >
                {playing ? 'Pause Tour' : 'Play Tour'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setActiveIndex((prev) => (prev + 1) % stops.length);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                  isDark ? 'border-slate-700 text-slate-200' : 'border-slate-300 text-slate-700'
                }`}
              >
                Next Stop →
              </button>
            </div>
          )}
        </header>
      )}

      {layout === 'zoom_crop_strip' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div
            className={`lg:col-span-7 relative overflow-hidden rounded-xl border border-slate-700/60 ${aspectClass(data.aspectRatio)}`}
          >
            {imgSrc && (
              <img src={imgSrc} alt={data.altText} className="h-full w-full object-cover" />
            )}
            {stops.map((stop, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIndex(idx);
                  }}
                  aria-label={`Inspect ${stop.label}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold shadow-lg transition-transform"
                  style={{
                    left: `${stop.xPercent}%`,
                    top: `${stop.yPercent}%`,
                    backgroundColor: active ? accent : 'rgba(15,23,42,0.88)',
                    color: active ? '#020617' : '#f8fafc',
                    border: `2px solid ${active ? '#ffffff' : accent}`,
                    transform: active
                      ? 'translate(-50%, -50%) scale(1.15)'
                      : 'translate(-50%, -50%)',
                  }}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {stops.map((stop, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? isDark
                        ? 'border-sky-400/70 bg-slate-900'
                        : 'border-sky-500 bg-sky-50/70'
                      : isDark
                        ? 'border-slate-800 bg-slate-900/50'
                        : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-700/40 relative">
                    {imgSrc && (
                      <img
                        src={imgSrc}
                        alt={stop.label}
                        className="h-full w-full object-cover"
                        style={{
                          transformOrigin: `${stop.xPercent}% ${stop.yPercent}%`,
                          transform: `scale(${stop.zoom ?? 2.1})`,
                        }}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold" style={{ color: accent }}>
                        0{idx + 1}
                      </span>
                      {stop.badge && (
                        <span className="rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-200">
                          {stop.badge}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-sm font-bold">{stop.label}</div>
                    <p className={`line-clamp-2 text-xs ${subTextCls}`}>{stop.summary}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div
            className={`relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 ${aspectClass(data.aspectRatio)}`}
          >
            {imgSrc && (
              <img
                src={imgSrc}
                alt={data.altText}
                className="h-full w-full object-cover transition-transform duration-700 ease-out"
                style={{
                  transform: canAnimate
                    ? `scale(${zoom}) translate(${panX}%, ${panY}%)`
                    : `scale(${Math.min(1.35, zoom)})`,
                  transformOrigin: `${currentStop?.xPercent ?? 50}% ${currentStop?.yPercent ?? 50}%`,
                }}
              />
            )}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: currentStop
                  ? `radial-gradient(circle 120px at ${currentStop.xPercent}% ${currentStop.yPercent}%, transparent 0%, rgba(2,6,23,0.45) 100%)`
                  : undefined,
              }}
            />
            {stops.map((stop, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIndex(idx);
                  }}
                  aria-label={`Jump to ${stop.label}`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-all ${
                    active && canAnimate ? 'gp-hotspot-ping' : ''
                  }`}
                  style={{
                    left: `${stop.xPercent}%`,
                    top: `${stop.yPercent}%`,
                    backgroundColor: active ? accent : 'rgba(15,23,42,0.85)',
                    color: active ? '#020617' : '#f8fafc',
                    border: `2px solid ${active ? '#ffffff' : accent}`,
                  }}
                >
                  {idx + 1}
                </button>
              );
            })}
            {currentStop && (
              <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-md rounded-xl border border-white/15 bg-slate-950/88 p-3.5 text-white backdrop-blur-md">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                  <span style={{ color: accent }}>
                    Stop {safeIdx + 1} / {stops.length}
                  </span>
                  {currentStop.badge && (
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">
                      {currentStop.badge}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-[10px] text-slate-300">
                    {zoom.toFixed(1)}x zoom
                  </span>
                </div>
                <div className="mt-1 text-sm font-bold">{currentStop.label}</div>
                <p className="mt-0.5 text-xs text-slate-300">{currentStop.summary}</p>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {stops.map((stop, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIndex(idx);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-slate-950'
                      : isDark
                        ? 'border-slate-800 bg-slate-900 text-slate-300'
                        : 'border-slate-200 bg-slate-100 text-slate-700'
                  }`}
                  style={active ? { backgroundColor: accent, borderColor: accent } : undefined}
                >
                  {idx + 1}. {stop.label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 3. Product 360 Turntable Viewer (`product_360`)
 * ========================================================================== */

export const Product360BlockView: React.FC<{
  data: Product360Block['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const frames = data.frames ?? [];
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);
  const layout = data.layout ?? 'interactive_spin';
  const accent = data.accentColor ?? '#38bdf8';
  const spinSpeedMs = data.spinSpeedMs ?? 900;
  const autoplay = data.autoplay ?? layout === 'auto_turntable';

  const [frameIdx, setFrameIdx] = React.useState(0);
  const [spinning, setSpinning] = React.useState(autoplay && canAnimate && frames.length > 1);
  const dragStartRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!spinning || !canAnimate || frames.length <= 1) return;
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % frames.length);
    }, spinSpeedMs);
    return () => window.clearInterval(id);
  }, [spinning, canAnimate, frames.length, spinSpeedMs]);

  const safeIdx = Math.min(Math.max(0, frameIdx), Math.max(0, frames.length - 1));
  const activeFrame = frames[safeIdx];
  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current === null || frames.length <= 1) return;
    const delta = e.clientX - dragStartRef.current;
    if (Math.abs(delta) >= 22) {
      const step = delta > 0 ? 1 : -1;
      setFrameIdx((prev) => (prev + step + frames.length) % frames.length);
      dragStartRef.current = e.clientX;
    }
  };

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          {layout !== 'contact_sheet' && frames.length > 1 && (
            <button
              type="button"
              onClick={() => setSpinning((s) => !s)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-950"
              style={{ backgroundColor: accent }}
            >
              {spinning ? 'Pause 360°' : 'Auto Rotate'}
            </button>
          )}
        </header>
      )}

      {layout === 'contact_sheet' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {frames.map((frame) => {
            const imgSrc = safeMediaUrl(frame.imageUrl);
            return (
              <div
                key={frame.id}
                className={`overflow-hidden rounded-xl border ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="relative aspect-[4/3]">
                  {imgSrc && (
                    <img
                      src={imgSrc}
                      alt={frame.angleLabel ?? `${frame.angleDeg} degree view`}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span
                    className="absolute top-2 left-2 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-slate-950"
                    style={{ backgroundColor: accent }}
                  >
                    {frame.angleDeg}°
                  </span>
                  {frame.hotspotTitle && (
                    <span
                      className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
                      style={{
                        left: `${frame.hotspotXPercent ?? 50}%`,
                        top: `${frame.hotspotYPercent ?? 50}%`,
                        backgroundColor: accent,
                      }}
                    />
                  )}
                </div>
                <div className="p-3">
                  <div className="text-xs font-bold">
                    {frame.angleLabel ?? `Angle ${frame.angleDeg}°`}
                  </div>
                  {frame.hotspotTitle && (
                    <div className="mt-1 text-xs font-semibold" style={{ color: accent }}>
                      {frame.hotspotTitle}
                    </div>
                  )}
                  {frame.hotspotNote && (
                    <p className={`mt-0.5 text-[11px] ${subTextCls}`}>{frame.hotspotNote}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          <div
            onPointerDown={(e) => {
              setSpinning(false);
              dragStartRef.current = e.clientX;
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={() => {
              dragStartRef.current = null;
            }}
            onPointerLeave={() => {
              dragStartRef.current = null;
            }}
            className="relative aspect-video cursor-ew-resize select-none overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
          >
            {activeFrame && safeMediaUrl(activeFrame.imageUrl) && (
              <img
                src={safeMediaUrl(activeFrame.imageUrl)}
                alt={activeFrame.angleLabel ?? `${activeFrame.angleDeg}° view`}
                className="h-full w-full object-cover"
                draggable={false}
              />
            )}
            {activeFrame?.hotspotTitle && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border border-white/25 bg-slate-950/88 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-md"
                style={{
                  left: `${activeFrame.hotspotXPercent ?? 50}%`,
                  top: `${activeFrame.hotspotYPercent ?? 45}%`,
                }}
              >
                <div className="font-bold" style={{ color: accent }}>
                  {activeFrame.hotspotTitle}
                </div>
                {activeFrame.hotspotNote && (
                  <div className="mt-0.5 text-[11px] text-slate-300">{activeFrame.hotspotNote}</div>
                )}
              </div>
            )}
            <div className="absolute top-3 right-3 rounded-full bg-slate-950/80 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur-sm">
              360° • {activeFrame?.angleDeg ?? 0}°
              {activeFrame?.angleLabel ? ` (${activeFrame.angleLabel})` : ''}
            </div>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-medium text-slate-200">
              Drag horizontally or scrub slider to rotate
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={safeIdx}
              aria-label="Rotate 360 degree angle"
              onChange={(e) => {
                setSpinning(false);
                setFrameIdx(Number(e.target.value));
              }}
              className="w-full accent-sky-400"
            />
            <span
              className="shrink-0 font-mono text-xs font-bold tabular-nums"
              style={{ color: accent }}
            >
              {safeIdx + 1}/{frames.length}
            </span>
          </div>
        </div>
      )}

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 4. Multi-Layer Peel & Circular X-Ray Lens (`xray_reveal`)
 * ========================================================================== */

export const XrayRevealBlockView: React.FC<{
  data: XrayRevealBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layers = data.layers ?? [];
  const layout = data.layout ?? 'circular_xray_lens';
  const accent = data.accentColor ?? '#38bdf8';
  const lensRadiusPx = data.lensRadiusPx ?? 108;
  const [focusX, setFocusX] = React.useState(data.defaultFocusXPercent ?? 50);
  const [focusY, setFocusY] = React.useState(data.defaultFocusYPercent ?? 48);
  const [activeLayerIdx, setActiveLayerIdx] = React.useState(layers.length > 1 ? 1 : 0);

  const baseLayer = layers[0];
  const revealLayer = layers[Math.min(activeLayerIdx, Math.max(0, layers.length - 1))] ?? baseLayer;
  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  const updatePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.min(95, Math.max(5, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(95, Math.max(5, ((e.clientY - rect.top) / rect.height) * 100));
    setFocusX(Math.round(x));
    setFocusY(Math.round(y));
  };

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {layers.map((layer, idx) => {
              const selected = idx === activeLayerIdx;
              const pillTint = layer.tintColor ?? accent;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setActiveLayerIdx(idx)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    selected
                      ? 'text-slate-950'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 text-slate-300'
                        : 'border-slate-300 bg-slate-100 text-slate-700'
                  }`}
                  style={
                    selected ? { backgroundColor: pillTint, borderColor: pillTint } : undefined
                  }
                >
                  {layer.label}
                </button>
              );
            })}
          </div>
        </header>
      )}

      {layout === 'layer_peel_stack' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {layers.map((layer, idx) => {
            const imgSrc = safeMediaUrl(layer.imageUrl);
            const active = idx === activeLayerIdx;
            const tint = layer.tintColor ?? accent;
            return (
              <div
                key={layer.id}
                className={`overflow-hidden rounded-xl border transition-all ${
                  active ? 'ring-2' : ''
                } ${isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'}`}
                style={active ? { borderColor: tint, boxShadow: `0 0 0 1px ${tint}` } : undefined}
              >
                <div className="relative aspect-[4/3]">
                  {imgSrc && (
                    <img src={imgSrc} alt={layer.altText} className="h-full w-full object-cover" />
                  )}
                  <span
                    className="absolute top-2 left-2 rounded-md px-2 py-0.5 text-[11px] font-bold text-slate-950"
                    style={{ backgroundColor: tint }}
                  >
                    Layer {idx + 1}: {layer.label}
                  </span>
                </div>
                {layer.description && (
                  <p className={`p-3 text-xs ${subTextCls}`}>{layer.description}</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          onPointerMove={updatePointer}
          className="relative aspect-video overflow-hidden rounded-xl border border-slate-800 bg-slate-900 select-none"
        >
          {baseLayer && safeMediaUrl(baseLayer.imageUrl) && (
            <img
              src={safeMediaUrl(baseLayer.imageUrl)}
              alt={baseLayer.altText}
              className="h-full w-full object-cover"
            />
          )}
          {revealLayer && safeMediaUrl(revealLayer.imageUrl) && (
            <img
              src={safeMediaUrl(revealLayer.imageUrl)}
              alt={revealLayer.altText}
              className="absolute inset-0 h-full w-full object-cover"
              style={
                layout === 'split_magnifier'
                  ? {
                      clipPath: `inset(0 ${100 - focusX}% 0 0)`,
                      filter: revealLayer.tintColor ? 'saturate(1.2)' : undefined,
                    }
                  : {
                      clipPath: `circle(${lensRadiusPx}px at ${focusX}% ${focusY}%)`,
                      filter: revealLayer.tintColor ? 'contrast(1.1) saturate(1.25)' : undefined,
                    }
              }
            />
          )}

          {layout === 'split_magnifier' ? (
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 shadow-lg"
              style={{
                left: `${focusX}%`,
                backgroundColor: revealLayer?.tintColor ?? accent,
              }}
            />
          ) : (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-2xl"
              style={{
                left: `${focusX}%`,
                top: `${focusY}%`,
                width: `${lensRadiusPx * 2}px`,
                height: `${lensRadiusPx * 2}px`,
                borderColor: revealLayer?.tintColor ?? accent,
                boxShadow: `0 0 28px ${revealLayer?.tintColor ?? accent}55`,
              }}
            />
          )}

          {revealLayer && (
            <div className="absolute bottom-3 left-3 rounded-xl border border-white/15 bg-slate-950/85 px-3 py-2 text-xs text-white backdrop-blur-md">
              <div className="font-bold" style={{ color: revealLayer.tintColor ?? accent }}>
                {revealLayer.label}
              </div>
              {revealLayer.description && (
                <div className="mt-0.5 text-[11px] text-slate-300">{revealLayer.description}</div>
              )}
            </div>
          )}
        </div>
      )}

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 5. Audiogram Soundbite Reel Card (`audiogram_card`)
 * ========================================================================== */

export const AudiogramCardBlockView: React.FC<{
  data: AudiogramCardBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'soundbite_banner';
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const autoplayBars = data.autoplayBars ?? true;
  const animate = autoplayBars && !(respectReducedMotion && reducedMotion);
  const accent = data.accentColor ?? '#38bdf8';
  const captions = data.captions ?? [];
  const bars =
    data.bars && data.bars.length > 0
      ? data.bars
      : [0.35, 0.72, 0.54, 0.91, 0.63, 0.85, 0.41, 0.95, 0.69, 0.52, 0.84, 0.47, 0.78, 0.61];

  const [activeCaptionIdx, setActiveCaptionIdx] = React.useState(0);
  const activeCaption = captions[Math.min(activeCaptionIdx, Math.max(0, captions.length - 1))];
  const coverSrc = safeMediaUrl(data.coverUrl);
  const audioSrc = safeMediaUrl(data.audioUrl);
  const isDark = theme === 'dark';

  const cardCls = isDark
    ? 'bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white border-slate-800'
    : 'bg-gradient-to-br from-white via-slate-50 to-slate-100 text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      <style>{RICH_MEDIA_CSS}</style>
      <div
        className={
          layout === 'vertical_reel'
            ? 'mx-auto max-w-sm rounded-2xl border border-white/10 bg-slate-950/85 p-5 text-white shadow-2xl'
            : 'grid grid-cols-1 md:grid-cols-12 gap-5 items-center'
        }
      >
        <div
          className={
            layout === 'vertical_reel'
              ? 'flex flex-col items-center text-center'
              : 'md:col-span-4 flex items-center gap-4'
          }
        >
          <div
            className={`relative shrink-0 overflow-hidden border-2 shadow-lg ${
              layout === 'vinyl_player'
                ? `h-24 w-24 rounded-full ${animate ? 'gp-vinyl-spin' : ''}`
                : layout === 'vertical_reel'
                  ? 'h-28 w-28 rounded-2xl mb-3'
                  : 'h-20 w-20 rounded-xl'
            }`}
            style={{ borderColor: accent }}
          >
            {coverSrc ? (
              <img src={coverSrc} alt={data.speaker} className="h-full w-full object-cover" />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center text-xl font-black"
                style={{ backgroundColor: `${accent}33`, color: accent }}
              >
                {data.speaker.slice(0, 2).toUpperCase()}
              </div>
            )}
            {layout === 'vinyl_player' && (
              <div className="absolute inset-0 m-auto h-5 w-5 rounded-full border-2 border-white bg-slate-950" />
            )}
          </div>
          <div className="min-w-0">
            {data.showName && (
              <div
                className="text-[11px] font-bold uppercase tracking-widest"
                style={{ color: accent }}
              >
                {data.showName}
              </div>
            )}
            <div className="text-base font-bold leading-tight">{data.title}</div>
            <div
              className={`mt-1 text-xs font-medium ${layout === 'vertical_reel' ? 'text-slate-300' : subTextCls}`}
            >
              {data.speaker}
              {data.speakerRole ? ` · ${data.speakerRole}` : ''}
            </div>
            {data.durationSeconds && (
              <div className="mt-1 font-mono text-[11px]" style={{ color: accent }}>
                {formatClockSeconds(data.durationSeconds)} clip
              </div>
            )}
          </div>
        </div>

        <div
          className={layout === 'vertical_reel' ? 'mt-4 space-y-4' : 'md:col-span-8 space-y-3.5'}
        >
          {activeCaption && (
            <div
              className={`rounded-xl border p-4 ${
                isDark || layout === 'vertical_reel'
                  ? 'border-white/10 bg-slate-900/90 text-white'
                  : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-mono">
                <span style={{ color: accent }}>
                  {formatClockSeconds(activeCaption.startSeconds)} →{' '}
                  {formatClockSeconds(activeCaption.endSeconds)}
                </span>
                {activeCaption.emphasis && (
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-950"
                    style={{ backgroundColor: accent }}
                  >
                    {activeCaption.emphasis}
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg font-bold leading-snug">“{activeCaption.text}”</p>
            </div>
          )}

          <div className="flex h-12 items-end gap-1 rounded-xl bg-slate-900/15 px-3 py-2">
            {bars.map((amp, i) => (
              <div
                key={i}
                className={`flex-1 rounded-full ${animate ? 'gp-eq-bar' : ''}`}
                style={{
                  height: `${Math.round(amp * 100)}%`,
                  backgroundColor: i % 3 === 0 ? accent : `${accent}99`,
                  animationDelay: `${(i % 7) * 90}ms`,
                }}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {captions.map((cap, idx) => {
                const selected = idx === activeCaptionIdx;
                return (
                  <button
                    key={`${cap.startSeconds}-${idx}`}
                    type="button"
                    onClick={() => setActiveCaptionIdx(idx)}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      selected
                        ? 'text-slate-950'
                        : isDark || layout === 'vertical_reel'
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                    style={selected ? { backgroundColor: accent } : undefined}
                  >
                    {formatClockSeconds(cap.startSeconds)}
                  </button>
                );
              })}
            </div>
            {audioSrc && (
              <audio controls preload="metadata" src={audioSrc} className="h-8 max-w-full" />
            )}
          </div>
        </div>
      </div>

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 6. Synchronized A/B Video Comparator & Loop Wall (`video_ab_sync`)
 * ========================================================================== */

export const VideoAbSyncBlockView: React.FC<{
  data: VideoAbSyncBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const clips = data.clips ?? [];
  const layout = data.layout ?? 'split_wipe_sync';
  const accent = data.accentColor ?? '#38bdf8';
  const muted = data.muted ?? true;
  const loop = data.loop ?? true;
  const [splitPercent, setSplitPercent] = React.useState(data.defaultSplitPercent ?? 50);
  const [playing, setPlaying] = React.useState(false);

  const clipA = clips[0];
  const clipB = clips[1] ?? clips[0];
  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-950"
            style={{ backgroundColor: accent }}
          >
            {playing ? 'Pause Sync' : 'Sync Play'}
          </button>
        </header>
      )}

      {layout === 'split_wipe_sync' && clipA && clipB ? (
        <div className="space-y-3">
          <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <video
              src={safeMediaUrl(clipA.videoUrl)}
              poster={safeMediaUrl(clipA.posterUrl)}
              muted={muted}
              loop={loop}
              playsInline
              autoPlay={playing}
              aria-label={clipA.label}
              className="h-full w-full object-cover"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
            >
              <video
                src={safeMediaUrl(clipB.videoUrl)}
                poster={safeMediaUrl(clipB.posterUrl)}
                muted={muted}
                loop={loop}
                playsInline
                autoPlay={playing}
                aria-label={clipB.label}
                className="h-full w-full object-cover"
              />
            </div>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5"
              style={{ left: `${splitPercent}%`, backgroundColor: accent }}
            />
            <div className="absolute top-3 left-3 rounded-md bg-slate-950/85 px-2.5 py-1 text-xs font-bold text-white">
              {clipB.label}
              {clipB.badge ? ` · ${clipB.badge}` : ''}
            </div>
            <div className="absolute top-3 right-3 rounded-md bg-slate-950/85 px-2.5 py-1 text-xs font-bold text-white">
              {clipA.label}
              {clipA.badge ? ` · ${clipA.badge}` : ''}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="range"
              min={5}
              max={95}
              value={splitPercent}
              aria-label="Adjust split video wipe"
              onChange={(e) => setSplitPercent(Number(e.target.value))}
              className="flex-1 accent-sky-400"
            />
            <div className="flex gap-2 text-xs font-mono">
              {clipB.metricNote && (
                <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                  {clipB.metricNote}
                </span>
              )}
              {clipA.metricNote && (
                <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                  {clipA.metricNote}
                </span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            layout === 'quad_loop_wall'
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          {clips.map((clip) => (
            <div
              key={clip.id}
              className={`overflow-hidden rounded-xl border ${
                isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="relative aspect-video bg-slate-950">
                <video
                  src={safeMediaUrl(clip.videoUrl)}
                  poster={safeMediaUrl(clip.posterUrl)}
                  muted={muted}
                  loop={loop}
                  playsInline
                  controls
                  autoPlay={playing}
                  aria-label={clip.label}
                  className="h-full w-full object-cover"
                />
                {clip.badge && (
                  <span
                    className="absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-bold uppercase text-slate-950"
                    style={{ backgroundColor: accent }}
                  >
                    {clip.badge}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 p-3 text-xs">
                <span className="font-bold">{clip.label}</span>
                {clip.metricNote && (
                  <span className="font-mono font-semibold" style={{ color: accent }}>
                    {clip.metricNote}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};

/* ============================================================================
 * 7. Multi-Speaker Voice Dispatch Thread (`voice_dispatch`)
 * ========================================================================== */

export const VoiceDispatchBlockView: React.FC<{
  data: VoiceDispatchBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const notes = data.notes ?? [];
  const layout = data.layout ?? 'dispatch_thread';
  const accent = data.accentColor ?? '#38bdf8';
  const [expandedId, setExpandedId] = React.useState<string | null>(notes[0]?.id ?? null);

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const itemCls = isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      {(data.title || data.subtitle) && (
        <header className="mb-4">
          {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
          {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
        </header>
      )}

      <div
        className={
          layout === 'bento_voice_cards'
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
            : layout === 'compact_quote_strip'
              ? 'flex flex-col gap-2.5'
              : 'space-y-3.5'
        }
      >
        {notes.map((note) => {
          const avatarSrc = safeMediaUrl(note.avatarUrl);
          const audioSrc = safeMediaUrl(note.audioUrl);
          const peaks =
            note.peaks && note.peaks.length > 0
              ? note.peaks
              : [0.3, 0.7, 0.5, 0.9, 0.65, 0.8, 0.45, 0.6];
          const isExpanded = expandedId === note.id || layout === 'bento_voice_cards';

          return (
            <div key={note.id} className={`rounded-xl border p-4 ${itemCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {avatarSrc ? (
                    <img
                      src={avatarSrc}
                      alt={note.speaker}
                      className="h-10 w-10 rounded-full object-cover border"
                      style={{ borderColor: accent }}
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                      style={{ backgroundColor: accent }}
                    >
                      {note.speaker.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-bold">{note.speaker}</div>
                    <div className={`text-[11px] ${subTextCls}`}>
                      {[note.role, note.location, note.recordedAt].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </div>
                <span
                  className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-950"
                  style={{ backgroundColor: accent }}
                >
                  {note.durationLabel}
                </span>
              </div>

              <div className="mt-3 flex h-8 items-center gap-1 rounded-lg bg-slate-950/15 px-2.5">
                {peaks.map((amp, i) => (
                  <span
                    key={i}
                    className="flex-1 rounded-full"
                    style={{
                      height: `${Math.max(18, Math.round(amp * 100))}%`,
                      backgroundColor: i % 2 === 0 ? accent : `${accent}88`,
                    }}
                  />
                ))}
              </div>

              <p className="mt-3 text-sm font-medium leading-relaxed">“{note.quote}”</p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {audioSrc && (
                  <audio controls preload="metadata" src={audioSrc} className="h-8 max-w-full" />
                )}
                {note.summary && (
                  <button
                    type="button"
                    onClick={() => setExpandedId(expandedId === note.id ? null : note.id)}
                    className="text-xs font-semibold hover:underline"
                    style={{ color: accent }}
                  >
                    {isExpanded ? 'Hide Dispatch Note' : 'Read Summary'}
                  </button>
                )}
              </div>

              {note.summary && isExpanded && (
                <div
                  className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
                    isDark
                      ? 'border-slate-800 bg-slate-950 text-slate-300'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {note.summary}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
        >
          <span>{data.caption}</span>
          {data.sourceAttribution && (
            <span className="font-mono">Source: {data.sourceAttribution}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
};
