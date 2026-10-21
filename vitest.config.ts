import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';
import { workspaceAliases } from './scripts/verify.mjs';

const alias = {
  ...workspaceAliases(),
  '@': path.resolve(__dirname, './assets'),
  '@utils': path.resolve(__dirname, './utils')
};

// The builder uses jest and contracts has its own config; the other packages run in the packages and browser projects.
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
          name: 'packages',
          environment: 'node',
          include: ['packages/{core,ros-madair,templates,ui-build,cli}/test/**/*.test.ts'],
          testTimeout: 60000
        }
      },
      {
        resolve: { alias },
        test: {
          name: 'browser',
          include: ['**/*.browser.test.ts'],
          exclude: configDefaults.exclude,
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
