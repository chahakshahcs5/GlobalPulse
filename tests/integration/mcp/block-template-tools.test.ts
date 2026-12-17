import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createDatabaseService } from '@ai-news/database';
import type { AuthenticatedPrincipal } from '@ai-news/auth';
import { buildSampleDataForTemplate, getCanonicalBlockTemplate } from '@ai-news/block-studio';
import { shutdownBrowserRenderer } from '@ai-news/block-renderer';
import { detectMediaType } from '@ai-news/media';
import { registerBlockTemplateTools } from '../../../apps/mcp-server/src/tools/block-template.tools';

describe('Phase 3: MCP Block Template & Render Tools', () => {
  let server: McpServer;
  let client: Client;
  let clientTransport: InMemoryTransport;
  let serverTransport: InMemoryTransport;

  const principal: AuthenticatedPrincipal = {
    id: 'usr_mcp_agent',
    organizationId: 'org_mcp_templates',
    role: 'ai_agent',
    clientType: 'gemini_spark',
    scopes: ['news:read', 'news:write', 'news:media'],
  };

  beforeAll(async () => {
    const db = createDatabaseService({ memory: true });
    server = new McpServer({ name: 'block-template-mcp-test', version: '1.0.0' });
    registerBlockTemplateTools(server, db, () => principal);

    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'mcp-test-client', version: '1.0.0' }, { capabilities: {} });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterAll(async () => {
    await shutdownBrowserRenderer();
    await client.close();
    await server.close();
  });

  it('lists templates, fetches schema, creates custom template, and renders PNG + upload via MCP', async () => {
    const listRes = await client.callTool({
      name: 'list_block_templates',
      arguments: {},
    });
    const listText = (listRes.content as Array<{ text?: string }>)[0]?.text || '';
    const listJson = JSON.parse(listText) as { total: number; templates: Array<{ id: string }> };
    expect(listJson.total).toBeGreaterThanOrEqual(8);
    expect(listJson.templates.some((t) => t.id === 'explainer_architecture')).toBe(true);

    const getRes = await client.callTool({
      name: 'get_block_template',
      arguments: { templateId: 'social_og_card' },
    });
    const getText = (getRes.content as Array<{ text?: string }>)[0]?.text || '';
    const getJson = JSON.parse(getText) as {
      template: { id: string };
      sampleData: Record<string, unknown>;
    };
    expect(getJson.template.id).toBe('social_og_card');
    expect(getJson.sampleData.headline).toBeTruthy();

    const createRes = await client.callTool({
      name: 'create_block_template',
      arguments: {
        template: {
          name: 'Agent Metric Digest',
          category: 'explainer',
          canvas: {
            preset: 'og_image',
            width: 1200,
            height: 630,
            padding: 36,
            gap: 16,
            theme: 'dark',
            layout: 'stack',
            columns: 1,
            deviceScaleFactor: 1,
          },
          variables: [
            { key: 'title', label: 'Title', type: 'string', required: true, example: 'Agent Card' },
          ],
          blocks: [
            {
              id: 'h',
              blockType: 'heading',
              sortOrder: 0,
              payload: { data: { level: 1, style: 'plain', text: '{{title}}' } },
            },
          ],
        },
      },
    });
    const createJson = JSON.parse(
      (createRes.content as Array<{ text?: string }>)[0]?.text || ''
    ) as { success: boolean; template: { id: string } };
    expect(createJson.success).toBe(true);

    const renderPngRes = await client.callTool({
      name: 'render_block_template',
      arguments: {
        templateId: createJson.template.id,
        data: { title: 'Rendered by Gemini Agent' },
        format: 'png',
        delivery: 'inline',
      },
    });
    const contents = renderPngRes.content as Array<{
      type: string;
      data?: string;
      mimeType?: string;
    }>;
    const imgPart = contents.find((c) => c.type === 'image');
    expect(imgPart).toBeDefined();
    expect(imgPart?.mimeType).toBe('image/png');
    expect(detectMediaType(Buffer.from(imgPart!.data!, 'base64'))?.mimeType).toBe('image/png');

    const uploadRes = await client.callTool({
      name: 'render_block_template',
      arguments: {
        templateId: 'social_og_card',
        data: buildSampleDataForTemplate(getCanonicalBlockTemplate('social_og_card')!),
        format: 'png',
        delivery: 'upload',
        deviceScaleFactor: 1,
      },
    });
    const uploadJson = JSON.parse(
      (uploadRes.content as Array<{ text?: string }>)[0]?.text || ''
    ) as { success: boolean; url: string; mimeType: string };
    expect(uploadJson.success).toBe(true);
    expect(uploadJson.mimeType).toBe('image/png');
    expect(uploadJson.url).toContain('renders/org_mcp_templates/');
  });
});
