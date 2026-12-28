// node tests/security.test.mjs で実行する。細工したバックアップが無害になることを確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BAD = '"><img src=x onerror=alert(1)>';
let stored = null;
globalThis.localStorage = { getItem: () => stored, setItem() {}, removeItem() {} };
const S = await import('../js/store.js');
const { parseICS } = await import('../js/ics.js');
const wrap = (data) => JSON.stringify({ app: 'hibi', data });

// 1. ふつうのバックアップは、戻しても何も変わらない
const good = JSON.parse(JSON.stringify(S.sample(S.defaults())));
assert.deepEqual(JSON.parse(JSON.stringify(S.restore(S.backup(good)))), good);

// 2. 細工した id・日付・時刻・設定は残らない（復元と起動時の読みこみの両方）
const ev = { id: 'e1', title: 'a', date: '2027-01-02', start: '09:00', end: '10:00' };
const evil = {
  events: [{ ...ev, id: BAD }, { ...ev, date: BAD }, { ...ev, start: BAD, end: BAD, endDate: BAD, until: BAD, except: [BAD], todoId: BAD }],
  todos: [{ id: BAD, title: 'a' }, { id: 't1', title: 'a', due: BAD, area: BAD, subs: [{ id: BAD, title: 'a' }] }],
  exams: [{ id: BAD, subject: 'a', date: '2027-01-02' }, { id: 'x1', subject: 'a', date: BAD }],
  studyPlan: [{ ...ev, id: BAD }, { ...ev, start: BAD, end: BAD, todoId: BAD, subId: BAD }],
  settings: { glass: BAD, weekStart: BAD, dailyStudyMax: BAD, theme: BAD, lang: BAD, rhythm: { wake: BAD, sleep: BAD }, rhythmWeekend: { wake: BAD } },
  ai: { updates: BAD },
};
stored = JSON.stringify(evil);
for (const s of [S.restore(wrap(evil)), S.load()]) {
  assert.ok(!JSON.stringify(s).includes('<img'));
  assert.deepEqual([s.events.length, s.todos.length, s.exams.length, s.studyPlan.length], [1, 1, 0, 1]);
}

// 3. 日付のこわれた ICS は取りこまない
const ics = (d) => `BEGIN:VEVENT\nSUMMARY:a\nDTSTART:${d}\nEND:VEVENT`;
assert.equal(parseICS(ics('">x<img  s')).length, 0);
assert.equal(parseICS(ics('20270102T090000'))[0].start, '09:00');

// 4. CSP は2か所で同じ内容にする
const csp = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")).headers.flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy").value;
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
assert.equal(meta + "; frame-ancestors 'none'", csp, "index.html と vercel.json の CSP がずれている");
const connect = csp.match(/connect-src ([^;]+)/)[1];
// Service Worker が取りに行くフォントは connect-src で許可しないと、2回目の表示から消える
for (const host of ["https://fonts.googleapis.com", "https://fonts.gstatic.com"]) assert.ok(connect.includes(host), host);

console.log('すべてのテストに通りました');
