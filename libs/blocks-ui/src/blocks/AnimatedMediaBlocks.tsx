'use client';

import React from 'react';
import type {
  AnimatedProcessBlock,
  BarChartRaceBlock,
  KineticMetricsBlock,
  KineticTypographyBlock,
} from '@ai-news/schemas';

const DEFAULT_RACE_PALETTE = [
  '#38bdf8',
  '#818cf8',
  '#34d399',
  '#f472b6',
  '#fbbf24',
  '#fb7185',
  '#22d3ee',
  '#a78bfa',
];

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

function formatMetricNumber(val: number, decimals = 0, prefix = '', suffix = ''): string {
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${prefix}${formatted}${suffix}`;
}

/* ============================================================================
 * 1. Animated Bar Chart Race (`bar_chart_race`)
 * ========================================================================== */

const BAR_RACE_CSS = `
@keyframes gpRaceShine {
  0% { transform: translateX(-120%); opacity: 0; }
  45% { opacity: 0.25; }
  100% { transform: translateX(220%); opacity: 0; }
}
.gp-race-sheen {
  animation: gpRaceShine 2.8s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-race-sheen { animation: none !important; }
}
`;

export const BarChartRaceBlockView: React.FC<{
  data: BarChartRaceBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const frames = data.frames ?? [];
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const frameDurationMs = data.frameDurationMs ?? 1500;
  const maxBars = data.maxBars ?? 8;
  const palette = data.palette && data.palette.length >= 2 ? data.palette : DEFAULT_RACE_PALETTE;
  const loop = data.loop ?? true;
  const autoplay = data.autoplay ?? true;

  // Initialize on the final frame during SSR so static PNG/PDF captures show peak rankings cleanly,
  // then optionally begin playback from frame 0 in interactive client sessions when autoplay is on.
  const [frameIndex, setFrameIndex] = React.useState<number>(Math.max(0, frames.length - 1));
  const [playing, setPlaying] = React.useState<boolean>(
    autoplay && canAnimate && frames.length > 1
  );
  const [speed, setSpeed] = React.useState<0.5 | 1 | 2>(1);
  const hasMountedRef = React.useRef(false);

  React.useEffect(() => {
    if (!hasMountedRef.current && autoplay && canAnimate && frames.length > 1) {
      hasMountedRef.current = true;
      setFrameIndex(0);
      setPlaying(true);
    }
  }, [autoplay, canAnimate, frames.length]);

  React.useEffect(() => {
    if (!playing || !canAnimate || frames.length <= 1) return;
    const intervalMs = Math.max(250, Math.round(frameDurationMs / speed));
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev + 1 < frames.length) return prev + 1;
        if (loop) return 0;
        setPlaying(false);
        return prev;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, canAnimate, frames.length, frameDurationMs, speed, loop]);

  const safeIdx = Math.min(Math.max(0, frameIndex), Math.max(0, frames.length - 1));
  const currentFrame = frames[safeIdx];
  const sortedEntries = React.useMemo(() => {
    if (!currentFrame) return [];
    return [...currentFrame.bars].sort((a, b) => b.value - a.value).slice(0, maxBars);
  }, [currentFrame, maxBars]);

  const maxVal = React.useMemo(
    () => Math.max(1, ...sortedEntries.map((entry) => Math.abs(entry.value))),
    [sortedEntries]
  );

  // Map consistent color by entry ID / category so bars keep their identity as ranks overtake
  const categoryColors = React.useMemo(() => {
    const map = new Map<string, string>();
    let idx = 0;
    for (const f of frames) {
      for (const entry of f.bars) {
        const key = entry.category || entry.id;
        if (!map.has(key)) {
          map.set(key, entry.color || palette[idx % palette.length]);
          idx += 1;
        }
      }
    }
    return map;
  }, [frames, palette]);

  const uniqueCategories = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const entry of sortedEntries) {
      if (entry.category && !seen.has(entry.category)) {
        seen.set(entry.category, entry.color || categoryColors.get(entry.category) || palette[0]);
      }
    }
    return Array.from(seen.entries());
  }, [sortedEntries, categoryColors, palette]);

  const isDark = theme === 'dark';
  const rowHeight = 44;
  const chartHeight = Math.max(180, sortedEntries.length * rowHeight + 12);

  return (
    <section
      aria-label={data.title ?? 'Animated bar chart race'}
      className={`my-8 relative overflow-hidden rounded-2xl border shadow-lg transition-colors ${
        isDark
          ? 'border-slate-800/90 bg-gradient-to-br from-[#090d18] via-[#0f172a] to-[#0a1020] text-slate-100'
          : 'border-slate-200 bg-gradient-to-br from-white via-slate-50 to-sky-50/40 text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: BAR_RACE_CSS }} />

      {/* Header + Controls */}
      <header
        className={`flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-500">
            <span className="inline-block h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
            <span>Ranked Timeline Race</span>
            {currentFrame?.period && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                  isDark ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-100 text-sky-700'
                }`}
              >
                {currentFrame.period}
              </span>
            )}
          </div>
          {data.title && (
            <h3 className="mt-1 text-lg font-extrabold tracking-tight">{data.title}</h3>
          )}
          {data.subtitle && (
            <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {data.subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (!playing && safeIdx >= frames.length - 1) setFrameIndex(0);
              setPlaying((p) => !p);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              playing
                ? isDark
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
                : 'bg-sky-600 text-white hover:bg-sky-500'
            }`}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setFrameIndex(0);
              setPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              isDark
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            Restart
          </button>
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 0.5 : 1))}
            className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold ${
              isDark
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {speed}x
          </button>
        </div>
      </header>

      {/* Race Stage */}
      <div className="relative px-5 py-5">
        {currentFrame?.period && (
          <div
            aria-hidden="true"
            className={`pointer-events-none select-none absolute right-6 bottom-5 font-mono text-5xl sm:text-6xl font-black tracking-tighter tabular-nums ${
              isDark ? 'text-white/10' : 'text-slate-900/10'
            }`}
          >
            {currentFrame.period}
          </div>
        )}

        <div className="relative w-full" style={{ height: `${chartHeight}px` }}>
          {sortedEntries.map((entry, rankIdx) => {
            const color =
              entry.color ||
              categoryColors.get(entry.category || entry.id) ||
              palette[rankIdx % palette.length];
            const pct = Math.max(4, Math.min(100, (Math.abs(entry.value) / maxVal) * 100));
            const formatted = `${data.valuePrefix ?? ''}${entry.value.toLocaleString('en-US', {
              maximumFractionDigits: 2,
            })}${data.unit ? ` ${data.unit}` : ''}`;

            return (
              <div
                key={entry.id}
                style={{
                  transform: `translateY(${rankIdx * rowHeight}px)`,
                  transition: canAnimate
                    ? 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'none',
                }}
                className="absolute left-0 right-0 flex h-9 items-center gap-3"
              >
                <span
                  className={`w-7 shrink-0 rounded-md py-0.5 text-center font-mono text-[11px] font-bold ${
                    rankIdx === 0
                      ? 'bg-amber-400/20 text-amber-400'
                      : isDark
                        ? 'bg-slate-800/80 text-slate-400'
                        : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  #{rankIdx + 1}
                </span>

                <div className="w-32 sm:w-44 shrink-0 truncate">
                  <span className="text-xs font-semibold">{entry.label}</span>
                  {entry.category && (
                    <span
                      className={`ml-1.5 inline-block rounded px-1.5 py-0.2 text-[9px] font-medium uppercase ${
                        isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {entry.category}
                    </span>
                  )}
                </div>

                <div className="relative flex-1 h-7 rounded-lg overflow-hidden bg-slate-500/10">
                  <div
                    className="relative h-full rounded-lg overflow-hidden flex items-center"
                    style={{
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                      boxShadow: `0 0 18px ${color}33`,
                      transition: canAnimate
                        ? 'width 560ms cubic-bezier(0.22, 1, 0.36, 1)'
                        : 'none',
                    }}
                  >
                    <div
                      className="gp-race-sheen pointer-events-none absolute inset-y-0 w-1/3"
                      style={{
                        background:
                          'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
                      }}
                    />
                  </div>
                </div>

                <span className="w-24 sm:w-28 shrink-0 text-right font-mono text-xs font-bold tabular-nums">
                  {formatted}
                </span>
              </div>
            );
          })}
        </div>

        {currentFrame?.note && (
          <div
            className={`mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
              isDark
                ? 'border-sky-500/30 bg-sky-500/10 text-sky-200'
                : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            <span className="font-mono font-bold uppercase text-[10px]">
              {currentFrame.period}:
            </span>
            <span>{currentFrame.note}</span>
          </div>
        )}
      </div>

      {/* Interactive Frame Scrubber & Category Legend */}
      <div
        className={`border-t px-5 py-3 space-y-2.5 ${
          isDark ? 'border-slate-800/80 bg-slate-950/40' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        {frames.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {frames.map((frame, idx) => (
              <button
                key={`${frame.period}-${idx}`}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setFrameIndex(idx);
                }}
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition-all ${
                  idx === safeIdx
                    ? 'bg-sky-500 text-white shadow-sm'
                    : isDark
                      ? 'bg-slate-800/80 text-slate-400 hover:text-white'
                      : 'bg-slate-200/70 text-slate-600 hover:text-slate-900'
                }`}
              >
                {frame.period}
              </button>
            ))}
          </div>
        )}

        {uniqueCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {uniqueCategories.map(([cat, col]) => (
              <span key={cat} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: col }} />
                <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>{cat}</span>
              </span>
            ))}
          </div>
        )}

        <div className={`text-[11px] space-y-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && (
            <p>Animation paused cleanly to respect prefers-reduced-motion preference.</p>
          )}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
          {data.methodology && <p>Methodology: {data.methodology}</p>}
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 2. Kinetic Metrics Wall (`kinetic_metrics`)
 * ========================================================================== */

const KINETIC_METRICS_CSS = `
@keyframes gpMetricFadeUp {
  0% { opacity: 0; transform: translateY(10px) scale(0.98); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes gpSparkPulse {
  0%, 100% { transform: scaleY(0.92); opacity: 0.85; }
  50% { transform: scaleY(1); opacity: 1; }
}
.gp-km-card {
  animation: gpMetricFadeUp 560ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.gp-km-spark {
  transform-origin: bottom center;
  animation: gpSparkPulse 2.4s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-km-card, .gp-km-spark { animation: none !important; }
}
`;

export const KineticMetricsBlockView: React.FC<{
  data: KineticMetricsBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'bento';
  const columns = data.columns ?? (data.items.length >= 4 ? 4 : data.items.length === 2 ? 2 : 3);
  const durationMs = data.durationMs ?? 1100;
  const staggerMs = data.staggerMs ?? 90;
  const loop = data.loop ?? false;

  // Initialize progress at 1 so SSR renders true target metrics; smoothly replay 0->1 on client
  const [progress, setProgress] = React.useState<number>(1);
  const [runSeed, setRunSeed] = React.useState<number>(0);

  React.useEffect(() => {
    if (!canAnimate) {
      setProgress(1);
      return;
    }

    let rafId = 0;
    let loopTimer = 0;
    const totalWindow = durationMs + staggerMs * Math.max(0, data.items.length - 1);

    const startCycle = () => {
      const startTime = performance.now();
      const tick = (now: number) => {
        const raw = Math.min(1, (now - startTime) / Math.max(150, durationMs));
        const eased = 1 - Math.pow(1 - raw, 3);
        setProgress(eased);
        if (raw < 1) {
          rafId = requestAnimationFrame(tick);
        } else if (loop) {
          loopTimer = window.setTimeout(startCycle, totalWindow + 900);
        }
      };
      setProgress(0);
      rafId = requestAnimationFrame(tick);
    };

    startCycle();
    return () => {
      cancelAnimationFrame(rafId);
      if (loopTimer) window.clearTimeout(loopTimer);
    };
  }, [canAnimate, durationMs, staggerMs, loop, data.items.length, runSeed]);

  const isDark = theme === 'dark';
  const gridColsClass =
    columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <section
      aria-label={data.title ?? 'Kinetic metrics wall'}
      className={`my-8 rounded-2xl border overflow-hidden shadow-lg ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#070b14] via-[#0e1526] to-[#08101e] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: KINETIC_METRICS_CSS }} />

      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200'
        }`}
      >
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Live Telemetry Wall · {layout.replace('_', ' ')}</span>
          </div>
          {data.title && <h3 className="mt-0.5 text-lg font-extrabold">{data.title}</h3>}
          {data.subtitle && (
            <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {data.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRunSeed((n) => n + 1)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500'
              : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-500'
          }`}
        >
          Replay Counters
        </button>
      </header>

      <div className={`grid gap-4 p-5 ${gridColsClass}`}>
        {data.items.map((item, idx) => {
          const accent = item.accentColor || '#38bdf8';
          const animatedValue = item.value * progress;
          const formatted = formatMetricNumber(
            animatedValue,
            item.decimals ?? 0,
            item.prefix ?? '',
            item.suffix ?? ''
          );
          const ringPct =
            item.ringProgress ??
            (item.targetValue
              ? Math.min(100, Math.max(0, (item.value / item.targetValue) * 100))
              : undefined);
          const radius = 26;
          const circumference = 2 * Math.PI * radius;
          const dashOffset =
            ringPct !== undefined
              ? circumference * (1 - (Math.min(100, Math.max(0, ringPct)) * progress) / 100)
              : 0;
          const sparkMax = item.sparkline?.length ? Math.max(...item.sparkline, 1) : 1;
          const isSpotlightHero = layout === 'spotlight' && idx === 0;

          return (
            <div
              key={item.id}
              style={{
                animationDelay: canAnimate ? `${idx * staggerMs}ms` : '0ms',
                boxShadow: isDark ? `inset 0 1px 0 ${accent}33` : undefined,
              }}
              className={`gp-km-card relative flex flex-col justify-between rounded-xl border p-4 ${
                isSpotlightHero ? 'sm:col-span-2' : ''
              } ${
                isDark ? 'border-slate-800/90 bg-slate-900/65' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div
                className="pointer-events-none absolute top-0 left-4 right-4 h-0.5 rounded-full"
                style={{ background: `linear-gradient(90deg, ${accent}, transparent)` }}
              />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className={`text-xs font-semibold uppercase tracking-wider ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {item.label}
                  </div>
                  <div
                    className={`mt-2 font-mono font-black tracking-tight tabular-nums ${
                      isSpotlightHero ? 'text-4xl' : 'text-2xl sm:text-3xl'
                    }`}
                    style={{ color: isDark ? '#f8fafc' : '#0f172a' }}
                  >
                    {formatted}
                  </div>
                </div>

                {(ringPct !== undefined || layout === 'rings') && (
                  <svg width="64" height="64" viewBox="0 0 64 64" className="shrink-0 -rotate-90">
                    <circle
                      cx="32"
                      cy="32"
                      r={radius}
                      fill="none"
                      stroke={isDark ? '#1e293b' : '#e2e8f0'}
                      strokeWidth="6"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={radius}
                      fill="none"
                      stroke={accent}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                )}
              </div>

              {item.sparkline && item.sparkline.length >= 2 && (
                <div className="mt-3 flex h-8 items-end gap-1">
                  {item.sparkline.map((pt, sIdx) => (
                    <span
                      key={sIdx}
                      className="gp-km-spark flex-1 rounded-t-sm"
                      style={{
                        height: `${Math.max(15, Math.round((pt / sparkMax) * 100 * progress))}%`,
                        backgroundColor: accent,
                        opacity: 0.4 + (sIdx / item.sparkline!.length) * 0.6,
                        animationDelay: `${sIdx * 80}ms`,
                      }}
                    />
                  ))}
                </div>
              )}

              {item.targetValue !== undefined && ringPct === undefined && (
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-500/20">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.round((item.value / item.targetValue) * 100 * progress))}%`,
                      backgroundColor: accent,
                    }}
                  />
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                {item.delta && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                      item.trend === 'down'
                        ? 'bg-rose-500/15 text-rose-400'
                        : item.trend === 'neutral'
                          ? 'bg-slate-500/15 text-slate-400'
                          : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {item.trend === 'down' ? '▼' : item.trend === 'neutral' ? '●' : '▲'}{' '}
                    {item.delta}
                  </span>
                )}
                {item.subtitle && (
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                    {item.subtitle}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(data.caption || data.sourceAttribution || !canAnimate) && (
        <footer
          className={`border-t px-5 py-3 text-[11px] space-y-1 ${
            isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && <p>Motion paused in accordance with prefers-reduced-motion.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};

/* ============================================================================
 * 3. Kinetic Typography (`kinetic_typography`)
 * ========================================================================== */

const KINETIC_TYPE_CSS = `
@keyframes gpWordIn {
  0% { opacity: 0; transform: translateY(12px); filter: blur(4px); }
  100% { opacity: 1; transform: translateY(0); filter: blur(0); }
}
@keyframes gpHighlightSweep {
  0% { background-size: 0% 100%; }
  100% { background-size: 100% 100%; }
}
@keyframes gpBlinkCursor {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}
.gp-kt-word {
  display: inline-block;
  animation: gpWordIn 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.gp-kt-highlight {
  background-repeat: no-repeat;
  background-position: 0 88%;
  animation: gpHighlightSweep 900ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.gp-kt-cursor {
  animation: gpBlinkCursor 0.9s step-end infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-kt-word, .gp-kt-highlight, .gp-kt-cursor { animation: none !important; }
}
`;

export const KineticTypographyBlockView: React.FC<{
  data: KineticTypographyBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const beats = data.beats ?? [];
  const effect = data.effect ?? 'highlight_sweep';
  const visualStyle = data.visualStyle ?? (theme === 'light' ? 'paper' : 'gradient');
  const accent = data.accentColor || '#38bdf8';
  const durationMs = data.durationMs ?? 2400;
  const staggerMs = data.staggerMs ?? 65;
  const loop = data.loop ?? true;

  const [beatIdx, setBeatIdx] = React.useState(0);
  const [replaySeed, setReplaySeed] = React.useState(0);
  const [typedChars, setTypedChars] = React.useState<number>(Number.MAX_SAFE_INTEGER);

  React.useEffect(() => {
    if (!canAnimate || beats.length <= 1) return;
    const id = window.setInterval(() => {
      setBeatIdx((curr) => {
        if (curr + 1 < beats.length) return curr + 1;
        return loop ? 0 : curr;
      });
    }, durationMs);
    return () => window.clearInterval(id);
  }, [canAnimate, beats.length, durationMs, loop]);

  const activeBeat = beats[beatIdx];
  const activeEyebrow = activeBeat?.eyebrow ?? data.eyebrow;
  const activeHeadline = activeBeat?.headline ?? data.headline;
  const activeSub = activeBeat?.detail ?? data.subheadline;
  const activeHighlight = activeBeat?.accentWord ?? data.highlightPhrase;

  React.useEffect(() => {
    if (effect !== 'typewriter' || !canAnimate) {
      setTypedChars(Number.MAX_SAFE_INTEGER);
      return;
    }
    setTypedChars(0);
    const stepMs = Math.max(18, Math.round(durationMs / Math.max(8, activeHeadline.length)));
    const timer = window.setInterval(() => {
      setTypedChars((c) => {
        if (c >= activeHeadline.length) {
          window.clearInterval(timer);
          return c;
        }
        return c + 1;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [effect, canAnimate, activeHeadline, durationMs, replaySeed]);

  const stageStyle =
    visualStyle === 'paper'
      ? 'bg-[#faf7f2] text-slate-900 border-amber-200/80'
      : visualStyle === 'neon'
        ? 'bg-[#050811] text-white border-sky-500/30'
        : visualStyle === 'editorial'
          ? theme === 'dark'
            ? 'bg-slate-900 text-slate-50 border-slate-700'
            : 'bg-white text-slate-900 border-slate-300'
          : 'bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white border-indigo-500/30';

  const displayedHeadline =
    effect === 'typewriter' && canAnimate ? activeHeadline.slice(0, typedChars) : activeHeadline;

  const words = displayedHeadline.split(/\s+/).filter(Boolean);

  const renderStyledHeadline = () => {
    if (
      effect === 'highlight_sweep' &&
      activeHighlight &&
      displayedHeadline.includes(activeHighlight)
    ) {
      const idx = displayedHeadline.indexOf(activeHighlight);
      const before = displayedHeadline.slice(0, idx);
      const after = displayedHeadline.slice(idx + activeHighlight.length);
      return (
        <>
          <span>{before}</span>
          <mark
            className="gp-kt-highlight rounded px-1.5 py-0.5 text-inherit"
            style={{
              backgroundImage: `linear-gradient(120deg, ${accent}44 0%, ${accent}66 100%)`,
              boxShadow: `inset 0 -3px 0 ${accent}`,
              animationDuration: `${Math.min(1400, durationMs)}ms`,
            }}
          >
            {activeHighlight}
          </mark>
          <span>{after}</span>
        </>
      );
    }

    if (effect === 'word_reveal' || effect === 'split_slide' || effect === 'beat_sequence') {
      return words.map((word, wIdx) => {
        const isHit =
          activeHighlight &&
          word.toLowerCase().includes(activeHighlight.toLowerCase().split(/\s+/)[0]);
        return (
          <React.Fragment key={`${replaySeed}-${beatIdx}-${wIdx}`}>
            <span
              className="gp-kt-word"
              style={{
                animationDelay: canAnimate ? `${wIdx * staggerMs}ms` : '0ms',
                color: isHit ? accent : undefined,
              }}
            >
              {word}
            </span>
            {wIdx < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        );
      });
    }

    return (
      <>
        <span>{displayedHeadline}</span>
        {effect === 'typewriter' && canAnimate && (
          <span
            className="gp-kt-cursor ml-1 inline-block w-1.5 h-7 align-middle"
            style={{ backgroundColor: accent }}
          />
        )}
      </>
    );
  };

  return (
    <section
      aria-label={data.headline}
      className={`my-8 relative overflow-hidden rounded-2xl border p-6 sm:p-10 shadow-xl ${stageStyle}`}
    >
      <style dangerouslySetInnerHTML={{ __html: KINETIC_TYPE_CSS }} />

      {visualStyle === 'neon' || visualStyle === 'gradient' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl opacity-25"
          style={{ background: accent }}
        />
      ) : null}

      <div className="relative z-10 max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {activeEyebrow && (
            <span
              className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-widest"
              style={{
                backgroundColor: `${accent}22`,
                color: visualStyle === 'paper' ? '#0f172a' : accent,
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
              {activeEyebrow}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setBeatIdx(0);
              setReplaySeed((s) => s + 1);
            }}
            className="rounded-lg border border-current/20 px-2.5 py-1 text-[11px] font-semibold opacity-75 hover:opacity-100"
          >
            Replay
          </button>
        </div>

        <h3
          className={`text-2xl sm:text-4xl font-black tracking-tight leading-tight ${
            visualStyle === 'editorial' ? 'font-serif' : ''
          }`}
        >
          {renderStyledHeadline()}
        </h3>

        {activeSub && (
          <p className="text-base sm:text-lg opacity-80 leading-relaxed">{activeSub}</p>
        )}

        {beats.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {beats.map((beat, idx) => (
              <button
                key={beat.id}
                type="button"
                onClick={() => setBeatIdx(idx)}
                className="h-2 rounded-full transition-all"
                aria-label={`Beat ${idx + 1}: ${beat.headline}`}
                style={{
                  width: idx === beatIdx ? '28px' : '10px',
                  backgroundColor: idx === beatIdx ? accent : 'rgba(148,163,184,0.35)',
                }}
              />
            ))}
          </div>
        )}

        {(data.ctaLabel || data.attribution || data.caption) && (
          <footer className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-current/15 text-xs opacity-80">
            <div className="space-y-0.5">
              {data.attribution && <p className="font-semibold">— {data.attribution}</p>}
              {data.caption && <p>{data.caption}</p>}
            </div>
            {data.ctaLabel && (
              <span
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                style={{ backgroundColor: accent }}
              >
                {data.ctaLabel} →
              </span>
            )}
          </footer>
        )}
      </div>
    </section>
  );
};

/* ============================================================================
 * 4. Animated Process / Signal Pipeline (`animated_process`)
 * ========================================================================== */

const PROCESS_CSS = `
@keyframes gpDashFlow {
  to { stroke-dashoffset: -32; }
}
@keyframes gpNodePulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(56,189,248,0.45); }
  50% { box-shadow: 0 0 0 8px rgba(56,189,248,0); }
}
.gp-proc-dash {
  stroke-dasharray: 6 6;
  animation: gpDashFlow 1.1s linear infinite;
}
.gp-proc-pulse {
  animation: gpNodePulse 1.8s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-proc-dash, .gp-proc-pulse { animation: none !important; }
}
`;

export const AnimatedProcessBlockView: React.FC<{
  data: AnimatedProcessBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const steps = data.steps ?? [];
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'pipeline';
  const flowSpeedMs = data.flowSpeedMs ?? 1500;
  const loop = data.loop ?? true;
  const autoplay = data.autoplay ?? true;
  const accent = data.accentColor || '#38bdf8';
  const particleColor = data.particleColor || '#22d3ee';

  const defaultActive = Math.max(
    0,
    steps.findIndex((s) => s.status === 'active')
  );
  const [activeIdx, setActiveIdx] = React.useState(defaultActive >= 0 ? defaultActive : 0);
  const [playing, setPlaying] = React.useState(autoplay && canAnimate && steps.length > 1);

  React.useEffect(() => {
    if (!playing || !canAnimate || steps.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => {
        if (prev + 1 < steps.length) return prev + 1;
        if (loop) return 0;
        setPlaying(false);
        return prev;
      });
    }, flowSpeedMs);
    return () => window.clearInterval(id);
  }, [playing, canAnimate, steps.length, flowSpeedMs, loop]);

  const isDark = theme === 'dark';
  const safeIdx = Math.min(activeIdx, Math.max(0, steps.length - 1));
  const currentStep = steps[safeIdx];

  return (
    <section
      aria-label={data.title ?? 'Animated process pipeline'}
      className={`my-8 rounded-2xl border overflow-hidden shadow-lg ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#080d1a] via-[#0f172a] to-[#0a1324] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: PROCESS_CSS }} />

      <header
        className={`flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800' : 'border-slate-200'
        }`}
      >
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-cyan-400">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
            <span>Signal Architecture · {layout}</span>
          </div>
          {data.title && <h3 className="mt-0.5 text-lg font-extrabold">{data.title}</h3>}
          {data.subtitle && (
            <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {data.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors ${
            playing ? 'bg-slate-700 hover:bg-slate-600' : 'bg-cyan-600 hover:bg-cyan-500'
          }`}
        >
          {playing ? 'Pause Signal' : 'Play Signal'}
        </button>
      </header>

      <div className="p-5">
        {layout === 'vertical' ? (
          <div className="relative pl-6 space-y-4">
            <div
              className="absolute left-2.5 top-3 bottom-3 w-0.5"
              style={{ background: `linear-gradient(180deg, ${accent}, ${particleColor}44)` }}
            />
            {steps.map((step, idx) => {
              const isActive = idx === safeIdx;
              const stepColor = step.color || accent;
              const effectiveStatus = isActive
                ? 'active'
                : (step.status ?? (idx < safeIdx ? 'done' : 'pending'));
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIdx(idx);
                  }}
                  className={`relative block w-full text-left rounded-xl border p-4 transition-all ${
                    isActive
                      ? isDark
                        ? 'border-cyan-400/70 bg-cyan-500/10 shadow-md'
                        : 'border-cyan-500 bg-cyan-50 shadow-sm'
                      : isDark
                        ? 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                        : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`absolute -left-5 top-5 h-3.5 w-3.5 rounded-full border-2 ${
                      isActive && canAnimate ? 'gp-proc-pulse' : ''
                    }`}
                    style={{
                      backgroundColor: effectiveStatus === 'pending' ? '#1e293b' : stepColor,
                      borderColor: stepColor,
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {step.badge && (
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                          style={{ backgroundColor: stepColor }}
                        >
                          {step.badge}
                        </span>
                      )}
                      <span className="font-bold text-sm">{step.label}</span>
                    </div>
                    {step.metric && (
                      <span className="font-mono text-xs font-bold text-cyan-400">
                        {step.metric}
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {step.summary}
                  </p>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Connected Pipeline / Cycle SVG Beam Track */}
            <svg viewBox="0 0 800 54" className="w-full h-11 overflow-visible">
              <line
                x1="48"
                y1="27"
                x2="752"
                y2="27"
                stroke={isDark ? '#1e293b' : '#cbd5e1'}
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                id={`gp-flow-${steps[0]?.id ?? 'pipe'}`}
                d={
                  layout === 'cycle' ? 'M 48 27 Q 400 4 752 27 Q 400 50 48 27' : 'M 48 27 L 752 27'
                }
                fill="none"
                stroke={accent}
                strokeWidth="2.5"
                className={canAnimate ? 'gp-proc-dash' : ''}
              />
              {canAnimate && (
                <circle r="5.5" fill={particleColor}>
                  <animateMotion
                    dur={`${Math.max(1.2, flowSpeedMs / 650)}s`}
                    repeatCount="indefinite"
                    path={
                      layout === 'cycle'
                        ? 'M 48 27 Q 400 4 752 27 Q 400 50 48 27'
                        : 'M 48 27 L 752 27'
                    }
                  />
                </circle>
              )}
              {steps.map((step, idx) => {
                const cx = 48 + (idx / Math.max(1, steps.length - 1)) * 704;
                const active = idx === safeIdx;
                const col = step.color || accent;
                return (
                  <g
                    key={step.id}
                    onClick={() => {
                      setPlaying(false);
                      setActiveIdx(idx);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {active && (
                      <circle cx={cx} cy="27" r="15" fill={particleColor} opacity="0.24" />
                    )}
                    <circle
                      cx={cx}
                      cy="27"
                      r={active ? 10 : 7}
                      fill={active ? particleColor : col}
                      stroke={isDark ? '#0f172a' : '#ffffff'}
                      strokeWidth="2.5"
                    />
                  </g>
                );
              })}
            </svg>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, idx) => {
                const active = idx === safeIdx;
                const col = step.color || accent;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setActiveIdx(idx);
                    }}
                    className={`rounded-xl border p-3.5 text-left transition-all ${
                      active
                        ? isDark
                          ? 'border-cyan-400/70 bg-cyan-500/10 ring-1 ring-cyan-400/30'
                          : 'border-cyan-500 bg-cyan-50 ring-1 ring-cyan-400/30'
                        : isDark
                          ? 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                          : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                        style={{ backgroundColor: active ? particleColor : col }}
                      >
                        {step.badge || `0${idx + 1}`}
                      </span>
                      <span className="font-mono text-[10px] uppercase opacity-70">
                        {active ? 'ACTIVE' : (step.status ?? 'READY')}
                      </span>
                    </div>
                    <div className="mt-2 font-bold text-sm">{step.label}</div>
                    <p
                      className={`mt-1 text-xs line-clamp-2 ${
                        isDark ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {step.summary}
                    </p>
                    {step.metric && (
                      <div className="mt-2 font-mono text-xs font-bold" style={{ color: col }}>
                        {step.metric}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {currentStep && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              isDark
                ? 'border-slate-800 bg-slate-950/60 text-slate-300'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <div>
              <span className="font-bold text-cyan-400">{currentStep.label}: </span>
              <span>{currentStep.summary}</span>
            </div>
            {currentStep.metric && (
              <span className="font-mono font-bold text-cyan-400">{currentStep.metric}</span>
            )}
          </div>
        )}
      </div>

      {(data.caption || data.sourceAttribution || !canAnimate) && (
        <footer
          className={`border-t px-5 py-3 text-[11px] space-y-1 ${
            isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && <p>Signal animation disabled cleanly per reduced-motion setting.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};
