#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSampleDataForTemplate,
  getCanonicalBlockTemplate,
  listCanonicalBlockTemplates,
} from '@ai-news/block-studio';
import {
  BlockTemplateInputSchema,
  TemplateExportFormatSchema,
  resolveResourceVisibility,
  type BlockTemplate,
  type TemplateExportFormat,
} from '@ai-news/schemas';
import { shutdownBrowserRenderer } from './browser-renderer';
import { exportTemplate, extensionForFormat } from './exporter';

interface CliOptions {
  template?: string;
  data?: string;
  format: TemplateExportFormat;
  out?: string;
  slidesDir?: string;
  theme?: 'light' | 'dark';
  width?: number;
  height?: number;
  scale?: number;
  flatten?: boolean;
  listPresets?: boolean;
  help?: boolean;
}

function printHelp(): void {
  console.log(`block-render — Render Block Studio templates to HTML, Email HTML, PNG, WebP, JPEG, SVG, or PDF.

Usage:
  block-render --template <preset-id|file.json> [options]

Options:
  --template <id|path>   Canonical preset ID or path to a BlockTemplate JSON file
  --data <json|path>     JSON string or path to data JSON file (defaults to preset example data)
  --format <fmt>         html | email_html | png | webp | jpeg | pdf | svg | json (default: png)
  --out <path>           Output file path (default: ./render.<ext>)
  --slides-dir <dir>     Write individual slide assets into this directory (for carousels)
  --theme <light|dark>   Override template theme
  --width <px>           Override canvas width
  --height <px>          Override canvas height
  --scale <1|2|3>        Device pixel scale factor for raster images
  --flatten              Run headless Chromium to flatten Mermaid diagrams into static HTML
  --list-presets         List built-in canonical template presets and exit
  --help                 Show this help message`);
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { format: 'png' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--list-presets':
        opts.listPresets = true;
        break;
      case '--flatten':
        opts.flatten = true;
        break;
      case '--template':
      case '-t':
        opts.template = next;
        i += 1;
        break;
      case '--data':
      case '-d':
        opts.data = next;
        i += 1;
        break;
      case '--format':
      case '-f':
        opts.format = TemplateExportFormatSchema.parse(next);
        i += 1;
        break;
      case '--out':
      case '-o':
        opts.out = next;
        i += 1;
        break;
      case '--slides-dir':
        opts.slidesDir = next;
        i += 1;
        break;
      case '--theme':
        if (next === 'light' || next === 'dark') opts.theme = next;
        i += 1;
        break;
      case '--width':
        opts.width = Number(next);
        i += 1;
        break;
      case '--height':
        opts.height = Number(next);
        i += 1;
        break;
      case '--scale':
        opts.scale = Number(next);
        i += 1;
        break;
    }
  }
  return opts;
}

function loadTemplateInput(ref: string): BlockTemplate {
  const builtIn = getCanonicalBlockTemplate(ref);
  if (builtIn) return builtIn;

  const resolvedPath = path.resolve(process.cwd(), ref);
  const raw = JSON.parse(fs.readFileSync(resolvedPath, 'utf8')) as unknown;
  const parsed = BlockTemplateInputSchema.parse(raw);
  const now = new Date().toISOString();
  const visibility = resolveResourceVisibility(parsed.visibility, parsed.shared, 'private');
  return {
    id: parsed.id ?? 'cli_template',
    slug: parsed.slug ?? 'cli-template',
    name: parsed.name,
    description: parsed.description,
    category: parsed.category,
    version: parsed.version,
    visibility,
    shared: parsed.shared ?? visibility === 'public',
    canvas: parsed.canvas,
    variables: parsed.variables,
    blocks: parsed.blocks,
    createdAt: now,
    updatedAt: now,
  };
}

function loadDataInput(
  dataRef: string | undefined,
  template: BlockTemplate
): Record<string, unknown> {
  if (!dataRef) return buildSampleDataForTemplate(template);
  const maybeFile = path.resolve(process.cwd(), dataRef);
  if (fs.existsSync(maybeFile)) {
    return JSON.parse(fs.readFileSync(maybeFile, 'utf8')) as Record<string, unknown>;
  }
  return JSON.parse(dataRef) as Record<string, unknown>;
}

export async function runCli(argv: string[]): Promise<number> {
  const opts = parseArgs(argv);
  if (opts.help) {
    printHelp();
    return 0;
  }

  if (opts.listPresets) {
    for (const preset of listCanonicalBlockTemplates()) {
      console.log(`${preset.id}\t[${preset.category}]\t${preset.name}`);
    }
    return 0;
  }

  if (!opts.template) {
    printHelp();
    return 1;
  }

  try {
    const template = loadTemplateInput(opts.template);
    const data = loadDataInput(opts.data, template);
    const exported = await exportTemplate(template, data, {
      format: opts.format,
      theme: opts.theme,
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: opts.scale,
      flattenClientBlocks: opts.flatten,
      splitSlides: Boolean(opts.slidesDir) || template.blocks.some((b) => b.pageBreakAfter),
    });

    const outPath = path.resolve(
      process.cwd(),
      opts.out ?? `${template.slug}.${extensionForFormat(opts.format)}`
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, exported.buffer);
    console.log(
      `Rendered ${exported.format.toUpperCase()} (${exported.width}x${exported.height ?? 'auto'}, ${exported.buffer.length} bytes, ${exported.durationMs}ms) -> ${outPath}`
    );

    if (opts.slidesDir && exported.slides && exported.slides.length > 0) {
      const dir = path.resolve(process.cwd(), opts.slidesDir);
      fs.mkdirSync(dir, { recursive: true });
      for (const slide of exported.slides) {
        const slidePath = path.join(
          dir,
          `slide-${String(slide.index + 1).padStart(2, '0')}.${exported.extension}`
        );
        fs.writeFileSync(slidePath, slide.buffer);
        console.log(`  Slide ${slide.index + 1}: ${slidePath}`);
      }
    }

    return 0;
  } finally {
    await shutdownBrowserRenderer();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
