import type {
  BlockTemplate,
  CustomBlockCategory,
  CustomBlockDefinition,
  CustomBlockDefinitionInput,
  CustomBlockField,
  CustomBlockFieldType,
  ResourceVisibility,
  TemplateVariable,
  TemplateVariableType,
} from '@ai-news/schemas';

export type CodegenLanguage = 'typescript' | 'python' | 'zod';

function toPascalCase(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('') || 'StudioAsset'
  );
}

function toSnakeCase(raw: string): string {
  return (
    raw
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .toLowerCase()
      .replace(/^_+|_+$/g, '') || 'studio_asset'
  );
}

function tsTypeForVar(type: TemplateVariableType | CustomBlockFieldType): string {
  switch (type) {
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'unknown[]';
    case 'object':
      return 'Record<string, unknown>';
    case 'url':
    case 'color':
    case 'string':
    default:
      return 'string';
  }
}

function pyTypeForVar(type: TemplateVariableType | CustomBlockFieldType): string {
  switch (type) {
    case 'number':
      return 'float';
    case 'boolean':
      return 'bool';
    case 'array':
      return 'list[Any]';
    case 'object':
      return 'dict[str, Any]';
    case 'url':
    case 'color':
    case 'string':
    default:
      return 'str';
  }
}

function zodExprForVar(
  type: TemplateVariableType | CustomBlockFieldType,
  required: boolean
): string {
  const base = (() => {
    switch (type) {
      case 'number':
        return 'z.number()';
      case 'boolean':
        return 'z.boolean()';
      case 'array':
        return 'z.array(z.unknown())';
      case 'object':
        return 'z.record(z.string(), z.unknown())';
      case 'url':
        return 'z.string().url()';
      case 'color':
        return 'z.string()';
      case 'string':
      default:
        return 'z.string()';
    }
  })();
  return required ? base : `${base}.optional()`;
}

/**
 * Generates copy-pasteable TypeScript, Python, or Zod client SDK definitions
 * directly from saved Block Templates and Custom Block field schemas.
 */
