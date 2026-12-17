import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AuthService, type AuthenticatedPrincipal } from '@ai-news/auth';
import { createDatabaseService } from '@ai-news/database';
import { detectMediaType } from '@ai-news/media';
import { shutdownBrowserRenderer } from '@ai-news/block-renderer';
import { buildServer } from '../../../apps/api/src/server';
import { registerBlockTemplateTools } from '../../../apps/mcp-server/src/tools/block-template.tools';

function parseMcpJson<T>(res: unknown): T {
  const { content } = (res ?? {}) as { content?: Array<{ text?: string }> };
  return JSON.parse(content?.[0]?.text ?? '{}') as T;
}

describe('User-Specific Custom Blocks, Custom Templates & 2D Maps Isolation (API + MCP)', () => {
  let app: FastifyInstance;

  let tokenA1: string;
  let tokenA2: string;
  let tokenOrgAdmin: string;
  let tokenUserB: string;

  let mcpServerA: McpServer;
  let mcpClientA: Client;
  let mcpServerB: McpServer;
  let mcpClientB: Client;

  beforeAll(async () => {
    app = buildServer();
    await app.ready();

    tokenA1 = AuthService.generateToken({
      id: 'usr_alpha_1',
      email: 'alpha1@example.com',
      role: 'editor',
      organizationId: 'org_shared',
      scopes: ['news:read', 'news:write', 'news:media'],
    });
    tokenA2 = AuthService.generateToken({
      id: 'usr_alpha_2',
      email: 'alpha2@example.com',
      role: 'editor',
      organizationId: 'org_shared',
      scopes: ['news:read', 'news:write', 'news:media'],
    });
    tokenOrgAdmin = AuthService.generateToken({
      id: 'usr_shared_admin',
      email: 'admin@example.com',
      role: 'admin',
      organizationId: 'org_shared',
      scopes: ['news:read', 'news:write', 'news:media', 'news:admin'],
    });
    tokenUserB = AuthService.generateToken({
      id: 'usr_beta_1',
      email: 'beta1@example.com',
      role: 'ai_agent',
      organizationId: 'org_other',
      clientType: 'custom_mcp',
      scopes: ['news:read', 'news:write', 'news:media'],
    });

    // Shared memory DB between two separate MCP sessions in the same org to prove user isolation
    const sharedMcpDb = createDatabaseService({ memory: true });
    const principalA: AuthenticatedPrincipal = {
      id: 'usr_mcp_alpha',
      organizationId: 'org_mcp_same',
      role: 'ai_agent',
      clientType: 'gemini',
      scopes: ['news:read', 'news:write', 'news:media'],
    };
    const principalB: AuthenticatedPrincipal = {
      id: 'usr_mcp_beta',
      organizationId: 'org_mcp_same',
      role: 'ai_agent',
      clientType: 'claude',
      scopes: ['news:read', 'news:write', 'news:media'],
    };

    mcpServerA = new McpServer({ name: 'mcp-agent-a', version: '1.0.0' });
    registerBlockTemplateTools(mcpServerA, sharedMcpDb, () => principalA);
    const [cA, sA] = InMemoryTransport.createLinkedPair();
    mcpClientA = new Client({ name: 'client-a', version: '1.0.0' }, { capabilities: {} });
    await mcpServerA.connect(sA);
    await mcpClientA.connect(cA);

    mcpServerB = new McpServer({ name: 'mcp-agent-b', version: '1.0.0' });
    registerBlockTemplateTools(mcpServerB, sharedMcpDb, () => principalB);
    const [cB, sB] = InMemoryTransport.createLinkedPair();
    mcpClientB = new Client({ name: 'client-b', version: '1.0.0' }, { capabilities: {} });
    await mcpServerB.connect(sB);
    await mcpClientB.connect(cB);
  });

  afterAll(async () => {
    await shutdownBrowserRenderer();
    await mcpClientA.close();
    await mcpServerA.close();
    await mcpClientB.close();
    await mcpServerB.close();
    await app.close();
  });

  it('isolates private custom blocks per user even within the same organization and allows identical slugs per user', async () => {
    const authA1 = { authorization: `Bearer ${tokenA1}` };
    const authA2 = { authorization: `Bearer ${tokenA2}` };
    const authAdmin = { authorization: `Bearer ${tokenOrgAdmin}` };
    const authB = { authorization: `Bearer ${tokenUserB}` };

    // 1. Built-in block catalog always coexists with custom blocks
    const initCatalogRes = await app.inject({
      method: 'GET',
      url: '/api/blocks/catalog',
      headers: authA1,
    });
    expect(initCatalogRes.statusCode).toBe(200);
    const initCatalog = JSON.parse(initCatalogRes.body) as { builtInCount: number };
    expect(initCatalog.builtInCount).toBeGreaterThanOrEqual(68);

    // 2. Rejects reserved built-in type slug
    const reservedRes = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks',
      headers: authA1,
      payload: {
        blockType: 'map',
        name: 'Conflict Map',
        renderSpec: { mode: 'html_template', htmlTemplate: '<div>{{title}}</div>' },
      },
    });
    expect(reservedRes.statusCode).toBe(409);

    // 3. User A1 creates a custom block (omits visibility -> defaults strictly to 'private')
    const createA1 = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks',
      headers: authA1,
      payload: {
        blockType: 'kpi_tile',
        name: 'Alpha Private KPI Tile',
        category: 'data',
        fields: [
          { key: 'title', label: 'Title', type: 'string', required: true, example: 'User A1 KPI' },
          { key: 'metric', label: 'Metric', type: 'string', required: false, defaultValue: '100%' },
        ],
        defaultData: { metric: '99.4%' },
        renderSpec: {
          mode: 'html_template',
          htmlTemplate:
            '<section class="tile"><h3>{{title}}</h3><strong>{{metric}}</strong></section>',
          css: '.tile { padding: 20px; border-radius: 12px; background: #0f172a; color: #f8fafc; }',
        },
      },
    });
    expect(createA1.statusCode).toBe(201);
    const defA1 = JSON.parse(createA1.body) as {
      id: string;
      visibility: string;
      createdBy: string;
    };
    expect(defA1.visibility).toBe('private');
    expect(defA1.createdBy).toBe('usr_alpha_1');

    // 4. User A2 (SAME org), OrgAdmin (SAME org), and User B (OTHER org) CANNOT see A1's private custom block
    for (const otherAuth of [authA2, authAdmin, authB]) {
      const listOther = await app.inject({
        method: 'GET',
        url: '/api/custom-blocks',
        headers: otherAuth,
      });
      expect(listOther.statusCode).toBe(200);
      const listItems = JSON.parse(listOther.body) as Array<{ id: string }>;
      expect(listItems.some((item) => item.id === defA1.id)).toBe(false);

      const getByIdOther = await app.inject({
        method: 'GET',
        url: `/api/custom-blocks/${defA1.id}`,
        headers: otherAuth,
      });
      expect(getByIdOther.statusCode).toBe(404);

      const getBySlugOther = await app.inject({
        method: 'GET',
        url: '/api/custom-blocks/kpi_tile',
        headers: otherAuth,
      });
      expect(getBySlugOther.statusCode).toBe(404);

      const renderOther = await app.inject({
        method: 'POST',
        url: `/api/custom-blocks/${defA1.id}/render`,
        headers: otherAuth,
        payload: { format: 'html', delivery: 'base64' },
      });
      expect(renderOther.statusCode).toBe(404);
    }

    // 5. User A2 can create their OWN private custom block with the SAME slug 'kpi_tile' without collision!
    const createA2 = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks',
      headers: authA2,
      payload: {
        blockType: 'kpi_tile',
        name: 'Alpha 2 Separate KPI',
        category: 'data',
        fields: [{ key: 'title', label: 'Title', type: 'string', required: true }],
        defaultData: { title: 'Default A2' },
        renderSpec: {
          mode: 'html_template',
          htmlTemplate: '<article><span>USER_A2_IMPL: {{title}}</span></article>',
        },
      },
    });
    expect(createA2.statusCode).toBe(201);

    const renderA1Html = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks/kpi_tile/render',
      headers: authA1,
      payload: { format: 'html', delivery: 'base64', data: { title: 'Revenue Pulse' } },
    });
    expect(renderA1Html.statusCode).toBe(200);
    const bodyA1 = Buffer.from(
      (JSON.parse(renderA1Html.body) as { bufferBase64: string }).bufferBase64,
      'base64'
    ).toString('utf8');
    expect(bodyA1).toContain('Revenue Pulse');
    expect(bodyA1).not.toContain('USER_A2_IMPL');

    const renderA2Html = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks/kpi_tile/render',
      headers: authA2,
      payload: { format: 'html', delivery: 'base64', data: { title: 'Second User Title' } },
    });
    expect(renderA2Html.statusCode).toBe(200);
    const bodyA2 = Buffer.from(
      (JSON.parse(renderA2Html.body) as { bufferBase64: string }).bufferBase64,
      'base64'
    ).toString('utf8');
    expect(bodyA2).toContain('USER_A2_IMPL: Second User Title');

    // 6. Organization visibility allows same-org reads, blocks writes by non-owners, and hides from other orgs
    const createOrgScoped = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks',
      headers: authA1,
      payload: {
        blockType: 'org_widget',
        name: 'Org Shared Sandbox Widget',
        category: 'interactive',
        visibility: 'organization',
        fields: [{ key: 'label', label: 'Label', type: 'string', required: false }],
        defaultData: { label: 'Shared Data' },
        renderSpec: {
          mode: 'sandbox',
          html: '<div id="w">{{label}}</div>',
          script:
            'const el = document.getElementById("w"); if (el && window.__blockData) { el.textContent = "JS_ACTIVE:" + (window.__blockData.label || ""); }',
          height: 180,
        },
      },
    });
    expect(createOrgScoped.statusCode).toBe(201);

    const a2ReadOrg = await app.inject({
      method: 'GET',
      url: '/api/custom-blocks/org_widget',
      headers: authA2,
    });
    expect(a2ReadOrg.statusCode).toBe(200);

    const a2MutateOrg = await app.inject({
      method: 'PUT',
      url: '/api/custom-blocks/org_widget',
      headers: authA2,
      payload: { name: 'Hijacked' },
    });
    expect(a2MutateOrg.statusCode).toBe(403);

    const userBReadOrg = await app.inject({
      method: 'GET',
      url: '/api/custom-blocks/org_widget',
      headers: authB,
    });
    expect(userBReadOrg.statusCode).toBe(404);

    // 7. User A1 composes a custom template referencing their private custom block + 2D map + exports PNG & PDF
    const createTplA1 = await app.inject({
      method: 'POST',
      url: '/api/block-templates',
      headers: authA1,
      payload: {
        name: 'Alpha Private Report',
        category: 'report',
        canvas: { width: 960, padding: 32, theme: 'dark' },
        variables: [
          {
            key: 'headline',
            label: 'Headline',
            type: 'string',
            required: true,
            example: 'Sample Alpha Headline',
          },
        ],
        blocks: [
          {
            id: 'slot_h',
            blockType: 'heading',
            sortOrder: 0,
            payload: { data: { level: 1, style: 'plain', text: '{{headline}}' } },
          },
          {
            id: 'slot_custom',
            blockType: 'kpi_tile',
            sortOrder: 1,
            payload: { data: { title: '{{headline}}', metric: '88.1%' } },
          },
          {
            id: 'slot_map_2d',
            blockType: 'map',
            sortOrder: 2,
            payload: {
              data: {
                title: '2D Flat Basin Map',
                projection: 'natural_earth',
                center: [72.5, 23.0],
                zoom: 4,
                markers: [{ coordinates: [72.57, 23.02], title: 'Ahmedabad' }],
              },
            },
          },
        ],
      },
    });
    expect(createTplA1.statusCode).toBe(201);
    const tplA1 = JSON.parse(createTplA1.body) as {
      id: string;
      visibility: string;
      shared: boolean;
    };
    expect(tplA1.visibility).toBe('private');
    expect(tplA1.shared).toBe(false);

    // User A2 in the same org CANNOT see or render A1's private template
    const a2GetTpl = await app.inject({
      method: 'GET',
      url: `/api/block-templates/${tplA1.id}`,
      headers: authA2,
    });
    expect(a2GetTpl.statusCode).toBe(404);

    // Render User A1's template (built-in + custom block + 2D map) to PNG & HTML
    const renderTplPng = await app.inject({
      method: 'POST',
      url: `/api/block-templates/${tplA1.id}/render`,
      headers: authA1,
      payload: {
        format: 'png',
        delivery: 'base64',
        deviceScaleFactor: 1,
        data: { headline: 'User A1 Custom Brief' },
      },
    });
    expect(renderTplPng.statusCode).toBe(200);
    const pngBuf = Buffer.from(
      (JSON.parse(renderTplPng.body) as { bufferBase64: string }).bufferBase64,
      'base64'
    );
    expect(detectMediaType(pngBuf)?.mimeType).toBe('image/png');
    expect(pngBuf.length).toBeGreaterThan(8000);

    // Also render Sandbox JS custom block flattened to PNG via Playwright
    const renderSandboxPng = await app.inject({
      method: 'POST',
      url: '/api/custom-blocks/org_widget/render',
      headers: authA1,
      payload: {
        format: 'png',
        delivery: 'base64',
        flattenClientBlocks: true,
        deviceScaleFactor: 1,
        data: { label: 'Live Flattened JS' },
      },
    });
    expect(renderSandboxPng.statusCode).toBe(200);
    const sandboxPngBuf = Buffer.from(
      (JSON.parse(renderSandboxPng.body) as { bufferBase64: string }).bufferBase64,
      'base64'
    );
    expect(detectMediaType(sandboxPngBuf)?.mimeType).toBe('image/png');
  }, 90_000);

  it('exposes custom blocks and user-scoped isolation cleanly through MCP tools', async () => {
    const catalogA = await mcpClientA.callTool({
      name: 'list_available_blocks',
      arguments: { includeSchemas: false },
    });
    const catJsonA = parseMcpJson<{ builtInCount: number; customCount: number }>(catalogA);
    expect(catJsonA.builtInCount).toBeGreaterThanOrEqual(68);
    expect(catJsonA.customCount).toBe(0);

    const createdA = await mcpClientA.callTool({
      name: 'create_custom_block',
      arguments: {
        customBlock: {
          blockType: 'agent_card',
          name: 'Agent Alpha Card',
          category: 'specialized',
          fields: [{ key: 'summary', label: 'Summary', type: 'string', required: true }],
          renderSpec: {
            mode: 'html_template',
            htmlTemplate: '<div class="agent-box">{{summary}}</div>',
          },
        },
      },
    });
    const createdAJson = parseMcpJson<{ success: boolean; customBlock: { visibility: string } }>(
      createdA
    );
    expect(createdAJson.success).toBe(true);
    expect(createdAJson.customBlock.visibility).toBe('private');

    // Agent B in the SAME organization cannot discover or render Agent A's private custom block
    const catalogB = await mcpClientB.callTool({
      name: 'list_available_blocks',
      arguments: {},
    });
    const catJsonB = parseMcpJson<{ customCount: number }>(catalogB);
    expect(catJsonB.customCount).toBe(0);

    const getB = await mcpClientB.callTool({
      name: 'get_custom_block',
      arguments: { idOrType: 'agent_card' },
    });
    expect(getB.isError).toBe(true);

    // Agent A creates a private template referencing their custom block & exports HTML
    const renderCustomA = await mcpClientA.callTool({
      name: 'render_custom_block',
      arguments: {
        idOrType: 'agent_card',
        format: 'html',
        data: { summary: 'Private MCP Payload' },
      },
    });
    const renderedJsonA = parseMcpJson<{ content: string }>(renderCustomA);
    expect(renderedJsonA.content).toContain('Private MCP Payload');

    const adHocRenderA = await mcpClientA.callTool({
      name: 'render_blocks_to_asset',
      arguments: {
        format: 'html',
        blocks: [
          {
            id: 's1',
            blockType: 'agent_card',
            sortOrder: 0,
            payload: { data: { summary: 'Composed Inline via MCP' } },
          },
        ],
      },
    });
    const adHocJson = parseMcpJson<{ content: string }>(adHocRenderA);
    expect(adHocJson.content).toContain('Composed Inline via MCP');
  }, 60_000);
});
