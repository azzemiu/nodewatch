import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { preloadStartPage } from './config/preload-start-page.ts';
import { shareRadix } from './config/share-radix.ts';
import { DEFAULT_ENV, parseEnv } from './src/lib/env.ts';

// The API accepts requests from this origin only, so another port would not work.
const server = { host: 'localhost', port: 5173, strictPort: true };

export default defineConfig(({ command, mode }) => {
  const root = import.meta.dirname;
  const env = loadEnv(mode, root, 'VITE_');
  // Stops here with a clear message, instead of in the browser.
  parseEnv(env);
  if (command === 'build' && !env['VITE_API_URL']) {
    console.warn(`VITE_API_URL is not set. This build uses ${DEFAULT_ENV.VITE_API_URL}.`);
  }
  // Vite replaces %VITE_APP_NAME% in index.html only if the variable exists.
  process.env['VITE_APP_NAME'] ??= env['VITE_APP_NAME'] ?? DEFAULT_ENV.VITE_APP_NAME;

  return {
    root,
    plugins: [react(), tailwindcss(), preloadStartPage(), shareRadix()],
    resolve: { alias: { '@': `${root}/src` } },
    server,
    preview: server,
    build: {
      rolldownOptions: {
        output: {
          // The framework changes only with its updates, so browsers keep it when the rest changes.
          codeSplitting: {
            groups: [
              {
                name: 'framework',
                test: /[\\/]node_modules[\\/](?:react|react-dom|react-router|scheduler)[\\/]/,
              },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      // Independent of local .env files.
      env: DEFAULT_ENV,
      // Other style sheets are empty in tests. These are checked for contrast and curves.
      css: { include: /tokens\.css|(?:index|landing)\.css\?raw/ },
      setupFiles: './src/test/setup.ts',
      restoreMocks: true,
      // In Node.js, the two entry points do not share their React context.
      alias: { 'react-router/dom': 'react-router' },
      unstubGlobals: true,
    },
  };
});