export function generateTypedClientSdk(input: {
  templates?: BlockTemplate[];
  customBlocks?: CustomBlockDefinition[];
  language: CodegenLanguage;
  baseUrl?: string;
}): string {
  const baseUrl = input.baseUrl ?? 'https://api.example.com';
  const templates = input.templates ?? [];
  const customBlocks = input.customBlocks ?? [];

  if (input.language === 'zod') {
    const sections: string[] = ["import { z } from 'zod';", ''];
    for (const tpl of templates) {
      const sym = `${toPascalCase(tpl.slug || tpl.name)}DataSchema`;
      const shape = (tpl.variables ?? [])
        .map(
          (v: TemplateVariable) =>
            `  ${JSON.stringify(v.key)}: ${zodExprForVar(v.type ?? 'string', Boolean(v.required))},`
        )
        .join('\n');
      sections.push(`export const ${sym} = z.object({\n${shape}\n});`);
      sections.push(
        `export type ${toPascalCase(tpl.slug || tpl.name)}Data = z.infer<typeof ${sym}>;`,
        ''
      );
    }
    for (const cb of customBlocks) {
      const sym = `${toPascalCase(cb.blockType)}DataSchema`;
      const shape = (cb.fields ?? [])
        .map(
          (f: CustomBlockField) =>
            `  ${JSON.stringify(f.key)}: ${zodExprForVar(f.type ?? 'string', Boolean(f.required))},`
        )
        .join('\n');
      sections.push(`export const ${sym} = z.object({\n${shape}\n});`);
      sections.push(`export type ${toPascalCase(cb.blockType)}Data = z.infer<typeof ${sym}>;`, '');
    }
    return sections.join('\n');
  }

  if (input.language === 'python') {
    const lines: string[] = [
      'from __future__ import annotations',
      'from typing import Any, TypedDict',
      'import json',
      'import urllib.request',
      '',
    ];
    for (const tpl of templates) {
      const cls = `${toPascalCase(tpl.slug || tpl.name)}Data`;
      lines.push(`class ${cls}(TypedDict, total=False):`);
      if (!tpl.variables?.length) {
        lines.push('    pass');
      } else {
        for (const v of tpl.variables) {
          lines.push(`    ${toSnakeCase(v.key)}: ${pyTypeForVar(v.type ?? 'string')}`);
        }
      }
      lines.push('');
    }
    for (const cb of customBlocks) {
      const cls = `${toPascalCase(cb.blockType)}Data`;
      lines.push(`class ${cls}(TypedDict, total=False):`);
      if (!cb.fields?.length) {
        lines.push('    pass');
      } else {
        for (const f of cb.fields) {
          lines.push(`    ${toSnakeCase(f.key)}: ${pyTypeForVar(f.type ?? 'string')}`);
        }
      }
      lines.push('');
    }
    lines.push(
      'class StudioClient:',
      `    def __init__(self, api_key: str, base_url: str = ${JSON.stringify(baseUrl)}) -> None:`,
      '        self.api_key = api_key',
      '        self.base_url = base_url.rstrip("/")',
      '',
      '    def _post_json(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:',
      '        req = urllib.request.Request(',
      '            f"{self.base_url}{path}",',
      '            data=json.dumps(payload).encode("utf-8"),',
      '            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.api_key}"},',
      '            method="POST",',
      '        )',
      '        with urllib.request.urlopen(req, timeout=30) as resp:',
      '            return json.loads(resp.read().decode("utf-8"))',
      ''
    );
    for (const tpl of templates) {
      const fn = toSnakeCase(tpl.slug || tpl.name);
      const cls = `${toPascalCase(tpl.slug || tpl.name)}Data`;
      lines.push(
        `    def render_${fn}(self, data: ${cls}, fmt: str = "png") -> dict[str, Any]:`,
        `        return self._post_json("/api/block-templates/${tpl.slug || tpl.id}/render", {"data": data, "format": fmt, "delivery": "base64"})`,
        ''
      );
    }
    for (const cb of customBlocks) {
      const fn = toSnakeCase(cb.blockType);
      const cls = `${toPascalCase(cb.blockType)}Data`;
      lines.push(
        `    def render_custom_${fn}(self, data: ${cls}, fmt: str = "png") -> dict[str, Any]:`,
        `        return self._post_json("/api/custom-blocks/${cb.blockType}/render", {"data": data, "format": fmt, "delivery": "base64"})`,
        ''
      );
    }
    return lines.join('\n');
  }

  // TypeScript SDK
  const lines: string[] = [
    '// Auto-generated Block Studio SDK',
    `export type RenderFormat = 'png' | 'webp' | 'jpeg' | 'pdf' | 'html' | 'email_html' | 'svg' | 'pptx' | 'docx' | 'mp4';`,
    '',
  ];

  for (const tpl of templates) {
    const iface = `${toPascalCase(tpl.slug || tpl.name)}Data`;
    lines.push(`export interface ${iface} {`);
    for (const v of tpl.variables ?? []) {
      const opt = v.required ? '' : '?';
      lines.push(`  ${JSON.stringify(v.key)}${opt}: ${tsTypeForVar(v.type ?? 'string')};`);
    }
    lines.push('}', '');
  }
  for (const cb of customBlocks) {
    const iface = `${toPascalCase(cb.blockType)}Data`;
    lines.push(`export interface ${iface} {`);
    for (const f of cb.fields ?? []) {
      const opt = f.required ? '' : '?';
      lines.push(`  ${JSON.stringify(f.key)}${opt}: ${tsTypeForVar(f.type ?? 'string')};`);
    }
    lines.push('}', '');
  }

  lines.push(
    'export class StudioClient {',
    `  constructor(private readonly apiKey: string, private readonly baseUrl = ${JSON.stringify(baseUrl)}) {}`,
    '',
    '  private async postRender(path: string, body: Record<string, unknown>) {',
    '    const res = await fetch(`${this.baseUrl.replace(/\\/$/, "")}${path}`, {',
    "      method: 'POST',",
    "      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },",
    '      body: JSON.stringify(body),',
    '    });',
    '    if (!res.ok) throw new Error(`Studio render failed: ${res.status}`);',
    '    return res.json();',
    '  }',
    ''
  );
  for (const tpl of templates) {
    const name = toPascalCase(tpl.slug || tpl.name);
    lines.push(
      `  render${name}(data: ${name}Data, format: RenderFormat = 'png') {`,
      `    return this.postRender('/api/block-templates/${tpl.slug || tpl.id}/render', { data, format, delivery: 'base64' });`,
      '  }',
      ''
    );
  }
  for (const cb of customBlocks) {
    const name = toPascalCase(cb.blockType);
    lines.push(
      `  renderCustom${name}(data: ${name}Data, format: RenderFormat = 'png') {`,
      `    return this.postRender('/api/custom-blocks/${cb.blockType}/render', { data, format, delivery: 'base64' });`,
      '  }',
      ''
    );
  }
  lines.push('}');
  return lines.join('\n');
}

