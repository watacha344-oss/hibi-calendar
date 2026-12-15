// Hibi の AI。ネットにもAPIにもつながず、端末の中だけで計算と学習をする。
//
// 2つの部分を組み合わせたハイブリッドの仕組み。
// 1. ルール（制約）: 締切に間に合うこと、予定と重ならないこと、起床から就寝の間に入れること。
//    予定のすぐあとには少し間をあけ、寝る前の30分には勉強や用事を入れない。
//    予定と重なった食事は、その予定のすぐあとに回して考える。
// 2. 学習するモデル: 小さなロジスティック回帰。時間帯・食事や睡眠との前後・曜日・締切までの日数に加えて、
//    「科目 × 時間帯」も特徴にする。提案を反映・却下・変更するたびに端末の中で重みを更新する。
//    提案があまり採用されないときは、学習した好みを強めに効かせる。

import { toMin, toHM, addDays, dayDiff, weekday, nowMin, today as todayStr, mergeIntervals, subtractIntervals } from './time.js';

const SLOT = 30;          // 試験前の計画の1枠（分）
const BREAK = 10;         // 休憩（分）
const STEP = 10;          // 時刻の刻み（分）
const AFTER_EVENT = 10;   // 予定のあとにあける時間（分）
const WIND_DOWN = 30;     // 寝る前に何も入れない時間（分）

// ---------- 生活リズム（平日と休日） ----------
export function rhythm(state, date) {
  const wd = date ? weekday(date) : 1;
  const we = state.settings.rhythmWeekend;
  const r = we && (wd === 0 || wd === 6) ? we : state.settings.rhythm;
  const wake = toMin(r.wake);
  let sleep = toMin(r.sleep);
  if (sleep <= wake) sleep += 1440; // 0時を過ぎて寝る場合
  return { wake, sleep, breakfast: toMin(r.breakfast), lunch: toMin(r.lunch), dinner: toMin(r.dinner) };
}

// ---------- 予定の展開（くり返し・何日も続く予定・日付をまたぐ予定） ----------
export function occursOn(e, date) {
  if (e.except && e.except.includes(date)) return false;
  const rep = e.repeat || 'none';
  if (rep === 'none') return e.endDate && e.endDate > e.date ? date >= e.date && date <= e.endDate : date === e.date;
  if (date < e.date) return false;
  if (e.until && date > e.until) return false;
  switch (rep) {
    case 'daily': return true;
    case 'weekly': return weekday(date) === weekday(e.date);
    case 'weekdays': { const w = weekday(date); return w >= 1 && w <= 5; }
    case 'monthly': return date.slice(8) === e.date.slice(8);
    default: return false;
  }
}

export const isOvernight = (e) => !e.allDay && toMin(e.end) <= toMin(e.start);
export const isMultiDay = (e) => !!(e.endDate && e.endDate > e.date && (e.repeat || 'none') === 'none');

export function eventsOn(state, date) {
  return state.events.filter((e) => occursOn(e, date))
    .sort((a, b) => (isMultiDay(b) - isMultiDay(a)) || (a.date.localeCompare(b.date)) || ((a.allDay ? -1 : toMin(a.start)) - (b.allDay ? -1 : toMin(b.start))));
}

// 前の日から続いている夜の予定（23:00〜翌1:00 など）
export function carriedOver(state, date) {
  const prev = addDays(date, -1);
  return state.events.filter((e) => isOvernight(e) && occursOn(e, prev));
}

function eventIntervals(state, date) {
  const list = [];
  for (const e of eventsOn(state, date)) {
    if (e.allDay) continue;
    list.push([toMin(e.start), isOvernight(e) ? 1440 : toMin(e.end)]);
  }
  for (const e of carriedOver(state, date)) list.push([0, toMin(e.end)]);
  return mergeIntervals(list);
}

// 食事の時間。予定と重なったら、その予定のすぐあとに回す
export function mealsOn(state, date) {
  const r = rhythm(state, date);
  const ev = eventIntervals(state, date);
  const out = [];
  for (const [s0, len] of [[r.breakfast, 20], [r.lunch, 40], [r.dinner, 40]]) {
    let s = s0;
    for (let k = 0; k < 3; k++) {
      const hit = ev.find(([bs, be]) => s < be && s + len > bs);
      if (!hit) break;
      s = hit[1];
    }
    if (s + len <= r.sleep) out.push([s, s + len]);
  }
  return out;
}

