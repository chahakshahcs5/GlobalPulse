'use client';

import React from 'react';
import type { CustomBlock, StoryBlock } from '@ai-news/schemas';

export interface CustomBlockViewProps {
  data: CustomBlock['data'];
  theme?: 'dark' | 'light';
  /** Slot-unique class scoping injected CSS when `renderMode === 'html_template'`. */
  scopeClass?: string;
  /** Optional renderer callback supplied by `BlockItem` to render composite sub-blocks without circular imports. */
  renderChildBlock?: (block: StoryBlock, index: number) => React.ReactNode;
}

function buildCustomSandboxDocument(
  html: string,
  css: string | undefined,
  script: string | undefined,
  payload: unknown
): string {
  const encoded = JSON.stringify(payload ?? {}).replace(/</g, '\\u003c');
  const trimmedScript = script?.trim() ?? '';
  const scriptTag = !trimmedScript
    ? ''
    : trimmedScript.toLowerCase().startsWith('<script')
      ? trimmedScript
      : `<script>\n${trimmedScript}\n</script>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { color-scheme: light dark; }
  html, body { margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  ${css ?? ''}
</style>
</head>
<body>
${html}
<script>
  window.__blockData = ${encoded};
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.type !== 'globalpulse:data') return;
    window.__blockData = event.data.payload;
    document.dispatchEvent(new CustomEvent('globalpulse:data', { detail: event.data.payload }));
  });
</script>
${scriptTag}
</body>
</html>`;
}

export const CustomBlockView: React.FC<CustomBlockViewProps> = ({
  data,
  theme = 'dark',
  scopeClass = 'gp-cblk-root',
  renderChildBlock,
}) => {
  const mode = data.renderMode ?? 'html_template';
  const height = data.height ?? 360;
  const allowScripts = data.allowScripts ?? true;

  const sandboxDoc = React.useMemo(() => {
    if (mode !== 'sandbox') return '';
    return buildCustomSandboxDocument(
      data.renderedHtml ?? '',
      data.scopedCss,
      allowScripts ? data.script : undefined,
      data.payload
    );
  }, [mode, data.renderedHtml, data.scopedCss, data.script, data.payload, allowScripts]);

  return (
    <section
      data-custom-block={data.customBlockType}
      data-custom-block-id={data.customBlockId}
      data-render-mode={mode}
      aria-label={data.title ?? data.name ?? data.customBlockType}
      className={`my-6 overflow-hidden rounded-2xl border shadow-sm ${
        theme === 'dark'
          ? 'border-slate-800 bg-slate-900/50 text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      {mode === 'html_template' && (
        <div className={scopeClass}>
          {data.scopedCss && <style dangerouslySetInnerHTML={{ __html: data.scopedCss }} />}
          <div
            dangerouslySetInnerHTML={{
              __html:
                data.renderedHtml ||
                `<div><strong>${data.title ?? data.name ?? data.customBlockType}</strong></div>`,
            }}
          />
        </div>
      )}

      {mode === 'sandbox' && (
        <div className="p-3 sm:p-4">
          <iframe
            title={data.title ?? data.name ?? data.customBlockType}
            srcDoc={sandboxDoc}
            sandbox={allowScripts ? 'allow-scripts' : undefined}
            style={{ height: `${height}px`, width: '100%' }}
            className="rounded-xl border border-slate-200/70 bg-white dark:border-slate-800"
          />
        </div>
      )}

      {mode === 'composite' && (
        <div className="space-y-4 p-4">
          {data.title && <h4 className="text-base font-bold">{data.title}</h4>}
          {Array.isArray(data.compositeBlocks) &&
            data.compositeBlocks.map((child, idx) =>
              renderChildBlock ? (
                <React.Fragment key={(child.id as string) || `child_${idx}`}>
                  {renderChildBlock(child as unknown as StoryBlock, idx)}
                </React.Fragment>
              ) : null
            )}
        </div>
      )}

      {(data.caption || data.sourceAttribution) && (
        <footer
          className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-[11px] ${
            theme === 'dark' ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
          }`}
        >
          <span>{data.caption ?? ''}</span>
          {data.sourceAttribution && <span>Source: {data.sourceAttribution}</span>}
        </footer>
      )}
    </section>
  );
};
