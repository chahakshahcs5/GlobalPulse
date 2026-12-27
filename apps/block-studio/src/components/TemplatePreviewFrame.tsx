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

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '');

export function TemplatePreviewFrame({
  slides,
  canvas,
  renderKey,
  label = 'Template preview',
}: TemplatePreviewFrameProps) {
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);
  const latestPayloadRef = React.useRef({ slides, canvas, renderKey });
  latestPayloadRef.current = { slides, canvas, renderKey };
  const [height, setHeight] = React.useState(480);

  const sendRender = React.useCallback(() => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    const payload = latestPayloadRef.current;
    try {
      win.postMessage(
        {
          type: TEMPLATE_RENDER,
          slides: payload.slides,
          canvas: payload.canvas,
          renderKey: payload.renderKey,
        },
        window.location.origin
      );
    } catch {
      // Ignore transient postMessage errors while the frame loads.
    }
  }, []);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const msg = event.data as { type?: string; height?: number };
      if (msg?.type === TEMPLATE_READY) {
        sendRender();
        return;
      }
      if (msg?.type === TEMPLATE_RESIZE && typeof msg.height === 'number') {
        setHeight(Math.max(200, Math.ceil(msg.height)));
      }
    };
    window.addEventListener('message', onMessage);
    sendRender();
    return () => window.removeEventListener('message', onMessage);
  }, [sendRender]);

  React.useEffect(() => {
    sendRender();
  }, [slides, canvas, renderKey, sendRender]);

  return (
    <iframe
      ref={frameRef}
      title={label}
      src={`${BASE_PATH}/render`}
      scrolling="no"
      onLoad={sendRender}
      style={{
        width: `${canvas.width}px`,
        height: `${height}px`,
        colorScheme: canvas.theme,
      }}
      className="block overflow-hidden rounded-xl border-0 bg-transparent"
    />
  );
}
