'use client';

import React from 'react';
import {
  Check,
  CloudUpload,
  Code,
  Copy,
  Download,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Terminal,
  X,
} from 'lucide-react';
import { generateTypedClientSdk, type CodegenLanguage } from '@ai-news/block-studio';
import type { BlockTemplate, TemplateExportFormat } from '@ai-news/schemas';
import {
  mintSignedRenderUrl,
  renderAndUploadBlockTemplate,
  renderAndUploadBlocks,
  renderBlockTemplateBase64,
  renderBlocksBase64,
  type SignedRenderUrlResponse,
  type UploadedRenderResponse,
} from '../lib/newsroom-api';
import { useFocusTrap } from './useFocusTrap';

export interface TemplateExportDialogProps {
  template: BlockTemplate;
  data: Record<string, unknown>;
  isUnsavedDraft: boolean;
  darkClass: string;
  onClose: () => void;
}

type DialogTab = 'export' | 'signed' | 'sdk' | 'api' | 'embed';

const FORMAT_OPTIONS: Array<{
  id: TemplateExportFormat;
  label: string;
  hint: string;
}> = [
  { id: 'png', label: 'PNG Image', hint: 'Crisp raster explainer / social asset' },
  { id: 'webp', label: 'WebP Image', hint: 'Smaller web-ready raster image' },
  { id: 'jpeg', label: 'JPEG Image', hint: 'Compressed photo/card export' },
  { id: 'pdf', label: 'PDF Document', hint: 'Print-ready multi-page or A4 report' },
  { id: 'pptx', label: 'PowerPoint PPTX', hint: 'Editable slide deck with tables & text' },
  { id: 'docx', label: 'Word DOCX', hint: 'Editable multi-section report document' },
  { id: 'mp4', label: 'MP4 Video', hint: 'Animated storyboard / carousel H.264' },
  { id: 'gif', label: 'Animated GIF', hint: 'Looping storyboard / social animation' },
  { id: 'html', label: 'Standalone HTML', hint: 'Self-contained HTML + CSS page' },
  { id: 'email_html', label: 'Email HTML', hint: '600px table-safe newsletter HTML' },
  { id: 'svg', label: 'Vector SVG', hint: 'Scalable diagram / graphic export' },
  { id: 'json', label: 'Hydrated JSON', hint: 'Validated blocks + slides payload' },
];

