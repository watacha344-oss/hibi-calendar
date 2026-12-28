// 端末の中にデータを保存する。予定やToDoは localStorage、背景の写真は IndexedDB。
import { today, addDays } from './time.js';

const KEY = 'hibi.v1';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function defaults() {
  return {
    version: 1,
    settings: {
      theme: 'light', lang: 'ja', weekStart: 1, glass: 72, notify: false,
      account: '', dailyStudyMax: 240, onboarded: false, hasBg: false, fullscreen: false, rhythmWeekend: null,
      rhythm: { wake: '06:40', breakfast: '07:00', lunch: '12:30', dinner: '19:30', sleep: '23:30' },
    },
    events: [], todos: [], exams: [], studyPlan: [],
    ai: { w: {}, stats: {}, updates: 0 },
    notified: {},
  };
}

// ---------- 取り込みデータの検証（XSS対策） ----------
// id・日付・時刻は描画時に属性へそのまま書き出されるため、ここで厳格に検証する。
// 正規の値（uid は英数字、日付は YYYY-MM-DD、時刻は HH:MM）はそのまま通り、
// 相互参照（todoId・subId）も保たれる。悪性な値を持つ要素だけが取り除かれる。
const RE_ID = /^[a-z0-9]+$/i;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_TIME = /^\d{2}:\d{2}$/;
const vId = (v) => (typeof v === 'string' && RE_ID.test(v) ? v : null);
const vDate = (v) => (typeof v === 'string' && RE_DATE.test(v) ? v : null);
const vTime = (v, def) => (typeof v === 'string' && RE_TIME.test(v) ? v : def);
function vRhythm(r, def) {
  if (!r || typeof r !== 'object') return { ...def };
  return { wake: vTime(r.wake, def.wake), breakfast: vTime(r.breakfast, def.breakfast), lunch: vTime(r.lunch, def.lunch), dinner: vTime(r.dinner, def.dinner), sleep: vTime(r.sleep, def.sleep) };
}
function sanitize(state) {
  const def = defaults();
  const arr = (v) => (Array.isArray(v) ? v : []);
  state.events = arr(state.events)
    .filter((e) => e && typeof e === 'object' && vId(e.id) && vDate(e.date))
    .map((e) => {
      const o = { ...e, id: vId(e.id), date: vDate(e.date), start: vTime(e.start, '00:00'), end: vTime(e.end, '23:59') };
      o.endDate = vDate(o.endDate) || undefined;
      o.until = vDate(o.until) || undefined;
      if (Array.isArray(o.except)) o.except = o.except.filter(vDate); else delete o.except;
      if (o.todoId != null) o.todoId = vId(o.todoId) || undefined;
      return o;
    });
  state.todos = arr(state.todos)
    .filter((t) => t && typeof t === 'object' && vId(t.id))
    .map((t) => {
      const o = { ...t, id: vId(t.id), due: vDate(t.due) };
      o.area = o.area === 'study' ? 'study' : 'plan';
      o.subs = arr(o.subs).filter((s) => s && typeof s === 'object' && vId(s.id)).map((s) => ({ ...s, id: vId(s.id) }));
      return o;
    });
  state.exams = arr(state.exams)
    .filter((x) => x && typeof x === 'object' && vId(x.id) && vDate(x.date))
    .map((x) => ({ ...x, id: vId(x.id), date: vDate(x.date) }));
  state.studyPlan = arr(state.studyPlan)
    .filter((b) => b && typeof b === 'object' && vId(b.id) && vDate(b.date))
    .map((b) => {
      const o = { ...b, id: vId(b.id), date: vDate(b.date), start: vTime(b.start, '00:00'), end: vTime(b.end, '23:59') };
      if (o.todoId != null) o.todoId = vId(o.todoId) || undefined;
      if (o.subId != null) o.subId = vId(o.subId) || undefined;
      return o;
    });
  if (state.settings && typeof state.settings === 'object') {
    const s = state.settings, ds = def.settings;
    const vNum = (v, dv, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dv; };
    // 属性やテキストへそのまま出る数値・列挙・真偽値もここで矯正する。
    s.glass = vNum(s.glass, ds.glass, 0, 100);
    s.weekStart = (s.weekStart === 0 || s.weekStart === 1) ? s.weekStart : ds.weekStart;
    s.dailyStudyMax = vNum(s.dailyStudyMax, ds.dailyStudyMax, 0, 1440);
    s.theme = s.theme === 'dark' ? 'dark' : 'light';
    s.lang = s.lang === 'en' ? 'en' : 'ja';
    for (const k of ['notify', 'onboarded', 'hasBg', 'fullscreen']) s[k] = !!s[k];
    if (typeof s.account !== 'string') s.account = '';
    s.rhythm = vRhythm(s.rhythm, ds.rhythm);
    s.rhythmWeekend = s.rhythmWeekend ? vRhythm(s.rhythmWeekend, ds.rhythm) : null;
  }
  if (state.ai && typeof state.ai === 'object') {
    state.ai.updates = Number(state.ai.updates) || 0; // t() はエスケープしないため数値に固定
  }
  return state;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw);
    const base = defaults();
    return sanitize({ ...base, ...d, settings: { ...base.settings, ...d.settings, rhythm: { ...base.settings.rhythm, ...(d.settings || {}).rhythm } }, ai: { ...base.ai, ...d.ai } });
  } catch (e) {
    return defaults();
  }
}

export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 容量不足など */ }
}

export function reset() {
  localStorage.removeItem(KEY);
}

