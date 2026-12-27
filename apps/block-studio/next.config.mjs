const isStaticExport = process.env.STATIC_EXPORT === '1';
const staticBasePath = isStaticExport
  ? (process.env.STATIC_BASE_PATH || '').replace(/\/$/, '')
  : '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: isStaticExport ? 'export' : 'standalone',
  ...(isStaticExport ? { trailingSlash: true } : {}),
  ...(staticBasePath
    ? { basePath: staticBasePath, env: { NEXT_PUBLIC_BASE_PATH: staticBasePath } }
    : {}),
  images: { unoptimized: true },
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  transpilePackages: [
    '@ai-news/api-client',
    '@ai-news/blocks-ui',
    '@ai-news/block-studio',
    '@ai-news/schemas',
    '@ai-news/shared',
  ],
  ...(isStaticExport
    ? {}
    : {
        // The studio loads real blocks from the newsroom API, so it needs the same
        // proxy the web portal uses.
        async rewrites() {
          const apiUrl =
            process.env.API_INTERNAL_URL ||
            process.env.NEXT_PUBLIC_API_URL ||
            'http://localhost:4000';
          return [
            { source: '/api/:path*', destination: `${apiUrl}/api/:path*` },
            { source: '/health', destination: `${apiUrl}/health` },
          ];
        },
      }),
};

export default nextConfig;
