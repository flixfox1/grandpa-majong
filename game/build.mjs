// 打包到 dist/ ： node build.mjs [--dev] [--serve]
//   --dev    不压缩，并带上开发用的 lab 页面和 window.APP
//   --serve  打包后在本机开一个网页服务，用浏览器就能玩
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(root, 'dist'), at = (f) => path.join(root, f), dev = process.argv.includes('--dev');
fs.rmSync(dist, { recursive: true, force: true }); fs.mkdirSync(dist, { recursive: true });
const common = { bundle: true, minify: !dev, legalComments: 'none', absWorkingDir: root };
const js = await esbuild.build({ ...common, format: 'iife', target: 'chrome114', define: { DEV: String(dev) }, entryPoints: { app: 'src/main.ts', ...(dev ? { lab: 'src/lab.ts' } : {}) }, outdir: dist, metafile: true });
await esbuild.build({ ...common, entryPoints: [at('src/styles.css')], outfile: path.join(dist, 'app.css'), target: 'chrome114', external: ['*.woff2', '*.webp', '*.png', '*.svg'] });
fs.cpSync(at('public'), dist, { recursive: true }); fs.copyFileSync(at('src/index.html'), path.join(dist, 'index.html')); if (dev) fs.copyFileSync(at('src/lab.html'), path.join(dist, 'lab.html'));
fs.copyFileSync(at('../THIRD_PARTY_NOTICES.md'), path.join(dist, 'licenses.txt'));
for (const [f, o] of Object.entries(js.metafile.outputs)) console.log(f, Math.round(o.bytes / 1024) + ' KB');

if (process.argv.includes('--serve')) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
  http.createServer((q, r) => {
    const f = path.normalize(path.join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')));
    if (!f.startsWith(dist + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(Number(process.env.PORT || 5173), '127.0.0.1', function () { console.log(`打开 http://127.0.0.1:${this.address().port}/ 就能玩，按 Ctrl+C 结束`); });
}
