// 生成应用图标：node tools/icon/render.mjs  （需要 Playwright 与 Chromium）
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), game = path.join(here, '../..'), media = path.join(game, '../harmony/AppScope/resources/base/media'), entry = path.join(game, '../harmony/entry/src/main/resources/base/media');
const { chromium } = createRequire(import.meta.url)('playwright');
const js = (await esbuild.build({ entryPoints: [path.join(here, 'icon.ts')], bundle: true, write: false, format: 'iife', absWorkingDir: game })).outputFiles[0].text;
const srv = http.createServer((q, r) => { if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<body style="margin:0"><script src="icon.js"></script>'); } if (q.url === '/icon.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(js); } const f = path.join(game, 'public', path.normalize(q.url).replace(/^([/\\]|\.\.)+/, '')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'image/webp' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => srv.listen(0, ok));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 600, height: 600 } });
p.on('pageerror', (e) => console.error(e.message)); p.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
const out = await p.evaluate(() => window.OUT), save = (k, f) => { fs.writeFileSync(f, Buffer.from(out[k].split(',')[1], 'base64')); console.log(path.relative(game, f), Math.round(fs.statSync(f).size / 1024) + ' KB'); };
save('foreground', path.join(media, 'foreground.png')); save('background', path.join(media, 'background.png')); save('start', path.join(entry, 'start_icon.png')); save('web', path.join(game, 'public/icon.png'));
await b.close(); srv.close();
