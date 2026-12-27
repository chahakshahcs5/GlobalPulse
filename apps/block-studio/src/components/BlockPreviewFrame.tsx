'use client';

import React from 'react';
import type { StoryBlock } from '@ai-news/schemas';

/**
 * The studio's preview frame.
 *
 * A block is rendered inside a frame rather than inline, so that the block
 * sees a viewport of exactly the width the editor has chosen. Drawn inline,
 * a block's breakpoints answer to the studio's own window, so a "mobile"
 * preview would be laid out for a desktop and then squeezed — which tells
 * the editor nothing about how the block reads on a phone.
 *
 * The frame draws nothing itself: the preview page owns the card, so the
 * frame is exactly the width it claims to be.
 */

/** The frame is ready for a payload. */
const READY = 'globalpulse:preview:ready';
/** A payload, sent to the frame. */
const RENDER = 'globalpulse:preview:render';
/** The content's height, sent back by the frame. */
const RESIZE = 'globalpulse:preview:resize';

export interface BlockPreviewFrameProps {
  /** The block to draw. */
  block: StoryBlock;
  /** The theme the block is drawn in. */
  theme: 'dark' | 'light';
  /** The width of the viewport the block should believe it is in. */
  width: number;
  /** The accessible name of the frame. */
  label: string;
  /**
   * The treatment being previewed.
   *
   * A variant is a treatment, not only a payload: changing it must remount
   * the block so state derived from the payload (a timeline's direction, an
   * audio block's open transcript) is initialised again. Without this, the
   * second variant would keep the first one's state.
   */
  renderKey?: string;
}

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '');

export function BlockPreviewFrame({
  block,
  theme,
  width,
  label,
  renderKey,
}: BlockPreviewFrameProps) {
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);
  const latestPayloadRef = React.useRef({ block, theme, renderKey });
  latestPayloadRef.current = { block, theme, renderKey };
  const [height, setHeight] = React.useState(320);

  const sendRender = React.useCallback(() => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    const payload = latestPayloadRef.current;
    try {
      win.postMessage(
        {
          type: RENDER,
          block: payload.block,
          theme: payload.theme,
          renderKey: payload.renderKey,
        },
        window.location.origin
      );
    } catch {
      // Ignore transient cross-navigation postMessage errors before the frame finishes loading.
    }
  }, []);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only the frame this component created may talk to it.
      if (event.source !== frameRef.current?.contentWindow) return;

      const message = event.data as { type?: string; height?: number };
      if (message?.type === READY) {
        sendRender();
        return;
      }
      if (message?.type === RESIZE && typeof message.height === 'number') {
        setHeight(Math.max(120, Math.ceil(message.height)));
      }
    };

    window.addEventListener('message', onMessage);
    // Cover the case where the iframe already posted READY before this listener mounted.
    sendRender();
    return () => window.removeEventListener('message', onMessage);
  }, [sendRender]);

  /*
   * Push the payload whenever it changes (even if the iframe finished loading
   * before our READY listener attached).
   */
  React.useEffect(() => {
    sendRender();
  }, [block, theme, renderKey, sendRender]);

  return (
    <iframe
      ref={frameRef}
      title={label}
      src={`${BASE_PATH}/preview`}
      scrolling="no"
      onLoad={sendRender}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        colorScheme: theme,
      }}
      className="block overflow-hidden rounded-xl border-0 bg-transparent"
    />
  );
}
