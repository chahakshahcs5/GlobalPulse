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
  },
};

export const openApiRoutes: FastifyPluginAsync = async (app: FastifyInstance) => {
  app.get('/docs/openapi.json', async () => openApiSpec);
};
