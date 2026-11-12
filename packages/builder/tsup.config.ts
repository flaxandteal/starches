import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  entry: ['./src/index.ts', './src/indexer.ts'],
  format: ['esm'],
  external: ['gray-matter'],
  esbuildOptions(options) {
    options.conditions = ['source'];
  },
  define: {
    __STARCHES_BUILDER_VERSION__: JSON.stringify(pkg.version),
  },
});
