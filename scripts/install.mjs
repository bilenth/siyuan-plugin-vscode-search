import { readFile, mkdir, copyFile, stat, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
export const packageFiles = ['index.js', 'index.css', 'search-worker.js', 'codicon.ttf', 'plugin.json', 'README.md', 'LICENSE', 'LICENSE.codicons', 'THIRD_PARTY_NOTICES.md', 'icon.png', 'preview.png', 'docs/research/vscode-find-replace-checklist-2026-12-08.md'];
export async function installPlugin(workspace) {
  if (!workspace || workspace.startsWith('--')) throw new Error('请传入 --workspace 后面的思源工作空间路径。');
  const source = path.join(root, 'dist');
  const manifest = JSON.parse(await readFile(path.join(source, 'plugin.json'), 'utf8').catch(() => { throw new Error('未找到构建产物，请先运行 npm run build。'); }));
  if (!/^[a-z0-9][a-z0-9-]*$/.test(manifest.name)) throw new Error('plugin.json 中的插件名称无效。');
  for (const file of packageFiles) {
    if (!(await stat(path.join(source, file)).catch(() => null))?.isFile()) throw new Error(`构建产物缺少 ${file}，请重新运行 npm run build。`);
  }
  const directory = path.resolve(workspace);
  if (!(await stat(path.join(directory, 'data')).catch(() => null))?.isDirectory()) throw new Error('指定目录不是思源工作空间：未找到 data/。');
  const destination = path.join(directory, 'data', 'plugins', manifest.name);
  const current = await readFile(path.join(destination, 'plugin.json'), 'utf8').catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (current && JSON.parse(current).name !== manifest.name) throw new Error('目标目录中的插件名称不一致，已停止安装。');
  if (!current && await stat(destination).catch(() => null)) throw new Error('目标目录已存在但缺少 plugin.json，已停止安装。');
  await mkdir(destination, { recursive: true });
  if (await realpath(source) === await realpath(destination)) throw new Error('目标目录指向构建目录，请直接重载插件。');
  for (const file of packageFiles) {
    await mkdir(path.dirname(path.join(destination, file)), { recursive: true });
    await copyFile(path.join(source, file), path.join(destination, file));
  }
  console.log(`已安装到：${destination}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--workspace');
  installPlugin(index >= 0 ? process.argv[index + 1] : undefined).catch(error => { console.error(error.message); process.exitCode = 1; });
}
