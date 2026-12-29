// 打包正式版，并放进鸿蒙工程的安装包资源里： npm run harmony
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const game = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), to = path.join(game, '../harmony/entry/src/main/resources/rawfile/game');
execFileSync(process.execPath, ['build.mjs'], { cwd: game, stdio: 'inherit' });
fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(path.join(game, 'dist'), to, { recursive: true });
let n = 0, size = 0; for (const f of fs.readdirSync(to, { recursive: true, withFileTypes: true })) if (f.isFile()) { n++; size += fs.statSync(path.join(f.parentPath, f.name)).size; }
console.log(`已放进鸿蒙工程：${n} 个文件，${(size / 1048576).toFixed(1)} MB`);