export function busyOn(state, date, opts = {}) {
  const list = eventIntervals(state, date).map(([s, e]) => [s, e + (opts.noBuffer ? 0 : AFTER_EVENT)]);
  if (!opts.ignorePlan) {
    for (const b of state.studyPlan) if (b.date === date) list.push([toMin(b.start), toMin(b.end)]);
  }
  for (const m of mealsOn(state, date)) list.push(m);
  for (const x of opts.reserved || []) if (x.date === date || x.date === '*') list.push([x.start, x.end]);
  return mergeIntervals(list);
}

export function freeOn(state, date, opts = {}) {
  const r = rhythm(state, date);
  let from = r.wake;
  if (date === (opts.today || todayStr())) from = Math.max(from, Math.ceil(((opts.now ?? nowMin()) + 5) / STEP) * STEP);
  const to = r.sleep - (opts.windDown ?? WIND_DOWN);
  if (from >= to) return [];
  return subtractIntervals([from, to], busyOn(state, date, opts)).filter(([s, e]) => e - s >= STEP);
}

// ---------- 学習するモデル ----------
const bucket = (min) => (min < 540 ? 'early' : min < 720 ? 'morning' : min < 900 ? 'noon' : min < 1080 ? 'after' : min < 1260 ? 'evening' : 'night');

export function features(state, ctx) {
  const r = rhythm(state, ctx.date);
  const f = { bias: 1 };
  const b = bucket(ctx.start);
  f['h_' + b] = 1;
  if (ctx.start >= r.wake && ctx.start - r.wake <= 60) f.afterWake = 1;
  for (const [, me] of mealsOn(state, ctx.date)) if (ctx.start >= me && ctx.start - me <= 60) f.afterMeal = 1;
  const toSleep = r.sleep - (ctx.start + ctx.dur);
  if (toSleep >= 0 && toSleep <= 60) f.beforeSleep = 1;
  const wd = weekday(ctx.date);
  if (wd === 0 || wd === 6) f.weekend = 1;
  f.dur = Math.min(ctx.dur, 180) / 60;
  if (ctx.urgencyDays != null) f.urgency = 1 / (1 + Math.max(0, ctx.urgencyDays));
  if (ctx.repeat) f.repeat = 1;
  f['k_' + (ctx.kind || 'task')] = 1;
  if (ctx.sameDay) f.sameDay = 1;
  // 科目ごと・ToDoごとの時間帯の好み
  if (ctx.subject) f['s:' + ctx.subject + ':' + b] = 1;
  if (ctx.taskKey) f['t:' + ctx.taskKey + ':' + b] = 1;
  return f;
}

export function predict(state, ctx) {
  const w = (state.ai && state.ai.w) || {};
  const f = features(state, ctx);
  let z = 0;
  for (const k in f) z += (w[k] || 0) * f[k];
  return 1 / (1 + Math.exp(-z));
}

// label: 1 = 採用された、0 = 却下・変更された
export function learn(state, ctx, label, lr = 0.2, l2 = 0.01) {
  const w = state.ai.w || (state.ai.w = {});
  const p = predict(state, ctx);
  const f = features(state, ctx);
  for (const k in f) w[k] = (w[k] || 0) + lr * ((label - p) * f[k] - l2 * (w[k] || 0));
  state.ai.updates = (state.ai.updates || 0) + 1;
}

export function recordOutcome(state, kind, accepted, total) {
  const s = state.ai.stats || (state.ai.stats = {});
  const k = s[kind] || (s[kind] = { shown: 0, accepted: 0 });
  k.shown += total; k.accepted += accepted;
}

// 採用された割合に応じて、学習した好みをどれだけ効かせるか
export function modelWeight(state, kind) {
  const k = state.ai.stats && state.ai.stats[kind];
  if (!k || k.shown < 5) return 0.8;
  const rate = k.accepted / k.shown;
  return rate < 0.4 ? 1.3 : rate > 0.8 ? 0.6 : 0.8;
}

// ---------- 試験と締切 ----------
export function upcomingExams(state, date = todayStr()) {
  return state.exams.filter((x) => x.date >= date).sort((a, b) => a.date.localeCompare(b.date));
}
export function nextExam(state, date = todayStr()) {
  return upcomingExams(state, date)[0] || null;
}
export function isTestWeek(state, date = todayStr()) {
  const x = nextExam(state, date);
  return !!x && dayDiff(date, x.date) <= (state.settings.examDays ?? 7) && dayDiff(date, x.date) >= 0;
}
// 勉強のToDoの締切。期限と、その科目の試験の前日の早いほう
export function deadlineOf(state, todo, from = todayStr()) {
  let d = todo.due || null;
  const ex = state.exams.filter((x) => x.subject === todo.subject && x.date >= from).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (ex) {
    const before = addDays(ex.date, -1);
    if (!d || before < d) d = before;
  }
  return d;
}

