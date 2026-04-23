import { build, context } from 'esbuild';
import { glob } from 'glob';

const isWatch = process.argv.includes('--watch');

// 只匹配 .node.ts 文件作为入口 (排除辅助文件)
const entryPoints = await glob('./nodes/**/*.node.ts');

const buildOptions = {
  entryPoints,
  outdir: 'dist',
  outbase: '.',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: isWatch ? true : false,
  minify: !isWatch,
  bundle: true,
  // n8n 运行时提供，不打包
  external: ['n8n-workflow', 'n8n-core', 'playwright-core', '@playwright/test'],
  logLevel: 'info',
};

if (isWatch) {
  const ctx = await context(buildOptions);
  await ctx.watch();
  console.log('👀 Watching for changes...');
} else {
  await build(buildOptions);
  const { execSync } = await import('child_process');
  // Copy SVG icons to dist
  execSync('find nodes -name "*.svg" | while read f; do cp "$f" "dist/$f"; done', { stdio: 'inherit' });
  // Copy .wasm files needed by @midscene/shared (photon image processing)
  // photon-node loads wasm relative to __dirname, which points to dist/ after bundling
  const wasmSrc = '../../node_modules/@silvia-odwyer/photon-node/photon_rs_bg.wasm';
  execSync(`for d in dist/nodes/*/; do cp "${wasmSrc}" "$d" 2>/dev/null; done || true`, { stdio: 'inherit' });
  console.log('✅ esbuild build complete (with wasm + svg)');
}
