// Cập nhật danh sách file và phiên bản cache trong public/sw.js. Chạy trước mỗi lần đưa lên web.
import { readFileSync, writeFileSync } from 'node:fs';
import { PUBLIC, stamp } from './shell.mjs';

const path = PUBLIC + 'sw.js';
writeFileSync(path, stamp(readFileSync(path, 'utf8')));
console.log(/const VERSION = .*/.exec(readFileSync(path, 'utf8'))[0]);
