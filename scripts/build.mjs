import { build, context } from 'esbuild';
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'dist');
const watching = process.argv.includes('--watch');
const workspaceIndex = process.argv.indexOf('--workspace');
const workspace = workspaceIndex >= 0 ? process.argv[workspaceIndex + 1] : undefined;
let pluginReady = false;
await mkdir(out, { recursive: true });

export async function copyStatic() {
  const styles = await readFile(path.join(root, 'src/styles.css'), 'utf8');
  const font = await readFile(path.join(root, 'node_modules/@vscode/codicons/dist/codicon.ttf'));
  // 思源以内联 style 加载 index.css，相对 URL 不会以插件目录为基准。
  const embeddedStyles = styles.replace("url('./codicon.ttf')", `url('data:font/ttf;base64,${font.toString('base64')}')`);
  const icons = await readFile(path.join(root, 'node_modules/@vscode/codicons/dist/codicon.css'), 'utf8');
  const names = ['chevron-right', 'chevron-down', 'case-sensitive', 'whole-word', 'regex', 'preserve-case', 'selection', 'replace', 'replace-all', 'arrow-up', 'arrow-down', 'close'];
  const definitions = icons.split('\n').filter(line => names.some(name => line.startsWith(`.codicon-${name}:before`))).map(line => `.vsf-widget ${line}`).join('\n');
  await writeFile(path.join(out, 'index.css'), `${embeddedStyles}\n${definitions}\n`);
  await copyFile(path.join(root, 'node_modules/@vscode/codicons/dist/codicon.ttf'), path.join(out, 'codicon.ttf'));
  await copyFile(path.join(root, 'node_modules/@vscode/codicons/LICENSE'), path.join(out, 'LICENSE.codicons'));
  for (const file of ['plugin.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'icon.png', 'preview.png', 'docs/research/vscode-find-replace-checklist-2026-12-08.md']) {
    try { await mkdir(path.dirname(path.join(out, file)), { recursive: true }); await copyFile(path.join(root, file), path.join(out, file)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (workspace) {
    const { installPlugin } = await import('./install.mjs');
    await installPlugin(workspace);
  }
}
const options = {
  absWorkingDir: root, entryPoints: ['src/index.ts'], outfile: 'dist/index.js', bundle: true,
  format: 'cjs', platform: 'browser', target: 'chrome110', external: ['siyuan'],
  footer: { js: 'module.exports = module.exports.default;' }, sourcemap: watching, minify: !watching,
  plugins: [{ name: 'static-assets', setup(build) { build.onEnd(async result => {
    if (!result.errors.length) { pluginReady = true; await copyStatic(); console.log('插件构建完成：dist/'); }
  }); } }],
};
// 先生成 Worker，确保首次复制到本地思源时文件完整。
const workerOptions = { absWorkingDir: root, entryPoints: ['src/search-worker.ts'], outfile: 'dist/search-worker.js', bundle: true, format: 'iife', platform: 'browser', target: 'chrome110', minify: !watching };
if (watching) {
  const worker = await context({ ...workerOptions, plugins: [{ name: 'sync-worker', setup(build) { build.onEnd(async result => { if (pluginReady && !result.errors.length) await copyStatic(); }); } }] });
  await worker.rebuild(); await worker.watch();
  const plugin = await context(options); await plugin.watch();
  const watcher = watch(path.join(root, 'src'), { recursive: true }, (_event, filename) => {
    if (filename?.endsWith('.css')) void copyStatic().catch(error => console.error('样式更新失败：', error.message));
  });
  const shutdown = async () => { watcher.close(); await plugin.dispose(); await worker.dispose(); process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  console.log('正在监听源码变化。思源中请关闭再启用插件以加载新脚本。');
} else {
  await build(workerOptions); await build(options);
}
