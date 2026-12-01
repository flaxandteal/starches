import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const require = createRequire(import.meta.url);

const nativeAddon = require(join(__dirname, '../starches-builder.node'));

/** Writes a copy of the FlatGeobuf at `inputPath` to `outputPath` with a spatial index added. */
export async function reindexFgb(
  inputPath: string,
  outputPath: string,
  name: string = 'assets',
  description?: string
): Promise<void> {
  nativeAddon.reindexFgb(inputPath, outputPath, name, description ?? undefined);
}
