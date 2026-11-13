import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { brand } from '@starches/contracts';

export interface BuiltFile {
  /** The file's name in `outDir`, with its content hash. */
  file: string;
  /** Its subresource integrity, `sha384-…`. */
  integrity: string;
}

/** The manifest `buildUi` writes to `outDir`, mapping each logical name (`map`, `chrome`, `theme`…) to its hashed file. */
export const filesManifest = `${brand.slug}-files.json`;

/** `<stem>-<hash>.<ext>` from the content, so a changed file gets a new name and a long cache never serves a stale one. */
export function hashedName(stem: string, ext: string, content: string | Buffer): string {
  return `${stem}-${createHash('sha256').update(content).digest('hex').slice(0, 8).toUpperCase()}${ext}`;
}

/** Writes the manifest for these files, each given as its path in `outDir`, and returns it. */
export function writeFilesManifest(outDir: string, paths: Record<string, string>): Record<string, BuiltFile> {
  const files: Record<string, BuiltFile> = {};
  for (const [name, path] of Object.entries(paths)) {
    files[name] = { file: basename(path), integrity: `sha384-${createHash('sha384').update(readFileSync(path)).digest('base64')}` };
  }
  writeFileSync(join(outDir, filesManifest), `${JSON.stringify(files, null, 2)}\n`);
  return files;
}

// The classic scripts run before the modules; every other script is a module.
const classicScripts = ['csp-actions', 'pagefind-wasm-fallback'];

function tag(name: string, url: string, { integrity }: BuiltFile): string {
  const attributes = `integrity="${integrity}" crossorigin="anonymous"`;
  if (url.endsWith('.css')) return `<link rel="stylesheet" href="${url}" ${attributes}>`;
  return `<script${classicScripts.includes(name) ? '' : ' type="module"'} src="${url}" ${attributes}></script>`;
}

/** In each HTML file under `outDir`, fills every `<!-- <slug> name… -->…<!-- /<slug> -->` with the tags for the named files, linked relative to the page. */
export function writeTags(outDir: string, files: Record<string, BuiltFile>): void {
  const marker = new RegExp(`(<!-- ${brand.slug} ([\\w\\s-]+?) -->)[\\s\\S]*?(<!-- /${brand.slug} -->)`, 'g');
  const pages = readdirSync(outDir, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.html'));
  for (const page of pages) {
    const path = join(outDir, page);
    const html = readFileSync(path, 'utf8');
    if (!html.includes(`<!-- ${brand.slug} `)) continue;
    const filled = html.replace(marker, (_match, open: string, names: string, close: string) => {
      const tags = names.split(/\s+/).map((name) => {
        if (!files[name]) throw new Error(`${path}: no built file "${name}"; the build wrote ${Object.keys(files).join(', ')}`);
        return tag(name, relative(dirname(path), join(outDir, files[name].file)), files[name]);
      });
      return [open, ...tags, close].join('\n');
    });
    writeFileSync(path, filled);
  }
}
