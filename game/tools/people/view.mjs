// 开发用：把 GLB 渲染成图片看效果。node tools/people/view.mjs 输出.png "ids=xia,hong&yaw=0,30&…"
// 换了模型之后重做界面头像：node tools/people/view.mjs faces     依赖：playwright
// 想看还没放进游戏的模型（比如 build.py --stand 做的），前面加上 MODELS=目录
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), game = path.join(here, '../..'), { chromium } = createRequire(import.meta.url)('playwright');
const js = (await esbuild.build({ entryPoints: [path.join(here, 'view.ts')], bundle: true, write: false, format: 'iife', absWorkingDir: game })).outputFiles[0].text;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<body style="margin:0"><script src="view.js"></script>'); } if (u === '/view.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(js); } const f = process.env.MODELS && u.endsWith('.glb') ? path.join(process.env.MODELS, path.basename(u)) : path.join(game, 'public', path.normalize(u).replace(/^([/\\]|\.\.)+/, '')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => srv.listen(0, ok));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 400, height: 400 } });
p.on('pageerror', (e) => console.error(e.message)); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 900)); });
const open = async (query) => { await p.goto(`http://127.0.0.1:${srv.address().port}/?${query}`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 120000 }); };
if (process.argv[2] === 'faces') {
  const dir = path.join(game, 'public/faces'), ids = fs.readdirSync(path.join(game, 'public/models/people')).map((f) => path.basename(f, '.glb')); fs.mkdirSync(dir, { recursive: true }); await open(`faces=1&ids=${ids}`);
  for (const [k, u] of Object.entries(await p.evaluate(() => window.FACES))) { const d = Buffer.from(u.split(',')[1], 'base64'); fs.writeFileSync(path.join(dir, `${k}.webp`), d); console.log(k, d.length); }
} else for (let i = 2; i < process.argv.length; i += 2) {
  await open(process.argv[i + 1]);
  fs.writeFileSync(process.argv[i], Buffer.from((await p.evaluate(() => window.OUT)).split(',')[1], 'base64'));
}
await b.close(); srv.close();
