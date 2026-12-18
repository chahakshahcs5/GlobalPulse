/**
 * Lightweight browser Web Component (`<globalpulse-block-template>`) so non-React
 * applications (plain HTML, Vue, Astro, Python templates, docs) can embed
 * live Block Studio templates by posting data to a render endpoint and rendering
 * the self-contained output in an isolated Shadow DOM or iframe.
 */

export interface BlockTemplateEmbedOptions {
  apiBaseUrl: string;
  templateId: string;
  data?: Record<string, unknown>;
  theme?: 'light' | 'dark';
  width?: number;
  authToken?: string;
}

export function buildEmbedHtmlSnippet(options: BlockTemplateEmbedOptions): string {
  const safeBase = options.apiBaseUrl.replace(/\/$/, '');
  const payload = JSON.stringify({
    data: options.data ?? {},
    format: 'html',
    theme: options.theme,
    width: options.width,
    flattenClientBlocks: true,
  });

  return `<div id="gp-embed-${options.templateId}"></div>
<script>
(async function() {
  const host = document.getElementById(${JSON.stringify(`gp-embed-${options.templateId}`)});
  if (!host) return;
  const shadow = host.attachShadow({ mode: 'open' });
  const res = await fetch(${JSON.stringify(`${safeBase}/api/block-templates/${encodeURIComponent(options.templateId)}/render`)}, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: ${JSON.stringify(payload)}
  });
  const html = await res.text();
  const iframe = document.createElement('iframe');
  iframe.style.width = '100%';
  iframe.style.border = '0';
  iframe.style.borderRadius = '12px';
  iframe.srcdoc = html;
  iframe.onload = function() {
    try {
      const h = iframe.contentDocument && iframe.contentDocument.documentElement.scrollHeight;
      if (h) iframe.style.height = h + 'px';
    } catch (_) {}
  };
  shadow.appendChild(iframe);
})();
</script>`;
}

export function registerBlockTemplateCustomElement(): void {
  if (typeof window === 'undefined' || typeof customElements === 'undefined') return;
  const tagName = 'globalpulse-block-template';
  if (customElements.get(tagName)) return;

  class GlobalPulseBlockTemplateElement extends HTMLElement {
    static get observedAttributes() {
      return ['api-url', 'template-id', 'theme', 'width', 'data'];
    }

    private shadow = this.attachShadow({ mode: 'open' });

    connectedCallback() {
      void this.renderTemplate();
    }

    attributeChangedCallback() {
      void this.renderTemplate();
    }

    async renderTemplate() {
      const apiUrl = (this.getAttribute('api-url') || '').replace(/\/$/, '');
      const templateId = this.getAttribute('template-id');
      if (!apiUrl || !templateId) return;

      let parsedData: Record<string, unknown> = {};
      const rawData = this.getAttribute('data');
      if (rawData) {
        try {
          parsedData = JSON.parse(rawData) as Record<string, unknown>;
        } catch {
          parsedData = {};
        }
      }

      const theme = this.getAttribute('theme');
      const widthAttr = this.getAttribute('width');
      const width = widthAttr ? Number(widthAttr) : undefined;

      const res = await fetch(
        `${apiUrl}/api/block-templates/${encodeURIComponent(templateId)}/render`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: parsedData,
            format: 'html',
            theme: theme === 'light' || theme === 'dark' ? theme : undefined,
            width: Number.isFinite(width) ? width : undefined,
            flattenClientBlocks: true,
          }),
        }
      );

      if (!res.ok) {
        this.shadow.innerHTML = `<div style="padding:12px;border:1px solid #ef4444;border-radius:8px;color:#ef4444;font-family:sans-serif;font-size:12px;">Failed to render template (${res.status})</div>`;
        return;
      }

      const html = await res.text();
      this.shadow.innerHTML = '';
      const iframe = document.createElement('iframe');
      iframe.style.width = '100%';
      iframe.style.border = '0';
      iframe.srcdoc = html;
      iframe.onload = () => {
        try {
          const height = iframe.contentDocument?.documentElement.scrollHeight;
          if (height) iframe.style.height = `${height}px`;
        } catch {
          // Cross-origin fallback
        }
      };
      this.shadow.appendChild(iframe);
    }
  }

  customElements.define(tagName, GlobalPulseBlockTemplateElement);
}

export interface SignedEmbedSnippetOptions {
  embedUrl: string;
  title?: string;
  width?: number;
  height?: number;
}

export function buildSignedIframeEmbedHtml(options: SignedEmbedSnippetOptions): string {
  const w = options.width ? `${options.width}px` : '100%';
  const h = options.height ?? 560;
  const safeSrc = options.embedUrl.replace(/"/g, '&quot;');
  const safeTitle = (options.title || 'Interactive Block Studio Visual').replace(/"/g, '&quot;');
  return `<iframe src="${safeSrc}" title="${safeTitle}" style="width:${w};max-width:100%;height:${h}px;border:0;border-radius:12px;overflow:hidden;" loading="lazy" allow="fullscreen"></iframe>`;
}

export function buildOEmbedResponse(input: {
  embedUrl: string;
  title?: string;
  authorName?: string;
  providerName?: string;
  providerUrl?: string;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
}): Record<string, unknown> {
  const width = input.width ?? 1200;
  const height = input.height ?? 630;
  return {
    type: 'rich',
    version: '1.0',
    title: input.title || 'Block Studio Visual',
    author_name: input.authorName || 'Block Studio',
    provider_name: input.providerName || 'GlobalPulse Studio',
    provider_url: input.providerUrl || '',
    width,
    height,
    html: buildSignedIframeEmbedHtml({
      embedUrl: input.embedUrl,
      title: input.title,
      width,
      height,
    }),
    ...(input.thumbnailUrl ? { thumbnail_url: input.thumbnailUrl } : {}),
  };
}
