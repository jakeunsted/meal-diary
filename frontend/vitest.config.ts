import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * Vitest 5 / newer Vite no longer reliably rewrites `import.meta.client|server|dev`
 * through `define` to a live global. Replace them in source so tests can toggle
 * `globalThis.__NUXT_*` at runtime the same way Vitest 4 did.
 */
function nuxtImportMetaPlugin() {
  return {
    name: 'vitest-nuxt-import-meta',
    transform(code: string, id: string) {
      if (id.includes('node_modules')) {
        return null;
      }
      if (!code.includes('import.meta.')) {
        return null;
      }

      const next = code
        .replaceAll('import.meta.client', '(globalThis.__NUXT_CLIENT__)')
        .replaceAll('import.meta.dev', '(globalThis.__NUXT_DEV__)')
        .replaceAll('import.meta.server', '(globalThis.__NUXT_SERVER__)');

      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig({
  plugins: [nuxtImportMetaPlugin()],
  test: {
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['**/*.unit.test.ts'],
    exclude: ['node_modules/**', 'cypress/**'],
    // Vitest 5 defaults clearMocks/restoreMocks on; keep Vitest 4 behavior for Nuxt stubs.
    clearMocks: false,
    restoreMocks: false,
    mockReset: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary'],
      all: true,
      include: [
        'utils/**/*.ts',
        'stores/**/*.ts',
        'composables/**/*.ts',
        'plugins/**/*.ts',
      ],
      exclude: ['cypress/**', '**/*.unit.test.ts', '**/__tests__/**', 'node_modules/**', 'coverage/**'],
    },
  },
  resolve: {
    alias: {
      '~': path.resolve(frontendRoot),
      '#app': path.resolve(frontendRoot, 'vitest-nuxt-app.ts'),
    },
  },
});
