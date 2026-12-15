// 日付と時刻のユーティリティ。日付は 'YYYY-MM-DD'、時刻は 'HH:MM'、内部の計算は0時からの分で行う。

export const pad = (n) => String(n).padStart(2, '0');

export function toMin(hm) {
  if (!hm) return 0;
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function toHM(min) {
  const m = Math.max(0, Math.round(min));
  return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
}

export function ymd(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function parseYMD(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today() {
  return ymd(new Date());
}

export function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function addDays(s, n) {
  const d = parseYMD(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function dayDiff(a, b) {
  // b - a（日数）
  return Math.round((parseYMD(b) - parseYMD(a)) / 86400000);
}

export function weekday(s) {
  return parseYMD(s).getDay(); // 0=日
}

export function startOfWeek(s, weekStart = 1) {
  const wd = weekday(s);
  const diff = (wd - weekStart + 7) % 7;
  return addDays(s, -diff);
}

export function monthGrid(year, month, weekStart = 1) {
  // month: 0-11。週の始まりから並べた日付の配列（5週か6週）
  const first = ymd(new Date(year, month, 1));
  const start = startOfWeek(first, weekStart);
  const last = new Date(year, month + 1, 0).getDate();
  const cells = [];
  let cur = start;
  const total = Math.ceil((dayDiff(start, first) + last) / 7) * 7;
  for (let i = 0; i < total; i++) {
    cells.push(cur);
    cur = addDays(cur, 1);
  }
  return cells;
}

// 区間 [s, e) の配列を整える
export function mergeIntervals(list) {
  const a = list.filter((x) => x[1] > x[0]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const iv of a) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

export function subtractIntervals(base, busy) {
  let free = [[base[0], base[1]]];
  for (const [bs, be] of mergeIntervals(busy)) {
    const next = [];
    for (const [fs, fe] of free) {
      if (be <= fs || bs >= fe) next.push([fs, fe]);
      else {
        if (bs > fs) next.push([fs, bs]);
        if (be < fe) next.push([be, fe]);
      }
    }
    free = next;
  }
  return free;
}
