'use client';

import React from 'react';
import type { BlockTemplateCanvas, StoryBlock } from '@ai-news/schemas';
import type { HydratedTemplateSlide } from '@ai-news/block-studio';
import { BlockItem, BlockRuntimeProvider } from '@ai-news/blocks-ui';

const TEMPLATE_READY = 'globalpulse:template:ready';
const TEMPLATE_RENDER = 'globalpulse:template:render';
const TEMPLATE_RESIZE = 'globalpulse:template:resize';

interface TemplateRenderMessage {
  type?: string;
  slides?: HydratedTemplateSlide[];
  canvas?: BlockTemplateCanvas;
  renderKey?: string;
}

function safeBackground(canvas: BlockTemplateCanvas): string {
  const fallback = canvas.theme === 'dark' ? '#0b0f19' : '#ffffff';
  const raw = canvas.background?.value?.trim();
  if (!raw) return fallback;
  if (/[;{}<>]|url\s*\(|expression\s*\(/i.test(raw)) return fallback;
  return raw;
}

export default function TemplateRenderPage() {
  const [slides, setSlides] = React.useState<HydratedTemplateSlide[]>([]);
  const [canvas, setCanvas] = React.useState<BlockTemplateCanvas | null>(null);
  const [renderKey, setRenderKey] = React.useState('empty');
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const msg = event.data as TemplateRenderMessage;
      if (msg?.type !== TEMPLATE_RENDER) return;
      if (msg.slides) setSlides(msg.slides);
      if (msg.canvas) setCanvas(msg.canvas);
      if (msg.renderKey) setRenderKey(msg.renderKey);
    };

    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: TEMPLATE_READY }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  React.useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const report = () => {
      window.parent.postMessage(
        { type: TEMPLATE_RESIZE, height: node.getBoundingClientRect().height },
        window.location.origin
      );
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [slides, canvas]);

  if (!canvas) {
    return (
      <div className="preview-frame p-6 text-xs text-slate-400">
        Waiting for template payload...
      </div>
    );
  }

  const theme = canvas.theme;
  const bg = safeBackground(canvas);
  const isGrid = canvas.layout === 'grid' && canvas.columns > 1;
  const brand = canvas.brand;
  const accent = brand?.accentColor || '#3b82f6';
  const borderColor = theme === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';
  const textColor = theme === 'dark' ? '#f8fafc' : '#0f172a';
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b';

  return (
    <div className={`preview-frame ${theme === 'dark' ? 'dark' : ''}`}>
      <div ref={rootRef} className="space-y-6">
        {slides.map((slide) => (
          <section
            key={`${renderKey}:${slide.index}`}
            data-slide-index={slide.index}
            className={`preview-surface overflow-hidden rounded-xl border ${
              theme === 'dark' ? 'dark border-slate-800' : 'border-slate-200'
            }`}
            style={{
              width: `${canvas.width}px`,
              ...(canvas.height
                ? { height: `${canvas.height}px`, minHeight: `${canvas.height}px` }
                : {}),
              padding: `${canvas.padding}px`,
              background: bg,
              color: textColor,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {brand && (brand.name || brand.headerText || brand.logoUrl) && (
              <header
                className="mb-5 flex items-center justify-between gap-4 pb-4"
                style={{ borderBottom: `1px solid ${borderColor}` }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {brand.logoUrl ? (
                    <img
                      src={brand.logoUrl}
                      alt={brand.name || 'Logo'}
                      className="h-7 w-auto rounded-md object-contain"
                    />
                  ) : (
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: accent }}
                    />
                  )}
                  {brand.name && (
                    <span className="truncate text-[13px] font-bold tracking-wide">
                      {brand.name}
                    </span>
                  )}
                </div>
                {brand.headerText && (
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider"
                    style={{
                      color: accent,
                      background:
                        theme === 'dark' ? 'rgba(59,130,246,0.14)' : 'rgba(37,99,235,0.08)',
                    }}
                  >
                    {brand.headerText}
                  </span>
                )}
              </header>
            )}

            <div
              className="flex-1"
              style={
                isGrid
                  ? {
                      display: 'grid',
                      gridTemplateColumns: `repeat(${canvas.columns}, minmax(0, 1fr))`,
                      gap: `${canvas.gap}px`,
                      alignItems: 'start',
                    }
                  : {
                      display: 'flex',
                      flexDirection: 'column',
                      gap: `${canvas.gap}px`,
                    }
              }
            >
              <BlockRuntimeProvider>
                {slide.slots.map((slot) => {
                  const colSpan =
                    isGrid && slot.colSpan ? Math.min(slot.colSpan, canvas.columns) : 1;
                  return (
                    <div
                      key={slot.id}
                      data-slot-id={slot.id}
                      style={{
                        minWidth: 0,
                        ...(isGrid && colSpan > 1
                          ? { gridColumn: `span ${colSpan} / span ${colSpan}` }
                          : {}),
                      }}
                    >
                      <BlockItem
                        block={slot.block as StoryBlock}
                        theme={theme}
                        storyId={`template-render-${slide.index}`}
                      />
                    </div>
                  );
                })}
              </BlockRuntimeProvider>
            </div>

            {brand?.footerText && (
              <footer
                className="mt-auto flex items-center justify-between pt-4 text-[11px]"
                style={{ borderTop: `1px solid ${borderColor}`, color: mutedColor }}
              >
                <span>{brand.footerText}</span>
                {slides.length > 1 && (
                  <span className="font-mono">
                    Slide {slide.index + 1} / {slides.length}
                  </span>
                )}
              </footer>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
