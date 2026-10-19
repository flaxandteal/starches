import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    exclude: [...configDefaults.exclude, 'packages/builder/**'],
    environment: 'jsdom',
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/**',
        'assets/__tests__/**',
        '**/*.config.ts',
        'utils/reindex.ts',
        'utils/preindex.ts'
      ]
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './assets'),
      '@utils': path.resolve(__dirname, './utils')
    }
  }
});
