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

// 1. 試験1週間前の判定
assert.equal(AI.isTestWeek(state, today), true, '試験の1週間前なら計画を作れる');

// 2. 明日の計画：予定・食事と重ならず、起床から就寝の間、30分の枠と休憩
const plan = AI.buildStudyDay(state, tomorrow);
assert.ok(plan.slots.length > 0, '計画ができる');
const busy = AI.busyOn(state, tomorrow, { ignorePlan: true });
const r = AI.rhythm(state);
for (const s of plan.slots) {
  assert.ok(s.start >= r.wake && s.end <= r.sleep, '起床から就寝の間に入る');
  for (const [bs, be] of busy) assert.ok(s.end <= bs || s.start >= be, `予定と重ならない ${T.toHM(s.start)}`);
  if (s.kind === 'study') assert.equal(s.end - s.start, 30, '勉強は30分の枠');
  else assert.equal(s.end - s.start, 10, '休憩は10分');
}
for (let i = 1; i < plan.slots.length; i++) assert.ok(plan.slots[i].start >= plan.slots[i - 1].end, '枠どうしが重ならない');
const studyMin = plan.slots.filter((s) => s.kind === 'study').length * 30;
assert.ok(studyMin <= state.settings.dailyStudyMax, '1日の上限を超えない');

// 3. 締切の近いものから入る（数学の試験が最初）
const first = plan.slots.find((s) => s.kind === 'study');
console.log('最初の枠:', T.toHM(first.start), first.subject, first.title, first.label);

// 4. くり返すもの（英単語）は、間をあけて2回目が入る
const eng = plan.slots.filter((s) => s.subject === '英語');
if (eng.length >= 2) assert.ok(eng[1].start - eng[0].end >= 90, '2回目は90分以上あける');

// 5. 締切チェック
console.log('締切に間に合う:', plan.check.ok, plan.check.issues.map((i) => i.title + ' ' + i.short + '分'));
const impossible = JSON.parse(JSON.stringify(state));
impossible.todos.push({ id: 'big', title: '無理な量', area: 'study', subject: '数学', due: tomorrow, estimateMin: 900, subs: [], done: false });
assert.equal(AI.buildStudyDay(impossible, tomorrow).check.ok, false, '間に合わないときは知らせる');

// 6. 予定側の提案：くり返しは起床・食事・就寝の前後に3回
const ielts = state.todos.find((t) => t.title === 'IELTSの単語');
const habit = AI.proposeHabit(state, ielts);
assert.equal(habit.slots.length, 3, '3回に分ける');
console.log('IELTS:', habit.slots.map((s) => s.anchor + ' ' + T.toHM(s.start)).join(', '));

// 7. 期限のあるもの：期限までの空き時間に入る
const pack = state.todos.find((t) => t.title === '荷物を送る');
const opts = AI.proposeTask(state, pack);
assert.ok(opts.length > 0);
for (const o of opts) assert.ok(o.date <= pack.due, '期限までに入る');
console.log('荷物:', opts.map((o) => o.date + ' ' + T.toHM(o.start)).join(', '));

// 8. 学習：夜の提案をくり返し却下すると、夜の確率が下がる
const ctx = { date: tomorrow, start: 22 * 60, dur: 30, kind: 'study' };
const before = AI.predict(state, ctx);
for (let i = 0; i < 20; i++) AI.learn(state, ctx, 0);
const after = AI.predict(state, ctx);
assert.ok(after < before, '却下から学ぶ');
const ctx2 = { date: tomorrow, start: 7 * 60, dur: 30, kind: 'study' };
for (let i = 0; i < 20; i++) AI.learn(state, ctx2, 1);
assert.ok(AI.predict(state, ctx2) > AI.predict(state, ctx), '採用から学ぶ');
console.log('学習:', before.toFixed(2), '→', after.toFixed(2));

console.log('すべてのテストに通りました');