function inferFieldTypeFromKey(key: string): CustomBlockFieldType {
  const lower = key.toLowerCase();
  if (lower.includes('color') || lower.includes('accent') || lower.includes('bg')) return 'color';
  if (
    lower.includes('url') ||
    lower.includes('href') ||
    lower.includes('link') ||
    lower.includes('src')
  ) {
    return 'url';
  }
  if (
    lower.includes('count') ||
    lower.includes('total') ||
    lower.includes('amount') ||
    lower.includes('score')
  ) {
    return 'number';
  }
  return 'string';
}

/**
 * Converts a raw HTML (+ optional CSS / JS) snippet containing `{{tokens}}`,
 * `{{#each list}}...{{/each}}`, or `{{#if flag}}...{{/if}}` into a complete
 * `CustomBlockDefinitionInput` with typed fields and sample `defaultData`.
 */
export function parseHtmlSnippetToCustomBlock(input: {
  html: string;
  css?: string;
  script?: string;
  name?: string;
  blockType?: string;
  description?: string;
  category?: CustomBlockCategory;
  visibility?: ResourceVisibility;
}): CustomBlockDefinitionInput {
  const name = input.name?.trim() || 'Imported Snippet Block';
  const blockType =
    input.blockType?.trim().toLowerCase() ||
    toSnakeCase(name)
      .replace(/^[^a-z]+/, '')
      .slice(0, 64) ||
    'imported_snippet_block';

  const discovered = new Map<string, { type: CustomBlockFieldType; example: unknown }>();
  const rawHtml = input.html || '<div>{{title}}</div>';

  // Find loops ({{#each items}})
  for (const m of rawHtml.matchAll(/\{\{#each\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g)) {
    const key = m[1];
    if (!discovered.has(key)) {
      discovered.set(key, { type: 'array', example: [{ label: 'Sample A', value: 42 }] });
    }
  }
  // Find conditionals ({{#if flag}})
  for (const m of rawHtml.matchAll(/\{\{#if\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g)) {
    const key = m[1];
    if (!discovered.has(key)) {
      discovered.set(key, { type: 'boolean', example: true });
    }
  }
  // Find value tokens ({{key | fallback}})
  for (const m of rawHtml.matchAll(
    /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)(?:\s*\|\s*([^{}]*?))?\s*\}\}/g
  )) {
    const key = m[1];
    if (key === 'this') continue;
    const fallback = m[2]?.trim();
    if (!discovered.has(key)) {
      const inferred = inferFieldTypeFromKey(key);
      let example: unknown = fallback ?? `Sample ${key}`;
      if (inferred === 'number') {
        const parsed = Number(fallback);
        example = Number.isFinite(parsed) ? parsed : 100;
      } else if (inferred === 'color') {
        example = fallback || '#38bdf8';
      } else if (inferred === 'url') {
        example = fallback || 'https://example.com';
      }
      discovered.set(key, { type: inferred, example });
    }
  }

  const fields: CustomBlockField[] = [];
  const defaultData: Record<string, unknown> = {};
  for (const [key, meta] of discovered.entries()) {
    const label = key.replace(/[_.-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    fields.push({
      key,
      label,
      type: meta.type,
      required: false,
      defaultValue: meta.example,
      example: meta.example,
    });
    defaultData[key] = meta.example;
  }

  const hasScript = Boolean(input.script && input.script.trim().length > 0);
  return {
    blockType,
    name,
    description: input.description ?? 'Imported from HTML/CSS snippet',
    category: input.category ?? 'specialized',
    visibility: input.visibility ?? 'private',
    fields,
    defaultData,
    renderSpec: hasScript
      ? {
          mode: 'sandbox',
          html: rawHtml,
          css: input.css,
          script: input.script,
          allowScripts: true,
          height: 300,
        }
      : {
          mode: 'html_template',
          htmlTemplate: rawHtml,
          css: input.css,
        },
  };
}