export function studyUnits(state, date) {
  const units = [];
  for (const t of state.todos) {
    if (t.area !== 'study' || t.done) continue;
    const dl = deadlineOf(state, t, date);
    const est = Math.max(SLOT, Math.ceil((t.estimateMin || SLOT) / SLOT) * SLOT);
    const open = (t.subs || []).filter((s) => !s.done);
    const parts = open.length ? open.map((s) => ({ subId: s.id, label: s.title })) : [{ subId: null, label: '' }];
    for (const p of parts) {
      units.push({
        key: t.id + ':' + (p.subId || ''), todoId: t.id, subId: p.subId, subject: t.subject || '', title: t.title,
        label: p.label, minutes: est, deadline: dl, repeat: !!t.repeat,
      });
    }
  }
  return units;
}

function priority(u, date) {
  const days = u.deadline ? dayDiff(date, u.deadline) : 14;
  return 3 / (1 + Math.max(0, days)) + (days < 0 ? 3 : 0);
}

// ---------- 試験1週間前の1日の計画 ----------
export function buildStudyDay(state, date, opts = {}) {
  const cap = state.settings.dailyStudyMax ?? 240;
  const free = freeOn(state, date, { ignorePlan: true, ...opts });
  const units = studyUnits(state, date).map((u) => ({ ...u, left: u.minutes, sessions: 0 }));
  const mw = modelWeight(state, 'study');
  const slots = [];
  const pending = []; // くり返しの2回目（間をあけて入れる）
  let used = 0, prevKey = null;

  for (const [fs, fe] of free) {
    let cur = fs, streak = 0;
    while (cur + SLOT <= fe && used + SLOT <= cap) {
      if (streak === 2) {
        if (cur + BREAK + SLOT <= fe) { slots.push({ kind: 'break', start: cur, end: cur + BREAK }); cur += BREAK; }
        streak = 0; prevKey = null;
        continue;
      }
      const ready = pending.filter((p) => cur >= p.after);
      const cands = units.filter((u) => u.left > 0).concat(ready);
      if (!cands.length) break;
      let best = null, bestScore = -Infinity;
      for (const u of cands) {
        const ctx = { date, start: cur, dur: SLOT, kind: 'study', repeat: u.repeat, subject: u.subject, urgencyDays: u.deadline ? dayDiff(date, u.deadline) : null, sameDay: true };
        let sc = priority(u, date) + mw * (predict(state, ctx) - 0.5);
        if (u.key === prevKey) sc += 0.35;      // 同じことを続けると集中しやすい
        if (u.isRepeat) sc += 0.6;              // くり返しの2回目は優先
        if (sc > bestScore) { bestScore = sc; best = u; }
      }
      const u = best;
      if (u.isRepeat) pending.splice(pending.indexOf(u), 1);
      else {
        u.left -= SLOT;
        u.sessions += 1;
        if (u.repeat && u.sessions === 1) pending.push({ ...u, key: u.key + ':r', isRepeat: true, after: cur + SLOT + 90 });
      }
      const total = Math.ceil(u.minutes / SLOT);
      slots.push({
        kind: 'study', start: cur, end: cur + SLOT, todoId: u.todoId, subId: u.subId, subject: u.subject, title: u.title, label: u.label,
        part: u.isRepeat ? 'repeat2' : (total > 1 ? u.sessions + '/' + total : ''), deadline: u.deadline, repeat: u.repeat,
      });
      used += SLOT; cur += SLOT; streak += 1; prevKey = u.key;
    }
  }
  while (slots.length && slots[slots.length - 1].kind === 'break') slots.pop();
  return { date, slots: slots.map((s, i) => ({ ...s, id: 'p' + i })), check: checkDeadlines(state, date, slots, opts) };
}

// 締切に間に合うかを調べる。今日の計画に入らなかった分を、締切までの日の空き時間で足りるか見る
export function checkDeadlines(state, date, slots, opts = {}) {
  const cap = state.settings.dailyStudyMax ?? 240;
  const need = new Map();
  for (const u of studyUnits(state, date)) {
    if (!u.deadline) continue;
    const cur = need.get(u.todoId) || { todoId: u.todoId, title: u.title, subject: u.subject, deadline: u.deadline, min: 0 };
    cur.min += u.minutes;
    need.set(u.todoId, cur);
  }
  for (const s of slots) if (s.kind === 'study' && s.part !== 'repeat2' && need.has(s.todoId)) need.get(s.todoId).min -= (s.end - s.start);
  const list = [...need.values()].filter((x) => x.min > 0).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const issues = [];
  const capCache = {};
  const capOf = (d) => {
    if (capCache[d] == null) {
      const fm = freeOn(state, d, { ...opts }).reduce((a, [s, e]) => a + (e - s), 0);
      capCache[d] = Math.min(cap, Math.floor(fm * 0.7));
    }
    return capCache[d];
  };
  let cumNeed = 0;
  for (const x of list) {
    cumNeed += x.min;
    let capSum = 0;
    for (let d = addDays(date, 1); d <= x.deadline; d = addDays(d, 1)) capSum += capOf(d);
    if (x.deadline <= date || cumNeed > capSum) issues.push({ ...x, short: Math.max(x.min, cumNeed - capSum) });
  }
  return { ok: issues.length === 0, issues };
}

