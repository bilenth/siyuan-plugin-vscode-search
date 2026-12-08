import { context } from 'esbuild';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { copyStatic } from './build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundle = await context({ absWorkingDir: root, entryPoints: ['demo/main.ts'], outfile: '.preview/demo.js', bundle: true, format: 'iife', target: 'chrome110', sourcemap: true });
await bundle.rebuild(); await bundle.watch();
const worker = await context({ absWorkingDir: root, entryPoints: ['src/search-worker.ts'], outfile: 'dist/search-worker.js', bundle: true, format: 'iife', target: 'chrome110' });
await worker.watch();
const styles = watch(path.join(root, 'src'), (_event, filename) => { if (filename?.endsWith('.css')) void copyStatic(); });
const routes = { '/': 'demo/index.html', '/demo.js': '.preview/demo.js', '/demo.js.map': '.preview/demo.js.map', '/index.css': 'dist/index.css', '/codicon.ttf': 'dist/codicon.ttf', '/search-worker.js': 'dist/search-worker.js' };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.map': 'application/json' };
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const filename = routes[pathname];
  if (!filename) { response.writeHead(404); response.end('未找到资源'); return; }
  try {
    const content = await readFile(path.join(root, filename)); response.writeHead(200, { 'Content-Type': types[path.extname(filename)], 'Cache-Control': 'no-store' }); response.end(content);
  } catch { response.writeHead(500); response.end('构建资源尚未就绪'); }
});
const port = Number(process.env.PREVIEW_PORT ?? 5173);
server.listen(port, '127.0.0.1', () => console.log(`本地预览：http://127.0.0.1:${port}`));
const shutdown = async () => { styles.close(); server.close(); await bundle.dispose(); await worker.dispose(); process.exit(0); };
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