// ---------- 背景の写真 ----------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('hibi', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function saveBg(blob) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('files', 'readwrite');
    if (blob) tx.objectStore('files').put(blob, 'bg'); else tx.objectStore('files').delete('bg');
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function loadBg() {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction('files').objectStore('files').get('bg');
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    });
  } catch (e) { return null; }
}

// ---------- バックアップ（すべてのデータを1つのファイルに） ----------
export function backup(state) {
  return JSON.stringify({ app: 'hibi', version: 1, savedAt: new Date().toISOString(), data: state }, null, 1);
}
export function restore(text) {
  const j = JSON.parse(text);
  if (!j || j.app !== 'hibi' || !j.data || !Array.isArray(j.data.events)) throw new Error('not a hibi backup');
  const base = defaults();
  const d = j.data;
  return sanitize({ ...base, ...d, settings: { ...base.settings, ...d.settings, rhythm: { ...base.settings.rhythm, ...(d.settings || {}).rhythm } }, ai: { ...base.ai, ...d.ai } });
}

// ---------- 使い方を見るためのサンプル ----------
const NAMES = {
  ja: { school: '学校', club: '部活', cram: '塾', gym: '体育館', station: '駅前校舎', dentist: '歯医者', go: '囲碁教室', party: 'クリスマス会', finals: '期末試験',
    laundry: '洗濯機を回す', dryer: '乾燥機の中身を出す', parcel: '荷物を送る', pack: '梱包する', label: '送り状を書く', cards: '年賀状を書く', address: '住所を確認する', write: '書く', post: 'ポストに出す',
    ielts: 'IELTSの単語', workbook: 'ワーク 第1〜3章', ch1: '第1章', ch2: '第2章', ch3: '第3章', formulas: '公式まとめ', past: '過去問', q1: '大問1', q2: '大問2', q3: '大問3', words: '単語50語', r1: '1回目', r2: '2回目',
    phys: '物理', math: '数学', eng: '英語' },
  en: { school: 'School', club: 'Club', cram: 'Cram school', gym: 'Gym', station: 'Station campus', dentist: 'Dentist', go: 'Go class', party: 'Christmas party', finals: 'Finals',
    laundry: 'Do the laundry', dryer: 'Empty the dryer', parcel: 'Send the parcel', pack: 'Pack it', label: 'Fill in the label', cards: 'Write New Year cards', address: 'Check addresses', write: 'Write', post: 'Post them',
    ielts: 'IELTS vocabulary', workbook: 'Workbook ch. 1–3', ch1: 'Ch. 1', ch2: 'Ch. 2', ch3: 'Ch. 3', formulas: 'Formula sheet', past: 'Past paper', q1: 'Q1', q2: 'Q2', q3: 'Q3', words: '50 words', r1: 'Round 1', r2: 'Round 2',
    phys: 'Physics', math: 'Math', eng: 'English' },
};
export function sample(state) {
  const N = NAMES[state.settings.lang === 'en' ? 'en' : 'ja'];
  const t = today();
  const d = (n) => addDays(t, n);
  const ev = (title, date, start, end, extra = {}) => ({ id: uid(), title, date, start, end, allDay: false, place: '', repeat: 'none', notify: -1, kind: 'plan', ...extra });
  state.events.push(
    ev(N.school, d(0), '08:30', '15:30', { repeat: 'weekdays' }),
    ev(N.club, d(0), '16:00', '18:00', { place: N.gym, repeat: 'weekly' }),
    ev(N.cram, d(0), '19:00', '21:00', { place: N.station, repeat: 'weekly' }),
    ev(N.dentist, d(-1), '17:00', '17:40'),
    ev(N.go, d(4), '10:00', '12:00'),
    ev(N.party, d(10), '13:00', '16:00'),
    ev(N.finals, d(2), '00:00', '23:59', { allDay: true, endDate: d(3) }),
  );
  const sub = (title, done = false) => ({ id: uid(), title, done });
  state.todos.push(
    { id: uid(), title: N.laundry, area: 'plan', due: d(0), done: false, estimateMin: 20, subs: [sub(N.dryer, true)] },
    { id: uid(), title: N.parcel, area: 'plan', due: d(1), done: false, estimateMin: 20, subs: [sub(N.pack, true), sub(N.label)] },
    { id: uid(), title: N.cards, area: 'plan', due: d(10), done: false, estimateMin: 60, subs: [sub(N.address), sub(N.write), sub(N.post)] },
    { id: uid(), title: N.ielts, area: 'plan', due: null, done: false, estimateMin: 10, repeat: true, subs: [] },
    { id: uid(), title: N.workbook, area: 'study', subject: N.phys, due: d(3), done: false, estimateMin: 60, subs: [sub(N.ch1, true), sub(N.ch2), sub(N.ch3)] },
    { id: uid(), title: N.formulas, area: 'study', subject: N.phys, due: d(1), done: true, estimateMin: 30, subs: [] },
    { id: uid(), title: N.past, area: 'study', subject: N.math, due: d(1), done: false, estimateMin: 30, subs: [sub(N.q1, true), sub(N.q2), sub(N.q3)] },
    { id: uid(), title: N.words, area: 'study', subject: N.eng, due: d(5), done: false, estimateMin: 30, repeat: true, subs: [sub(N.r1, true), sub(N.r2)] },
  );
  state.exams.push(
    { id: uid(), subject: N.math, date: d(2) },
    { id: uid(), subject: N.phys, date: d(3) },
    { id: uid(), subject: N.eng, date: d(6) },
  );
  return state;
}