// ---------- 予定側の提案 ----------
export const ANCHORS = [
  { anchor: 'wake', base: 0.8, dur: 10, at: (r) => r.wake + 10 },
  { anchor: 'breakfast', base: 0.45, dur: 10, at: (r) => r.breakfast + 25 },
  { anchor: 'lunch', base: 0.7, dur: 10, at: (r) => r.lunch + 45 },
  { anchor: 'dinner', base: 0.55, dur: 15, at: (r) => r.dinner + 50 },
  { anchor: 'sleep', base: 0.9, dur: 15, at: (r) => r.sleep - 25 },
];

function isFree(state, date, s, e, opts) {
  return freeOn(state, date, { ...opts, today: '0000-00-00', windDown: 0 }).some(([fs, fe]) => s >= fs && e <= fe);
}

// くり返して覚えるもの（期限なしでもよい）を、起床・食事・就寝の前後に分けて毎日入れる
export function proposeHabit(state, todo, opts = {}) {
  const date = opts.date || addDays(todayStr(), 1);
  const r = rhythm(state, date);
  const mw = modelWeight(state, 'habit');
  const cands = [];
  for (const a of ANCHORS) {
    const start = Math.round(a.at(r) / 5) * 5;
    const end = start + a.dur;
    if (!isFree(state, date, start, end, opts)) continue;
    const ctx = { date, start, dur: a.dur, kind: 'habit', repeat: true, urgencyDays: null, taskKey: todo.id };
    cands.push({ ...a, start, end, score: a.base + mw * (predict(state, ctx) - 0.5), ctx });
  }
  const pick = cands.sort((x, y) => y.score - x.score).slice(0, 3).sort((x, y) => x.start - y.start);
  return { todoId: todo.id, title: todo.title, slots: pick.map(({ anchor, start, end, dur, ctx }) => ({ anchor, start, end, dur, ctx })) };
}

// 期限のあるもの（または期限なしの1回きりのもの）を、間に合う空き時間に入れる。
// opts.reserved に、ほかの提案ですでに使う時間を渡すと、そこには重ねない。
export function proposeTask(state, todo, opts = {}) {
  const t0 = opts.today || todayStr();
  const dur = Math.max(10, todo.estimateMin || 30);
  const last = todo.due || addDays(t0, 6);
  const mw = modelWeight(state, 'task');
  const out = [];
  for (let d = t0, i = 0; d <= last && i < 21; d = addDays(d, 1), i++) {
    const r = rhythm(state, d);
    for (const [fs, fe] of freeOn(state, d, opts)) {
      if (fe - fs < dur) continue;
      const start = fs;
      const end = start + dur;
      const ctx = { date: d, start, dur, kind: 'task', repeat: false, urgencyDays: todo.due ? dayDiff(d, todo.due) : null, taskKey: todo.id };
      let score = 1 - 0.08 * i;
      if (todo.due && d < todo.due) score += 0.3;          // 期限の当日より前を優先
      if (end > r.sleep - 60) score -= 0.5;                 // 寝る直前は避ける
      if (start >= 21 * 60) score -= 0.15;                  // 夜遅くは少し下げる
      score += Math.min(fe - fs, 120) / 600;               // まとまった空きを優先
      score += mw * (predict(state, ctx) - 0.5);
      out.push({ date: d, start, end, dur, gap: fe - fs, score, ctx, ...neighbors(state, d, fs, fe) });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const seen = new Set();
  return out.filter((c) => (seen.has(c.date) ? false : (seen.add(c.date), true))).slice(0, opts.n || 4);
}

function neighbors(state, date, fs, fe) {
  const evs = eventsOn(state, date).filter((e) => !e.allDay);
  const near = (a, b) => Math.abs(a - b) <= AFTER_EVENT + 10;
  const before = evs.filter((e) => near(isOvernight(e) ? 1440 : toMin(e.end), fs)).pop();
  const after = evs.find((e) => near(toMin(e.start), fe));
  return { before: before ? before.title : null, after: after ? after.title : null };
}

export { toHM };
