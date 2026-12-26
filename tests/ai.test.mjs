// node tests/ai.test.mjs で実行する。AIの計画が守るべき条件を確かめる。
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const AI = await import('../js/ai.js');
const S = await import('../js/store.js');
const T = await import('../js/time.js');

const state = S.sample(S.defaults());
state.settings.onboarded = true;
const today = T.today();
const tomorrow = T.addDays(today, 1);
const ok = (msg) => console.log('  ✓ ' + msg);

// 1. 試験までの日数に関係なく計画を作れる
for (const n of [60, null]) {
  const far = JSON.parse(JSON.stringify(state));
  far.exams = n ? far.exams.map((x) => ({ ...x, date: T.addDays(today, n) })) : [];
  assert.ok(AI.buildStudyDay(far, tomorrow).slots.some((s) => s.kind === 'study'));
}
ok('試験が先でも、試験がなくても計画を作れる');

// 2. 明日の計画：予定・食事と重ならず、起床から就寝の間、30分の枠と休憩
const plan = AI.buildStudyDay(state, tomorrow);
assert.ok(plan.slots.length > 0);
const busy = AI.busyOn(state, tomorrow, { ignorePlan: true, noBuffer: true });
const r = AI.rhythm(state, tomorrow);
for (const s of plan.slots) {
  assert.ok(s.start >= r.wake && s.end <= r.sleep - 30, '寝る前30分には入れない ' + T.toHM(s.end));
  for (const [bs, be] of busy) assert.ok(s.end <= bs || s.start >= be, `予定と重ならない ${T.toHM(s.start)}`);
  assert.equal(s.end - s.start, s.kind === 'study' ? 30 : 10);
}
ok('予定・食事と重ならず、寝る前30分には入れない');
for (let i = 1; i < plan.slots.length; i++) assert.ok(plan.slots[i].start >= plan.slots[i - 1].end);
ok('枠どうしが重ならない');
assert.ok(plan.slots.filter((s) => s.kind === 'study').length * 30 <= state.settings.dailyStudyMax); ok('1日の上限を超えない');

// 3. 予定のすぐあとには10分あける
const evEnds = AI.eventsOn(state, tomorrow).filter((e) => !e.allDay).map((e) => T.toMin(e.end));
for (const s of plan.slots) for (const e of evEnds) assert.ok(!(s.start >= e && s.start < e + 10), '予定の直後に詰め込まない');
ok('予定のあとに10分あける');

// 4. 予定と重なった夕食は、予定のすぐあとに回す
const tue = (() => { let d = today; while (T.weekday(d) !== T.weekday(today)) d = T.addDays(d, 1); return d; })();
const meals = AI.mealsOn(state, tue);
const cram = AI.eventsOn(state, tue).find((e) => e.place && e.start === '19:00');
if (cram) { assert.ok(meals.some(([s]) => s === T.toMin(cram.end)), '夕食が塾のあとに回る'); ok('予定と重なった食事は予定のあとに回す'); }

// 5. くり返すものは、間をあけて2回目が入る
const eng = plan.slots.filter((s) => s.subject === state.exams[2].subject);
if (eng.length >= 2) { assert.ok(eng[1].start - eng[0].end >= 90); ok('くり返しの2回目は90分以上あける'); }

// 6. 締切チェック
const impossible = JSON.parse(JSON.stringify(state));
impossible.todos.push({ id: 'big', title: 'x', area: 'study', subject: state.exams[0].subject, due: tomorrow, estimateMin: 900, subs: [], done: false });
assert.equal(AI.buildStudyDay(impossible, tomorrow).check.ok, false); ok('間に合わないときは知らせる');

// 7. くり返しは起床・食事・就寝の前後に3回
const ielts = state.todos.find((t) => t.repeat && t.area === 'plan');
assert.equal(AI.proposeHabit(state, ielts).slots.length, 3); ok('くり返すものは3回に分ける');

// 8. 期限のあるもの：期限までに入り、ほかの提案と重ならない
const tasks = state.todos.filter((t) => t.area === 'plan' && !t.repeat && !t.done);
const reserved = [];
for (const td of tasks) {
  const c = AI.proposeTask(state, td, { reserved })[0];
  if (!c) continue;
  if (td.due) assert.ok(c.date <= td.due);
  for (const x of reserved) assert.ok(x.date !== c.date || c.end <= x.start || c.start >= x.end, '提案どうしが重ならない');
  reserved.push({ date: c.date, start: c.start, end: c.end });
}
ok('期限までに入り、提案どうしが重ならない');

// 9. 日付をまたぐ予定は、次の日の朝にも入っている
const night = JSON.parse(JSON.stringify(state));
night.events.push({ id: 'n', title: 'night', date: today, start: '23:00', end: '01:00', allDay: false, repeat: 'none' });
assert.ok(AI.busyOn(night, tomorrow, { noBuffer: true }).some(([s, e]) => s === 0 && e >= 60)); ok('日付をまたぐ予定を次の日にも数える');

// 10. 何日も続く予定は、間の日にも出る
const multi = state.events.find((e) => e.endDate);
assert.ok(AI.eventsOn(state, multi.endDate).includes(multi)); ok('何日も続く予定は最後の日にも出る');

// 11. 休日の生活リズム
const wk = JSON.parse(JSON.stringify(state));
wk.settings.rhythmWeekend = { ...wk.settings.rhythm, wake: '09:00' };
let sat = today; while (T.weekday(sat) !== 6) sat = T.addDays(sat, 1);
assert.equal(AI.rhythm(wk, sat).wake, 540); assert.notEqual(AI.rhythm(wk, T.addDays(sat, 2)).wake, 540); ok('休日だけ別の生活リズムを使う');

// 12. 学習：却下と採用から学ぶ。科目ごとの好みも覚える
const ctx = { date: tomorrow, start: 22 * 60, dur: 30, kind: 'study' };
const before = AI.predict(state, ctx);
for (let i = 0; i < 20; i++) AI.learn(state, ctx, 0);
assert.ok(AI.predict(state, ctx) < before); ok('却下から学ぶ');
const mathAM = { date: tomorrow, start: 7 * 60, dur: 30, kind: 'study', subject: 'M' };
const engAM = { ...mathAM, subject: 'E' };
for (let i = 0; i < 20; i++) { AI.learn(state, mathAM, 1); AI.learn(state, engAM, 0); }
assert.ok(AI.predict(state, mathAM) > AI.predict(state, engAM)); ok('科目ごとの時間帯の好みを覚える');

// 13. 採用されにくいときは、学習した好みを強めに効かせる
state.ai.stats = { task: { shown: 10, accepted: 2 } };
assert.ok(AI.modelWeight(state, 'task') > 0.8); ok('採用率が低いと学習を強めに効かせる');

// 14. バックアップ
const back = S.restore(S.backup(state));
assert.equal(back.todos.length, state.todos.length); ok('バックアップから戻せる');

console.log('すべてのテストに通りました');
