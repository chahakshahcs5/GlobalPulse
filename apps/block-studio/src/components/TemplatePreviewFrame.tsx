'use client';

import React from 'react';
import type { BlockTemplateCanvas } from '@ai-news/schemas';
import type { HydratedTemplateSlide } from '@ai-news/block-studio';

const TEMPLATE_READY = 'globalpulse:template:ready';
const TEMPLATE_RENDER = 'globalpulse:template:render';
const TEMPLATE_RESIZE = 'globalpulse:template:resize';

export interface TemplatePreviewFrameProps {
  slides: HydratedTemplateSlide[];
  canvas: BlockTemplateCanvas;
  renderKey?: string;
  label?: string;
}

export function TemplatePreviewFrame({
  slides,
  canvas,
  renderKey,
  label = 'Template preview',
}: TemplatePreviewFrameProps) {
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = React.useState(480);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const msg = event.data as { type?: string; height?: number };
      if (msg?.type === TEMPLATE_READY) {
        setReady(true);
        return;
      }
      if (msg?.type === TEMPLATE_RESIZE && typeof msg.height === 'number') {
        setHeight(Math.max(200, Math.ceil(msg.height)));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  React.useEffect(() => {
    if (!ready) return;
    frameRef.current?.contentWindow?.postMessage(
      { type: TEMPLATE_RENDER, slides, canvas, renderKey },
      window.location.origin
    );
  }, [ready, slides, canvas, renderKey]);

  return (
    <iframe
      ref={frameRef}
      title={label}
      src="/render"
      scrolling="no"
      style={{ width: `${canvas.width}px`, height: `${height}px` }}
      className="block border-0 bg-transparent"
    />
  );
}
