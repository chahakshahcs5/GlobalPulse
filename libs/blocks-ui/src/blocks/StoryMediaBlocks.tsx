'use client';

import React from 'react';
import type {
  BrandMoodboardBlock,
  CodeCinemaBlock,
  DeviceMockupBlock,
  SocialPostCardBlock,
  StoryboardComicBlock,
  VectorSceneBlock,
} from '@ai-news/schemas';

const STORY_MEDIA_CSS = `
@keyframes gpFloatSlow {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-7px); }
}
@keyframes gpVectorSpin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes gpVectorDash {
  0% { stroke-dashoffset: 120; }
  100% { stroke-dashoffset: 0; }
}
.gp-vector-float {
  animation: gpFloatSlow 5.2s ease-in-out infinite;
}
.gp-vector-spin {
  transform-box: fill-box;
  transform-origin: center;
  animation: gpVectorSpin 24s linear infinite;
}
.gp-vector-dash {
  stroke-dasharray: 8 6;
  animation: gpVectorDash 6s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .gp-vector-float,
  .gp-vector-spin,
  .gp-vector-dash {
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

/* ============================================================================
 * 8. Animated Code Walkthrough & Terminal Stage (`code_cinema`)
 * ========================================================================== */

export const CodeCinemaBlockView: React.FC<{
  data: CodeCinemaBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const scenes = data.scenes ?? [];
  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const canAnimate = !(respectReducedMotion && reducedMotion);
  const layout = data.layout ?? 'ide_spotlight';
  const windowTheme = data.windowTheme ?? (theme === 'dark' ? 'midnight' : 'paper');
  const stepDurationMs = data.stepDurationMs ?? 3000;
  const autoplay = data.autoplay ?? false;
  const accent = data.accentColor ?? '#38bdf8';

  const [sceneIdx, setSceneIdx] = React.useState(0);
  const [playing, setPlaying] = React.useState(autoplay && canAnimate && scenes.length > 1);

  React.useEffect(() => {
    if (!playing || !canAnimate || scenes.length <= 1) return;
    const timer = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % scenes.length);
    }, stepDurationMs);
    return () => window.clearInterval(timer);
  }, [playing, canAnimate, scenes.length, stepDurationMs]);

  const activeScene = scenes[Math.min(Math.max(0, sceneIdx), Math.max(0, scenes.length - 1))];
  const isPaper = windowTheme === 'paper';
  const chromeCls =
    windowTheme === 'paper'
      ? 'bg-slate-50 text-slate-900 border-slate-300'
      : windowTheme === 'graphite'
        ? 'bg-zinc-900 text-zinc-100 border-zinc-700'
        : 'bg-slate-950 text-slate-100 border-slate-800';
  const subTextCls = isPaper ? 'text-slate-600' : 'text-slate-400';

  const lines = (activeScene?.code ?? '').split('\n');
  const highlightSet = new Set(activeScene?.highlightLines ?? []);
  const addedSet = new Set(activeScene?.addedLines ?? []);
  const removedSet = new Set(activeScene?.removedLines ?? []);

  return (
    <figure
      className={`my-8 rounded-2xl border overflow-hidden shadow-lg ${chromeCls}`}
      data-layout={layout}
    >
      {(data.title || data.subtitle) && (
        <header className="px-5 pt-4 pb-3 border-b border-current/10 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-lg font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-0.5 text-xs ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          {scenes.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="rounded-lg px-2.5 py-1 text-xs font-bold text-slate-950"
                style={{ backgroundColor: accent }}
              >
                {playing ? 'Pause Walkthrough' : 'Autoplay Steps'}
              </button>
            </div>
          )}
        </header>
      )}

      <div
        className={`flex items-center justify-between px-4 py-2.5 text-xs border-b ${
          isPaper ? 'bg-slate-200/80 border-slate-300' : 'bg-slate-900/90 border-slate-800'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span className="ml-2 font-mono font-semibold">
            {data.filename ?? `snippet.${data.language}`}
          </span>
        </div>
        <span
          className="rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
          style={{ backgroundColor: `${accent}22`, color: accent }}
        >
          {data.language} · {layout.replace(/_/g, ' ')}
        </span>
      </div>

      {scenes.length > 1 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          {scenes.map((scene, idx) => {
            const active = idx === sceneIdx;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setSceneIdx(idx);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-slate-950'
                    : isPaper
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-slate-900 text-slate-300'
                }`}
                style={active ? { backgroundColor: accent } : undefined}
              >
                {idx + 1}. {scene.label}
              </button>
            );
          })}
        </div>
      )}

      {activeScene && (
        <div className="p-4 space-y-3">
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
              isPaper
                ? 'border-sky-200 bg-sky-50 text-sky-950'
                : 'border-sky-500/30 bg-sky-950/35 text-sky-100'
            }`}
          >
            <span className="font-bold mr-1.5" style={{ color: accent }}>
              [{activeScene.label}]
            </span>
            {activeScene.narration}
          </div>

          <pre className="overflow-x-auto rounded-xl border border-current/10 p-3 font-mono text-xs leading-relaxed">
            {lines.map((line, i) => {
              const lineNo = i + 1;
              const isHighlighted = highlightSet.has(lineNo);
              const isAdded = addedSet.has(lineNo);
              const isRemoved = removedSet.has(lineNo);
              const dimmed = layout === 'ide_spotlight' && highlightSet.size > 0 && !isHighlighted;
              return (
                <div
                  key={lineNo}
                  className={`flex gap-3 rounded px-2 py-0.5 ${
                    isAdded
                      ? 'bg-emerald-500/18 text-emerald-300'
                      : isRemoved
                        ? 'bg-rose-500/18 text-rose-300'
                        : isHighlighted
                          ? 'bg-sky-500/15'
                          : ''
                  } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
                >
                  <span className={`w-6 shrink-0 select-none text-right font-mono ${subTextCls}`}>
                    {layout === 'animated_git_diff'
                      ? isAdded
                        ? '+'
                        : isRemoved
                          ? '-'
                          : lineNo
                      : lineNo}
                  </span>
                  <code className="whitespace-pre">{line || ' '}</code>
                </div>
              );
            })}
          </pre>

          {activeScene.terminalOutput && (
            <div
              className={`rounded-xl border p-3 font-mono text-xs ${
                isPaper
                  ? 'border-slate-300 bg-slate-900 text-emerald-300'
                  : 'border-slate-800 bg-black/70 text-emerald-300'
              }`}
            >
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {layout === 'terminal_replay' ? 'Terminal Output (Live Replay)' : 'Console Output'}
              </div>
              <pre className="whitespace-pre-wrap">{activeScene.terminalOutput}</pre>
            </div>
          )}
        </div>
      )}

      {(data.caption || data.sourceAttribution) && (
        <figcaption
          className={`px-5 pb-4 flex flex-wrap items-center justify-between gap-2 text-xs ${subTextCls}`}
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
 * 9. Browser, Phone & Laptop Mockup Stage (`device_mockup`)
 * ========================================================================== */

export const DeviceMockupBlockView: React.FC<{
  data: DeviceMockupBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'desktop_mobile_combo';
  const deviceType = data.deviceType ?? 'browser';
  const osStyle = data.osStyle ?? 'macos';
  const accent = data.accentColor ?? '#38bdf8';
  const hotspots = data.hotspots ?? [];
  const [darkPreview, setDarkPreview] = React.useState(theme === 'dark');
  const [activeStep, setActiveStep] = React.useState<number>(hotspots[0]?.step ?? 1);

  const primaryImg =
    darkPreview && safeMediaUrl(data.darkScreenImageUrl)
      ? safeMediaUrl(data.darkScreenImageUrl)
      : safeMediaUrl(data.screenImageUrl);
  const mobileImg = safeMediaUrl(data.secondaryMobileUrl);

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';
  const activeHotspot = hotspots.find((h) => h.step === activeStep) ?? hotspots[0];

  return (
    <figure
      className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`}
      data-layout={layout}
      data-device={deviceType}
    >
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          {data.darkScreenImageUrl && (
            <button
              type="button"
              onClick={() => setDarkPreview((d) => !d)}
              className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
              style={{ borderColor: accent, color: accent }}
            >
              {darkPreview ? 'Switch to Light UI' : 'Switch to Dark UI'}
            </button>
          )}
        </header>
      )}

      <div
        className="relative overflow-hidden rounded-2xl p-5 sm:p-7"
        style={{
          background: data.backdropColor
            ? `linear-gradient(135deg, ${data.backdropColor} 0%, #0f172a 100%)`
            : `linear-gradient(135deg, ${accent}22 0%, #0f172a 100%)`,
        }}
      >
        <div
          className={`relative mx-auto ${
            deviceType === 'phone' ? 'max-w-xs' : deviceType === 'tablet' ? 'max-w-xl' : 'max-w-4xl'
          }`}
          style={
            layout === 'isometric_stage'
              ? { transform: 'perspective(1100px) rotateY(-8deg) rotateX(4deg)' }
              : undefined
          }
        >
          <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between gap-2 bg-slate-800/95 px-3.5 py-2 text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                {osStyle === 'ios' ? (
                  <span className="rounded-full bg-black px-2 py-0.5 text-[10px] font-mono text-white">
                    9:41 · iOS
                  </span>
                ) : osStyle === 'minimal' ? (
                  <span className="h-2 w-6 rounded-full bg-slate-500" />
                ) : (
                  <>
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  </>
                )}
              </div>
              {data.addressBarUrl && (
                <div className="truncate rounded-md bg-slate-950/75 px-3 py-0.5 font-mono text-[11px] text-slate-300">
                  {data.addressBarUrl}
                </div>
              )}
              <span
                className="text-[10px] font-bold uppercase tracking-wider"
                style={{ color: accent }}
              >
                {deviceType}
              </span>
            </div>

            <div className="relative bg-slate-950">
              {primaryImg && (
                <img src={primaryImg} alt={data.altText} className="w-full object-cover" />
              )}
              {hotspots.map((spot) => {
                const selected = activeHotspot?.step === spot.step;
                return (
                  <button
                    key={spot.step}
                    type="button"
                    onClick={() => setActiveStep(spot.step)}
                    aria-label={`Step ${spot.step}: ${spot.label}`}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold shadow-lg transition-transform"
                    style={{
                      left: `${spot.xPercent}%`,
                      top: `${spot.yPercent}%`,
                      backgroundColor: selected ? accent : '#0f172a',
                      color: selected ? '#020617' : '#ffffff',
                      border: `2px solid ${selected ? '#ffffff' : accent}`,
                      transform: selected
                        ? 'translate(-50%, -50%) scale(1.18)'
                        : 'translate(-50%, -50%)',
                    }}
                  >
                    {spot.step}
                  </button>
                );
              })}
            </div>
          </div>

          {layout === 'desktop_mobile_combo' && mobileImg && (
            <div className="mt-4 sm:mt-0 sm:absolute sm:-bottom-3 sm:-right-3 w-36 overflow-hidden rounded-2xl border-4 border-slate-800 bg-slate-950 shadow-2xl">
              <img src={mobileImg} alt={`${data.altText} mobile`} className="w-full object-cover" />
            </div>
          )}
        </div>
      </div>

      {layout === 'tap_walkthrough' && hotspots.length > 0 && (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {hotspots.map((spot) => {
            const active = activeHotspot?.step === spot.step;
            return (
              <button
                key={spot.step}
                type="button"
                onClick={() => setActiveStep(spot.step)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? isDark
                      ? 'border-sky-400 bg-slate-900'
                      : 'border-sky-500 bg-sky-50'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/50'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="text-[11px] font-bold" style={{ color: accent }}>
                  Step {spot.step}
                </div>
                <div className="text-xs font-bold">{spot.label}</div>
                <div className={`mt-0.5 text-[11px] ${subTextCls}`}>{spot.detail}</div>
              </button>
            );
          })}
        </div>
      )}

      {layout !== 'tap_walkthrough' && activeHotspot && (
        <div
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${
            isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <span className="font-bold" style={{ color: accent }}>
            Hotspot {activeHotspot.step} · {activeHotspot.label}:{' '}
          </span>
          <span className={subTextCls}>{activeHotspot.detail}</span>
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
 * 10. Archivable Social & Platform Post Card (`social_post_card`)
 * ========================================================================== */

const PLATFORM_LABELS: Record<SocialPostCardBlock['data']['platform'], string> = {
  x: 'X / Post',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  github: 'GitHub',
  reddit: 'Reddit',
  hackernews: 'Hacker News',
};

export const SocialPostCardBlockView: React.FC<{
  data: SocialPostCardBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'thread_stack';
  const posts = data.posts ?? [];
  const accent = data.accentColor ?? '#38bdf8';
  const isDark = theme === 'dark';

  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const postCls = isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure
      className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`}
      data-layout={layout}
      data-platform={data.platform}
    >
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-950"
            style={{ backgroundColor: accent }}
          >
            {PLATFORM_LABELS[data.platform]}
          </span>
          {data.title && <h3 className="text-base sm:text-lg font-bold">{data.title}</h3>}
        </div>
        <span className={`font-mono text-[11px] uppercase ${subTextCls}`}>
          {layout.replace(/_/g, ' ')}
        </span>
      </header>

      <div className="space-y-3">
        {posts.map((post, idx) => {
          const avatarSrc = safeMediaUrl(post.avatarUrl);
          const mediaSrc = safeMediaUrl(post.mediaUrl);
          const permalink = safeMediaUrl(post.permalink);
          const showThreadConnector = layout === 'thread_stack' && idx < posts.length - 1;

          return (
            <article key={post.id} className={`relative rounded-xl border p-4 ${postCls}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {avatarSrc ? (
                    <img
                      src={avatarSrc}
                      alt={post.authorName}
                      className="h-10 w-10 rounded-full object-cover border border-white/20"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-black text-slate-950"
                      style={{ backgroundColor: accent }}
                    >
                      {post.authorName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold">{post.authorName}</span>
                      {post.verified && (
                        <span
                          aria-label="Verified account"
                          className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black text-slate-950"
                          style={{ backgroundColor: accent }}
                        >
                          ✓
                        </span>
                      )}
                      {post.badge && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                          {post.badge}
                        </span>
                      )}
                    </div>
                    <div className={`text-xs ${subTextCls}`}>
                      {post.handle} · {post.postedAt}
                    </div>
                  </div>
                </div>
                {permalink && (
                  <a
                    href={permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold hover:underline"
                    style={{ color: accent }}
                  >
                    Archive Link ↗
                  </a>
                )}
              </div>

              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{post.body}</p>

              {mediaSrc && (
                <div className="mt-3 overflow-hidden rounded-xl border border-slate-700/50">
                  <img
                    src={mediaSrc}
                    alt={post.mediaAlt ?? post.authorName}
                    className={`w-full object-cover ${layout === 'youtube_card' ? 'aspect-video' : 'max-h-72'}`}
                  />
                </div>
              )}

              {post.quotedBody && (
                <div
                  className={`mt-3 rounded-xl border-l-4 p-3 text-xs ${
                    isDark ? 'border-slate-700 bg-slate-950/70' : 'border-slate-300 bg-white'
                  }`}
                  style={{ borderLeftColor: accent }}
                >
                  {post.quotedAuthor && <div className="font-bold mb-0.5">{post.quotedAuthor}</div>}
                  <p className={subTextCls}>{post.quotedBody}</p>
                </div>
              )}

              {post.stats && post.stats.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-3 pt-2.5 border-t border-current/10 text-xs">
                  {post.stats.map((st, sIdx) => (
                    <div key={`${st.label}-${sIdx}`} className="flex items-center gap-1">
                      <span className="font-bold tabular-nums">{st.value}</span>
                      <span className={subTextCls}>{st.label}</span>
                    </div>
                  ))}
                </div>
              )}

              {showThreadConnector && (
                <div
                  className="mx-5 mt-3 h-3 w-0.5 opacity-60"
                  style={{ backgroundColor: accent }}
                />
              )}
            </article>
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
 * 11. Sequential Visual Comic / Production Storyboard (`storyboard_comic`)
 * ========================================================================== */

export const StoryboardComicBlockView: React.FC<{
  data: StoryboardComicBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'three_panel_strip';
  const panels = data.panels ?? [];
  const accent = data.accentColor ?? '#f59e0b';
  const isDark = theme === 'dark';

  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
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
        className={`grid gap-4 ${
          layout === 'voiceover_board'
            ? 'grid-cols-1'
            : layout === 'splash_grid'
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-3'
        }`}
      >
        {panels.map((panel) => {
          const imgSrc = safeMediaUrl(panel.imageUrl);
          const spanCls = panel.spanWide && layout !== 'voiceover_board' ? 'sm:col-span-2' : '';

          if (layout === 'voiceover_board') {
            return (
              <div
                key={panel.id}
                className={`grid grid-cols-1 sm:grid-cols-12 gap-4 rounded-xl border p-3 ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="sm:col-span-5 relative aspect-video overflow-hidden rounded-lg border-2 border-slate-950">
                  {imgSrc && (
                    <img src={imgSrc} alt={panel.altText} className="h-full w-full object-cover" />
                  )}
                  <span
                    className="absolute top-2 left-2 rounded px-2 py-0.5 font-mono text-[11px] font-black text-slate-950"
                    style={{ backgroundColor: accent }}
                  >
                    #{panel.panelNumber}
                  </span>
                </div>
                <div className="sm:col-span-7 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      {panel.shotType && (
                        <span className="font-bold uppercase" style={{ color: accent }}>
                          {panel.shotType}
                        </span>
                      )}
                      {panel.durationLabel && (
                        <span className={subTextCls}>⏱ {panel.durationLabel}</span>
                      )}
                      {panel.sfxBadge && (
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-extrabold text-amber-300">
                          {panel.sfxBadge}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-medium leading-relaxed">{panel.narratorBox}</p>
                    {panel.dialogue && (
                      <blockquote
                        className={`mt-2 rounded-lg border px-3 py-1.5 text-xs italic ${
                          isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-300 bg-white'
                        }`}
                      >
                        “{panel.dialogue}”
                      </blockquote>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={panel.id}
              className={`flex flex-col overflow-hidden rounded-xl border-2 ${spanCls} ${
                isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-900 bg-white'
              }`}
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-slate-900">
                {imgSrc && (
                  <img src={imgSrc} alt={panel.altText} className="h-full w-full object-cover" />
                )}
                <span
                  className="absolute top-2 left-2 rounded px-2 py-0.5 font-mono text-[11px] font-black text-slate-950 shadow"
                  style={{ backgroundColor: accent }}
                >
                  {panel.panelNumber}
                  {panel.shotType ? ` · ${panel.shotType}` : ''}
                </span>
                {panel.durationLabel && (
                  <span className="absolute top-2 right-2 rounded bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] text-white">
                    {panel.durationLabel}
                  </span>
                )}
                {panel.sfxBadge && (
                  <span
                    className="absolute bottom-2 right-2 rotate-[-4deg] rounded-md px-2 py-0.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg"
                    style={{ backgroundColor: accent }}
                  >
                    {panel.sfxBadge}
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between p-3 space-y-2">
                {panel.dialogue && (
                  <div
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                      isDark
                        ? 'border-slate-700 bg-slate-800 text-slate-100'
                        : 'border-slate-300 bg-slate-50 text-slate-900'
                    }`}
                  >
                    “{panel.dialogue}”
                  </div>
                )}
                <p className={`text-xs font-medium ${subTextCls}`}>{panel.narratorBox}</p>
              </div>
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
 * 12. Visual Identity, Swatch & Typography Moodboard (`brand_moodboard`)
 * ========================================================================== */

export const BrandMoodboardBlockView: React.FC<{
  data: BrandMoodboardBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'studio_style_tile';
  const swatches = data.swatches ?? [];
  const typography = data.typography ?? [];
  const textureNotes = data.textureNotes ?? [];
  const primaryHex = swatches[0]?.hex ?? '#38bdf8';

  const logoSrc = safeMediaUrl(data.logoUrl);
  const heroSrc = safeMediaUrl(data.heroImageUrl);
  const isDark = theme === 'dark';

  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subCls = isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-slate-50';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`} data-layout={layout}>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-current/10 pb-4">
        <div className="flex items-center gap-3.5">
          {logoSrc && (
            <img
              src={logoSrc}
              alt={`${data.brandName} logo`}
              className="h-12 w-12 rounded-xl object-cover border border-current/15"
            />
          )}
          <div>
            <div
              className="text-[11px] font-bold uppercase tracking-[0.2em]"
              style={{ color: primaryHex }}
            >
              {layout.replace(/_/g, ' ')}
            </div>
            <h3 className="text-2xl font-extrabold tracking-tight">{data.brandName}</h3>
            {data.tagline && <p className={`text-sm ${subTextCls}`}>{data.tagline}</p>}
          </div>
        </div>
      </header>

      <div
        className={`grid gap-5 ${
          layout === 'print_palette_sheet' ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        <div className={layout === 'print_palette_sheet' ? 'space-y-4' : 'lg:col-span-6 space-y-4'}>
          {heroSrc && (
            <div className="overflow-hidden rounded-xl border border-current/15">
              <img
                src={heroSrc}
                alt={data.heroAlt ?? data.brandName}
                className="aspect-video w-full object-cover"
              />
            </div>
          )}

          <div>
            <div className={`mb-2 text-xs font-bold uppercase tracking-wider ${subTextCls}`}>
              Color System & Contrast
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {swatches.map((sw, idx) => (
                <div
                  key={`${sw.name}-${idx}`}
                  className={`overflow-hidden rounded-xl border ${subCls}`}
                >
                  <div className="h-14 w-full" style={{ backgroundColor: sw.hex }} />
                  <div className="p-2.5 text-xs">
                    <div className="font-bold truncate">{sw.name}</div>
                    <div className="font-mono text-[11px]" style={{ color: sw.hex }}>
                      {sw.hex}
                    </div>
                    <div className={`text-[10px] ${subTextCls}`}>{sw.role}</div>
                    {sw.contrastBadge && (
                      <span className="mt-1 inline-block rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-white">
                        {sw.contrastBadge}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={layout === 'print_palette_sheet' ? 'space-y-4' : 'lg:col-span-6 space-y-4'}>
          <div>
            <div className={`mb-2 text-xs font-bold uppercase tracking-wider ${subTextCls}`}>
              Typography Specimens
            </div>
            <div className="space-y-2.5">
              {typography.map((spec, idx) => (
                <div
                  key={`${spec.fontName}-${idx}`}
                  className={`rounded-xl border p-3.5 ${subCls}`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="font-bold uppercase" style={{ color: primaryHex }}>
                      {spec.role}
                    </span>
                    <span className={subTextCls}>
                      {spec.fontName}
                      {spec.weight ? ` · ${spec.weight}` : ''}
                    </span>
                  </div>
                  <div className="mt-1.5 text-lg font-bold tracking-tight leading-snug">
                    {spec.sampleLine}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {textureNotes.length > 0 && (
            <div className={`rounded-xl border p-3.5 ${subCls}`}>
              <div className={`mb-2 text-xs font-bold uppercase tracking-wider ${subTextCls}`}>
                Art Direction & Material Notes
              </div>
              <ul className="flex flex-wrap gap-2">
                {textureNotes.map((note, idx) => (
                  <li
                    key={idx}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
 * 13. Procedural Brand-Tinted Vector Scene (`vector_scene`)
 * ========================================================================== */

export const VectorSceneBlockView: React.FC<{
  data: VectorSceneBlock['data'];
  theme?: 'dark' | 'light';
}> = ({ data, theme = 'dark' }) => {
  const layout = data.layout ?? 'isometric_accent';
  const scenePreset = data.scenePreset ?? 'data_prism';
  const primary = data.primaryColor ?? '#38bdf8';
  const secondary = data.secondaryColor ?? '#818cf8';
  const accent = data.accentColor ?? '#34d399';
  const layers = data.layers ?? [];

  const reducedMotion = usePrefersReducedMotion();
  const respectReducedMotion = data.respectReducedMotion ?? true;
  const animate = (data.animateLoop ?? true) && !(respectReducedMotion && reducedMotion);
  const [selectedLayerId, setSelectedLayerId] = React.useState<string | null>(
    layers[0]?.id ?? null
  );

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'bg-slate-950 text-white border-slate-800'
    : 'bg-white text-slate-900 border-slate-200 shadow-sm';
  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <figure
      className={`my-8 rounded-2xl border p-5 sm:p-6 ${cardCls}`}
      data-layout={layout}
      data-preset={scenePreset}
    >
      <style>{STORY_MEDIA_CSS}</style>
      {(data.title || data.subtitle) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {data.title && <h3 className="text-xl font-bold tracking-tight">{data.title}</h3>}
            {data.subtitle && <p className={`mt-1 text-sm ${subTextCls}`}>{data.subtitle}</p>}
          </div>
          <span
            className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-slate-950"
            style={{ backgroundColor: primary }}
          >
            {scenePreset.replace(/_/g, ' ')}
          </span>
        </header>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 overflow-hidden rounded-xl border border-current/10 bg-slate-950 p-3">
          <svg
            viewBox="0 0 640 340"
            role="img"
            aria-label={data.title ?? 'Procedural vector illustration'}
            className="w-full h-auto"
          >
            <defs>
              <radialGradient id="gpVecGlow" cx="50%" cy="50%" r="60%">
                <stop offset="0%" stopColor={primary} stopOpacity="0.32" />
                <stop offset="55%" stopColor={secondary} stopOpacity="0.14" />
                <stop offset="100%" stopColor="#020617" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="gpVecStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={primary} />
                <stop offset="50%" stopColor={secondary} />
                <stop offset="100%" stopColor={accent} />
              </linearGradient>
            </defs>

            <rect width="640" height="340" rx="16" fill="#040817" />
            <circle cx="320" cy="170" r="155" fill="url(#gpVecGlow)" />

            {scenePreset === 'cloud_mesh' && (
              <path
                d="M90 220 Q200 110 320 175 T550 130"
                fill="none"
                stroke="url(#gpVecStroke)"
                strokeWidth="2.5"
                className={animate ? 'gp-vector-dash' : undefined}
              />
            )}
            {scenePreset === 'neural_network' && (
              <g stroke={secondary} strokeOpacity="0.45" strokeWidth="1.5">
                <line x1="120" y1="90" x2="320" y2="170" />
                <line x1="120" y1="250" x2="320" y2="170" />
                <line x1="520" y1="90" x2="320" y2="170" />
                <line x1="520" y1="250" x2="320" y2="170" />
              </g>
            )}

            {layers.map((layer, idx) => {
              const color =
                layer.tintColor ?? (idx % 3 === 0 ? primary : idx % 3 === 1 ? secondary : accent);
              const selected = selectedLayerId === layer.id;
              const cx =
                layout === 'layered_parallax'
                  ? 140 + idx * 85
                  : 320 +
                    Math.cos((idx * 2 * Math.PI) / Math.max(1, layers.length)) *
                      (68 + layer.depth * 8);
              const cy =
                layout === 'layered_parallax'
                  ? 230 - layer.depth * 14
                  : 170 +
                    Math.sin((idx * 2 * Math.PI) / Math.max(1, layers.length)) *
                      (48 + layer.depth * 5);

              return (
                <g
                  key={layer.id}
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={
                    animate
                      ? layer.shape === 'ring'
                        ? 'gp-vector-spin cursor-pointer'
                        : 'gp-vector-float cursor-pointer'
                      : 'cursor-pointer'
                  }
                >
                  {layer.shape === 'ring' && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={selected ? 46 : 38}
                      fill="none"
                      stroke={color}
                      strokeWidth={selected ? 3.5 : 2}
                      strokeDasharray="10 6"
                    />
                  )}
                  {layer.shape === 'hex' && (
                    <polygon
                      points={`${cx},${cy - 30} ${cx + 26},${cy - 15} ${cx + 26},${cy + 15} ${cx},${cy + 30} ${cx - 26},${cy + 15} ${cx - 26},${cy - 15}`}
                      fill={`${color}24`}
                      stroke={color}
                      strokeWidth={selected ? 3 : 2}
                    />
                  )}
                  {layer.shape === 'wave' && (
                    <path
                      d={`M${cx - 48} ${cy} Q${cx - 24} ${cy - 24} ${cx} ${cy} T${cx + 48} ${cy}`}
                      fill="none"
                      stroke={color}
                      strokeWidth={3}
                    />
                  )}
                  {(layer.shape === 'orb' || layer.shape === 'nodes') && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={selected ? 26 : 20}
                      fill={`${color}30`}
                      stroke={color}
                      strokeWidth={selected ? 3 : 2}
                    />
                  )}
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {layer.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="lg:col-span-5 space-y-2.5">
          {layers.map((layer, idx) => {
            const tint = layer.tintColor ?? (idx % 2 === 0 ? primary : accent);
            const active = selectedLayerId === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setSelectedLayerId(layer.id)}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? isDark
                      ? 'border-sky-400 bg-slate-900'
                      : 'border-sky-500 bg-sky-50'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/50'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tint }} />
                    <span className="text-sm font-bold">{layer.label}</span>
                  </div>
                  {layer.metric && (
                    <span className="font-mono text-xs font-bold" style={{ color: tint }}>
                      {layer.metric}
                    </span>
                  )}
                </div>
                <div className={`mt-1 text-[11px] font-mono ${subTextCls}`}>
                  Depth {layer.depth} · Shape: {layer.shape}
                </div>
              </button>
            );
          })}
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
