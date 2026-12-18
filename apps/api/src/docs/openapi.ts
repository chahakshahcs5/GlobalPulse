import { FastifyInstance, FastifyPluginAsync } from 'fastify';

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'AI News Platform API Gateway',
    version: '1.0.0',
    description:
      'Enterprise Multimedia News Platform API designed for AI Agents (Gemini Spark, ChatGPT, Claude) and Multi-Device Clients.',
    contact: {
      name: 'News Platform Engineering',
      url: 'https://news.platform',
    },
  },
  servers: [
    {
      url: 'http://localhost:4000',
      description: 'Local Development Server',
    },
    {
      url: 'https://api.globalpulse.news',
      description: 'Production Multi-Region Gateway',
    },
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'x-api-key',
        description:
          'Project/User-scoped Block Studio API key (gp_studio_... or Authorization: Bearer gp_studio_...)',
      },
      OAuth2: {
        type: 'oauth2',
        description: 'RFC 6749 / 8414 OAuth 2.0 with Bearer Token Authorization',
        flows: {
          clientCredentials: {
            tokenUrl: '/oauth/token',
            scopes: {
              'news:read': 'Read published stories, topics, events, and sources',
              'news:write': 'Draft, update, and manage story blocks and versions',
              'news:publish': 'Publish and broadcast stories to Web, Mobile, and Display Wall',
              'news:search': 'Vector semantic search and similarity matching',
              'news:sources': 'Register primary sources and verify citations',
              'news:topics': 'Manage taxonomy and topics',
              'news:media': 'Upload media and trigger visual variant processing',
              'news:admin': 'View audit logs and perform system operations',
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'System & Database Health Probe',
        responses: {
          '200': { description: 'All systems operational' },
          '503': { description: 'One or more systems degraded' },
        },
      },
    },
    '/.well-known/oauth-protected-resource': {
      get: {
        summary: 'RFC 8414 & OpenAI Protected Resource Metadata',
        responses: {
          '200': { description: 'OAuth 2.0 Protected Resource Metadata' },
        },
      },
    },
    '/api/stories': {
      get: {
        summary: 'List or filter published and draft stories',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'List of stories' } },
      },
      post: {
        summary: 'Create a new draft story with blocks',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Story created' } },
      },
    },
    '/api/stories/{id}': {
      get: {
        summary: 'Retrieve story with its ordered blocks and entity links',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Story details' } },
      },
      put: {
        summary: 'Update story metadata',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '200': { description: 'Story updated' } },
      },
    },
    '/api/stories/{id}/publish': {
      post: {
        summary: 'Publish a story version and broadcast to all channels',
        security: [{ OAuth2: ['news:publish'] }],
        responses: { '200': { description: 'Story published' } },
      },
    },
    '/api/search/stories': {
      get: {
        summary: 'Hybrid vector & keyword story search',
        security: [{ OAuth2: ['news:search'] }],
        responses: { '200': { description: 'Search results' } },
      },
    },
    '/api/realtime/stream': {
      get: {
        summary: 'Server-Sent Events (SSE) live feed',
        responses: { '200': { description: 'Streamable text/event-stream' } },
      },
    },
    '/api/block-templates': {
      get: {
        summary: 'List canonical and organization block templates',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of BlockTemplate definitions' } },
      },
      post: {
        summary: 'Create a reusable multi-block template with typed variables',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Created BlockTemplate' } },
      },
    },
    '/api/block-templates/{id}': {
      get: {
        summary: 'Get a block template definition by ID or slug',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'BlockTemplate definition' } },
      },
      put: {
        summary: 'Update an organization block template',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '200': { description: 'Updated BlockTemplate' } },
      },
      delete: {
        summary: 'Delete an organization block template',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '204': { description: 'Deleted' } },
      },
    },
    '/api/block-templates/{id}/hydrate': {
      post: {
        summary: 'Dry-run data binding and Zod validation for a block template',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Hydrated blocks and slides' } },
      },
    },
    '/api/block-templates/{id}/render': {
      post: {
        summary:
          'Feed data into a block template and export as HTML, Email HTML, PNG, WebP, JPEG, SVG, PDF, or upload to storage',
        security: [{ OAuth2: ['news:read'] }],
        responses: {
          '200': { description: 'Rendered binary asset or base64 slide bundle' },
          '201': { description: 'Rendered and uploaded asset URLs (when delivery=upload)' },
        },
      },
    },
    '/api/blocks/render': {
      post: {
        summary:
          'Render ad-hoc block slots directly into HTML, Email HTML, PNG, WebP, JPEG, SVG, or PDF',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Rendered asset' } },
      },
    },
    '/api/geo/analyze': {
      post: {
        summary:
          'Analyze GeoJSON datasets for area (sq km), geodesic route length (km), centroid, bbox, convex hull, and circular buffer polygons',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Geospatial metrics and derived geometry' } },
      },
    },
    '/api/blocks/catalog': {
      get: {
        summary:
          'List built-in blocks alongside the authenticated user’s custom reusable blocks and JSON schemas',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Built-in and user-specific custom block catalog' } },
      },
    },
    '/api/custom-blocks': {
      get: {
        summary: 'List user-specific custom block definitions visible to the caller',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of custom block definitions' } },
      },
      post: {
        summary:
          'Create a user-specific reusable custom block (html_template, sandbox, or composite) usable standalone and inside BlockTemplates',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Created custom block definition' } },
      },
    },
    '/api/custom-blocks/{idOrType}': {
      get: {
        summary: 'Get a custom block definition, JSON Schema, and sample data',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Custom block definition' } },
      },
      put: {
        summary: 'Update an owned custom block definition',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '200': { description: 'Updated custom block definition' } },
      },
      delete: {
        summary: 'Delete an owned custom block definition',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '204': { description: 'Deleted' } },
      },
    },
    '/api/custom-blocks/{idOrType}/render': {
      post: {
        summary:
          'Hydrate data into a custom block and render to HTML, Email HTML, PNG, WebP, JPEG, SVG, or PDF',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Rendered asset' } },
      },
    },
    '/api/geo/render-scenes': {
      post: {
        summary:
          'Render every scene of a geo_story storyboard into ordered SVG, PNG, WebP, JPEG keyframes or multi-page PDF',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Ordered scene frame artifacts or uploaded URLs' } },
      },
    },
    '/api/geo/join': {
      post: {
        summary:
          'Join tabular CSV or JSON rows against bundled Natural Earth boundaries into GeoJSON',
        security: [{ OAuth2: ['news:read'] }],
        responses: {
          '200': { description: 'Joined GeoJSON, colorScale, bbox, and suggested camera' },
        },
      },
    },
    '/api/renders/verify': {
      post: {
        summary:
          'AI-agent Chromium preflight audit for overflow, clipped DOM, broken images, contrast & geo labels',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Structured RenderPreflightReport telemetry' } },
      },
    },
    '/api/renders/signed-url': {
      post: {
        summary: 'Mint an HMAC-SHA256 signed dynamic render, embed, and oEmbed URL',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '201': { description: 'Signed URLs and iframe snippet' } },
      },
    },
    '/api/r/{token}': {
      get: {
        summary: 'Serve signed dynamic render asset with ETag / If-None-Match 304 support',
        responses: {
          '200': { description: 'Rendered image, HTML, PDF, or SVG asset' },
          '304': { description: 'Not Modified (ETag matched)' },
        },
      },
    },
    '/api/embed/{token}': {
      get: {
        summary: 'Serve signed interactive HTML embed view for external apps & CMS iframes',
        responses: { '200': { description: 'Interactive embeddable HTML document' } },
      },
    },
    '/api/oembed': {
      get: {
        summary: 'oEmbed 1.0 discovery endpoint for signed Studio render & embed URLs',
        responses: { '200': { description: 'oEmbed JSON payload' } },
      },
    },
    '/api/renders/batch': {
      post: {
        summary:
          'Submit an idempotent multi-item batch render job (PNG/PDF/MP4/PPTX/DOCX) with webhook callback',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '202': { description: 'Queued StudioRenderJob' } },
      },
    },
    '/api/renders/jobs/{id}': {
      get: {
        summary: 'Poll batch render job status and per-item outputs',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'StudioRenderJob state' } },
      },
    },
    '/api/brand-kits': {
      get: {
        summary:
          'List visible Brand Kits (fonts, palettes, logos, watermarks, locale/RTL defaults)',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of StudioBrandKit records' } },
      },
      post: {
        summary: 'Create a reusable user-scoped Brand Kit',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Created StudioBrandKit' } },
      },
    },
    '/api/studio-keys': {
      get: {
        summary: 'List project/user-scoped Block Studio API keys',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of API key metadata' } },
      },
      post: {
        summary: 'Create a scoped long-lived API key (gp_studio_...)',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Created API key with one-time plainTextKey' } },
      },
    },
    '/api/block-templates/{id}/versions': {
      get: {
        summary: 'List immutable version snapshots for a BlockTemplate',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Ordered version snapshots' } },
      },
    },
    '/api/block-templates/{id}/versions/diff': {
      get: {
        summary: 'Compute structural diff between two template versions (?from=1&to=2)',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'StudioVersionDiff' } },
      },
    },
    '/api/block-templates/{id}/auto-paginate': {
      post: {
        summary:
          'Auto-insert page/slide breaks between template slots to eliminate vertical overflow',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Paginated BlockTemplate' } },
      },
    },
    '/api/block-templates/audit': {
      post: {
        summary:
          'Audit a BlockTemplate blueprint for accessibility contrast, sample coverage, and layout issues',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Audit score and actionable suggestions' } },
      },
    },
    '/api/custom-blocks/import-html': {
      post: {
        summary: 'Parse an HTML/CSS/JS snippet with {{tokens}} into a typed CustomBlockDefinition',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '200': { description: 'Derived definition (or saved CustomBlock)' } },
      },
    },
    '/api/studio/codegen': {
      post: {
        summary:
          'Generate typed TypeScript, Python, or Zod SDK code for saved templates and custom blocks',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Generated SDK source code' } },
      },
    },
    '/api/data-sources': {
      get: {
        summary: 'List SSRF-safe HTTP JSON/CSV/GeoJSON live data connectors',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of StudioDataSource connectors' } },
      },
      post: {
        summary: 'Create a live external data source connector with dot-path field mapping',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '201': { description: 'Created StudioDataSource' } },
      },
    },
    '/api/data-sources/{id}/fetch': {
      post: {
        summary:
          'Fetch, SSRF-validate, and map live data from a configured connector (respecting TTL cache)',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Mapped template data object' } },
      },
    },
    '/api/packs': {
      get: {
        summary: 'List built-in portable Studio Starter Packs',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Array of StudioStarterPack bundles' } },
      },
    },
    '/api/packs/export': {
      post: {
        summary:
          'Export calling user’s Brand Kits, Custom Blocks, and Templates as a portable Starter Pack',
        security: [{ OAuth2: ['news:read'] }],
        responses: { '200': { description: 'Portable StudioStarterPack JSON' } },
      },
    },
    '/api/packs/import': {
      post: {
        summary: 'Import a StudioStarterPack into calling user’s isolated workspace',
        security: [{ OAuth2: ['news:write'] }],
        responses: { '200': { description: 'Import summary counts' } },
      },
    },
  },
};

export const openApiRoutes: FastifyPluginAsync = async (app: FastifyInstance) => {
  app.get('/docs/openapi.json', async () => openApiSpec);
};
