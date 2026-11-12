import { defaultClientConditions, defaultServerConditions } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { loadBuildTokens } from './packages/tokens/scripts/build.mjs';

// Workspace packages resolve to their TypeScript sources through the "source" export condition; Vite replaces its defaults when given a list.
const conditions = {
  resolve: { conditions: ['source', ...defaultClientConditions] },
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
};

// The builder uses jest; the other packages run in the packages and browser projects.
const exclude = [...configDefaults.exclude, 'packages/**'];

export default defineConfig({
  test: {
    // The crew gate and close script cap workers so parallel task sessions don't exhaust the machine.
    maxWorkers: process.env.VITEST_MAX_WORKERS || undefined,
    globalSetup: ['./packages/cli/test/e2e-site-run.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/**',
        'assets/__tests__/**',
        'test/**',
        '**/*.config.ts'
      ],
      thresholds: { statements: 3, lines: 3 }
    },
    projects: [
      {
        ...conditions,
        esbuild: { target: 'es2022' },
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
        ...conditions,
        esbuild: { target: 'es2022' },
        test: {
          name: 'packages',
          environment: 'node',
          include: ['packages/{core,pagefind,map,search,record,ros-madair,templates,ui-build,cli,contracts,tokens,components}/test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, '**/*.browser.test.ts'],
          testTimeout: 60000
        }
      },
      {
        ...conditions,
        esbuild: { target: 'es2022' },
        test: {
          name: 'browser',
          include: ['**/*.browser.test.ts'],
          exclude: configDefaults.exclude,
          // Tests wait on map events, not time; under SwiftShader on a loaded machine a map mount alone can pass 5 s.
          testTimeout: 30000,
          browser: {
            enabled: true,
            headless: true,
            provider: 'playwright',
            // MapLibre needs WebGL, which headless chromium has only through SwiftShader.
            instances: [{ browser: 'chromium', launch: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }],
            commands: { builtTokens: async () => (await loadBuildTokens())() }
          }
        }
      }
    ]
  }
});
