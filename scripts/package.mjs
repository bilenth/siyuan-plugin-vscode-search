import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';
import { packageFiles } from './install.mjs';

const manifest = JSON.parse(await readFile(new URL('../dist/plugin.json', import.meta.url), 'utf8'));
const files = {};
for (const file of packageFiles) files[file] = new Uint8Array(await readFile(new URL(`../dist/${file}`, import.meta.url)));
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
const name = `${manifest.name}-${manifest.version}.zip`;
const archive = zipSync(files, { level: 9 });
await writeFile(new URL(`../artifacts/${name}`, import.meta.url), archive);
// 集市从 GitHub Release 下载固定名称的附件，同时保留带版本号的本地安装包。
await writeFile(new URL('../artifacts/package.zip', import.meta.url), archive);
console.log(`安装包已生成：artifacts/${name}`);
console.log('集市发布附件已生成：artifacts/package.zip');
