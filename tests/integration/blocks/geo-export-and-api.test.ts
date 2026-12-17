import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AuthenticatedPrincipal } from '@ai-news/auth';
import { createDatabaseService } from '@ai-news/database';
import type { GeoStoryBlock } from '@ai-news/schemas';
import {
  BLOCK_SAMPLES,
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
} from '@ai-news/block-studio';
import {
  exportGeoStoryScenes,
  exportTemplate,
  shutdownBrowserRenderer,
} from '@ai-news/block-renderer';
import { detectMediaType } from '@ai-news/media';
import { buildServer } from '../../../apps/api/src/server';
import { registerBlockTemplateTools } from '../../../apps/mcp-server/src/tools/block-template.tools';

describe('Geospatial Rendering, Multi-Scene Export, REST API & MCP Integration', () => {
  let app: FastifyInstance;
  let mcpServer: McpServer;
  let mcpClient: Client;
  let clientTransport: InMemoryTransport;
  let serverTransport: InMemoryTransport;

  const adminHeaders = { authorization: 'Bearer dev-admin' };
  const readerHeaders = { authorization: 'Bearer dev-reader' };
  const mcpPrincipal: AuthenticatedPrincipal = {
    id: 'usr_geo_mcp',
    organizationId: 'org_geo_mcp',
    role: 'ai_agent',
    clientType: 'gemini_spark',
    scopes: ['news:read', 'news:write', 'news:media'],
  };

  const cinematicGeoStory = BLOCK_SAMPLES.geo_story[0].data as GeoStoryBlock['data'];

  beforeAll(async () => {
    app = buildServer();
    await app.ready();

    const db = createDatabaseService({ memory: true });
    mcpServer = new McpServer({ name: 'geo-engine-mcp-test', version: '1.0.0' });
    registerBlockTemplateTools(mcpServer, db, () => mcpPrincipal);
    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    mcpClient = new Client({ name: 'geo-mcp-client', version: '1.0.0' }, { capabilities: {} });
    await mcpServer.connect(serverTransport);
    await mcpClient.connect(clientTransport);
  });

  afterAll(async () => {
    await shutdownBrowserRenderer();
    await mcpClient.close();
    await mcpServer.close();
    await app.close();
  });

  it('exports every geo_story scene to ordered SVGs, multi-frame PNGs, and a multi-page PDF', async () => {
    const svgFrames = await exportGeoStoryScenes(cinematicGeoStory, {
      format: 'svg',
      width: 960,
      height: 540,
      theme: 'dark',
    });
    expect(svgFrames.length).toBe(cinematicGeoStory.scenes.length);
    expect(svgFrames[0].buffer.toString('utf8')).toContain('globeSphere');
    expect(svgFrames[2].buffer.toString('utf8')).toContain('Ahmedabad Hub');

    const pngFrames = await exportGeoStoryScenes(cinematicGeoStory, {
      format: 'png',
      width: 960,
      height: 700,
      scale: 1,
      theme: 'dark',
    });
    expect(pngFrames.length).toBe(cinematicGeoStory.scenes.length);
    for (const frame of pngFrames) {
      expect(detectMediaType(frame.buffer)?.mimeType).toBe('image/png');
      expect(frame.buffer.length).toBeGreaterThan(8000);
    }

    const pdfFrames = await exportGeoStoryScenes(cinematicGeoStory, {
      format: 'pdf',
      width: 960,
      height: 700,
      theme: 'dark',
    });
    expect(pdfFrames.length).toBe(1);
    expect(pdfFrames[0].buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const template = getCanonicalBlockTemplate('geo_cinematic_report')!;
    const exportedPng = await exportTemplate(template, buildSampleDataForTemplate(template), {
      format: 'png',
      deviceScaleFactor: 1,
    });
    expect(detectMediaType(exportedPng.buffer)?.mimeType).toBe('image/png');
    expect(exportedPng.buffer.length).toBeGreaterThan(10000);
  }, 60_000);

  it('serves POST /api/geo/analyze and POST /api/geo/render-scenes with scope checks and upload support', async () => {
    const analyzeRes = await app.inject({
      method: 'POST',
      url: '/api/geo/analyze',
      headers: readerHeaders,
      payload: {
        geojson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { name: 'Corridor' },
              geometry: {
                type: 'LineString',
                coordinates: [
                  [72.5714, 23.0225],
                  [77.209, 28.6139],
                ],
              },
            },
          ],
        },
        bufferPoint: [72.5714, 23.0225],
        bufferKm: 40,
        includeConvexHull: false,
      },
    });
    expect(analyzeRes.statusCode).toBe(200);
    const analyzed = JSON.parse(analyzeRes.body) as {
      featureCount: number;
      totalLengthKm: number;
      bufferPolygon?: { geometry?: { type?: string } };
    };
    expect(analyzed.featureCount).toBe(1);
    expect(analyzed.totalLengthKm).toBeGreaterThan(700);
    expect(analyzed.bufferPolygon?.geometry?.type).toBe('Polygon');

    // Reader cannot upload rendered scene assets without news:media scope
    const forbiddenUpload = await app.inject({
      method: 'POST',
      url: '/api/geo/render-scenes',
      headers: readerHeaders,
      payload: {
        geoStory: cinematicGeoStory,
        format: 'svg',
        delivery: 'upload',
      },
    });
    expect(forbiddenUpload.statusCode).toBe(403);

    const renderedSvgRes = await app.inject({
      method: 'POST',
      url: '/api/geo/render-scenes',
      headers: readerHeaders,
      payload: {
        geoStory: cinematicGeoStory,
        format: 'svg',
        delivery: 'base64',
      },
    });
    expect(renderedSvgRes.statusCode).toBe(200);
    const renderedSvg = JSON.parse(renderedSvgRes.body) as {
      count: number;
      scenes: Array<{ bufferBase64: string; sceneId: string }>;
    };
    expect(renderedSvg.count).toBe(3);
    expect(Buffer.from(renderedSvg.scenes[0].bufferBase64, 'base64').toString('utf8')).toContain(
      '<svg'
    );

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/geo/render-scenes',
      headers: adminHeaders,
      payload: {
        geoStory: cinematicGeoStory,
        format: 'png',
        delivery: 'upload',
        width: 800,
        height: 700,
        deviceScaleFactor: 1,
      },
    });
    expect(uploadRes.statusCode).toBe(200);
    const uploaded = JSON.parse(uploadRes.body) as {
      count: number;
      scenes: Array<{ url: string; mimeType: string }>;
    };
    expect(uploaded.count).toBe(3);
    expect(uploaded.scenes[0].url).toBeTruthy();
    expect(uploaded.scenes[0].mimeType).toBe('image/png');
  }, 60_000);

  it('exposes analyze_geospatial_data and render_geo_story_scenes MCP tools', async () => {
    const analyzeTool = await mcpClient.callTool({
      name: 'analyze_geospatial_data',
      arguments: {
        geojson: {
          type: 'Polygon',
          coordinates: [
            [
              [72.2, 22.7],
              [73.0, 22.7],
              [73.0, 23.4],
              [72.2, 23.4],
              [72.2, 22.7],
            ],
          ],
        },
        bufferPoint: [72.5714, 23.0225],
        bufferKm: 25,
      },
    });
    const analyzeJson = JSON.parse(
      (analyzeTool.content as Array<{ text?: string }>)[0]?.text || '{}'
    ) as { polygonCount: number; totalAreaSqKm: number; bufferPolygon?: unknown };
    expect(analyzeJson.polygonCount).toBe(1);
    expect(analyzeJson.totalAreaSqKm).toBeGreaterThan(5000);
    expect(analyzeJson.bufferPolygon).toBeDefined();

    const renderTool = await mcpClient.callTool({
      name: 'render_geo_story_scenes',
      arguments: {
        geoStory: cinematicGeoStory,
        format: 'svg',
        delivery: 'inline',
      },
    });
    const renderJson = JSON.parse(
      (renderTool.content as Array<{ text?: string }>)[0]?.text || '{}'
    ) as { count: number; scenes: Array<{ svg: string }> };
    expect(renderJson.count).toBe(3);
    expect(renderJson.scenes[0].svg).toContain('<svg');
  }, 60_000);
});
