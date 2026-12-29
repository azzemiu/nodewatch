import type { Plugin } from 'vite';

const PACKAGE = /^(.*\/node_modules\/@radix-ui\/[^/]+)\/(.+)$/;

/**
 * Puts each version of a Radix package into the build only once. The database tools need an older
 * version of some of them, which takes the common place in `node_modules`, so npm installs dozens
 * of equal copies of the newer one. `resolve.dedupe` would choose the older version instead.
 */
export function shareRadix(): Plugin {
  const chosen = new Map<string, string>();
  return {
    name: 'nodewatch:share-radix',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!source.startsWith('@radix-ui/')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const [, folder, file] = resolved?.id.replaceAll('\\', '/').match(PACKAGE) ?? [];
      if (!resolved || !folder || !file) return resolved;
      const { name, version } = JSON.parse(
        await this.fs.readFile(`${folder}/package.json`, { encoding: 'utf8' }),
      ) as {
        name: string;
        version: string;
      };
      const key = `${name}@${version}/${file}`;
      const id = chosen.get(key) ?? resolved.id;
      chosen.set(key, id);
      return { ...resolved, id };
    },
  };
}
