'use client';

import React from 'react';
import type {
  AnimatedComparisonBlock,
  CardFlipDeckBlock,
  CountdownMilestoneBlock,
  LivePulseFeedBlock,
  OrbitalConstellationBlock,
} from '@ai-news/schemas';

function usePrefersReducedMotionLocal(): boolean {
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

/* ============================================================================
 * 5. Animated Comparison Duel / Speed Race / Split Meter (`animated_comparison`)
 * ========================================================================== */

const COMPARISON_CSS = `
@keyframes gpDuelGlint {
  0% { transform: translateX(-120%); opacity: 0; }
  45% { opacity: 0.35; }
  100% { transform: translateX(220%); opacity: 0; }
}
@keyframes gpSweepLine {
  0%, 100% { left: 18%; }
  50% { left: 82%; }
}
.gp-cmp-glint {
  animation: gpDuelGlint 2.6s ease-in-out infinite;
}
.gp-cmp-sweep {
  animation: gpSweepLine 3.6s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-cmp-glint, .gp-cmp-sweep { animation: none !important; }
}
`;

export const AnimatedComparisonBlockView: React.FC<{
  data: AnimatedComparisonBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotionLocal();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'duel_bars';
  const leftColor = data.leftColor || '#38bdf8';
  const rightColor = data.rightColor || '#f472b6';
  const durationMs = data.durationMs ?? 1200;
  const autoplay = data.autoplay ?? true;
  const loop = data.loop ?? false;

  const [progress, setProgress] = React.useState(1);
  const [replaySeed, setReplaySeed] = React.useState(0);

  React.useEffect(() => {
    if (!canAnimate || (!autoplay && replaySeed === 0)) {
      setProgress(1);
      return;
    }
    let raf = 0;
    let loopTimer = 0;
    const startRun = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const raw = Math.min(1, (now - start) / Math.max(200, durationMs));
        const eased = 1 - Math.pow(1 - raw, 3);
        setProgress(eased);
        if (raw < 1) raf = requestAnimationFrame(tick);
        else if (loop) loopTimer = window.setTimeout(startRun, 1400);
      };
      setProgress(0);
      raf = requestAnimationFrame(tick);
    };
    startRun();
    return () => {
      cancelAnimationFrame(raf);
      if (loopTimer) window.clearTimeout(loopTimer);
    };
  }, [canAnimate, autoplay, loop, durationMs, replaySeed]);

  const isDark = theme === 'dark';

  return (
    <section
      aria-label={data.title ?? `${data.leftTitle} vs ${data.rightTitle}`}
      className={`my-8 rounded-2xl border overflow-hidden shadow-xl ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#070b15] via-[#0f172a] to-[#111827] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: COMPARISON_CSS }} />

      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800' : 'border-slate-200'
        }`}
      >
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-400">
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
            <span>Head-to-Head Showdown · {layout.replace('_', ' ')}</span>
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
          onClick={() => setReplaySeed((s) => s + 1)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400'
              : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-500'
          }`}
        >
          Replay Duel
        </button>
      </header>

      {/* Contenders Banner */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 pt-5 pb-3">
        <div
          className="rounded-xl border border-current/10 p-3"
          style={{ backgroundColor: `${leftColor}14` }}
        >
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: leftColor }}
            />
            <span className="font-extrabold text-sm sm:text-base">{data.leftTitle}</span>
          </div>
          {data.leftBadge && (
            <span
              className="mt-1 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
              style={{ backgroundColor: leftColor }}
            >
              {data.leftBadge}
            </span>
          )}
        </div>

        <div
          className={`flex h-9 w-9 items-center justify-center rounded-full border font-black text-xs ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-300'
              : 'border-slate-300 bg-slate-100 text-slate-700'
          }`}
        >
          VS
        </div>

        <div
          className="rounded-xl border border-current/10 p-3 text-right"
          style={{ backgroundColor: `${rightColor}14` }}
        >
          <div className="flex items-center justify-end gap-2">
            <span className="font-extrabold text-sm sm:text-base">{data.rightTitle}</span>
            <span
              className="h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: rightColor }}
            />
          </div>
          {data.rightBadge && (
            <span
              className="mt-1 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
              style={{ backgroundColor: rightColor }}
            >
              {data.rightBadge}
            </span>
          )}
        </div>
      </div>

      {/* Comparison Rows */}
      <div className="space-y-4 px-5 pb-5">
        {data.metrics.map((metric) => {
          const maxVal = Math.max(1, Math.abs(metric.leftValue), Math.abs(metric.rightValue));
          const leftPct = Math.max(
            6,
            Math.round((Math.abs(metric.leftValue) / maxVal) * 100 * progress)
          );
          const rightPct = Math.max(
            6,
            Math.round((Math.abs(metric.rightValue) / maxVal) * 100 * progress)
          );
          const leftTxt =
            metric.leftDisplay ??
            `${(metric.leftValue * progress).toLocaleString('en-US', { maximumFractionDigits: 1 })}${metric.unit ? ` ${metric.unit}` : ''}`;
          const rightTxt =
            metric.rightDisplay ??
            `${(metric.rightValue * progress).toLocaleString('en-US', { maximumFractionDigits: 1 })}${metric.unit ? ` ${metric.unit}` : ''}`;

          return (
            <div
              key={metric.id}
              className={`rounded-xl border p-4 ${
                isDark ? 'border-slate-800/90 bg-slate-900/50' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider opacity-85">
                  {metric.label}
                </span>
                {metric.winner && metric.winner !== 'tie' && (
                  <span
                    className="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                    style={{
                      backgroundColor: metric.winner === 'left' ? leftColor : rightColor,
                    }}
                  >
                    Winner: {metric.winner === 'left' ? data.leftTitle : data.rightTitle}
                  </span>
                )}
              </div>

              {layout === 'speed_track' ? (
                <div className="space-y-2">
                  {[
                    { title: data.leftTitle, pct: leftPct, txt: leftTxt, col: leftColor },
                    { title: data.rightTitle, pct: rightPct, txt: rightTxt, col: rightColor },
                  ].map((lane, lIdx) => (
                    <div key={lIdx} className="flex items-center gap-3">
                      <span className="w-28 truncate text-xs font-semibold">{lane.title}</span>
                      <div className="relative flex-1 h-6 rounded-full bg-slate-500/15 overflow-hidden">
                        <div
                          className="relative h-full rounded-full overflow-hidden"
                          style={{
                            width: `${lane.pct}%`,
                            background: `linear-gradient(90deg, ${lane.col}, ${lane.col}bb)`,
                            boxShadow: `0 0 14px ${lane.col}44`,
                          }}
                        >
                          {canAnimate && (
                            <div
                              className="gp-cmp-glint absolute inset-y-0 w-1/3"
                              style={{
                                background:
                                  'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)',
                              }}
                            />
                          )}
                        </div>
                      </div>
                      <span className="w-24 text-right font-mono text-xs font-bold tabular-nums">
                        {lane.txt}
                      </span>
                    </div>
                  ))}
                </div>
              ) : layout === 'split_meter' ? (
                <div className="space-y-2">
                  <div className="relative h-8 rounded-xl overflow-hidden flex">
                    <div
                      className="h-full flex items-center pl-3 font-mono text-xs font-extrabold text-white transition-all"
                      style={{
                        width: `${Math.max(15, Math.round((leftPct / Math.max(1, leftPct + rightPct)) * 100))}%`,
                        backgroundColor: leftColor,
                      }}
                    >
                      {leftTxt}
                    </div>
                    <div
                      className="h-full flex-1 flex items-center justify-end pr-3 font-mono text-xs font-extrabold text-white"
                      style={{ backgroundColor: rightColor }}
                    >
                      {rightTxt}
                    </div>
                    {canAnimate && (
                      <div className="gp-cmp-sweep pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_#fff]" />
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex items-center gap-2 justify-end">
                    <span className="font-mono text-xs font-bold tabular-nums">{leftTxt}</span>
                    <div className="h-5 flex-1 rounded-l-lg bg-slate-500/15 flex justify-end overflow-hidden">
                      <div
                        className="h-full rounded-l-lg"
                        style={{
                          width: `${leftPct}%`,
                          background: `linear-gradient(270deg, ${leftColor}, ${leftColor}99)`,
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-[10px] font-mono opacity-40">|</span>
                  <div className="flex items-center gap-2">
                    <div className="h-5 flex-1 rounded-r-lg bg-slate-500/15 overflow-hidden">
                      <div
                        className="h-full rounded-r-lg"
                        style={{
                          width: `${rightPct}%`,
                          background: `linear-gradient(90deg, ${rightColor}, ${rightColor}99)`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums">{rightTxt}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {data.verdict && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              isDark
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span className="font-bold uppercase tracking-wider text-[10px] mr-2">Verdict:</span>
            {data.verdict}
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
          {!canAnimate && <p>Duel animation paused per prefers-reduced-motion.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};

/* ============================================================================
 * 6. Live Pulse Feed / Marquee Ribbon / Waveform Wall (`live_pulse_feed`)
 * ========================================================================== */

const PULSE_FEED_CSS = `
@keyframes gpMarqueeScroll {
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}
@keyframes gpEqBar {
  0%, 100% { transform: scaleY(0.35); }
  50% { transform: scaleY(1); }
}
.gp-marquee-track {
  display: flex;
  width: max-content;
  animation: gpMarqueeScroll linear infinite;
}
.gp-eq-bar {
  transform-origin: bottom center;
  animation: gpEqBar 1.1s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-marquee-track, .gp-eq-bar { animation: none !important; }
}
`;

export const LivePulseFeedBlockView: React.FC<{
  data: LivePulseFeedBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotionLocal();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'marquee';
  const speedMs = data.speedMs ?? 14000;
  const accent = data.accentColor || '#22d3ee';
  const pausedByDefault = data.pausedByDefault ?? false;
  const [paused, setPaused] = React.useState(pausedByDefault || !canAnimate);
  const [highlightIdx, setHighlightIdx] = React.useState(0);

  React.useEffect(() => {
    if (paused || !canAnimate || data.items.length === 0) return;
    const id = window.setInterval(() => {
      setHighlightIdx((i) => (i + 1) % data.items.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, [paused, canAnimate, data.items.length]);

  const isDark = theme === 'dark';

  const statusTone = (status: 'ok' | 'warn' | 'critical' | 'info' | undefined) => {
    switch (status) {
      case 'critical':
        return { dot: '#f43f5e', badge: 'bg-rose-500/15 text-rose-400' };
      case 'warn':
        return { dot: '#fbbf24', badge: 'bg-amber-500/15 text-amber-400' };
      case 'ok':
        return { dot: '#34d399', badge: 'bg-emerald-500/15 text-emerald-400' };
      default:
        return { dot: accent, badge: 'bg-sky-500/15 text-sky-400' };
    }
  };

  return (
    <section
      aria-label={data.title ?? 'Live telemetry pulse feed'}
      className={`my-8 rounded-2xl border overflow-hidden shadow-lg ${
        isDark
          ? 'border-slate-800 bg-[#070b14] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: PULSE_FEED_CSS }} />

      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 ${
          isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div>
          <div
            className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: accent }}
          >
            <span
              className={`h-2 w-2 rounded-full ${!paused && canAnimate ? 'animate-ping' : ''}`}
              style={{ backgroundColor: accent }}
            />
            <span>Live Pulse Stream · {layout.replace('_', ' ')}</span>
          </div>
          {data.title && <h3 className="mt-0.5 text-base font-extrabold">{data.title}</h3>}
          {data.subtitle && (
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {data.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400'
              : 'border-slate-300 bg-white text-slate-700 hover:border-cyan-500'
          }`}
        >
          {paused ? 'Resume Feed' : 'Pause Feed'}
        </button>
      </header>

      {layout === 'marquee' ? (
        <div className="relative overflow-hidden py-5">
          <div
            className="gp-marquee-track gap-3 px-4"
            style={{
              animationDuration: `${speedMs}ms`,
              animationPlayState: paused || !canAnimate ? 'paused' : 'running',
            }}
          >
            {[...data.items, ...data.items].map((item, idx) => {
              const tone = statusTone(item.status);
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className={`w-64 shrink-0 rounded-xl border p-3.5 ${
                    isDark ? 'border-slate-800 bg-slate-900/75' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase">
                    <span className="inline-flex items-center gap-1.5 font-bold opacity-80">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tone.dot }}
                      />
                      {item.tag}
                    </span>
                    {item.delta && (
                      <span className={`rounded px-1.5 py-0.5 font-bold ${tone.badge}`}>
                        {item.delta}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold truncate">{item.title}</div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-lg font-black tabular-nums">{item.value}</span>
                    {item.timestamp && (
                      <span className="font-mono text-[10px] opacity-55">{item.timestamp}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : layout === 'waveform_wall' ? (
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((item, idx) => {
            const tone = statusTone(item.status);
            const active = idx === highlightIdx;
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 transition-all ${
                  active
                    ? isDark
                      ? 'border-cyan-400/60 bg-cyan-500/10'
                      : 'border-cyan-500 bg-cyan-50'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/50'
                      : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${tone.badge}`}
                  >
                    {item.tag}
                  </span>
                  <div className="flex h-4 items-end gap-0.5">
                    {[0, 1, 2, 3].map((barIdx) => (
                      <span
                        key={barIdx}
                        className="gp-eq-bar w-1 rounded-full"
                        style={{
                          height: '100%',
                          backgroundColor: tone.dot,
                          animationDelay: `${barIdx * 160 + idx * 90}ms`,
                          animationPlayState: paused || !canAnimate ? 'paused' : 'running',
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-2 font-mono text-xl font-black">{item.value}</div>
                <div className="text-xs font-semibold opacity-80">{item.title}</div>
                {item.delta && (
                  <div className="mt-1 font-mono text-[11px]" style={{ color: tone.dot }}>
                    {item.delta}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-4 space-y-2 font-mono text-xs">
          {data.items.map((item, idx) => {
            const tone = statusTone(item.status);
            const active = idx === highlightIdx;
            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                  active
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : isDark
                      ? 'border-slate-800/70 bg-slate-900/40'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: tone.dot }}
                  />
                  {item.timestamp && (
                    <span className="opacity-55 shrink-0">[{item.timestamp}]</span>
                  )}
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${tone.badge}`}
                  >
                    {item.tag}
                  </span>
                  <span className="truncate font-sans font-semibold">{item.title}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold">{item.value}</span>
                  {item.delta && <span style={{ color: tone.dot }}>{item.delta}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(data.caption || data.sourceAttribution || !canAnimate) && (
        <footer
          className={`border-t px-5 py-3 text-[11px] space-y-1 ${
            isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && <p>Live scroll paused for prefers-reduced-motion.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};

/* ============================================================================
 * 7. Countdown Flip Clock / Launch Milestone (`countdown_milestone`)
 * ========================================================================== */

const COUNTDOWN_CSS = `
@keyframes gpOrbitSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes gpBarShimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(220%); }
}
.gp-cm-spin {
  transform-origin: center;
  animation: gpOrbitSpin 12s linear infinite;
}
.gp-cm-shimmer {
  animation: gpBarShimmer 2.4s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-cm-spin, .gp-cm-shimmer { animation: none !important; }
}
`;

export const CountdownMilestoneBlockView: React.FC<{
  data: CountdownMilestoneBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotionLocal();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'launch_progress';
  const accent = data.accentColor || '#38bdf8';
  const animateOnLoad = data.animateOnLoad ?? true;
  const [tickSec, setTickSec] = React.useState(0);
  const [fillProgress, setFillProgress] = React.useState(1);

  React.useEffect(() => {
    if (!canAnimate) return;
    if (layout === 'flip_clock') {
      const id = window.setInterval(() => setTickSec((s) => s + 1), 1000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [canAnimate, layout]);

  React.useEffect(() => {
    if (!canAnimate || !animateOnLoad) {
      setFillProgress(1);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const raw = Math.min(1, (now - start) / 1000);
      setFillProgress(1 - Math.pow(1 - raw, 3));
      if (raw < 1) raf = requestAnimationFrame(step);
    };
    setFillProgress(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [canAnimate, animateOnLoad]);

  const pct = Math.max(
    0,
    Math.min(100, Math.round((data.currentValue / data.goalValue) * 100 * fillProgress))
  );
  const remainingSec = (() => {
    if (data.targetIsoDate) {
      const diff = Math.floor((Date.parse(data.targetIsoDate) - Date.now()) / 1000);
      if (Number.isFinite(diff) && diff > 0) return diff;
    }
    return Math.max(0, 12 * 86400 + 8 * 3600 + 42 * 60 + 55 - tickSec);
  })();
  const days = Math.floor(remainingSec / 86400);
  const hours = Math.floor((remainingSec % 86400) / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;

  const isDark = theme === 'dark';

  return (
    <section
      aria-label={data.title ?? data.eventLabel ?? 'Milestone tracker'}
      className={`my-8 rounded-2xl border overflow-hidden shadow-xl ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#070b14] via-[#111827] to-[#0a1020] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: COUNTDOWN_CSS }} />

      <div className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.eventLabel && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest"
                style={{ backgroundColor: `${accent}22`, color: accent }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full animate-pulse"
                  style={{ backgroundColor: accent }}
                />
                {data.eventLabel}
              </span>
            )}
            {data.title && (
              <h3 className="mt-1.5 text-xl font-black tracking-tight">{data.title}</h3>
            )}
            {data.subtitle && (
              <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {data.subtitle}
              </p>
            )}
          </div>

          <div className="text-right font-mono">
            <div className="text-2xl font-black tabular-nums" style={{ color: accent }}>
              {data.valuePrefix ?? ''}
              {Math.round(data.currentValue * fillProgress).toLocaleString('en-US')}
              {data.unit ? ` ${data.unit}` : ''}
            </div>
            <div className="text-[11px] opacity-65">
              Goal: {data.valuePrefix ?? ''}
              {data.goalValue.toLocaleString('en-US')}
              {data.unit ? ` ${data.unit}` : ''} ({pct}%)
            </div>
          </div>
        </div>

        {layout === 'flip_clock' && (
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'DAYS', val: String(days).padStart(2, '0') },
              { label: 'HOURS', val: String(hours).padStart(2, '0') },
              { label: 'MIN', val: String(mins).padStart(2, '0') },
              { label: 'SEC', val: String(secs).padStart(2, '0') },
            ].map((tile) => (
              <div
                key={tile.label}
                className={`relative rounded-xl border p-4 text-center overflow-hidden ${
                  isDark
                    ? 'border-slate-700 bg-gradient-to-b from-slate-800 to-slate-950 shadow-inner'
                    : 'border-slate-200 bg-gradient-to-b from-white to-slate-100 shadow-inner'
                }`}
              >
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/25" />
                <div className="font-mono text-3xl sm:text-4xl font-black tracking-tight tabular-nums">
                  {tile.val}
                </div>
                <div className="mt-1 font-mono text-[10px] font-bold tracking-widest opacity-60">
                  {tile.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {layout === 'orbital_rings' && (
          <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
            <svg width="160" height="160" viewBox="0 0 160 160" className="shrink-0">
              <circle
                cx="80"
                cy="80"
                r="66"
                fill="none"
                stroke={isDark ? '#1e293b' : '#e2e8f0'}
                strokeWidth="8"
              />
              <circle
                cx="80"
                cy="80"
                r="66"
                fill="none"
                stroke={accent}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 66}
                strokeDashoffset={2 * Math.PI * 66 * (1 - pct / 100)}
                transform="rotate(-90 80 80)"
              />
              <circle
                cx="80"
                cy="80"
                r="50"
                fill="none"
                stroke={accent}
                strokeOpacity="0.4"
                strokeWidth="2"
                strokeDasharray="6 6"
                className={canAnimate ? 'gp-cm-spin' : ''}
              />
              <text
                x="80"
                y="84"
                textAnchor="middle"
                fill={isDark ? '#f8fafc' : '#0f172a'}
                className="font-mono text-2xl font-black"
              >
                {pct}%
              </text>
            </svg>
            <div className="flex-1 text-xs space-y-2 opacity-85">
              <p className="font-semibold">
                Completion trajectory tracks live progress toward target threshold.
              </p>
              {data.targetIsoDate && (
                <p className="font-mono opacity-75">Target Date: {data.targetIsoDate}</p>
              )}
            </div>
          </div>
        )}

        {/* Progress Track */}
        <div className="space-y-2">
          <div className="relative h-4 w-full rounded-full bg-slate-500/20 overflow-hidden">
            <div
              className="relative h-full rounded-full overflow-hidden"
              style={{
                width: `${pct}%`,
                background: `linear-gradient(90deg, ${accent}, ${accent}cc)`,
                boxShadow: `0 0 20px ${accent}55`,
              }}
            >
              {canAnimate && (
                <div
                  className="gp-cm-shimmer absolute inset-y-0 w-1/3"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)',
                  }}
                />
              )}
            </div>
          </div>

          {data.checkpoints && data.checkpoints.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-4 pt-2">
              {data.checkpoints.map((cp) => {
                const hit = cp.reached ?? data.currentValue >= cp.target;
                return (
                  <div
                    key={cp.id}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      hit
                        ? isDark
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : isDark
                          ? 'border-slate-800 bg-slate-900/50 text-slate-400'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{cp.label}</span>
                      <span>{hit ? '✓' : '○'}</span>
                    </div>
                    <div className="font-mono text-[10px] opacity-80">
                      {data.valuePrefix ?? ''}
                      {cp.target.toLocaleString('en-US')}
                      {data.unit ? ` ${data.unit}` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {(data.ctaLabel || data.caption || data.sourceAttribution || !canAnimate) && (
          <footer
            className={`flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-[11px] ${
              isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
            }`}
          >
            <div className="space-y-0.5">
              {data.caption && <p>{data.caption}</p>}
              {!canAnimate && <p>Live tick paused cleanly per reduced-motion.</p>}
              {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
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
 * 8. 3D Interactive Card Flip Deck (`card_flip_deck`)
 * ========================================================================== */

const FLIP_DECK_CSS = `
.gp-flip-scene {
  perspective: 1200px;
}
.gp-flip-inner {
  position: relative;
  width: 100%;
  min-height: 210px;
  transform-style: preserve-3d;
  transition: transform 640ms cubic-bezier(0.22, 1, 0.36, 1);
}
.gp-flip-inner.is-flipped {
  transform: rotateY(180deg);
}
.gp-flip-face {
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.gp-flip-back {
  transform: rotateY(180deg);
}
@media (prefers-reduced-motion: reduce) {
  .gp-flip-inner { transition: none !important; }
}
`;

export const CardFlipDeckBlockView: React.FC<{
  data: CardFlipDeckBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotionLocal();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'flip_grid';
  const columns = data.columns ?? (data.cards.length >= 4 ? 4 : data.cards.length === 2 ? 2 : 3);
  const autoFlipMs = data.autoFlipMs ?? 3500;
  const autoplay = data.autoplay ?? false;

  const [flippedMap, setFlippedMap] = React.useState<Record<string, boolean>>({});
  const [deckIdx, setDeckIdx] = React.useState(0);

  React.useEffect(() => {
    if (!autoplay || !canAnimate || data.cards.length === 0) return;
    const id = window.setInterval(() => {
      if (layout === 'stacked_deck') {
        setDeckIdx((prev) => (prev + 1) % data.cards.length);
      } else {
        setFlippedMap((prev) => {
          const next = { ...prev };
          const target = data.cards[deckIdx % data.cards.length];
          if (target) next[target.id] = !next[target.id];
          return next;
        });
        setDeckIdx((prev) => (prev + 1) % data.cards.length);
      }
    }, autoFlipMs);
    return () => window.clearInterval(id);
  }, [autoplay, canAnimate, autoFlipMs, layout, data.cards, deckIdx]);

  const toggleCard = (id: string) => {
    setFlippedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAll = () => {
    const anyUnflipped = data.cards.some((c) => !flippedMap[c.id]);
    const next: Record<string, boolean> = {};
    for (const c of data.cards) next[c.id] = anyUnflipped;
    setFlippedMap(next);
  };

  const isDark = theme === 'dark';
  const gridColsClass =
    columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const visibleCards =
    layout === 'stacked_deck' ? [data.cards[deckIdx % data.cards.length]] : data.cards;

  return (
    <section
      aria-label={data.title ?? 'Interactive 3D flip deck'}
      className={`my-8 rounded-2xl border overflow-hidden shadow-xl ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#080c18] via-[#0f172a] to-[#0a1020] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: FLIP_DECK_CSS }} />

      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800' : 'border-slate-200'
        }`}
      >
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-violet-400">
            <span className="h-2 w-2 rounded-full bg-violet-400 animate-pulse" />
            <span>Interactive 3D Flip Deck · {layout.replace('_', ' ')}</span>
          </div>
          {data.title && <h3 className="mt-0.5 text-lg font-extrabold">{data.title}</h3>}
          {data.subtitle && (
            <p className={`text-sm ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {data.subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {layout === 'stacked_deck' && (
            <button
              type="button"
              onClick={() => setDeckIdx((prev) => (prev + 1) % data.cards.length)}
              className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
            >
              Next Card ({(deckIdx % data.cards.length) + 1}/{data.cards.length})
            </button>
          )}
          <button
            type="button"
            onClick={toggleAll}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-violet-400'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-violet-500'
            }`}
          >
            Flip All ↻
          </button>
        </div>
      </header>

      <div
        className={`grid gap-4 p-5 ${layout === 'stacked_deck' ? 'grid-cols-1 max-w-xl mx-auto' : gridColsClass}`}
      >
        {visibleCards.map((card, idx) => {
          const flipped = Boolean(flippedMap[card.id]);
          const accent = card.accentColor || '#a78bfa';
          const spotlightSpan = layout === 'spotlight_flip' && idx === 0 ? 'sm:col-span-2' : '';

          return (
            <div key={card.id} className={`gp-flip-scene ${spotlightSpan}`}>
              <button
                type="button"
                onClick={() => toggleCard(card.id)}
                className={`gp-flip-inner block w-full text-left ${flipped ? 'is-flipped' : ''}`}
              >
                {/* Front Face */}
                <div
                  className={`gp-flip-face absolute inset-0 flex flex-col justify-between rounded-xl border p-5 ${
                    isDark
                      ? 'border-slate-700/80 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950'
                      : 'border-slate-200 bg-gradient-to-br from-white to-slate-50'
                  }`}
                  style={{ boxShadow: `0 12px 30px -12px ${accent}40` }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      {card.badge && (
                        <span
                          className="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                          style={{ backgroundColor: `${accent}24`, color: accent }}
                        >
                          {card.badge}
                        </span>
                      )}
                      <span className="font-mono text-[10px] opacity-55">Tap to flip ↻</span>
                    </div>
                    {card.frontStat && (
                      <div
                        className="mt-3 font-mono text-3xl font-black tracking-tight"
                        style={{ color: accent }}
                      >
                        {card.frontStat}
                      </div>
                    )}
                    <div className="mt-1.5 text-base font-extrabold">{card.frontTitle}</div>
                  </div>
                  {card.frontSubtitle && (
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {card.frontSubtitle}
                    </p>
                  )}
                </div>

                {/* Back Face */}
                <div
                  className={`gp-flip-face gp-flip-back absolute inset-0 flex flex-col justify-between rounded-xl border p-5 ${
                    isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-900 text-white'
                  }`}
                  style={{ borderColor: accent }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span
                        className="font-mono text-[10px] font-bold uppercase"
                        style={{ color: accent }}
                      >
                        {card.backTitle}
                      </span>
                      <span className="font-mono text-[10px] opacity-60">Back ↺</span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-200">{card.backBody}</p>
                  </div>
                  {card.backMetric && (
                    <div
                      className="rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold"
                      style={{ backgroundColor: `${accent}26`, color: accent }}
                    >
                      {card.backMetric}
                    </div>
                  )}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {(data.caption || data.sourceAttribution || !canAnimate) && (
        <footer
          className={`border-t px-5 py-3 text-[11px] space-y-1 ${
            isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && <p>Auto-flip animation disabled cleanly for reduced motion.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};

/* ============================================================================
 * 9. Orbital Constellation / Radar Sweep Hub (`orbital_constellation`)
 * ========================================================================== */

const ORBITAL_CSS = `
@keyframes gpRadarSweep {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes gpNodeFloat {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.12); }
}
.gp-orb-sweep {
  transform-origin: 210px 210px;
  animation: gpRadarSweep linear infinite;
}
.gp-orb-node {
  transform-box: fill-box;
  transform-origin: center;
  animation: gpNodeFloat 2.8s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-orb-sweep, .gp-orb-node { animation: none !important; }
}
`;

export const OrbitalConstellationBlockView: React.FC<{
  data: OrbitalConstellationBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const reducedMotion = usePrefersReducedMotionLocal();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);

  const layout = data.layout ?? 'radar_sweep';
  const accent = data.accentColor || '#22d3ee';
  const sweepSpeedMs = data.sweepSpeedMs ?? 5500;
  const autoplay = data.autoplay ?? true;
  const [selectedId, setSelectedId] = React.useState<string>(data.nodes[0]?.id ?? '');
  const [scanning, setScanning] = React.useState<boolean>(autoplay && canAnimate);

  const isDark = theme === 'dark';
  const selectedNode = data.nodes.find((n) => n.id === selectedId) ?? data.nodes[0];

  const severityColor = (
    sev: 'low' | 'medium' | 'high' | 'critical' | undefined,
    fallback: string
  ) => {
    if (sev === 'critical') return '#f43f5e';
    if (sev === 'high') return '#f97316';
    if (sev === 'medium') return '#fbbf24';
    if (sev === 'low') return '#34d399';
    return fallback;
  };

  return (
    <section
      aria-label={data.title ?? data.centerLabel}
      className={`my-8 rounded-2xl border overflow-hidden shadow-xl ${
        isDark
          ? 'border-slate-800 bg-gradient-to-br from-[#04070f] via-[#0b1324] to-[#081020] text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <style dangerouslySetInnerHTML={{ __html: ORBITAL_CSS }} />

      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
          isDark ? 'border-slate-800' : 'border-slate-200'
        }`}
      >
        <div>
          <div
            className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: accent }}
          >
            <span
              className="h-2 w-2 rounded-full animate-pulse"
              style={{ backgroundColor: accent }}
            />
            <span>Constellation Engine · {layout.replace('_', ' ')}</span>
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
          onClick={() => setScanning((s) => !s)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
            isDark
              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400'
              : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-cyan-500'
          }`}
        >
          {scanning ? 'Pause Sweep' : 'Start Sweep'}
        </button>
      </header>

      <div className="grid gap-4 p-5 md:grid-cols-[420px_1fr] items-center">
        <div className="mx-auto w-full max-w-[420px]">
          <svg viewBox="0 0 420 420" className="w-full h-auto overflow-visible">
            <defs>
              <radialGradient id={`orbGrad-${data.nodes[0]?.id ?? 'c'}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
                <stop offset="100%" stopColor={accent} stopOpacity="0" />
              </radialGradient>
              <linearGradient
                id={`beam-${data.nodes[0]?.id ?? 'b'}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor={accent} stopOpacity="0.05" />
                <stop offset="100%" stopColor={accent} stopOpacity="0.55" />
              </linearGradient>
            </defs>

            <circle cx="210" cy="210" r="185" fill={`url(#orbGrad-${data.nodes[0]?.id ?? 'c'})`} />

            {[68, 120, 174].map((r, rIdx) => (
              <circle
                key={r}
                cx="210"
                cy="210"
                r={r}
                fill="none"
                stroke={isDark ? '#1e293b' : '#cbd5e1'}
                strokeWidth="1.25"
                strokeDasharray={rIdx === 1 ? '4 5' : undefined}
              />
            ))}

            {layout === 'radar_sweep' && (
              <g
                className="gp-orb-sweep"
                style={{
                  animationDuration: `${sweepSpeedMs}ms`,
                  animationPlayState: scanning && canAnimate ? 'running' : 'paused',
                }}
              >
                <path
                  d="M 210 210 L 384 210 A 174 174 0 0 0 333 87 Z"
                  fill={`url(#beam-${data.nodes[0]?.id ?? 'b'})`}
                  opacity="0.7"
                />
                <line x1="210" y1="210" x2="384" y2="210" stroke={accent} strokeWidth="2" />
              </g>
            )}

            {/* Node links + Satellite points */}
            {data.nodes.map((node, idx) => {
              const angle =
                node.angleDeg !== undefined
                  ? (node.angleDeg * Math.PI) / 180
                  : ((idx / Math.max(1, data.nodes.length)) * 360 * Math.PI) / 180;
              const ringRadius = node.ring === 1 ? 68 : node.ring === 3 ? 174 : 120;
              const nx = 210 + Math.cos(angle) * ringRadius;
              const ny = 210 + Math.sin(angle) * ringRadius;
              const nodeColor = node.color || severityColor(node.severity, accent);
              const isSelected = node.id === selectedNode?.id;

              return (
                <g
                  key={node.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedId(node.id)}
                >
                  {(layout === 'neural_mesh' || layout === 'solar_orbit') && (
                    <line
                      x1="210"
                      y1="210"
                      x2={nx}
                      y2={ny}
                      stroke={nodeColor}
                      strokeOpacity={isSelected ? '0.7' : '0.28'}
                      strokeWidth={isSelected ? '2' : '1.2'}
                    />
                  )}
                  {isSelected && <circle cx={nx} cy={ny} r="17" fill={nodeColor} opacity="0.22" />}
                  <circle
                    cx={nx}
                    cy={ny}
                    r={isSelected ? 9 : 7}
                    fill={nodeColor}
                    stroke={isDark ? '#0f172a' : '#ffffff'}
                    strokeWidth="2"
                    className={canAnimate ? 'gp-orb-node' : ''}
                    style={{ animationDelay: `${idx * 220}ms` }}
                  />
                  <text
                    x={nx}
                    y={ny - 13}
                    textAnchor="middle"
                    fill={isDark ? '#e2e8f0' : '#0f172a'}
                    style={{ fontSize: '10px', fontWeight: 700 }}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}

            {/* Center Hub */}
            <circle
              cx="210"
              cy="210"
              r="34"
              fill={isDark ? '#0f172a' : '#ffffff'}
              stroke={accent}
              strokeWidth="2.5"
            />
            <text
              x="210"
              y="206"
              textAnchor="middle"
              fill={accent}
              style={{ fontSize: '11px', fontWeight: 800 }}
            >
              {data.centerValue || data.centerLabel}
            </text>
            {data.centerValue && (
              <text
                x="210"
                y="221"
                textAnchor="middle"
                fill={isDark ? '#cbd5e1' : '#334155'}
                style={{ fontSize: '9px', fontWeight: 600 }}
              >
                {data.centerLabel}
              </text>
            )}
          </svg>
        </div>

        {/* Interactive Satellite Node Inspector */}
        <div className="space-y-3">
          {data.centerSub && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                isDark
                  ? 'border-slate-800 bg-slate-900/50 text-slate-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <span className="font-bold uppercase text-[10px]" style={{ color: accent }}>
                {data.centerLabel}:{' '}
              </span>
              {data.centerSub}
            </div>
          )}

          {selectedNode && (
            <div
              className={`rounded-xl border p-4 ${
                isDark ? 'border-slate-700 bg-slate-900/80' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-sm">{selectedNode.label}</span>
                <div className="flex items-center gap-1.5">
                  {selectedNode.category && (
                    <span className="rounded px-1.5 py-0.5 font-mono text-[10px] bg-slate-500/20">
                      {selectedNode.category}
                    </span>
                  )}
                  {selectedNode.severity && (
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white"
                      style={{
                        backgroundColor:
                          selectedNode.color || severityColor(selectedNode.severity, accent),
                      }}
                    >
                      {selectedNode.severity}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-1.5 font-mono text-xl font-black" style={{ color: accent }}>
                {selectedNode.metric}
              </div>
              {selectedNode.description && (
                <p className={`mt-1 text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {selectedNode.description}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {data.nodes.map((node) => {
              const col = node.color || severityColor(node.severity, accent);
              const active = node.id === selectedNode?.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-xs transition-all ${
                    active
                      ? isDark
                        ? 'border-cyan-400/70 bg-cyan-500/10'
                        : 'border-cyan-500 bg-cyan-50'
                      : isDark
                        ? 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate font-semibold">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: col }}
                    />
                    <span className="truncate">{node.label}</span>
                  </div>
                  <div className="font-mono text-[11px] font-bold opacity-80">{node.metric}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {(data.caption || data.sourceAttribution || !canAnimate) && (
        <footer
          className={`border-t px-5 py-3 text-[11px] space-y-1 ${
            isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          {data.caption && <p>{data.caption}</p>}
          {!canAnimate && <p>Radar sweep paused for reduced-motion accessibility.</p>}
          {data.sourceAttribution && <p>Source: {data.sourceAttribution}</p>}
        </footer>
      )}
    </section>
  );
};
