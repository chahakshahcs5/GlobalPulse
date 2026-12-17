import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

interface TailwindCompiled {
  build: (candidates: string[]) => string;
}

interface TailwindModule {
  compile: (
    css: string,
    opts?: {
      loadStylesheet?: (
        id: string,
        base: string
      ) => Promise<{ path: string; base: string; content: string }>;
    }
  ) => Promise<TailwindCompiled>;
}

const MAX_CSS_CACHE_ENTRIES = 64;
const cssResultCache = new Map<string, string>();
let compiledPromise: Promise<TailwindCompiled | null> | null = null;

function resolveWorkspacePackage(pkgPath: string): string | null {
  const req = createRequire(path.join(process.cwd(), 'package.json'));
  const searchPaths = [
    process.cwd(),
    path.join(process.cwd(), 'apps', 'block-studio'),
    path.join(process.cwd(), 'apps', 'web'),
    path.join(process.cwd(), 'libs', 'blocks-ui'),
  ];
  try {
    return req.resolve(pkgPath, { paths: searchPaths });
  } catch {
    return null;
  }
}

async function getCompiledTailwind(): Promise<TailwindCompiled | null> {
  if (!compiledPromise) {
    compiledPromise = (async () => {
      const twEntry = resolveWorkspacePackage('tailwindcss');
      const twPkg = resolveWorkspacePackage('tailwindcss/package.json');
      if (!twEntry || !twPkg) return null;

      const req = createRequire(twPkg);
      const tw = req(twEntry) as TailwindModule;
      const twDir = path.dirname(twPkg);
      const indexCss = fs.readFileSync(path.join(twDir, 'index.css'), 'utf8');

      return tw.compile('@import "tailwindcss";\n@custom-variant dark (&:where(.dark, .dark *));', {
        loadStylesheet: async (id: string) => {
          if (id === 'tailwindcss') {
            return { path: path.join(twDir, 'index.css'), base: twDir, content: indexCss };
          }
          const target = path.join(twDir, id);
          return {
            path: target,
            base: twDir,
            content: fs.readFileSync(target, 'utf8'),
          };
        },
      });
    })().catch(() => null);
  }
  return compiledPromise;
}

/**
 * Extract candidate Tailwind utility class names from rendered HTML markup.
 * Scanning the rendered markup directly lets pure-JS `tailwindcss.compile()`
 * emit exact utility rules without requiring native Oxide binaries.
 */
export function extractClassCandidates(html: string): string[] {
  const tokens = new Set<string>();
  const classAttrRe = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match: RegExpExecArray | null;

  while ((match = classAttrRe.exec(html)) !== null) {
    const raw = match[1] ?? match[2] ?? '';
    for (const token of raw.split(/\s+/)) {
      const trimmed = token.trim();
      if (trimmed.length > 0) tokens.add(trimmed);
    }
  }

  return Array.from(tokens).sort();
}

const BASE_RENDERER_CSS = `
.preview-surface {
  container-type: inline-size;
}
html, body {
  margin: 0;
  padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
*, *::before, *::after {
  box-sizing: border-box;
  animation-duration: 0s !important;
  animation-delay: 0s !important;
  transition-duration: 0s !important;
}
.block-canvas-grid {
  display: grid;
}
.block-slide {
  break-after: page;
  page-break-after: always;
}
.block-slide:last-child {
  break-after: auto;
  page-break-after: auto;
}
@media print {
  body {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}
`;

export async function compileTailwindForHtml(
  html: string,
  extraClasses: string[] = []
): Promise<string> {
  const candidates = Array.from(new Set([...extractClassCandidates(html), ...extraClasses])).sort();
  const cacheKey = candidates.join('|');
  const cached = cssResultCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const compiler = await getCompiledTailwind();
  const utilityCss = compiler ? compiler.build(candidates) : '';
  const fullCss = `${utilityCss}\n${BASE_RENDERER_CSS}`;

  if (cssResultCache.size >= MAX_CSS_CACHE_ENTRIES) {
    const oldestKey = cssResultCache.keys().next().value;
    if (oldestKey !== undefined) cssResultCache.delete(oldestKey);
  }
  cssResultCache.set(cacheKey, fullCss);
  return fullCss;
}
