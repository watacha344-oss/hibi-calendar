// ICS（iCalendar）の書き出しと読み込み。GoogleカレンダーのAPIは使わず、ファイルで受け渡しする。
import { uid } from './store.js';

const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const unesc = (s) => s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
const dt = (date, hm) => date.replace(/-/g, '') + (hm ? 'T' + hm.replace(':', '') + '00' : '');

function fold(line) {
  const out = [];
  let s = line;
  while (new TextEncoder().encode(s).length > 74) {
    let n = 60;
    out.push(s.slice(0, n));
    s = ' ' + s.slice(n);
  }
  out.push(s);
  return out.join('\r\n');
}

const RR = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' };

export function exportICS(state) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hibi//JA', 'CALSCALE:GREGORIAN'];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const add = (e) => {
    L.push('BEGIN:VEVENT', 'UID:' + e.id + '@hibi', 'DTSTAMP:' + stamp);
    if (e.allDay) {
      L.push('DTSTART;VALUE=DATE:' + dt(e.date));
    } else {
      L.push('DTSTART:' + dt(e.date, e.start), 'DTEND:' + dt(e.date, e.end));
    }
    L.push(fold('SUMMARY:' + esc(e.title)));
    if (e.place) L.push(fold('LOCATION:' + esc(e.place)));
    if (RR[e.repeat]) L.push('RRULE:' + RR[e.repeat] + (e.until ? ';UNTIL=' + dt(e.until) : ''));
    L.push('END:VEVENT');
  };
  state.events.forEach(add);
  state.studyPlan.filter((b) => b.kind === 'study').forEach((b) => add({ id: b.id, title: b.title + (b.label ? ' ' + b.label : ''), date: b.date, start: b.start, end: b.end }));
  L.push('END:VCALENDAR');
  return L.join('\r\n');
}

export function parseICS(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let cur = null;
  const val = (l) => l.slice(l.indexOf(':') + 1);
  // 数値形式を厳格に検証する（不正な日付・時刻はそのまま属性へ出さない）。
  const toDate = (v) => (/^\d{8}/.test(v) ? v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8) : null);
  const toTime = (v) => (/^\d{8}T\d{4}/.test(v) ? v.slice(9, 11) + ':' + v.slice(11, 13) : null);
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') cur = { id: uid(), title: '', place: '', repeat: 'none', notify: -1, kind: 'plan', allDay: false };
    else if (l === 'END:VEVENT' && cur) {
      if (cur.date) {
        if (!cur.start) { cur.allDay = true; cur.start = '00:00'; cur.end = '23:59'; }
        if (!cur.end) cur.end = cur.start;
        out.push(cur);
      }
      cur = null;
    } else if (cur) {
      const key = l.split(/[;:]/)[0];
      const v = val(l);
      if (key === 'SUMMARY') cur.title = unesc(v);
      else if (key === 'LOCATION') cur.place = unesc(v);
      else if (key === 'DTSTART') { cur.date = toDate(v); cur.start = toTime(v); if (/Z$/.test(v)) utcFix(cur, v, 'start'); }
      else if (key === 'DTEND') { cur.end = toTime(v); if (/Z$/.test(v)) utcFix(cur, v, 'end'); }
      else if (key === 'RRULE') {
        if (/FREQ=DAILY/.test(v)) cur.repeat = 'daily';
        else if (/BYDAY=MO,TU,WE,TH,FR/.test(v)) cur.repeat = 'weekdays';
        else if (/FREQ=WEEKLY/.test(v)) cur.repeat = 'weekly';
        else if (/FREQ=MONTHLY/.test(v)) cur.repeat = 'monthly';
        const u = v.match(/UNTIL=(\d{8})/);
        if (u) cur.until = toDate(u[1]);
      }
    }
  }
  return out;
}

function utcFix(e, v, which) {
  const d = new Date(Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(9, 11), +v.slice(11, 13)));
  const p = (n) => String(n).padStart(2, '0');
  if (which === 'start') e.date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  e[which] = p(d.getHours()) + ':' + p(d.getMinutes());
}
