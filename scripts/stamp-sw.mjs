// Vercel のビルドで sw.js のキャッシュ名をコミットごとに変える。
// 手で番号を上げ忘れても、新しい版がかならず配られるようにするため。
import { readFileSync, writeFileSync } from 'node:fs';

const sha = (process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36)).slice(0, 8);
const src = readFileSync('sw.js', 'utf8');
const out = src.replace("'hibi-dev'", `'hibi-${sha}'`);
if (out === src) { console.error('sw.js に hibi-dev が見つかりません'); process.exit(1); }
writeFileSync('sw.js', out);
console.log('sw.js →', `hibi-${sha}`);
