# Production Deployment & Operations Guide

This guide details containerization, cloud orchestration, production environment tuning, and 4K display wall signage configurations.

---

## 1. Containerized Architecture (Docker & Docker Compose)

The platform is designed for zero-friction containerized deployment across multi-service topologies.

### 1.1 Multi-Stage Dockerfile (Example for `apps/api`)

```dockerfile
FROM node:20-alpine AS base
RUN npm install -g pnpm@10
WORKDIR /app

# Copy root manifest and workspace configuration
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./

# Copy all application manifests
COPY apps/*/package.json ./apps/
# Copy all library manifests
COPY libs/*/package.json ./libs/

RUN pnpm install --frozen-lockfile
COPY . .

EXPOSE 3000
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

CMD ["pnpm", "--filter", "@ai-news/api", "start"]
```

### 1.2 Docker Compose Topologies

```yaml
version: '3.8'

services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: secure_password
      POSTGRES_DB: globalpulse
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - '5432:5432'

  redis:
    image: redis:7-alpine
    ports:
      - '6379:6379'

  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    environment:
      DATABASE_ENGINE: prisma
      DATABASE_URL: postgresql://postgres:secure_password@postgres:5432/globalpulse?schema=public
      REDIS_URL: redis://redis:6379
      PORT: 3000
    ports:
      - '3000:3000'
    depends_on:
      - postgres
      - redis

  mcp-server:
    build:
      context: .
      dockerfile: apps/mcp-server/Dockerfile
    environment:
      PORT: 3001
      API_BASE_URL: http://api:3000
    ports:
      - '3001:3001'
    depends_on:
      - api

  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    environment:
      PORT: 3002
      NEXT_PUBLIC_API_URL: http://api:3000
    ports:
      - '3002:3002'
    depends_on:
      - api

volumes:
  pgdata:
```

---

## 2. Kubernetes Deployment Guidelines

### 2.1 Pod Sizing & Resource Allocations

| Service           | CPU Request | CPU Limit | Memory Request | Memory Limit | Scaling Metric                |
| :---------------- | :---------- | :-------- | :------------- | :----------- | :---------------------------- |
| `apps/api`        | 250m        | 1000m     | 512Mi          | 1024Mi       | CPU > 75% or Active SSE Conns |
| `apps/mcp-server` | 250m        | 1500m     | 512Mi          | 2048Mi       | Concurrent Tool Executions    |
| `apps/web`        | 500m        | 2000m     | 1024Mi         | 2048Mi       | HTTP RPS > 1000               |
| `apps/worker`     | 500m        | 2000m     | 1024Mi         | 4096Mi       | BullMQ Queue Depth            |

### 2.2 Probes & Health Checks

Every service exposes standardized Kubernetes probes:

- **Liveness Probe**: `GET /health/live` (HTTP 200 if event loop is operational)
- **Readiness Probe**: `GET /health/ready` (HTTP 200 only if database pool and Redis connection are verified healthy)

---

## 3. Large Display Wall & Kiosk Signage Deployment

For corporate lobbies, newsrooms, and conference venues:

### 3.1 Hardware Recommendations

- **Display**: 4K UHD (3840×2160) or 32:9 Super Ultrawide (5120×1440) 60Hz+ HDR panel.
- **Playback Hardware**: Intel NUC, Apple Mac Mini M2, or Raspberry Pi 5 with hardware-accelerated Chromium.

### 3.2 Kiosk Chromium Launch Command

Launch the dedicated `/kiosk` or `/wall` route in fullscreen kiosk mode:

```bash
google-chrome \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --disable-features=Translate \
  --check-for-update-interval=31536000 \
  --autoplay-policy=no-user-gesture-required \
  http://newsroom-display.internal:3002/kiosk
```

### 3.3 Display Features

- **Auto-rotation**: Cycles lead stories every 25 seconds without page reload.
- **Live Clock**: Synchronized UTC millisecond-precision clock display.
- **Multi-Pane Layout**: Side-by-side D3 settlement bar charts, MapLibre geographic epicenters, and breaking ticker ribbons.

---

## 4. Release Binaries & Android APK (CI/CD)

The GitHub Actions workflow `.github/workflows/release.yml` builds and publishes downloadable release assets on every `v*` tag push (and via manual `workflow_dispatch`, with an optional `prerelease` / `tag` input).

### 4.1 Published Artifacts

