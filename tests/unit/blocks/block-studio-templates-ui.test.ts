import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TemplateRenderPage from '../../../apps/block-studio/src/app/render/page';
import { StudioShell } from '../../../apps/block-studio/src/components/StudioShell';
import { TemplateStudioShell } from '../../../apps/block-studio/src/components/TemplateStudioShell';
import { TemplateExportDialog } from '../../../apps/block-studio/src/components/TemplateExportDialog';
import { ExportCodeDialog } from '../../../apps/block-studio/src/components/ExportCodeDialog';
import { buildSampleDataForTemplate, getCanonicalBlockTemplate } from '@ai-news/block-studio';
import type { StoryBlock } from '@ai-news/schemas';

describe('Phase 4: Block Studio Template UI & Render Route', () => {
  it('renders TemplateRenderPage (/render), StudioShell, and TemplateStudioShell cleanly in SSR', () => {
    const renderHtml = renderToStaticMarkup(React.createElement(TemplateRenderPage));
    expect(renderHtml).toContain('Waiting for template payload');

    const studioHtml = renderToStaticMarkup(React.createElement(StudioShell));
    expect(studioHtml).toContain('Single Block');
    expect(studioHtml).toContain('Templates');

    const tplStudioHtml = renderToStaticMarkup(
      React.createElement(TemplateStudioShell, {
        chromeTheme: 'dark',
        darkClass: 'dark',
        onSwitchToSingleBlock: () => undefined,
        onToggleChromeTheme: () => undefined,
      })
    );
    expect(tplStudioHtml).toContain('Data Feed');
    expect(tplStudioHtml).toContain('Slot Editor');
    expect(tplStudioHtml).toContain('Canvas &amp; Brand');
    expect(tplStudioHtml).toContain('Export / API');
  });

  it('renders TemplateExportDialog and upgraded ExportCodeDialog cleanly', () => {
    const explainer = getCanonicalBlockTemplate('explainer_architecture')!;
    const data = buildSampleDataForTemplate(explainer);

    const tplDialogHtml = renderToStaticMarkup(
      React.createElement(TemplateExportDialog, {
        template: explainer,
        data,
        isUnsavedDraft: false,
        darkClass: 'dark',
        onClose: () => undefined,
      })
    );
    expect(tplDialogHtml).toContain('Export &amp; Integrate Template');
    expect(tplDialogHtml).toContain('PNG Image');
    expect(tplDialogHtml).toContain('PDF Document');
    expect(tplDialogHtml).toContain('Email HTML');
    expect(tplDialogHtml).toContain('Render &amp; Upload to S3');

    const block: StoryBlock = {
      id: 'blk_1',
      blockType: 'heading',
      sortOrder: 0,
      data: { level: 1, style: 'plain', text: 'Test Heading' },
    };
    const codeDialogHtml = renderToStaticMarkup(
      React.createElement(ExportCodeDialog, {
        block,
        theme: 'dark',
        darkClass: 'dark',
        onClose: () => undefined,
      })
    );
    expect(codeDialogHtml).toContain('Image / PDF / HTML');
  });
});
