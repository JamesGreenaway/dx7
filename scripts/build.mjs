import { execFileSync } from 'node:child_process';
import { cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const revision = '21a92be6b5531e8fce18ba93e0bd84057b87552b';
const texed = resolve(process.env.TEXED_SOURCE ?? '../texed');
const head = execFileSync('git', ['-C', texed, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (head !== revision) {
  throw new Error(`Expected Texed ${revision}, found ${head} at ${texed}`);
}

const resolveTexed = {
  name: 'resolve-texed-workspace',
  setup(builder) {
    builder.onResolve({ filter: /^@texed\/(dx7-engine|dx7-format)\/[\w-]+$/ }, ({ path }) => {
      const [, pkg, file] = path.split('/');
      return { path: resolve(texed, 'texed-ts/packages', pkg, 'src', `${file}.ts`) };
    });
  },
};

await build({
  entryPoints: ['src/index.js', 'src/processor.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: 'public/dx7',
  plugins: [resolveTexed],
  banner: { js: '/* Contains Texed source, GPLv3. See THIRD_PARTY.md in the source distribution. */' },
});
await mkdir('public/vendor', { recursive: true });
await cp('node_modules/@strudel/web/dist', 'public/vendor', { recursive: true });