function triggerDownloadFromBase64(base64: string, mimeType: string, filename: string): void {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function triggerTextDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TemplateExportDialog({
  template,
  data,
  isUnsavedDraft,
  darkClass,
  onClose,
}: TemplateExportDialogProps) {
  const [activeTab, setActiveTab] = React.useState<DialogTab>('export');
  const [format, setFormat] = React.useState<TemplateExportFormat>('png');
  const [scale, setScale] = React.useState<number>(template.canvas.deviceScaleFactor || 2);
  const [splitSlides, setSplitSlides] = React.useState<boolean>(
    template.blocks.some((b) => b.pageBreakAfter)
  );
  const [flattenClientBlocks, setFlattenClientBlocks] = React.useState<boolean>(true);
  const [locale, setLocale] = React.useState<string>('');
  const [rtl, setRtl] = React.useState<boolean>(false);
  const [bleedMm, setBleedMm] = React.useState<number>(0);
  const [cropMarks, setCropMarks] = React.useState<boolean>(false);
  const [sdkLanguage, setSdkLanguage] = React.useState<CodegenLanguage>('typescript');
  const [signedResult, setSignedResult] = React.useState<SignedRenderUrlResponse | null>(null);
  const [busy, setBusy] = React.useState<'download' | 'upload' | 'sign' | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [uploadedResult, setUploadedResult] = React.useState<UploadedRenderResponse | null>(null);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const dialogRef = useFocusTrap<HTMLDivElement>(true);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://studio.globalpulse.news';

  const handleDownload = async () => {
    if (format === 'json') {
      triggerTextDownload(
        JSON.stringify({ template, data }, null, 2),
        'application/json',
        `${template.slug}.template.json`
      );
      return;
    }

    setBusy('download');
    setError(null);
    try {
      const rendered = isUnsavedDraft
        ? await renderBlocksBase64({
            blocks: template.blocks,
            data,
            canvas: { ...template.canvas, deviceScaleFactor: scale },
            format,
            flattenClientBlocks,
            splitSlides,
            locale: locale || undefined,
            rtl: rtl || undefined,
            bleedMm: bleedMm > 0 ? bleedMm : undefined,
            cropMarks: cropMarks || undefined,
            filename: template.slug,
          })
        : await renderBlockTemplateBase64(template.id, {
            data,
            format,
            deviceScaleFactor: scale,
            flattenClientBlocks,
            splitSlides,
            theme: template.canvas.theme,
            width: template.canvas.width,
            height: template.canvas.height,
            brand: template.canvas.brand,
            locale: locale || undefined,
            rtl: rtl || undefined,
            bleedMm: bleedMm > 0 ? bleedMm : undefined,
            cropMarks: cropMarks || undefined,
            filename: template.slug,
          });

      if (rendered.slides && rendered.slides.length > 1 && splitSlides) {
        for (const slide of rendered.slides) {
          triggerDownloadFromBase64(
            slide.bufferBase64,
            slide.mimeType,
            `${template.slug}-slide-${slide.index + 1}.${rendered.extension}`
          );
        }
      } else {
        triggerDownloadFromBase64(
          rendered.bufferBase64,
          rendered.mimeType,
          `${template.slug}.${rendered.extension}`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Ensure the API service is running for server-side rendering.`
          : 'Failed to render asset.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleUpload = async () => {
    setBusy('upload');
    setError(null);
    setUploadedResult(null);
    try {
      const res = isUnsavedDraft
        ? await renderAndUploadBlocks({
            blocks: template.blocks,
            data,
            canvas: { ...template.canvas, deviceScaleFactor: scale },
            format,
            flattenClientBlocks,
            splitSlides,
            locale: locale || undefined,
            rtl: rtl || undefined,
            bleedMm: bleedMm > 0 ? bleedMm : undefined,
            cropMarks: cropMarks || undefined,
            filename: template.slug,
          })
        : await renderAndUploadBlockTemplate(template.id, {
            data,
            format,
            deviceScaleFactor: scale,
            flattenClientBlocks,
            splitSlides,
            theme: template.canvas.theme,
            width: template.canvas.width,
            height: template.canvas.height,
            brand: template.canvas.brand,
            locale: locale || undefined,
            rtl: rtl || undefined,
            bleedMm: bleedMm > 0 ? bleedMm : undefined,
            cropMarks: cropMarks || undefined,
            filename: template.slug,
          });
      setUploadedResult(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Check API availability and media upload permissions.`
          : 'Upload failed.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleMintSignedUrl = async () => {
    setBusy('sign');
    setError(null);
    try {
      const signableFormat =
        format === 'html' ||
        format === 'email_html' ||
        format === 'png' ||
        format === 'webp' ||
        format === 'jpeg' ||
        format === 'pdf' ||
        format === 'svg' ||
        format === 'json'
          ? format
          : 'png';
      const signed = await mintSignedRenderUrl({
        kind: 'template',
        targetId: template.id,
        data,
        format: signableFormat,
        theme: template.canvas.theme,
        width: template.canvas.width,
        height: template.canvas.height,
        deviceScaleFactor: scale,
        locale: locale || undefined,
        ttlSeconds: 604800,
      });
      setSignedResult(signed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mint signed render URL.');
    } finally {
      setBusy(null);
    }
  };

  const generatedSdkCode = React.useMemo(
    () =>
      generateTypedClientSdk({
        templates: [template],
        language: sdkLanguage,
        baseUrl: origin,
      }),
    [template, sdkLanguage, origin]
  );

  const renderEndpoint = `${origin}/api/block-templates/${encodeURIComponent(template.id)}/render`;

  const curlSnippet = `curl -X POST "${renderEndpoint}" \\
  -H "Authorization: Bearer YOUR_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ data, format, deviceScaleFactor: scale, delivery: 'upload' }, null, 2)}'`;

  const tsSnippet = `import { renderAndUploadBlockTemplate, renderBlockTemplateBase64 } from '@ai-news/api-client';

// Generate & upload explainer image directly to object storage:
const uploaded = await renderAndUploadBlockTemplate('${template.id}', {
  data: ${JSON.stringify(data, null, 2)},
  format: '${format}',
  deviceScaleFactor: ${scale},
});
console.log('Uploaded Asset URL:', uploaded.url);`;

  const embedSnippet = `<globalpulse-block-template
  api-url="${origin}"
  template-id="${template.id}"
  theme="${template.canvas.theme}"
  width="${template.canvas.width}"
  data='${JSON.stringify(data)}'
></globalpulse-block-template>`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpl-export-title"
        className={`w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0f1424] ${darkClass}`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="tpl-export-title"
                className="text-sm font-bold text-slate-900 dark:text-white"
              >
                Export &amp; Integrate Template
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Download PNG/WebP/PDF/HTML, upload to object storage, or call from external apps
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-6 dark:border-slate-800 dark:bg-slate-900/60">
          {(
            [
              {
                id: 'export',
                label: 'Export & Upload',
                icon: <Download className="h-3.5 w-3.5" />,
              },
              {
                id: 'signed',
                label: 'Signed URL & oEmbed',
                icon: <Link2 className="h-3.5 w-3.5" />,
              },
              {
                id: 'sdk',
                label: 'Typed SDK Codegen',
                icon: <Terminal className="h-3.5 w-3.5" />,
              },
              {
                id: 'api',
                label: 'REST / cURL',
                icon: <Code className="h-3.5 w-3.5" />,
              },
              {
                id: 'embed',
                label: 'Web Component',
                icon: <Globe className="h-3.5 w-3.5" />,
              },
            ] as Array<{ id: DialogTab; label: string; icon: React.ReactNode }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition-colors ${
                activeTab === t.id
                  ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="max-h-[72vh] overflow-y-auto p-6">
          {activeTab === 'export' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      format === opt.id
                        ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/40 dark:border-blue-400 dark:bg-blue-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {opt.label}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {opt.hint}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  Scale
                  <select
                    value={scale}
                    onChange={(e) => setScale(Number(e.target.value))}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value={1}>1x</option>
                    <option value={2}>2x (Retina)</option>
                    <option value={3}>3x (Ultra)</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={splitSlides}
                    onChange={(e) => setSplitSlides(e.target.checked)}
                  />
                  Split multi-slide carousels
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={flattenClientBlocks}
                    onChange={(e) => setFlattenClientBlocks(e.target.checked)}
                  />
                  Flatten Mermaid diagrams into static HTML
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  Locale
                  <select
                    value={locale}
                    onChange={(e) => {
                      const nextLoc = e.target.value;
                      setLocale(nextLoc);
                      if (nextLoc === 'ar-SA' || nextLoc === 'he-IL') setRtl(true);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">Default</option>
                    <option value="en-US">en-US</option>
                    <option value="ar-SA">ar-SA (RTL)</option>
                    <option value="he-IL">he-IL (RTL)</option>
                    <option value="hi-IN">hi-IN</option>
                    <option value="fr-FR">fr-FR</option>
                    <option value="ja-JP">ja-JP</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={rtl} onChange={(e) => setRtl(e.target.checked)} />
                  RTL layout
                </label>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  Print Bleed (mm)
                  <select
                    value={bleedMm}
                    onChange={(e) => setBleedMm(Number(e.target.value))}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value={0}>None</option>
                    <option value={3}>3 mm</option>
                    <option value={5}>5 mm</option>
                  </select>
                </label>

                {bleedMm > 0 && (
                  <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={cropMarks}
                      onChange={(e) => setCropMarks(e.target.checked)}
                    />
                    Crop marks
                  </label>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  {error}
                </div>
              )}

              {uploadedResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <div className="font-bold">Uploaded to Object Storage</div>
                  <div className="mt-1 break-all font-mono text-[11px]">{uploadedResult.url}</div>
                  {uploadedResult.slides && uploadedResult.slides.length > 0 && (
                    <ul className="mt-2 space-y-1 font-mono text-[11px]">
                      {uploadedResult.slides.map((s) => (
                        <li key={s.index}>
                          Slide {s.index + 1}: {s.url}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    triggerTextDownload(
                      JSON.stringify(template, null, 2),
                      'application/json',
                      `${template.slug}.schema.json`
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Save Template JSON
                </button>
                <button
                  type="button"
                  disabled={busy !== null || format === 'json'}
                  onClick={handleUpload}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-40 dark:text-emerald-300"
                >
                  {busy === 'upload' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  Render &amp; Upload to S3
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleDownload}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {busy === 'download' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download {format.toUpperCase()}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'signed' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Mint an HMAC-SHA256 signed dynamic URL (<code>/api/r/:token</code>) so CMS tools,
                email clients, or external pages can fetch rendered outputs with ETag caching and
                zero exposed API credentials.
              </p>

              {isUnsavedDraft ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  Save this template to your workspace first before minting a signed dynamic URL.
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleMintSignedUrl}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {busy === 'sign' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  Mint 7-Day Signed Render URL
                </button>
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  {error}
                </div>
              )}

              {signedResult && (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>Signed Dynamic Asset URL</span>
                      <button
                        type="button"
                        onClick={() => copyText('signedUrl', signedResult.publicUrl)}
                        className="text-blue-600 dark:text-blue-400"
                      >
                        {copiedKey === 'signedUrl' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                      <code>{signedResult.publicUrl}</code>
                    </pre>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                      <span>Responsive Signed Iframe Embed</span>
                      <button
                        type="button"
                        onClick={() => copyText('iframeHtml', signedResult.iframeHtml)}
                        className="text-blue-600 dark:text-blue-400"
                      >
                        {copiedKey === 'iframeHtml' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="max-h-36 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                      <code>{signedResult.iframeHtml}</code>
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'sdk' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                  {(['typescript', 'python', 'zod'] as CodegenLanguage[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setSdkLanguage(lang)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold capitalize ${
                        sdkLanguage === lang
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => copyText('sdk', generatedSdkCode)}
                  className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400"
                >
                  {copiedKey === 'sdk' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'sdk' ? 'Copied' : 'Copy SDK'}
                </button>
              </div>

              <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
                <code>{generatedSdkCode}</code>
              </pre>
            </div>
          )}

          {activeTab === 'api' && (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    cURL (Render &amp; Upload from Any App)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('curl', curlSnippet)}
                    className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400"
                  >
                    {copiedKey === 'curl' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'curl' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
                  <code>{curlSnippet}</code>
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    TypeScript SDK (`@ai-news/api-client`)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('ts', tsSnippet)}
                    className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400"
                  >
                    {copiedKey === 'ts' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'ts' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="max-h-48 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
                  <code>{tsSnippet}</code>
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'embed' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Drop this Web Component snippet into any HTML page, Vue, Astro, or Python app to
                render this template inside an isolated Shadow DOM container.
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => copyText('embed', embedSnippet)}
                  className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400"
                >
                  {copiedKey === 'embed' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'embed' ? 'Copied' : 'Copy Snippet'}
                </button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
                <code>{embedSnippet}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
