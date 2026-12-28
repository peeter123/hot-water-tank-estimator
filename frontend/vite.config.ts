import { readFileSync } from 'node:fs';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Every build runs in production mode, whatever NODE_ENV says: otherwise Lit's development build is bundled. Vitest
// keeps its own mode.
if (!process.env['VITEST']) process.env['NODE_ENV'] = 'production';

// Lit's licence (BSD-3-Clause) asks for its full text with binary copies, and users only get the bundle.
const litLicence = readFileSync(new URL('./node_modules/lit/LICENSE', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n')
  .trimEnd();

/** Lists the bundled modules for the release's check, in a dot file beside the bundle. */
const moduleList = (): Plugin => ({
  name: 'module-list',
  generateBundle(_options, bundle) {
    const modules = Object.values(bundle).flatMap((output) => (output.type === 'chunk' ? output.moduleIds : []));
    this.emitFile({ type: 'asset', fileName: '.modules.json', source: JSON.stringify(modules) });
  },
});

// Always builds into build/ (git-ignored). `bun run release` then copies the checked build into the integration's
// frontend/ folder with scripts/check-release.mjs; do not build into that folder directly.
export default defineConfig({
  plugins: [moduleList()],
  // Found up front, so that Vite does not reload the browser tests when it discovers them.
  optimizeDeps: { include: ['lit', 'lit/directives/style-map.js'] },
  build: {
    outDir: 'build',
    // The oldest browsers that the card supports; the reason is in docs/development.md, and the README names them.
    target: ['chrome105', 'edge105', 'firefox110', 'safari16.0', 'ios16.0'],
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: () => 'hot-water-tank-card.js',
    },
    // One self-contained file: dynamic imports are inlined, not split into chunks that would not be copied. The
    // licence notices of the bundled packages (Lit) stay in it; a minified build drops them by default.
    rolldownOptions: {
      output: { codeSplitting: false, comments: { legal: true }, postBanner: `/*!\n${litLicence}\n*/` },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'happy-dom',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.browser.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
