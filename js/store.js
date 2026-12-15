// 端末の中にデータを保存する。予定やToDoは localStorage、背景の写真は IndexedDB。
import { today, addDays } from './time.js';

const KEY = 'hibi.v1';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function defaults() {
  return {
    version: 1,
    settings: {
      theme: 'light', lang: 'ja', weekStart: 1, glass: 72, notify: false,
      account: '', examDays: 7, dailyStudyMax: 240, onboarded: false, hasBg: false, fullscreen: false,
      rhythm: { wake: '06:40', breakfast: '07:00', lunch: '12:30', dinner: '19:30', sleep: '23:30' },
    },
    events: [], todos: [], exams: [], studyPlan: [],
    ai: { w: {}, stats: {}, updates: 0 },
    notified: {},
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw);
    const base = defaults();
    return { ...base, ...d, settings: { ...base.settings, ...d.settings, rhythm: { ...base.settings.rhythm, ...(d.settings || {}).rhythm } }, ai: { ...base.ai, ...d.ai } };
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

// ---------- 使い方を見るためのサンプル ----------
export function sample(state) {
  const t = today();
  const d = (n) => addDays(t, n);
  const ev = (title, date, start, end, extra = {}) => ({ id: uid(), title, date, start, end, allDay: false, place: '', repeat: 'none', notify: -1, kind: 'plan', ...extra });
  state.events.push(
    ev('学校', d(0), '08:30', '15:30', { repeat: 'weekdays', notify: 0 }),
    ev('部活', d(0), '16:00', '18:00', { place: '体育館', repeat: 'weekly' }),
    ev('塾', d(0), '19:00', '21:00', { place: '駅前校舎', repeat: 'weekly' }),
    ev('歯医者', d(-1), '17:00', '17:40'),
    ev('囲碁教室', d(4), '10:00', '12:00'),
    ev('クリスマス会', d(10), '13:00', '16:00'),
  );
  const sub = (title, done = false) => ({ id: uid(), title, done });
  state.todos.push(
    { id: uid(), title: '洗濯機を回す', area: 'plan', due: d(0), done: false, estimateMin: 20, subs: [sub('乾燥機の中身を出す', true)] },
    { id: uid(), title: '荷物を送る', area: 'plan', due: d(1), done: false, estimateMin: 20, subs: [sub('梱包する', true), sub('送り状を書く')] },
    { id: uid(), title: '年賀状を書く', area: 'plan', due: d(10), done: false, estimateMin: 60, subs: [sub('住所を確認する'), sub('書く'), sub('ポストに出す')] },
    { id: uid(), title: 'IELTSの単語', area: 'plan', due: null, done: false, estimateMin: 10, repeat: true, subs: [] },
    { id: uid(), title: 'ワーク 第1〜3章', area: 'study', subject: '物理', due: d(3), done: false, estimateMin: 60, subs: [sub('第1章', true), sub('第2章'), sub('第3章')] },
    { id: uid(), title: '公式まとめ', area: 'study', subject: '物理', due: d(1), done: true, estimateMin: 30, subs: [] },
    { id: uid(), title: '過去問', area: 'study', subject: '数学', due: d(1), done: false, estimateMin: 30, subs: [sub('大問1', true), sub('大問2'), sub('大問3')] },
    { id: uid(), title: '単語50語', area: 'study', subject: '英語', due: d(5), done: false, estimateMin: 30, repeat: true, subs: [sub('1回目', true), sub('2回目')] },
  );
  state.exams.push(
    { id: uid(), subject: '数学', date: d(2) },
    { id: uid(), subject: '物理', date: d(3) },
    { id: uid(), subject: '英語', date: d(6) },
  );
  return state;
}
