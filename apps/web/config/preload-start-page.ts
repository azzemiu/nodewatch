import type { Plugin } from 'vite';

const PAGE = 'src/pages/landing-page.tsx';

/**
 * Lets the browser load the start page at the same time as the application. Without it, the
 * application first has to load and run before it asks for the page, which costs a slow phone a
 * complete round trip. All routes share one HTML file, so a small script decides by the address.
 * It is a separate file and not an inline script, as `public/theme.js` is.
 */
export function preloadStartPage(): Plugin {
  return {
    name: 'nodewatch:preload-start-page',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const page = chunks.find((chunk) =>
        chunk.facadeModuleId?.replaceAll('\\', '/').endsWith(PAGE),
      );
      // Without this, renaming the page would silently make it slow again.
      if (!page) this.error(`The build has no chunk for ${PAGE}`);
      // The HTML file already names the entry.
      const imported = chunks.filter(
        (chunk) => !chunk.isEntry && page.imports.includes(chunk.fileName),
      );
      const files = [
        ...[page, ...imported].map(({ fileName }) => ({
          rel: 'modulepreload',
          href: `/${fileName}`,
        })),
        ...[...(page.viteMetadata?.importedCss ?? [])].map((fileName) => ({
          rel: 'preload',
          as: 'style',
          href: `/${fileName}`,
        })),
      ];
      this.emitFile({
        type: 'asset',
        fileName: 'start.js',
        source: `if (location.pathname === '/')
  for (const file of ${JSON.stringify(files)})
    document.head.append(Object.assign(document.createElement('link'), { crossOrigin: '' }, file));
`,
      });
    },
    transformIndexHtml: () => [
      {
        tag: 'script',
        attrs: { src: '/start.js', async: true, fetchpriority: 'high' },
        injectTo: 'head',
      },
    ],
  };
}
