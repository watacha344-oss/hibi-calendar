// 通知とリマインダー。プッシュ用のサーバーは使わないので、アプリを開いている間（と閉じてすぐ）に
// 1分ごとに確かめて、Service Worker から通知を出す。
import { eventsOn } from './ai.js';
import { today, nowMin, toMin } from './time.js';

export async function requestPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return await Notification.requestPermission();
}

async function show(title, body, tag) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
    else new Notification(title, { body, tag });
  } catch (e) { /* 通知できない環境 */ }
}

export function check(state, save) {
  if (!state.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const d = today();
  const now = nowMin();
  const sent = state.notified[d] || (state.notified[d] = []);
  const items = [];
  for (const e of eventsOn(state, d)) {
    if (e.allDay || e.notify == null || e.notify < 0) continue;
    items.push({ key: 'e' + e.id, at: toMin(e.start) - e.notify, title: e.title, body: e.start + (e.place ? '・' + e.place : '') });
  }
  for (const b of state.studyPlan) {
    if (b.date !== d || b.kind !== 'study' || b.done) continue;
    items.push({ key: 'p' + b.id, at: toMin(b.start), title: (b.subject ? b.subject + ' ' : '') + (b.label || b.title), body: b.start + '〜' + b.end });
  }
  let changed = false;
  for (const it of items) {
    if (sent.includes(it.key)) continue;
    if (now >= it.at && now - it.at <= 15) {
      show(it.title, it.body, it.key);
      sent.push(it.key);
      changed = true;
    }
  }
  for (const k of Object.keys(state.notified)) if (k < d) { delete state.notified[k]; changed = true; }
  if (changed) save();
}
