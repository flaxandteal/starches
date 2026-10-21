import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';
import { workspaceAliases } from './scripts/verify.mjs';

const alias = {
  ...workspaceAliases(),
  '@': path.resolve(__dirname, './assets'),
  '@utils': path.resolve(__dirname, './utils')
};

// packages/ hold their own test setups (builder uses jest, contracts has its own config)
const exclude = [...configDefaults.exclude, 'packages/**'];

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/**',
        'assets/__tests__/**',
        'test/**',
        '**/*.config.ts',
        'utils/reindex.ts',
        'utils/preindex.ts'
      ],
      thresholds: { statements: 3, lines: 3 }
    },
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          globals: true,
          environment: 'jsdom',
          setupFiles: ['./assets/__tests__/setup.ts'],
          include: ['**/*.test.ts', 'scripts/**/*.test.mjs'],
          exclude: [...exclude, '**/*.browser.test.ts']
        }
      },
      {
        resolve: { alias },
        test: {
          name: 'browser',
          include: ['**/*.browser.test.ts'],
          exclude,
          browser: {
            enabled: true,
            headless: true,
            provider: 'playwright',
            instances: [{ browser: 'chromium' }]
          }
        }
      }
    ]
  }
});