| App                   | Windows x64 (`win32-x64`)                | Android arm64 (`android-arm64`)                 | Static Export / APK                      |
| :-------------------- | :--------------------------------------- | :---------------------------------------------- | :--------------------------------------- |
| `server` (all-in-one) | `globalpulse-server-win32-x64.zip`       | `globalpulse-server-android-arm64.tar.gz`       | —                                        |
| `api`                 | `globalpulse-api-win32-x64.exe`          | `globalpulse-api-android-arm64.tar.gz`          | —                                        |
| `mcp-server`          | `globalpulse-mcp-server-win32-x64.exe`   | `globalpulse-mcp-server-android-arm64.tar.gz`   | —                                        |
| `worker`              | `globalpulse-worker-win32-x64.exe`       | `globalpulse-worker-android-arm64.tar.gz`       | —                                        |
| `web`                 | `globalpulse-web-win32-x64.zip`          | `globalpulse-web-android-arm64.tar.gz`          | `globalpulse-web-static.tar.gz`          |
| `block-studio`        | `globalpulse-block-studio-win32-x64.zip` | `globalpulse-block-studio-android-arm64.tar.gz` | `globalpulse-block-studio-static.tar.gz` |
| `mobile`              | —                                        | —                                               | `globalpulse-mobile-android.apk`         |

Every release also includes `SHA256SUMS.txt` for integrity verification.

- **Low-RAM All-in-One `server`** runs `api`, `mcp-server`, `worker`, and (when `static-web/` / `static-studio/` sit beside it) both static frontends inside **one** Node.js process with a single V8 isolate, Prisma WASM instance, and database pool. Toggle services with `ENABLE_MCP=false` or `ENABLE_WORKER=false`, or override static paths with `STATIC_WEB_DIR` / `STATIC_STUDIO_DIR`.
- **Static frontend exports** (`STATIC_EXPORT=1`) emit pure HTML/CSS/JS bundles (`globalpulse-web-static.tar.gz`, `globalpulse-block-studio-static.tar.gz`) that need zero Node.js runtime to serve.
- **Minified backend bundles**: `scripts/build-release.mjs` minifies all esbuild bundles (`minify: true`, `keepNames: true`) to reduce disk size, V8 parse memory, and cold-boot time.
- **Windows backend `.exe` files** are standalone Node.js Single Executable Applications (SEA) with Prisma's `query_compiler_bg.wasm` embedded directly—no Node.js installation is required.
- **Windows `web` / `block-studio` `.zip` archives** include a standalone `.exe` launcher (`globalpulse-web.exe` / `globalpulse-block-studio.exe`) alongside the Next.js standalone `app/` folder. Keep `app/` next to the `.exe`.
- **Android `arm64` `.tar.gz` bundles** are pure JS + WASM (zero glibc binaries, zero `node_modules` install, zero root/proot). Launchers pass `--optimize-for-size` directly to `node` and set per-app `--max-old-space-size` defaults via `NODE_OPTIONS` (overridable in env). They run directly on Termux with `pkg install nodejs-lts` (or any Linux arm64 host with Node.js >= 20).
- **Mobile APK** is built with `expo prebuild --platform android --clean` and Gradle `assembleRelease`. When `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` secrets are configured, the APK is signed with that keystore; otherwise Expo's default debug-signed release APK is produced for immediate sideloading.

### 4.2 Optional Repository Variables & Secrets

- `EXPO_PUBLIC_API_URL` (variable): API base URL baked into the mobile APK (falls back to `NEXT_PUBLIC_API_URL`, then `http://localhost:4000`).
- `NEXT_PUBLIC_API_URL` / `MCP_BASE_URL` (variables): Public URLs baked into `web` and `block-studio` Next.js bundles.
- `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (secrets): Optional production release signing keystore for the Android APK.

### 4.3 Local Release Builds

```bash
pnpm run release:build     # Build both win32-x64 (on Windows) and android-arm64 artifacts
pnpm run release:win       # Windows x64 only
pnpm run release:android   # Android arm64 portable bundles only
```

Outputs are written to `dist/releases/`.

### 4.4 Single-Port All-in-One Deployment

`globalpulse-server-android-arm64.tar.gz` and `globalpulse-server-win32-x64.zip` run the entire platform in one low-RAM process. It honours injected `PORT` and `HOST` environment variables and routes every surface through that single URL (`SINGLE_PORT=true`, default):

- `/` → Static Web Portal (`static-web/`)
- `/studio/` → Static Block Studio (`static-studio/`, built with `basePath: '/studio'`)
- `/api/*`, `/graphql`, `/graphiql`, `/health`, `/docs/*`, `/.well-known/*`, `/oauth/*`, `/rss.xml`, `/atom.xml`, `/sitemap.xml`, `/feeds/*` → API Gateway
- `/mcp`, `/mcp/*`, `/messages`, `/sse` → MCP Server
- In-process background worker (no port)

Set `SINGLE_PORT=false` if you need separate ports (`PORT`, `MCP_PORT`, `WEB_PORT`, `STUDIO_PORT`).
