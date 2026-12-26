import * as AI from './ai.js';
import * as Store from './store.js';
import * as T from './time.js';
import * as N from './notify.js';
import { t, setLang, getLang } from './i18n.js';
import { exportICS, parseICS } from './ics.js';

const uid = Store.uid;
let S = Store.load();
let ver = 0; // データが変わるたびに増やす（AIの提案の計算をむだにくり返さないため）
const persist = () => { ver++; Store.save(S); };
const TODAY = () => T.today();

const ui = {
  tab: 0, prevTab: 0, sched: 'month', study: 'week', todo: 'plan', ai: 'plan',
  month: TODAY().slice(0, 8) + '01', day: TODAY(), week: TODAY(), sday: TODAY(),
  showDone: false, selDay: null, segAnim: null, draft: null, aiDate: null, swapFrom: null, proposals: {}, propCache: null,
};

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- アイコン（線1.7〜1.8、24の枠） ----------
const sv = (d, w = 18, sw = 1.8) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  menu: sv('<path d="M4 7h16M4 12h11M4 17h16"/>', 20),
  left: sv('<path d="M15 6l-6 6 6 6"/>'), right: sv('<path d="M9 6l6 6-6 6"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>', 22, 2), close: sv('<path d="M6 6l12 12M18 6L6 18"/>'),
  pen: sv('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 18, 1.7),
  check: sv('<path d="M4 12l5 5L20 6"/>', 14, 2.4),
  grip: '<svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="4" r="1.4"/><circle cx="10" cy="4" r="1.4"/><circle cx="4" cy="9" r="1.4"/><circle cx="10" cy="9" r="1.4"/><circle cx="4" cy="14" r="1.4"/><circle cx="10" cy="14" r="1.4"/></g></svg>',
  alert: sv('<path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/>', 14, 2.2),
};
const TAB_ICONS = [
  sv('<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17"/><g class="cal-ring"><path d="M8.5 3v4M15.5 3v4"/></g><circle class="cal-dot" cx="8.5" cy="14.5" r="1.6" fill="currentColor" stroke="none"/><path class="cal-fold" d="M15 20.5c.4-2.6 2.6-4.8 5.5-5.5"/>', 26, 1.7),
  sv('<path d="M12 7c-2-1.6-5-2.2-8.5-2v13c3.5-.2 6.5.4 8.5 2"/><path d="M12 7c2-1.6 5-2.2 8.5-2v13c-3.5-.2-6.5.4-8.5 2"/><path d="M12 7v13"/><path class="book-page" d="M12 7c1.6-1.1 3.8-1.6 6.5-1.6v11.5c-2.7 0-4.9.5-6.5 1.6"/>', 26, 1.7),
  sv('<rect x="3.5" y="4.5" width="7" height="7" rx="2"/><path class="todo-check" d="M5.2 8.2l1.6 1.6 2.6-3"/><path class="todo-line" d="M13.5 8h7"/><g class="todo-row2"><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M13.5 17h7"/></g>', 26, 1.7),
  sv('<path d="M12 5a5.5 5.5 0 0 0-3.3 9.9c.55.45.8 1 .8 1.6V18h5v-1.5c0-.6.25-1.15.8-1.6A5.5 5.5 0 0 0 12 5Z"/><path d="M10 20.8h4"/><path class="bar1" d="M10.3 9.5h3.4"/><path class="bar2" d="M10.8 12h2.4"/><path class="rays" d="M12 1.2v1.6M4 4.2l1.1 1.1M20 4.2l-1.1 1.1M1.6 10.5h1.6M20.8 10.5h1.6"/>', 26, 1.7),
];

// ---------- 表記（日付・時刻・長さは1つの書き方にそろえる） ----------
const wdName = (d) => t('wd')[T.weekday(d)];
const md = (d) => (getLang() === 'en' ? `${wdName(d)} ${+d.slice(5, 7)}/${+d.slice(8)}` : `${+d.slice(5, 7)}/${+d.slice(8)}（${wdName(d)}）`);
const mdShort = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const monName = (m) => (getLang() === 'en' ? t('month_name')[m].slice(0, 3) : t('month_name')[m]);
const relDay = (d) => (d === TODAY() ? t('today') : md(d));
const hm = (m) => T.toHM(m);
function fmtDur(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  if (!h) return t('dur_m', { m });
  return m ? t('dur_hm', { h, m }) : t('dur_h', { h });
}
function timeRange(e) {
  if (e.allDay) return AI.isMultiDay(e) ? `${t('all_day')}・${mdShort(e.date)}〜${mdShort(e.endDate)}` : t('all_day');
  return AI.isOvernight(e) ? `${e.start}〜${t('next_day')}${e.end}` : `${e.start}〜${e.end}`;
}

// ---------- 部品 ----------
function header(title, right = '') {
  return `<div class="hdr"><button class="icon-btn glass" data-act="menu" aria-label="${t('menu_open')}">${I.menu}</button><h1>${esc(title)}</h1>${right}</div>`;
}
function seg(key, opts, cur, full = false) {
  return `<div class="seg glass has-ind${full ? ' full' : ''}" role="tablist" data-seg="${key}"><span class="sind" aria-hidden="true"><i></i></span>${opts.map(([v, l]) => `<button role="tab" aria-selected="${v === cur}" data-act="seg" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
}
const navs = (a, b, la, lb) => `<div class="navs"><button class="round glass" data-act="${a}" aria-label="${la}">${I.left}</button><button class="round glass" data-act="${b}" aria-label="${lb}">${I.right}</button></div>`;
const fab = (act, label) => `<button class="fab" data-act="${act}" aria-label="${label}" title="${label}">${I.plus}</button>`;
const todayBtn = (act, isNow) => `<button class="btn-pill glass" data-act="${act}" ${isNow ? 'aria-disabled="true"' : ''}>${t('today')}</button>`;
const bar = (ratio) => `<div class="bar"><i style="transform:scaleX(${Math.max(0, Math.min(1, ratio)).toFixed(3)})"></i></div>`;
function dateHead(d, extra, prev, next, todayAct) {
  return `<div class="datehead"><div class="f1"><span class="fs40 dot">${+d.slice(8)}</span><span class="fs15 w5">${t('wd_long')[T.weekday(d)]}</span><span class="fs13 muted">${monName(+d.slice(5, 7) - 1)}</span>${extra || ''}</div>${todayAct ? todayBtn(todayAct, d === TODAY()) : ''}${prev ? navs(prev, next, t('prev_day'), t('next_day')) : ''}</div>`;
}

// ---------- 予定：月 ----------
function viewMonth() {
  const m0 = T.parseYMD(ui.month);
  const ws = S.settings.weekStart;
  const cells = T.monthGrid(m0.getFullYear(), m0.getMonth(), ws);
  const rows = cells.length / 7;
  const wd = Array.from({ length: 7 }, (_, i) => t('wd')[(ws + i) % 7]);
  const today = TODAY();
  const examsBy = {};
  for (const x of S.exams) (examsBy[x.date] ||= []).push(x);
  const rowH = (fullH - 320) / rows; // 320 はカレンダーのマス以外の高さ
  const max = Math.max(1, Math.min(3, Math.floor((rowH - 29) / 22))); // 1マスに、つぶれずに入る行の数
  const grid = cells.map((d, idx) => {
    const out = d.slice(0, 7) !== ui.month.slice(0, 7);
    const w = T.weekday(d);
    const col = idx % 7;
    const evs = AI.eventsOn(S, d).filter((e) => e.kind !== 'habit');
    const chips = [];
    for (const e of evs) {
      if (AI.isMultiDay(e)) {
        // 週の中では1本の帯にする。帯の始まりのマスだけに描き、続きのマスは場所だけ空ける
        if (d === e.date || col === 0) {
          const n = Math.min(T.dayDiff(d, e.endDate), 6 - col) + 1;
          const endsHere = T.dayDiff(d, e.endDate) <= 6 - col;
          chips.push(`<span class="chip span${d === e.date ? ' s' : ''}${endsHere ? ' e' : ''}" style="width:calc(${n * 100}% + ${4 * (n - 1)}px)">${esc(e.title)}</span>`);
        } else chips.push('<span class="chip span ph" aria-hidden="true"></span>');
      } else chips.push(`<span class="chip">${esc(e.title)}</span>`);
    }
    for (const x of examsBy[d] || []) chips.push(`<span class="chip x">${esc(x.subject)}</span>`);
    const over = chips.length > max;
    const fit = over && max > 1 ? max - 1 : max; // 「+n」も1行ぶんとして数える。1行しか入らないときは日付の横に出す
    const more = over ? `+${chips.length - fit}` : '';
    const roomy = chips.length && !over && !chips.some((c) => c.includes('chip span')) && rowH - 29 >= chips.length * 28;
    const shown = chips.slice(0, fit).join('') + (more && max > 1 ? `<span class="chip more">${more}</span>` : '');
    return `<button class="cell${out ? ' out' : ''}${w === 0 || w === 6 ? ' we' : ''}${d === today ? ' today' : ''}${d === ui.selDay ? ' sel' : ''}${roomy ? ' roomy' : ''}" data-act="cell" data-d="${d}" aria-label="${md(d)}"><span class="n">${+d.slice(8)}</span>${more && max === 1 ? `<small class="nmore">${more}</small>` : ''}${shown}</button>`;
  }).join('');
  const isNow = ui.month.slice(0, 7) === today.slice(0, 7);
  return {
    fill: true,
    html: header(t('tab_sched'), seg('sched', [['month', t('month')], ['day', t('day')]], 'month')) +
      `<div class="datehead"><div class="f1 nowrap"><span class="fs40 dot">${+ui.month.slice(5, 7)}</span><span class="fs15 w5">${getLang() === 'en' ? monName(+ui.month.slice(5, 7) - 1) : '月'}</span><span class="fs13 muted">${ui.month.slice(0, 4)}</span></div>
       ${todayBtn('m-today', isNow)}</div>
       <div class="glass month grow"><div class="wdays">${wd.map((x) => `<span>${x}</span>`).join('')}</div>
       <div class="mgrid" style="grid-template-rows:repeat(${rows},minmax(0,1fr))">${grid}</div>
       <div class="legend"><span><i></i>${t('legend_plan')}</span><span><i class="span"></i>${t('legend_span')}</span><span><i class="x"></i>${t('legend_exam')}</span></div></div>`,
    after: fab('ev-new', t('add_event')),
  };
}

// ---------- 予定：日 ----------
const HW = 80, H0 = 6, H1 = 24;
function viewDay() {
  const d = ui.day;
  const ws = T.startOfWeek(d, S.settings.weekStart);
  const strip = Array.from({ length: 7 }, (_, i) => {
    const x = T.addDays(ws, i);
    const has = AI.eventsOn(S, x).length > 0;
    return `<button data-act="d-pick" data-d="${x}" ${x === d ? 'aria-current="date"' : ''} aria-label="${md(x)}"><span>${wdName(x)}</span><b>${+x.slice(8)}</b>${has ? '<i class="mk"></i>' : '<i></i>'}</button>`;
  }).join('');
  const evs = AI.eventsOn(S, d);
  const carried = AI.carriedOver(S, d);
  const now = d === TODAY() ? T.nowMin() : -1;
  const items = [
    ...carried.map((e) => ({ e, s: 0, en: T.toMin(e.end) })),
    ...evs.filter((e) => !e.allDay).map((e) => ({ e, s: T.toMin(e.start), en: AI.isOvernight(e) ? 1440 : Math.max(T.toMin(e.end), T.toMin(e.start) + 15) })),
  ].sort((a, b) => a.s - b.s);
  const lanes = [];
  for (const it of items) {
    let lane = 0;
    while (lanes[lane] && lanes[lane] > it.s) lane++;
    lanes[lane] = it.en;
    it.lane = lane;
  }
  const nl = Math.max(1, lanes.length);
  const lh = Math.floor(88 / nl);
  const x = (m) => (Math.max(m, H0 * 60) / 60 - H0) * HW;
  const nowX = now > H0 * 60 ? x(now) : null;
  // 今の時刻の札と重なる目盛りの文字は出さない
  const ticks = Array.from({ length: H1 - H0 }, (_, i) => {
    const tx = i * HW;
    const hide = nowX != null && tx < nowX + 30 && tx + 40 > nowX - 22;
    return `<span class="vline" style="left:${tx}px"></span>${hide ? '' : `<span class="tick" style="left:${tx}px">${T.pad(H0 + i)}:00</span>`}`;
  }).join('');
  const tl = items.filter((it) => it.en > H0 * 60).map(({ e, s, en, lane }) => {
    const live = now >= s && now < en;
    return `<button class="blk${live ? ' now' : ''}" data-act="ev-open" data-id="${e.id}" data-d="${d}" style="left:${x(s) + 2}px;width:${Math.max(44, x(en) - x(s) - 4)}px;top:${36 + lane * lh}px;height:${lh - 4}px"><span class="stick"><b>${esc(e.title)}</b><small>${timeRange(e)}</small></span></button>`;
  }).join('');
  let nowHtml = '';
  if (nowX != null) {
    const nx = nowX;
    nowHtml = `<span class="nowline" style="left:${nx}px"></span><span class="nowtag" style="left:${nx - 18}px">${hm(now)}</span>`;
  }
  const first = items.find((it) => it.en > H0 * 60);
  const scrollTo = now > 0 ? Math.max(0, x(now) - HW) : (first ? Math.max(0, x(first.s) - HW / 2) : 2 * HW);
  const all = [...carried, ...evs];
  const list = all.length ? all.map((e) => `<button class="lrow" data-act="ev-open" data-id="${e.id}" data-d="${d}"><span class="tm">${carried.includes(e) ? `〜${e.end}` : (e.allDay ? t('all_day') : e.start)}</span><span class="tt ell">${esc(e.title)}</span><span class="pl ell">${esc(e.place || (AI.isMultiDay(e) ? `〜${mdShort(e.endDate)}` : ''))}</span></button>`).join('') : `<div class="empty">${t('no_events')}</div>`;
  return {
    html: header(t('tab_sched'), seg('sched', [['month', t('month')], ['day', t('day')]], 'day')) + dateHead(d, '', '', '', 'd-today') +
      `<div class="wstrip glass">${strip}</div>
       <div class="glass tlcard"><div class="hscroll" data-k="daytl" data-scroll="${Math.round(scrollTo)}"><div class="tl" style="width:${(H1 - H0) * HW}px;height:128px">${ticks}${tl}${nowHtml}</div></div></div>
       <div class="label"><span>${t('day_events')}</span><span>${t('n_items', { n: all.length })}</span></div>
       <div class="glass pad-x list">${list}</div>`,
    after: fab('ev-new', t('add_event')),
  };
}

// ---------- 勉強：週 ----------
function subjectProgress(subject) {
  let a = 0, b = 0;
  for (const td of S.todos.filter((x) => x.area === 'study' && x.subject === subject)) {
    const subs = td.subs || [];
    if (subs.length) { b += subs.length; a += subs.filter((s) => s.done || td.done).length; } else { b += 1; a += td.done ? 1 : 0; }
  }
  return b ? a / b : 0;
}
const blockMin = (b) => T.toMin(b.end) - T.toMin(b.start);
function viewStudyWeek() {
  const ws = T.startOfWeek(ui.week, S.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => T.addDays(ws, i));
  const today = TODAY();
  const x = AI.nextExam(S, today);
  let wkAll = 0, wkDone = 0;
  const cols = days.map((d) => {
    const blocks = S.studyPlan.filter((b) => b.date === d && b.kind === 'study');
    blocks.forEach((b) => { wkAll += blockMin(b); if (b.done) wkDone += blockMin(b); });
    const groups = {};
    for (const b of blocks) {
      const k = b.todoId + ':' + (b.subId || '') + (b.part === 'repeat2' ? 'r' : '');
      (groups[k] ||= { title: (b.subject ? b.subject + ' ' : '') + (b.label || b.title), min: 0, done: true, rep: b.part === 'repeat2' });
      groups[k].min += blockMin(b);
      groups[k].done = groups[k].done && !!b.done;
    }
    const ex = S.exams.filter((e) => e.date === d).map((e) => `<div class="fitem x"><b>${esc(e.subject)}</b><small>${t('exam')}</small></div>`);
    const items = Object.values(groups).map((g) => `<div class="fitem${g.done ? ' d' : ''}"><b>${esc(g.title)}${g.rep ? ' ' + t('repeat2') : ''}</b><small>${fmtDur(g.min)}</small></div>`);
    const dues = blocks.length ? [] : S.todos.filter((td) => td.area === 'study' && !td.done && td.due === d).map((td) => `<div class="fitem"><b>${esc(td.subject + ' ' + td.title)}</b><small>${t('due')}</small></div>`);
    const all = [...ex, ...items, ...dues];
    const tag = d === today ? t('is_today') : (d < today && blocks.length && blocks.every((b) => b.done) ? t('done') : '');
    return `<button class="fcol${d === today ? ' today' : ''}" data-act="sd-open" data-d="${d}"><div class="fh"><span class="dot">${+d.slice(8)}</span><span class="fs13 w5">${wdName(d)}</span><span class="tag">${tag}</span></div>${all.join('') || `<div class="fnone">${t('nothing')}</div>`}</button>`;
  }).join('');
  const examCard = x ? `<div class="glass pad f15"><div class="fs13 sub">${t('exam_until', { s: esc(x.subject) })}</div>
      <div class="row mt8" style="gap:4px;align-items:baseline"><span class="fs56 dot">${T.dayDiff(today, x.date)}</span><span class="fs15 w5">${t('days')}</span></div>
      <div class="mt16">${bar(subjectProgress(x.subject))}</div><div class="hint mt8">${t('done_ratio', { p: Math.round(subjectProgress(x.subject) * 100) })}</div></div>`
    : `<button class="glass pad f15" data-act="exam-new"><div class="fs13 sub">${t('no_exam')}</div><div class="fs15 w7 mt8">${t('add_exam')}</div></button>`;
  const exams = AI.upcomingExams(S, today);
  const examRow = exams.length ? `<div class="examrow"><span class="fs13 w5">${t('exams')}</span>${exams.map((e) => `<span class="examchip">${esc(e.subject)}<span class="sub">${md(e.date)}</span></span>`).join('')}<button class="btn-pill glass" data-act="exam-new">${t('edit_exams')}</button></div>` : '';
  return {
    html: header(t('tab_study'), seg('study', [['week', t('week')], ['day', t('day')]], 'week')) +
      `<div class="cols stretch">${examCard}
        <div class="glass pad f1 col" style="justify-content:space-between"><div class="fs13 sub">${t('week_study')}</div>
        <div><div class="fs22 w7">${fmtDur(wkDone)}</div><div class="hint mt8">${t('planned', { d: fmtDur(wkAll) })}</div></div></div></div>
       ${examRow}
       <div class="between"><div class="fs17 w7">${mdShort(days[0])}〜${mdShort(days[6])}</div>${navs('w-prev', 'w-next', t('prev_week'), t('next_week'))}</div>
       <div class="glass flowcard" style="margin-top:-8px"><div class="hscroll" style="flex:1" data-k="flow" data-scroll="${Math.max(0, (days.indexOf(today) - 0.3) * 148)}"><div class="flow">${cols}</div></div></div>`,
    after: fab('exam-new', t('add_exam')),
  };
}

// ---------- 勉強：1日 ----------
function unitName(s) {
  const main = (s.subject ? s.subject + ' ' : '') + (s.label || s.title || '');
  const part = s.part === 'repeat2' ? t('repeat2') : (s.part || '');
  return [main, [s.label ? s.title : '', part].filter(Boolean).join(' ')];
}
function viewStudyDay() {
  const d = ui.sday;
  const blocks = S.studyPlan.filter((b) => b.date === d).sort((a, b) => a.start.localeCompare(b.start));
  const head = header(t('tab_study'), seg('study', [['week', t('week')], ['day', t('day')]], 'day')) + dateHead(d, '', 'sd-prev', 'sd-next', 'sd-today');
  if (!blocks.length) {
    return { html: head + `<div class="glass pad"><div class="empty">${t('no_plan')}<button class="btn primary" data-act="go-ai">${t('make_plan')}</button></div></div>`, after: fab('exam-new', t('add_exam')) };
  }
  const now = d === TODAY() ? T.nowMin() : -1;
  const studies = blocks.filter((b) => b.kind === 'study');
  const cur = studies.find((b) => !b.done && T.toMin(b.end) > now) || null;
  const isNow = cur && now >= T.toMin(cur.start);
  const curCard = cur ? `<div class="glass pad row"><div class="f1"><div class="fs13 sub">${t(isNow ? 'now_slot' : 'next_slot', { a: cur.start, b: cur.end })}</div><div class="fs17 w7 mt4">${esc(unitName(cur)[0])} <span class="fs13 w4 sub">${esc(unitName(cur)[1])}</span></div></div><button class="btn sm primary" data-act="slot-done" data-id="${cur.id}">${t('mark_done')}</button></div>` : '';
  const SW = 112;
  let x = 0;
  const tlh = blocks.map((b) => {
    const cls = b.kind === 'break' ? 'rest' : (b.done ? 'done' : (cur && b.id === cur.id ? 'now' : ''));
    const w = b.kind === 'break' ? 56 : SW - 6;
    const [a, sub] = b.kind === 'break' ? [t('break'), fmtDur(blockMin(b))] : unitName(b);
    const h = `<span class="tick" style="left:${x}px">${b.start}</span><button class="blk ${cls}" data-act="slot-toggle" data-id="${b.id}" style="left:${x}px;top:24px;width:${w}px;height:120px"><span class="stick"><b>${esc(a)}</b><small>${esc(sub)}</small></span></button>`;
    x += w + 6;
    return h;
  }).join('');
  const bySub = {};
  for (const b of studies) { const k = b.subject || b.title; (bySub[k] ||= { done: 0, all: 0 }); bySub[k].all += blockMin(b); if (b.done) bySub[k].done += blockMin(b); }
  const bars = Object.entries(bySub).map(([k, v]) => `<div class="sbar"><b>${esc(k)}</b>${bar(v.done / v.all)}<small>${v.done} / ${fmtDur(v.all)}</small></div>`).join('');
  const leftMin = studies.filter((b) => !b.done).reduce((a, b) => a + blockMin(b), 0);
  const curIdx = cur ? blocks.findIndex((b) => b.id === cur.id) : 0;
  return {
    html: head + curCard +
      `<div class="glass tlcard"><div class="hscroll" data-k="studytl" data-scroll="${Math.max(0, curIdx - 1) * SW}"><div class="tl" style="width:${x}px;height:144px">${tlh}</div></div></div>
       <div class="cols stretch"><div class="glass f15 pad-m"><div class="fs13 sub" style="margin-bottom:4px">${t('subjects_today')}</div>${bars}</div>
       <div class="glass f1 pad-m col" style="justify-content:space-between"><div class="fs13 sub">${t('left')}</div><div><div class="fs22 w7">${fmtDur(leftMin)}</div><div class="hint mt8">${t('excl_break')}</div></div></div></div>`,
    after: fab('exam-new', t('add_exam')),
  };
}

// ---------- ToDo ----------
function subCount(td) { const s = td.subs || []; return s.length ? `${s.filter((x) => x.done).length}/${s.length}` : ''; }
const dueText = (td, short) => (td.due ? (td.due === TODAY() ? t('today') : short ? mdShort(td.due) : md(td.due)) : t('no_due'));
function todoRows(td, compact = false) {
  const subs = (td.subs || []).length ? `<div class="subs">${td.subs.map((s) => `<label class="srow${s.done || td.done ? ' is-done' : ''}"><span class="hit"><input type="checkbox" data-chg="sub" data-id="${td.id}" data-sub="${s.id}" ${s.done ? 'checked' : ''} aria-label="${esc(s.title)}"></span><span>${esc(s.title)}</span></label>`).join('')}</div>` : '';
  const body = compact
    ? `<span class="tt"><span>${esc(td.title)}</span><small>${dueText(td, true)}</small></span>`
    : `<span class="tt">${esc(td.title)}</span><span class="cnt">${subCount(td)}</span><span class="du">${dueText(td)}</span>`;
  return `<div class="trow${td.done ? ' is-done' : ''}"><label class="hit"><input type="checkbox" data-chg="todo" data-id="${td.id}" ${td.done ? 'checked' : ''} aria-label="${esc(td.title)}"></label>
    <button class="tbody" data-act="todo-open" data-id="${td.id}" aria-label="${t('edit_todo')}：${esc(td.title)}">${body}<span class="chev">${I.right}</span></button></div>${subs}`;
}
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
function viewTodo() {
  const head = header(t('tab_todo')) + seg('todo', [['plan', t('plan_area')], ['study', t('study_area')]], ui.todo, true);
  if (ui.todo === 'plan') {
    const all = S.todos.filter((x) => x.area === 'plan').sort(byDue);
    const open = all.filter((x) => !x.done), done = all.filter((x) => x.done);
    const list = [...open, ...(ui.showDone ? done : [])];
    return {
      html: head + `<div class="label"><span>${t('by_due')}</span><span>${t('n_items', { n: open.length })}</span></div>
        <div class="glass pad-x">${list.map((x) => todoRows(x)).join('') || `<div class="empty">${t('empty_todo')}</div>`}</div>
        ${done.length ? `<button class="btn sm glass" style="align-self:flex-start" data-act="toggle-done">${ui.showDone ? t('hide_done') : t('show_done', { n: done.length })}</button>` : ''}`,
      after: fab('todo-new', t('add_todo')),
    };
  }
  const study = S.todos.filter((x) => x.area === 'study');
  const subjects = [...new Set(study.map((x) => x.subject || '—'))];
  const examOf = (s) => AI.upcomingExams(S).find((x) => x.subject === s);
  subjects.sort((a, b) => ((examOf(a) || {}).date || '9999').localeCompare((examOf(b) || {}).date || '9999'));
  const card = (s, half) => {
    const ex = examOf(s);
    const tds = study.filter((x) => (x.subject || '—') === s).sort((a, b) => (a.done - b.done) || byDue(a, b));
    return `<div class="glass subjcard${half ? ' half f1' : ''}"><div class="subjhead"><b>${esc(s)}</b><span>${ex ? t('exam_on', { d: md(ex.date) }) : ''}</span></div>${tds.map((x) => todoRows(x, half)).join('')}</div>`;
  };
  let body = '';
  if (!subjects.length) body = `<div class="glass pad-x"><div class="empty">${t('empty_todo')}</div></div>`;
  else {
    body += card(subjects[0], false);
    for (let i = 1; i < subjects.length; i += 2) body += `<div class="cols">${card(subjects[i], true)}${subjects[i + 1] ? card(subjects[i + 1], true) : '<div class="f1"></div>'}</div>`;
  }
  return { html: head + body, after: fab('todo-new', t('add_todo')) };
}

// ---------- AI提案：勉強 ----------
function aiDefaultDate() {
  const today = TODAY();
  return T.nowMin() > 17 * 60 ? T.addDays(today, 1) : today;
}
function ensureDraft() {
  if (!ui.aiDate) ui.aiDate = aiDefaultDate();
  if (!ui.draft || ui.draft.date !== ui.aiDate) {
    const p = AI.buildStudyDay(S, ui.aiDate);
    ui.draft = { date: ui.aiDate, slots: p.slots, orig: JSON.parse(JSON.stringify(p.slots)), check: p.check };
  }
}
function slotTitle(s) {
  if (s.kind === 'break') return [t('break'), fmtDur(s.end - s.start)];
  if (s.kind === 'empty') return ['—', ''];
  return unitName(s);
}
const statusLine = (check) => (check.ok ? `<span class="status">${I.check}${t('ai_ok')}</span>` : `<span class="status ng">${I.alert}${t('ai_ng')}</span>`);
function viewAiStudy() {
  const today = TODAY();
  if (!S.todos.some((x) => x.area === 'study' && !x.done)) {
    return `<div class="glass pad"><div class="empty">${t('ai_none_study')}<button class="btn primary" data-act="todo-new-study">${t('add_todo')}</button></div></div>`;
  }
  ensureDraft();
  const dr = ui.draft;
  const ex = AI.nextExam(S, dr.date);
  const issues = dr.check.ok ? '' : `<div class="hint" style="margin-top:-12px">${dr.check.issues.map((i) => t('short_by', { t: esc((i.subject ? i.subject + ' ' : '') + i.title), m: fmtDur(i.short) })).join('・')}</div>`;
  const rows = dr.slots.length ? dr.slots.map((s, i) => {
    const [a, b] = slotTitle(s);
    return `<div class="prow${s.kind !== 'study' ? ' rest' : ''}${ui.swapFrom === i ? ' sel' : ''}" data-i="${i}">
      <button class="grip" data-grip="${i}" aria-label="${t('drag_handle', { t: hm(s.start) })}">${I.grip}</button>
      <span class="tm">${hm(s.start)}</span><span class="tt">${esc(a)}<small>${esc(b)}</small></span>
      <button class="pen" data-act="slot-edit" data-i="${i}" aria-label="${t('edit_slot', { t: hm(s.start) })}">${I.pen}</button></div>`;
  }).join('') : `<div class="empty">${t('nothing')}</div>`;
  const canPrev = dr.date > today, lastDay = [T.addDays(today, 30), ...S.exams.map((x) => x.date)].sort().pop(), canNext = dr.date < lastDay;
  return `<div class="row" style="margin-top:-4px;flex-wrap:wrap">${statusLine(dr.check)}<span class="fs13 sub">${ex ? t('exam_in', { s: esc(ex.subject), n: T.dayDiff(today, ex.date) }) : ''}</span></div>${issues}
    <div class="glass plan grow" style="margin-top:-8px;overflow-y:auto">
      <div class="between" style="padding:0 8px"><span class="fs17 w7">${t('plan_of', { d: md(dr.date) })}</span>
        <span class="navs"><button class="round" data-act="ai-prev" ${canPrev ? '' : 'disabled'} aria-label="${t('prev_day')}">${I.left}</button><button class="round" data-act="ai-next" ${canNext ? '' : 'disabled'} aria-label="${t('next_day')}">${I.right}</button></span></div>
      <p class="fs12 sub" style="padding:0 8px 8px">${ui.swapFrom != null ? t('swap_pick') : t('ai_hint')}</p>
      <div id="plan-rows">${rows}</div></div>
    <div class="btn-row"><button class="btn glass" data-act="ai-remake">${t('remake')}</button><button class="btn primary" data-act="ai-apply">${t('apply_plan')}</button></div>`;
}

// ---------- AI提案：予定 ----------
function habitTaken(td) { return S.events.some((e) => e.todoId === td.id && e.kind === 'habit'); }
function taskTaken(td) { return S.events.some((e) => e.todoId === td.id && e.kind === 'todo' && e.date >= TODAY()); }
function whyText(c) {
  if (c.before && c.after) return t('why_between', { a: esc(c.before), b: esc(c.after) });
  if (c.before) return t('why_after', { a: esc(c.before) });
  if (c.after) return t('why_before', { b: esc(c.after) });
  return t('why_free', { n: c.gap });
}
// 提案はデータが変わったときだけ計算し直す。提案どうしが同じ時間に重ならないよう、順に時間を押さえていく
function planProposals() {
  const key = ver + '|' + TODAY() + '|' + Math.floor(T.nowMin() / 10);
  if (ui.propCache && ui.propCache.key === key) return ui.propCache.data;
  const todos = S.todos.filter((x) => x.area === 'plan' && !x.done);
  const habits = todos.filter((x) => x.repeat && !habitTaken(x)).slice(0, 2);
  const tasks = todos.filter((x) => !x.repeat && !taskTaken(x)).sort(byDue).slice(0, 4);
  const reserved = [];
  const data = { habits: [], tasks: [] };
  for (const td of habits) {
    const p = AI.proposeHabit(S, td, { reserved });
    if (!p.slots.length) continue;
    data.habits.push({ td, p });
    for (const s of p.slots) reserved.push({ date: '*', start: s.start, end: s.end });
  }
  for (const td of tasks) {
    const cands = AI.proposeTask(S, td, { reserved });
    if (!cands.length) continue;
    data.tasks.push({ td, cands });
    reserved.push({ date: cands[0].date, start: cands[0].start, end: cands[0].end });
  }
  ui.propCache = { key, data };
  return data;
}
function viewAiPlan() {
  const r = S.settings.rhythm;
  const rh = `<div class="rhythm glass">${[['wake', r.wake], ['lunch', r.lunch], ['dinner', r.dinner], ['sleep', r.sleep]].map(([k, v]) => `<div><small>${t(k)}</small><b>${v}</b></div>`).join('')}<button class="round" data-act="rhythm-edit" aria-label="${t('edit_rhythm')}">${I.pen}</button></div>`;
  const { habits, tasks } = planProposals();
  ui.proposals = {};
  let out = rh;
  for (const { td, p } of habits) {
    ui.proposals['h' + td.id] = p;
    out += `<div class="glass pad-m"><div class="between" style="align-items:baseline"><span class="fs17 w7">${esc(td.title)}</span><span class="hint">${td.due ? t('due') + ' ' + md(td.due) : t('daily')}</span></div>
      <div class="mt8">${p.slots.map((s) => `<div class="hrow"><span class="dot">${hm(s.start)}</span><span>${t('a_' + s.anchor)}</span><span class="fs13 sub">${fmtDur(s.dur)}</span></div>`).join('')}</div>
      <p class="fs13 sub" style="margin:8px 0 12px;line-height:1.6">${t('habit_why')}</p>
      <div class="btn-row"><button class="btn soft sm" data-act="habit-edit" data-id="${td.id}">${t('change_time')}</button><button class="btn primary sm" data-act="habit-add" data-id="${td.id}">${t('add_daily')}</button></div></div>`;
  }
  const minis = tasks.map(({ td, cands }) => {
    ui.proposals['t' + td.id] = cands;
    const c = cands[0];
    return `<div class="glass mini f1"><div><div class="fs15 w7" style="line-height:1.4">${esc(td.title)}</div><div class="hint">${td.due ? t('due') + ' ' + md(td.due) : t('no_due')}</div></div>
      <div class="fs15 w5">${relDay(c.date)} ${hm(c.start)}〜${hm(c.end)}</div><div class="why">${whyText(c)}</div>
      <div class="row" style="gap:8px"><button class="btn primary sm f1" data-act="task-add" data-id="${td.id}">${t('put_in')}</button><button class="round" style="background:var(--chip)" data-act="task-alt" data-id="${td.id}" aria-label="${t('other_times')}">${I.pen}</button></div></div>`;
  });
  for (let i = 0; i < minis.length; i += 2) out += `<div class="cols stretch">${minis[i]}${minis[i + 1] || '<div class="f1"></div>'}</div>`;
  if (!habits.length && !minis.length) out += `<div class="glass pad"><div class="empty">${t('ai_none_plan')}<button class="btn primary" data-act="todo-new-plan">${t('add_todo')}</button></div></div>`;
  return out;
}
function viewAi() {
  const head = header(t('tab_ai')) + seg('ai', [['plan', t('plan_area')], ['study', t('study_area')]], ui.ai, true);
  if (ui.ai === 'study') return { fill: true, html: head + viewAiStudy() };
  return { html: head + viewAiPlan() };
}

// ---------- はじめの設定 ----------
function viewOnboarding() {
  const r = S.settings.rhythm;
  const rows = ['wake', 'breakfast', 'lunch', 'dinner', 'sleep'].map((k) => `<label class="trow-in"><span>${t(k)}</span><input type="time" name="${k}" value="${r[k]}" aria-label="${t(k)}"></label>`).join('');
  return `<form class="view onb" id="onb"><div class="fs13 muted">${t('onb_kicker')}</div><h1>${t('onb_title')}</h1><p class="lead">${t('onb_body')}</p>
    <div class="glass pad-x">${rows}</div>
    <label class="check"><input type="checkbox" name="sample" checked>${t('onb_sample')}</label>
    <div class="col" style="margin-top:auto;gap:12px"><button class="btn primary" type="submit">${t('start_app')}</button><button class="btn" type="button" data-act="onb-later">${t('later')}</button></div></form>`;
}

// ---------- 描画 ----------
const VIEWS = [() => (ui.sched === 'month' ? viewMonth() : viewDay()), () => (ui.study === 'week' ? viewStudyWeek() : viewStudyDay()), viewTodo, viewAi];
const viewKey = () => [ui.tab, ui.sched, ui.day, ui.month, ui.study, ui.week, ui.sday, ui.todo, ui.ai, ui.draft && ui.draft.date].join('|');
let lastKey = '';
// 同じ画面を描き直すときは、縦と横のスクロールの位置を保つ
function render(anim = false) {
  const root = $('#screen');
  if (!S.settings.onboarded) {
    root.innerHTML = viewOnboarding();
    $('#tabbar').hidden = true;
    upgradeTimes(root);
    return;
  }
  $('#tabbar').hidden = false;
  if (!$('#tabbar .ind').style.width) updateTabbar(false);
  const v = VIEWS[ui.tab]();
  const html = typeof v === 'string' ? v : v.html;
  const key = viewKey();
  const same = key === lastKey && !anim;
  const keepY = same ? ($('.view', root)?.scrollTop || 0) : 0;
  const keepX = {};
  if (same) root.querySelectorAll('.hscroll[data-k]').forEach((el) => { keepX[el.dataset.k] = el.scrollLeft; });
  root.innerHTML = `<main class="view${v.fill ? ' fill' : ''}${anim ? ' slide-' + (anim === 'l' ? 'l' : 'r') : ''}">${html}</main>${v.after || ''}`;
  $('.view', root).scrollTop = keepY;
  root.querySelectorAll('.hscroll').forEach((el) => { el.scrollLeft = keepX[el.dataset.k] ?? +(el.dataset.scroll || 0); });
  lastKey = key;
  placeSegs(root);
  upgradeTimes(root);
  fitEvents(root);
}

// 長い予定の名前は、文字を小さくして黒い枠に収める。それでも入らない長さは最後を「…」にする
const pen = document.createElement('canvas').getContext('2d');
function fitEvents(root = $('#screen')) {
  // 月：1行のまま12→8.5px、足りなければ2行にして9→8px（マスに余裕があれば、枠を高くして11→8px）
  const chips = [...root.querySelectorAll('.mgrid .chip:not(.more):not(.ph)')].map((el) => ({ el, w: el.clientWidth - 6, tall: !!el.closest('.roomy') }));
  if (chips.length) pen.font = `500 12px ${getComputedStyle(chips[0].el).fontFamily}`;
  for (const { el, w, tall } of chips) {
    const len = pen.measureText(el.textContent).width / 12; // 1pxあたりの長さ
    const one = Math.min(12, Math.floor((w / len) * 2) / 2);
    const two = one < 8.5;
    el.classList.toggle('two', two);
    if (!two) { el.style.fontSize = one + 'px'; continue; }
    for (const n of tall ? [11, 10, 9, 8] : [9, 8]) { el.style.fontSize = n + 'px'; if (el.scrollHeight <= el.clientHeight) break; }
  }
  // 日：名前と時刻が入る大きさを探す。入らなければ時刻を省く（下の一覧には出ている）
  for (const blk of root.querySelectorAll('.tl .blk')) {
    const b = blk.querySelector('b'), st = blk.querySelector('.stick');
    blk.classList.toggle('tight', blk.offsetWidth < 90 || blk.offsetHeight < 60);
    blk.classList.remove('notime', 'cut');
    const fits = () => st.offsetTop + st.offsetHeight + 3 <= blk.clientHeight && st.scrollWidth <= st.clientWidth;
    const shrink = () => [13, 12, 11, 10, 9].some((n) => { b.style.fontSize = n + 'px'; return fits(); });
    if (shrink()) continue;
    blk.classList.add('notime');
    if (shrink()) continue;
    blk.classList.add('cut');
    b.style.webkitLineClamp = Math.max(1, Math.floor((blk.clientHeight - st.offsetTop) / 12)); // 9pxの1行は約12px
  }
}

// 表示を切り替える小さなタブも、下のタブと同じように黒い面がすべって伸び縮みする
function placeSegs(root) {
  const anim = ui.segAnim;
  ui.segAnim = null;
  root.querySelectorAll('.seg.has-ind').forEach((sg) => {
    const btns = [...sg.querySelectorAll('button')];
    const idx = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const ind = sg.querySelector('.sind');
    if (idx < 0 || !btns[idx].offsetWidth) return;
    const at = (b) => { ind.style.width = b.offsetWidth + 'px'; ind.style.transform = `translateX(${b.offsetLeft}px)`; };
    if (anim && anim.k === sg.dataset.seg && btns[anim.from]) {
      ind.style.transition = 'none';
      at(btns[anim.from]);
      void ind.offsetWidth;
      ind.style.transition = '';
      ind.style.setProperty('--o', idx > anim.from ? '0%' : '100%');
      ind.classList.remove('go'); void ind.offsetWidth; ind.classList.add('go');
    } else ind.style.transition = 'none';
    at(btns[idx]);
    if (!anim || anim.k !== sg.dataset.seg) { void ind.offsetWidth; ind.style.transition = ''; }
  });
}

// ---------- 時刻を選ぶ（24時間で、午前・午後をまちがえない） ----------
function upgradeTimes(root) {
  root.querySelectorAll('input[type=time]').forEach((inp) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = (inp.className ? inp.className + ' ' : '') + 'tbtn';
    if (inp.getAttribute('style')) b.setAttribute('style', inp.getAttribute('style'));
    const lab = inp.getAttribute('aria-label') || inp.closest('label')?.querySelector('span')?.textContent || '';
    b.setAttribute('aria-label', lab);
    b.textContent = inp.value || '--:--';
    b.dataset.step = Math.max(1, Math.round((+inp.getAttribute('step') || 300) / 60));
    inp.type = 'hidden';
    inp.after(b);
    b._inp = inp;
    b.addEventListener('click', () => openTimePicker(b, lab));
  });
}
// 時と分の2本のホイール。指で回して、真ん中の帯に来た数字が選ばれる
const WH = 44; // 1行の高さ
let tpBtn = null;
function openTimePicker(btn, label) {
  const inp = btn._inp;
  const tp = $('#tp');
  const [h0, m0] = (inp.value || '10:00').split(':').map(Number);
  const step = +btn.dataset.step >= 5 ? 5 : Math.max(1, +btn.dataset.step || 5);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const mins = Array.from({ length: 60 / step }, (_, i) => i * step);
  if (!mins.includes(m0)) { mins.push(m0); mins.sort((x, y) => x - y); }
  const wheel = (key, list, cur, name) => `<div class="wheel" role="spinbutton" tabindex="0" aria-label="${name}" data-w="${key}" aria-valuenow="${cur}" aria-valuetext="${T.pad(cur)}">
      <div class="wl">${list.map((v) => `<div class="wi" data-v="${v}">${T.pad(v)}</div>`).join('')}</div></div>`;
  tp.innerHTML = `<div class="tp-scrim" data-tp="no"></div><div class="tp" role="dialog" aria-modal="true" aria-label="${esc(label || t('tp_title'))}">
    <div class="fs15 w7">${esc(label || t('tp_title'))}</div>
    <div class="wheels"><span class="band" aria-hidden="true"></span>${wheel('h', hours, h0, t('tp_hour'))}<span class="colon" aria-hidden="true">:</span>${wheel('m', mins, m0, t('tp_min'))}</div>
    <div class="btn-row"><button type="button" class="btn soft" data-tp="no">${t('cancel')}</button><button type="button" class="btn primary" data-tp="ok">${t('tp_ok')}</button></div></div>`;
  const ws = [...tp.querySelectorAll('.wheel')];
  const lists = { h: hours, m: mins };
  const val = { h: h0, m: m0 };
  const mark = (w) => {
    const k = w.dataset.w;
    w.querySelectorAll('.wi').forEach((it) => it.classList.toggle('on', +it.dataset.v === val[k]));
    w.setAttribute('aria-valuenow', val[k]); w.setAttribute('aria-valuetext', T.pad(val[k]));
  };
  const go = (w, i, smooth) => {
    const list = lists[w.dataset.w];
    i = Math.max(0, Math.min(list.length - 1, i));
    val[w.dataset.w] = list[i];
    w.scrollTo({ top: i * WH, behavior: smooth ? 'smooth' : 'auto' });
    mark(w);
  };
  tpBtn = btn;
  pushOverlay();
  tp.classList.add('on');
  ws.forEach((w) => {
    go(w, lists[w.dataset.w].indexOf(val[w.dataset.w]), false);
    let tmr;
    w.addEventListener('scroll', () => {
      const i = Math.round(w.scrollTop / WH);
      const list = lists[w.dataset.w];
      const v = list[Math.max(0, Math.min(list.length - 1, i))];
      if (v !== val[w.dataset.w]) { val[w.dataset.w] = v; mark(w); }
      clearTimeout(tmr);
      tmr = setTimeout(() => go(w, Math.round(w.scrollTop / WH), true), 120);
    }, { passive: true });
    w.addEventListener('keydown', (e) => {
      const i = lists[w.dataset.w].indexOf(val[w.dataset.w]);
      const d = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
      if (d) { e.preventDefault(); go(w, i + d, true); }
      if (e.key === 'Enter') { e.preventDefault(); tp.querySelector('[data-tp=ok]').click(); }
    });
  });
  setTimeout(() => ws[0].focus({ preventScroll: true }), 40);
  tp.onclick = (e) => {
    const it = e.target.closest('.wi');
    if (it) { const w = it.closest('.wheel'); go(w, lists[w.dataset.w].indexOf(+it.dataset.v), true); return; }
    const x = e.target.closest('[data-tp]');
    if (!x) return;
    if (x.dataset.tp === 'ok') {
      inp.value = `${T.pad(val.h)}:${T.pad(val.m)}`;
      btn.textContent = inp.value;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }
    closeTimePicker();
  };
}
function closeTimePicker() {
  const tp = $('#tp');
  if (!tp.classList.contains('on')) return;
  popOverlay();
  tp.classList.remove('on');
  setTimeout(() => { if (!tp.classList.contains('on')) tp.innerHTML = ''; }, 260);
  if (tpBtn) tpBtn.focus({ preventScroll: true });
}

function buildTabbar() {
  const names = [t('tab_sched'), t('tab_study'), t('tab_todo'), t('tab_ai')];
  const tb = $('#tabbar');
  tb.setAttribute('aria-label', t('tabs_label'));
  tb.innerHTML = `<span class="ind" aria-hidden="true"><i></i></span><div class="tabs">${TAB_ICONS.map((ic, i) => `<button class="tab t${i}" role="tab" data-act="tab" data-i="${i}" aria-label="${names[i]}" title="${names[i]}" aria-selected="${i === ui.tab}">${ic}</button>`).join('')}</div>`;
  updateTabbar(false);
}
// 黒い面は transform だけで動かす（位置や幅のプロパティは動かさない）
function updateTabbar(animate) {
  const tb = $('#tabbar');
  const ind = $('.ind', tb);
  const w = tb.clientWidth;
  if (!w) return;
  const slot = (w - 12) / 4;
  ind.style.width = slot + 'px';
  if (!animate) ind.style.transition = 'none';
  ind.style.transform = `translateX(${ui.tab * slot}px)`;
  if (!animate) { void ind.offsetWidth; ind.style.transition = ''; }
  else {
    ind.style.setProperty('--o', ui.tab > ui.prevTab ? '0%' : '100%');
    ind.classList.remove('go'); void ind.offsetWidth; ind.classList.add('go');
  }
  tb.querySelectorAll('.tab').forEach((b, i) => b.setAttribute('aria-selected', String(i === ui.tab)));
}

function applyLook() {
  const st = S.settings;
  document.documentElement.dataset.theme = st.theme;
  setLang(st.lang);
  const ga = Math.max(0.04, 0.9 - st.glass * 0.006);
  document.documentElement.style.setProperty('--ga', ga.toFixed(3));
  document.documentElement.style.setProperty('--gb', (ga * 0.35).toFixed(3));
  $('meta[name="theme-color"]').setAttribute('content', st.theme === 'dark' ? '#0F0F10' : '#F4F4F3');
  if ($('#bg').style.backgroundImage) blendEdges($('#bg').style.backgroundImage.slice(5, -2));
}
async function applyBg() {
  const el = $('#bg');
  let url = 'img/bg.jpg';
  if (S.settings.hasBg) {
    const blob = await Store.loadBg();
    if (blob) url = URL.createObjectURL(blob);
  }
  el.style.backgroundImage = `url("${url}")`;
  blendEdges(url);
}
// 画面の上（ステータスバー）と下の色を、背景の写真の端の色にそろえる
function blendEdges(url) {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = 24; c.height = 48;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.filter = 'grayscale(1) blur(1px)';
      const r = img.width / img.height, vr = 24 / 48;
      let sw = img.width, sh = img.height, sx = 0, sy = 0;
      if (r > vr) { sw = img.height * vr; sx = (img.width - sw) / 2; } else { sh = img.width / vr; sy = (img.height - sh) * 0.3; }
      g.drawImage(img, sx, sy, sw, sh, 0, 0, 24, 48);
      const avg = (y) => { const d = g.getImageData(0, y, 24, 3).data; let v = 0; for (let k = 0; k < d.length; k += 4) v += d[k]; return v / (d.length / 4); };
      const dark = S.settings.theme === 'dark';
      const mix = (v) => Math.round(dark ? v * 0.36 + 8 * 0.64 : v * 0.72 + 250 * 0.28);
      const hex = (v) => '#' + v.toString(16).padStart(2, '0').repeat(3);
      const top = hex(mix(avg(0))), bot = hex(mix(avg(45)));
      $('meta[name="theme-color"]').setAttribute('content', top);
      document.documentElement.style.background = `linear-gradient(${top}, ${bot})`;
      document.body.style.background = 'transparent';
    } catch (e) { /* 読めない写真はそのまま */ }
  };
  img.src = url;
}

let toastTimer;
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" id="toast-act">${esc(action.label)}</button>` : ''}`;
  el.classList.toggle('act', !!action);
  el.classList.add('on');
  if (action) $('#toast-act').onclick = () => { el.classList.remove('on', 'act'); action.run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on', 'act'), action ? 6000 : 2600);
}

// ---------- シートとメニュー（フォーカスの移動・閉じ込め・戻し） ----------
// 端末の「戻る」では、アプリを終わらせずに開いている画面だけを閉じる（開くときに履歴を1つ積む）
let skipPop = 0, popping = false;
const pushOverlay = () => history.pushState({ hibi: 1 }, '');
const popOverlay = () => { if (!popping) { skipPop++; history.back(); } };
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop--; return; }
  popping = true;
  if ($('#tp').classList.contains('on')) closeTimePicker(); else if (layerOpen) dismissLayer();
  popping = false;
});

let lastFocus = null, layerOpen = false;
// content は HTML の文字列か、閉じたときに取っておいた要素の配列
function showLayer(content, focusSel) {
  const layer = $('#layer');
  if (!layerOpen) { lastFocus = document.activeElement; layerOpen = true; pushOverlay(); }
  if (typeof content === 'string') layer.innerHTML = content; else layer.replaceChildren(...content);
  upgradeTimes(layer);
  placeSegs(layer);
  requestAnimationFrame(() => layer.classList.add('on'));
  const target = (focusSel && $(focusSel, layer)) || $('.sheet, .drawer', layer);
  setTimeout(() => target && target.focus({ preventScroll: true }), 60);
}
function closeLayer() {
  if (!layerOpen) return;
  layerOpen = false; popOverlay();
  const layer = $('#layer');
  layer.classList.remove('on');
  setTimeout(() => { if (!layer.classList.contains('on')) layer.innerHTML = ''; }, 340);
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}
// 外側のタップ・戻る・下へのスワイプで閉じたとき、書きかけの入力は「続きを書く」で戻せる
function dismissLayer() {
  const nodes = [...$('#layer').childNodes];
  const dirty = $('#layer form')?.dataset.dirty;
  closeLayer();
  if (dirty) toast(t('draft_closed'), { label: t('draft_resume'), run: () => showLayer(nodes) });
}
function openSheet(html, onSubmit, focusSel) {
  showLayer(`<div class="scrim" data-act="close-layer"></div><form class="sheet" role="dialog" aria-modal="true" tabindex="-1" novalidate><span class="grab"></span>${html}</form>`, focusSel);
  const form = $('#layer form');
  for (const n of ['input', 'change']) form.addEventListener(n, () => { form.dataset.dirty = '1'; });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (onSubmit(new FormData(form), form) !== false) closeLayer(); });
  return form;
}
function confirmSheet({ title, note, verb, onOk }) {
  openSheet(`<h2>${title}</h2>${note ? `<p class="fs15 sub" style="line-height:1.7">${note}</p>` : ''}
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer" id="cf-cancel">${t('cancel')}</button><button class="btn danger" type="submit">${verb}</button></div>`,
  () => { onOk(); }, '#cf-cancel');
}
// 消したあと6秒間は元に戻せる
function withUndo(msg, fn) {
  const snap = JSON.stringify(S);
  fn();
  ui.draft = null;
  persist(); render();
  toast(msg, { label: t('undo'), run: () => { S = JSON.parse(snap); persist(); render(); } });
}

// 完了にしたToDoは一覧から消えるので、まちがえて押しても戻せるようにする
function doneToast(td, prev) {
  if (!td.done || JSON.parse(prev).done) return;
  toast(t('todo_done'), { label: t('undo'), run: () => {
    const cur = S.todos.find((x) => x.id === td.id);
    if (cur) { Object.assign(cur, JSON.parse(prev)); ui.draft = null; persist(); render(); }
  } });
}

// 入力のその場での確かめ。離れたときに表示し、直し始めたら消す
function validator(form, rules) {
  const show = (name, msg) => {
    const inp = form.elements[name];
    if (!inp) return;
    const field = inp.closest('.field') || inp.parentElement;
    let el = field.querySelector('.err');
    if (msg) {
      if (!el) { el = document.createElement('div'); el.className = 'err'; el.id = 'err-' + name; field.appendChild(el); }
      el.textContent = msg;
      inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', el.id);
    } else if (el) { el.remove(); inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); }
  };
  const check = (name) => { const msg = rules[name](form); show(name, msg); return !msg; };
  for (const name of Object.keys(rules)) {
    const inp = form.elements[name];
    if (!inp) continue;
    let touched = false; // まだ何も入れていない欄は、離れただけではエラーにしない
    inp.addEventListener('blur', () => { if (touched) check(name); });
    inp.addEventListener('input', () => { touched = true; show(name, null); });
  }
  return () => {
    let firstBad = null;
    for (const name of Object.keys(rules)) if (!check(name) && !firstBad) firstBad = form.elements[name];
    if (firstBad) firstBad.focus();
    return !firstBad;
  };
}

const opt = (v, l, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`;

function eventSheet(id, date, preset = {}) {
  const day0 = date || (ui.sched === 'day' ? ui.day : ui.selDay || TODAY());
  const h0 = day0 === TODAY() ? Math.min(22, Math.floor(T.nowMin() / 60) + 1) : 10; // 今日なら、次のちょうどの時刻から
  const base = { title: '', date: day0, start: hm(h0 * 60), end: hm(h0 * 60 + 60), allDay: false, endDate: '', place: '', repeat: 'none', notify: -1, ...preset };
  const e = id ? S.events.find((x) => x.id === id) : base;
  if (!e) return;
  const rep = (e.repeat || 'none') !== 'none';
  const occ = date || e.date;
  const form = openSheet(`<h2>${id ? t('edit_event') : t('add_event')}</h2>
    <label class="field"><span>${t('title')}</span><input class="inp" name="title" value="${esc(e.title)}" autocomplete="off"></label>
    <div class="frow"><label class="field"><span>${t('date')}</span><input class="inp" type="date" name="date" value="${rep && id ? occ : e.date}"></label>
      <label class="check" style="flex:none;align-self:flex-end"><input type="checkbox" name="allDay" ${e.allDay ? 'checked' : ''}>${t('all_day')}</label></div>
    <label class="field enddate" ${e.allDay ? '' : 'hidden'}><span>${t('end_date')}</span><input class="inp" type="date" name="endDate" value="${e.endDate || ''}"></label>
    <div class="frow times" ${e.allDay ? 'hidden' : ''}><label class="field"><span>${t('start')}</span><input class="inp" type="time" name="start" value="${e.start}"></label><label class="field"><span>${t('end')}</span><input class="inp" type="time" name="end" value="${e.end}"></label></div>
    <p class="hint onote" ${!e.allDay && T.toMin(e.end) < T.toMin(e.start) ? '' : 'hidden'}>${t('overnight_note')}</p>
    <label class="field"><span>${t('place')}</span><input class="inp" name="place" value="${esc(e.place || '')}" autocomplete="off"></label>
    <div class="frow"><label class="field"><span>${t('repeat')}</span><select class="inp" name="repeat">${['none', 'daily', 'weekdays', 'weekly', 'monthly'].map((r) => opt(r, t('r_' + r), e.repeat || 'none')).join('')}</select></label>
      <label class="field"><span>${t('notify_before')}</span><select class="inp" name="notify">${[[-1, 'n_off'], [0, 'n_0'], [10, 'n_10'], [30, 'n_30'], [60, 'n_60']].map(([v, k]) => opt(v, t(k), e.notify ?? -1)).join('')}</select></label></div>
    ${id && rep ? `<div class="field"><span>${t('scope')}</span><div class="grp"><label class="opt"><input type="radio" name="scope" value="one" checked><span>${t('scope_one')}</span></label><label class="opt"><input type="radio" name="scope" value="all"><span>${t('scope_all')}</span></label></div></div>` : ''}
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>
    ${id ? `<div class="btn-row">${rep ? `<button class="btn danger sm" type="button" data-act="ev-del-one" data-id="${id}" data-d="${occ}">${t('delete_this')}</button>` : ''}<button class="btn danger sm" type="button" data-act="ev-del" data-id="${id}">${rep ? t('delete_all') : t('delete')}</button></div>` : ''}`,
  (fd) => {
    if (!valid()) return false;
    const v = Object.fromEntries(fd);
    const allDay = !!v.allDay;
    const data = {
      title: v.title.trim(), date: v.date, start: allDay ? '00:00' : v.start, end: allDay ? '23:59' : v.end, allDay,
      endDate: allDay && v.endDate && v.endDate > v.date ? v.endDate : '', place: v.place.trim(), repeat: v.repeat, notify: +v.notify,
    };
    if (!id) S.events.push({ id: uid(), kind: 'plan', ...data });
    else if (rep && v.scope === 'one') {
      // この日だけ変える：くり返しからこの日を外し、1回きりの予定を作る
      (e.except ||= []).push(occ);
      S.events.push({ id: uid(), kind: e.kind || 'plan', ...data, repeat: 'none' });
    } else if (rep) Object.assign(e, data, { date: e.date });
    else Object.assign(e, data);
    persist(); render(); toast(t('saved'));
  }, id ? null : '[name=title]');
  const valid = validator(form, {
    title: (f) => (f.title.value.trim() ? '' : t('required')),
    date: (f) => (f.date.value ? '' : t('required_date')),
    end: (f) => (!f.allDay.checked && f.start.value === f.end.value ? t('time_same') : ''),
    endDate: (f) => (f.allDay.checked && f.endDate.value && f.endDate.value < f.date.value ? t('end_before') : ''),
  });
  // 新しく予定を追加するときだけ、最初に開始か終了を変えたらもう一方を30分ずらして合わせる（編集では合わせない）
  let paired = !!id;
  const before = { start: form.start.value, end: form.end.value };
  const setTime = (name, min) => {
    const v = T.toHM(((min % 1440) + 1440) % 1440);
    form[name].value = v;
    const b = form[name].nextElementSibling;
    if (b && b.classList.contains('tbtn')) b.textContent = v;
    before[name] = v;
  };
  form.addEventListener('change', (ev) => {
    const n = ev.target.name;
    if ((n === 'start' || n === 'end') && ev.target.value !== before[n]) {
      before[n] = ev.target.value;
      if (!paired) {
        paired = true;
        if (n === 'start') setTime('end', T.toMin(form.start.value) + 30);
        else setTime('start', T.toMin(form.end.value) - 30);
      }
    }
    form.querySelector('.times').hidden = form.allDay.checked;
    form.querySelector('.enddate').hidden = !form.allDay.checked;
    form.querySelector('.onote').hidden = form.allDay.checked || !(form.end.value && form.start.value && form.end.value < form.start.value);
  });
}

function todoSheet(id, area) {
  const td = id ? S.todos.find((x) => x.id === id) : { title: '', area: area || ui.todo, subject: '', due: TODAY(), estimateMin: 30, repeat: false, subs: [] };
  if (!td) return;
  const subjects = [...new Set([...S.todos.map((x) => x.subject), ...S.exams.map((x) => x.subject)].filter(Boolean))];
  const subRow = (s = { id: '', title: '' }) => `<div class="subedit"><input class="inp" name="sub" value="${esc(s.title)}" data-sid="${s.id}" aria-label="${t('subtasks')}" autocomplete="off"><button type="button" class="round" data-act="sub-del" aria-label="${t('delete')}">${I.close}</button></div>`;
  const form = openSheet(`<h2>${id ? t('edit_todo') : t('add_todo')}</h2>
    <label class="field"><span>${t('title')}</span><input class="inp" name="title" value="${esc(td.title)}" autocomplete="off"></label>
    <div class="field"><span>${t('area')}</span><div class="mseg" role="radiogroup" style="align-self:flex-start">${[['plan', t('plan_area')], ['study', t('study_area')]].map(([v, l]) => `<button type="button" role="radio" data-act="area" data-v="${v}" aria-checked="${td.area === v}">${l}</button>`).join('')}</div></div>
    <input type="hidden" name="area" value="${td.area}">
    <label class="field subj" ${td.area === 'study' ? '' : 'hidden'}><span>${t('subject')}</span><input class="inp" name="subject" list="subjlist" value="${esc(td.subject || '')}" autocomplete="off"><datalist id="subjlist">${subjects.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
    <div class="frow"><label class="field"><span>${t('due')}</span><input class="inp" type="date" name="due" value="${td.due || ''}" ${td.due ? '' : 'disabled'}></label>
      <label class="check" style="flex:none;align-self:flex-end"><input type="checkbox" name="nodue" ${td.due ? '' : 'checked'}>${t('no_due')}</label></div>
    <label class="field"><span>${t('estimate')}</span><select class="inp" name="estimateMin">${[10, 15, 20, 30, 45, 60, 90, 120].map((m) => opt(m, fmtDur(m), td.estimateMin || 30)).join('')}</select></label>
    <label class="check"><input type="checkbox" name="repeat" ${td.repeat ? 'checked' : ''}>${t('repeat_learn')}</label>
    <div class="field"><span>${t('subtasks')}</span><div class="subslist col" style="gap:8px">${(td.subs || []).map(subRow).join('')}</div>
      <button type="button" class="btn soft sm" style="align-self:flex-start" data-act="sub-add">${t('add_sub')}</button></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>
    ${id ? `<button class="btn danger sm" type="button" style="align-self:flex-start" data-act="todo-del" data-id="${id}">${t('delete')}</button>` : ''}`,
  (fd, f) => {
    if (!valid()) return false;
    const old = new Map((td.subs || []).map((s) => [s.id, s]));
    const subs = [...f.querySelectorAll('input[name=sub]')].map((inp) => ({ id: inp.dataset.sid || uid(), title: inp.value.trim(), done: old.get(inp.dataset.sid)?.done || false })).filter((s) => s.title);
    const data = { title: fd.get('title').trim(), area: fd.get('area'), subject: fd.get('area') === 'study' ? (fd.get('subject') || '').trim() : '', due: fd.get('nodue') ? null : fd.get('due') || null, estimateMin: +fd.get('estimateMin'), repeat: !!fd.get('repeat'), subs };
    if (id) Object.assign(td, data); else S.todos.push({ id: uid(), done: false, ...data });
    ui.draft = null;
    persist(); render(); toast(t('saved'));
  }, id ? null : '[name=title]');
  const valid = validator(form, { title: (f) => (f.title.value.trim() ? '' : t('required')) });
  form.nodue.addEventListener('change', () => { form.due.disabled = form.nodue.checked; if (!form.nodue.checked && !form.due.value) form.due.value = TODAY(); });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'sub-add') { form.querySelector('.subslist').insertAdjacentHTML('beforeend', subRow()); form.querySelector('.subslist .subedit:last-child input').focus(); }
    if (b.dataset.act === 'sub-del') b.closest('.subedit').remove();
    if (b.dataset.act === 'area') {
      form.area.value = b.dataset.v;
      form.querySelectorAll('[data-act=area]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      form.querySelector('.subj').hidden = b.dataset.v !== 'study';
    }
  });
}

function examSheet() {
  const list = [...S.exams].sort((a, b) => a.date.localeCompare(b.date));
  const form = openSheet(`<h2>${t('exams')}</h2>
    ${list.length ? `<div class="grp">${list.map((x) => `<div class="srw"><div class="f1"><div class="sl">${esc(x.subject)}</div><div class="ss">${md(x.date)}</div></div><button type="button" class="btn danger sm" data-act="exam-del" data-id="${x.id}">${t('delete')}</button></div>`).join('')}</div>` : ''}
    <div class="frow"><label class="field"><span>${t('subject')}</span><input class="inp" name="subject" list="subjlist2" autocomplete="off"><datalist id="subjlist2">${[...new Set(S.todos.map((x) => x.subject).filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label class="field"><span>${t('date')}</span><input class="inp" type="date" name="date" value="${T.addDays(TODAY(), 7)}"></label></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('close')}</button><button class="btn primary" type="submit">${t('add_exam')}</button></div>`,
  (fd) => {
    if (!valid()) return false;
    S.exams.push({ id: uid(), subject: fd.get('subject').trim(), date: fd.get('date') });
    ui.draft = null; ui.aiDate = null;
    persist(); render(); toast(t('saved'));
  });
  const valid = validator(form, { subject: (f) => (f.subject.value.trim() ? '' : t('required')), date: (f) => (f.date.value ? '' : t('required_date')) });
}

function rhythmSheet() {
  const wd = S.settings.rhythm, we = S.settings.rhythmWeekend;
  const pane = (p, r) => `<div class="grp" data-pane="${p}" ${p === 'we' ? 'hidden' : ''}>${['wake', 'breakfast', 'lunch', 'dinner', 'sleep'].map((k) => `<label class="trow-in"><span>${t(k)}</span><input type="time" name="${p}_${k}" value="${r[k]}" aria-label="${t(k)}"></label>`).join('')}</div>`;
  const form = openSheet(`<h2>${t('rhythm')}</h2>
    <div class="seg solid full" role="tablist">${[['wd', 'weekday_r'], ['we', 'weekend_r']].map(([v, k], i) => `<button type="button" role="tab" data-act="r-pane" data-v="${v}" aria-selected="${i === 0}">${t(k)}</button>`).join('')}</div>
    ${pane('wd', wd)}${pane('we', we || wd)}
    <label class="check"><input type="checkbox" name="same" ${we ? '' : 'checked'}>${t('same_weekend')}</label>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>`,
  (fd) => {
    const pick = (p) => Object.fromEntries(['wake', 'breakfast', 'lunch', 'dinner', 'sleep'].map((k) => [k, fd.get(p + '_' + k)]));
    S.settings.rhythm = pick('wd');
    S.settings.rhythmWeekend = fd.get('same') ? null : pick('we');
    ui.draft = null; persist(); render(); toast(t('saved'));
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=r-pane]');
    if (!b) return;
    form.querySelectorAll('[data-act=r-pane]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    form.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.v; });
    if (b.dataset.v === 'we') form.same.checked = false;
  });
}

// AIの枠を変更するシート
function slotSheet(i) {
  const dr = ui.draft;
  const s = dr.slots[i];
  const [a, b] = slotTitle(s);
  const units = AI.studyUnits(S, dr.date);
  const optsHtml = units.map((u, k) => `<label class="opt"><input type="radio" name="c" value="u${k}" ${s.todoId === u.todoId && s.subId === u.subId ? 'checked' : ''}><span>${esc(unitName(u).filter(Boolean).join('・'))}</span><small>${u.deadline ? t('due') + ' ' + md(u.deadline) : ''}</small></label>`).join('')
    + `<label class="opt"><input type="radio" name="c" value="break" ${s.kind === 'break' ? 'checked' : ''}><span>${t('make_break')}</span></label><label class="opt"><input type="radio" name="c" value="empty" ${s.kind === 'empty' ? 'checked' : ''}><span>${t('make_empty')}</span></label>`;
  const form = openSheet(`<div><div class="fs13 sub">${hm(s.start)}〜${hm(s.end)}</div><h2>${esc(a)} <span class="fs15 w5">${esc(b)}</span></h2></div>
    <div class="seg solid full" role="tablist">${[['content', 'c_content'], ['swap', 'c_swap'], ['time', 'c_time']].map(([v, k], j) => `<button type="button" role="tab" data-act="slot-mode" data-v="${v}" aria-selected="${j === 0}">${t(k)}</button>`).join('')}</div>
    <div data-pane="content">${optsHtml}</div>
    <div data-pane="swap" hidden>${dr.slots.map((x, j) => (j === i ? '' : `<label class="opt"><input type="radio" name="sw" value="${j}"><span>${hm(x.start)} ${esc(slotTitle(x)[0])}</span><small>${esc(slotTitle(x)[1])}</small></label>`)).join('')}</div>
    <div data-pane="time" hidden class="frow"><label class="field"><span>${t('start_min')}</span><input class="inp" type="time" name="st" value="${hm(s.start)}" step="300"></label>
      <label class="field"><span>${t('length')}</span><select class="inp" name="len">${[10, 20, 30, 40, 50, 60].map((m) => opt(m, fmtDur(m), s.end - s.start)).join('')}</select></label></div>
    <input type="hidden" name="mode" value="content">
    <div class="row fs13 sub" style="gap:8px" id="chk-line" role="status"></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('apply_change')}</button></div>`,
  (fd) => {
    const next = applySlotChange(i, fd, units);
    if (!next) return false;
    dr.slots = next;
    dr.check = AI.checkDeadlines(S, dr.date, next.filter((x) => x.kind !== 'empty'));
    ui.swapFrom = null;
    render();
  });
  const preview = () => {
    const next = applySlotChange(i, new FormData(form), units, true);
    const line = form.querySelector('#chk-line');
    if (!next) { line.innerHTML = I.alert + `<span>${t('time_bad')}</span>`; return; }
    const ok = AI.checkDeadlines(S, dr.date, next.filter((x) => x.kind !== 'empty')).ok;
    line.innerHTML = (ok ? I.check : I.alert) + `<span>${ok ? t('still_ok') : t('will_ng')}</span>`;
  };
  form.addEventListener('change', preview);
  form.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act=slot-mode]');
    if (!btn) return;
    form.mode.value = btn.dataset.v;
    form.querySelectorAll('[data-act=slot-mode]').forEach((x) => x.setAttribute('aria-selected', String(x === btn)));
    form.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== btn.dataset.v; });
    preview();
  });
  preview();
}

function reflow(slots, from, to, orig) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const gaps = [];
  for (let k = lo; k < hi; k++) gaps.push(orig[k + 1].start - orig[k].end);
  let cur = orig[lo].start;
  for (let k = lo; k <= hi; k++) {
    const d = slots[k].end - slots[k].start;
    slots[k].start = cur; slots[k].end = cur + d;
    cur = slots[k].end + (gaps[k - lo] || 0);
  }
  return slots;
}
function validSlots(slots, date) {
  const busy = AI.busyOn(S, date, { ignorePlan: true, noBuffer: true });
  const r = AI.rhythm(S, date);
  const live = slots.filter((x) => x.kind !== 'empty').sort((a, b) => a.start - b.start);
  for (let k = 0; k < live.length; k++) {
    const s = live[k];
    if (s.start < r.wake || s.end > r.sleep) return false;
    if (busy.some(([bs, be]) => s.start < be && s.end > bs)) return false;
    if (k && s.start < live[k - 1].end) return false;
  }
  return true;
}
function swapSlots(slots, i, j) {
  const orig = slots.map((x) => ({ ...x }));
  const next = slots.map((x) => ({ ...x }));
  const a = next[i]; next[i] = next[j]; next[j] = a;
  reflow(next, i, j, orig);
  return next;
}
function applySlotChange(i, fd, units, dry = false) {
  const dr = ui.draft;
  let next = dr.slots.map((x) => ({ ...x }));
  const mode = fd.get('mode');
  const blank = { title: '', label: '', todoId: null, subId: null, subject: '', part: '' };
  if (mode === 'content') {
    const c = fd.get('c');
    const s = next[i];
    if (c === 'break') Object.assign(s, blank, { kind: 'break' });
    else if (c === 'empty') Object.assign(s, blank, { kind: 'empty' });
    else if (c && c[0] === 'u') {
      const u = units[+c.slice(1)];
      Object.assign(s, { kind: 'study', title: u.title, label: u.label, todoId: u.todoId, subId: u.subId, subject: u.subject, part: '', deadline: u.deadline, repeat: u.repeat });
      if (s.end - s.start < 30) s.end = s.start + 30;
    }
  } else if (mode === 'swap') {
    const j = fd.get('sw');
    if (j == null) return dry ? next : null;
    next = swapSlots(next, i, +j);
  } else if (mode === 'time') {
    const st = T.toMin(fd.get('st'));
    next[i].start = st; next[i].end = st + +fd.get('len');
  }
  next.sort((a, b) => a.start - b.start);
  return validSlots(next, dr.date) ? next : null;
}

function applyPlan() {
  const dr = ui.draft;
  const live = dr.slots.filter((x) => x.kind !== 'empty');
  const key = (s) => [s.kind, s.todoId, s.subId, s.start, s.end].join('|');
  const ctxOf = (s) => ({ date: dr.date, start: s.start, dur: s.end - s.start, kind: 'study', repeat: s.repeat, subject: s.subject, urgencyDays: s.deadline ? T.dayDiff(dr.date, s.deadline) : null, sameDay: true });
  const finalKeys = new Set(live.map(key));
  let acc = 0;
  for (const o of dr.orig) {
    if (o.kind !== 'study') continue;
    const kept = finalKeys.has(key(o));
    if (kept) acc++;
    AI.learn(S, ctxOf(o), kept ? 1 : 0);
  }
  const origKeys = new Set(dr.orig.map(key));
  for (const s of live) if (s.kind === 'study' && !origKeys.has(key(s))) AI.learn(S, ctxOf(s), 1);
  AI.recordOutcome(S, 'study', acc, dr.orig.filter((o) => o.kind === 'study').length);
  S.studyPlan = S.studyPlan.filter((b) => b.date !== dr.date).concat(live.map((s) => ({
    id: uid(), date: dr.date, start: hm(s.start), end: hm(s.end), kind: s.kind, title: s.title || '', label: s.label || '',
    todoId: s.todoId || null, subId: s.subId || null, subject: s.subject || '', part: s.part || '', done: false,
  })));
  persist();
  ui.draft = null;
  ui.sday = dr.date; ui.study = 'day';
  toast(t('applied'));
  switchTab(1);
}

function habitSheet(id) {
  const td = S.todos.find((x) => x.id === id);
  const p = ui.proposals['h' + id];
  const r = AI.rhythm(S, T.addDays(TODAY(), 1));
  const chosen = new Set(p.slots.map((s) => s.anchor));
  openSheet(`<h2>${esc(td.title)}</h2>${AI.ANCHORS.map((a) => {
    const sel = p.slots.find((s) => s.anchor === a.anchor);
    const st = sel ? sel.start : Math.round(a.at(r) / 5) * 5;
    return `<div class="opt"><input type="checkbox" name="a" value="${a.anchor}" ${chosen.has(a.anchor) ? 'checked' : ''} aria-label="${t('a_' + a.anchor)}"><span>${t('a_' + a.anchor)}</span><input class="inp" style="width:120px;height:44px" type="time" name="t_${a.anchor}" value="${hm(st)}" aria-label="${t('start_min')}"><select class="inp" style="width:96px;height:44px" name="d_${a.anchor}" aria-label="${t('length')}">${[5, 10, 15, 20, 30].map((m) => opt(m, fmtDur(m), sel ? sel.dur : a.dur)).join('')}</select></div>`;
  }).join('')}
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('add_daily')}</button></div>`,
  (fd) => {
    const picks = fd.getAll('a').map((a) => ({ anchor: a, start: T.toMin(fd.get('t_' + a)), dur: +fd.get('d_' + a) }));
    if (!picks.length) return false;
    for (const s of p.slots) if (!picks.some((x) => x.anchor === s.anchor && x.start === s.start)) AI.learn(S, s.ctx, 0);
    addHabit(td, picks, p);
  });
}
function addHabit(td, picks, p) {
  const date = T.addDays(TODAY(), 1);
  for (const s of picks) {
    S.events.push({ id: uid(), kind: 'habit', todoId: td.id, title: td.title, date, start: hm(s.start), end: hm(s.start + s.dur), allDay: false, place: '', repeat: 'daily', notify: 0 });
    AI.learn(S, { date, start: s.start, dur: s.dur, kind: 'habit', repeat: true, urgencyDays: null, taskKey: td.id }, 1);
  }
  AI.recordOutcome(S, 'habit', picks.filter((x) => p.slots.some((s) => s.anchor === x.anchor && s.start === x.start)).length, p.slots.length);
  persist(); render(); toast(t('added'));
}
function addTask(td, c, cands) {
  S.events.push({ id: uid(), kind: 'todo', todoId: td.id, title: td.title, date: c.date, start: hm(c.start), end: hm(c.end), allDay: false, place: '', repeat: 'none', notify: 10 });
  for (const x of cands) AI.learn(S, x.ctx, x === c ? 1 : 0, x === c ? 0.2 : 0.08);
  AI.recordOutcome(S, 'task', c === cands[0] ? 1 : 0, 1);
  persist(); render(); toast(t('added'));
}
function taskAltSheet(id) {
  const td = S.todos.find((x) => x.id === id);
  const cands = ui.proposals['t' + id];
  openSheet(`<h2>${esc(td.title)}</h2><div class="fs13 sub" style="margin-top:-8px">${t('other_times')}</div>
    <div>${cands.map((c, k) => `<label class="opt"><input type="radio" name="k" value="${k}" ${k === 0 ? 'checked' : ''}><span>${relDay(c.date)} ${hm(c.start)}〜${hm(c.end)}</span><small>${whyText(c)}</small></label>`).join('')}</div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('put_in')}</button></div>`,
  (fd) => addTask(td, cands[+fd.get('k')], cands));
}

// ---------- 設定メニュー ----------
function drawer() {
  const st = S.settings;
  const mseg = (key, opts) => `<div class="mseg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(st[key]) === String(v)}" data-act="set" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const row = (title, right, sub = '') => `<div class="srw"><div class="f1"><div class="sl">${title}</div>${sub ? `<div class="ss">${sub}</div>` : ''}</div>${right}</div>`;
  const nav = (act, title, value = '', sub = '', inner = '') => `<${inner ? 'label' : 'button type="button"'} class="srw nav" ${inner ? '' : `data-act="${act}"`}><div class="f1"><div class="sl">${title}</div>${sub ? `<div class="ss">${sub}</div>` : ''}</div>${value ? `<span class="sv">${value}</span>` : ''}<span class="chev">${I.right}</span>${inner}</${inner ? 'label' : 'button'}>`;
  const sw = (act, on, label) => `<button type="button" class="switch" role="switch" aria-checked="${!!on}" data-act="${act}" aria-label="${label}"></button>`;
  const sec = (title, body) => `<section class="dsec"><h2>${title}</h2><div class="grp">${body}</div></section>`;
  const rh = st.rhythmWeekend ? `${st.rhythm.wake}〜${st.rhythm.sleep}／${st.rhythmWeekend.wake}〜${st.rhythmWeekend.sleep}` : `${st.rhythm.wake}〜${st.rhythm.sleep}`;
  const keepY = layerOpen ? ($('.drawer')?.scrollTop || 0) : 0; // 設定を変えて描き直しても、見ていた位置を保つ
  showLayer(`<div class="scrim" data-act="close-layer"></div><nav class="drawer" aria-label="${t('settings')}" tabindex="-1">
    <div class="dhead"><h1>${t('settings')}</h1><button class="icon-btn" style="background:var(--chip)" data-act="close-layer" aria-label="${t('menu_close')}">${I.close}</button></div>
    ${sec(t('display'),
      row(t('theme'), mseg('theme', [['light', t('light')], ['dark', t('dark')]])) +
      row(t('language'), mseg('lang', [['ja', '日本語'], ['en', 'English']])) +
      row(t('week_start'), mseg('weekStart', [[1, t('mon')], [0, t('sun')]])) +
      nav('bg-menu', t('bg_photo'), st.hasBg ? t('bg_mine') : t('bg_default')) +
      `<div class="srw col"><div class="between"><span class="sl">${t('glass')}</span><span class="sv" id="glassv">${st.glass}%</span></div><input type="range" min="0" max="100" value="${st.glass}" data-chg="glass" aria-label="${t('glass')}"></div>` +
      row(t('fullscreen'), sw('fullscreen', st.fullscreen, t('fullscreen')), t('fullscreen_sub')))}
    ${sec(t('life_study'),
      nav('rhythm-edit', t('rhythm'), rh) +
      row(t('notifications'), sw('notify', st.notify, t('notifications')), t('notify_note')))}
    ${sec(t('ics_sec'),
      `<label class="srw col"><span class="sl">${t('fav_account')}</span><input class="inp" type="email" data-chg="account" value="${esc(st.account)}" placeholder="name@gmail.com" autocomplete="email" aria-describedby="acc-note"><span class="ss" id="acc-note">${t('ics_note')}</span></label>` +
      nav('ics-export', t('ics_export'), '', t('ics_export_sub')) +
      nav('', t('ics_import'), '', t('ics_import_sub'), '<input type="file" accept=".ics,text/calendar" data-chg="ics" hidden>'))}
    ${sec(t('ai_data'),
      nav('backup-out', t('backup_out'), '', t('backup_out_sub')) +
      nav('', t('backup_in'), '', t('backup_in_sub'), '<input type="file" accept=".json,application/json" data-chg="restore" hidden>') +
      nav('ai-reset', t('ai_learn_row'), t('redo'), t('ai_learned', { n: S.ai.updates || 0 })) +
      nav('sample', t('sample_add')))}
    <div class="grp" style="margin-top:24px"><button type="button" class="danger-row" data-act="erase">${t('reset_all')}</button></div>
    <div class="dfoot">Hibi · ${t('offline_ready')}</div></nav>`);
  $('.drawer').scrollTop = keepY;
}

function bgSheet() {
  openSheet(`<h2>${t('bg_photo')}</h2><div class="grp">
    <label class="srw nav"><div class="f1"><div class="sl">${t('pick_photo')}</div></div><span class="chev">${I.right}</span><input type="file" accept="image/*" data-chg="bg" hidden></label>
    ${S.settings.hasBg ? `<button type="button" class="srw nav" data-act="bg-reset"><div class="f1"><div class="sl">${t('bg_back')}</div></div><span class="chev">${I.right}</span></button>` : ''}</div>
    <button class="btn soft" type="button" data-act="close-layer">${t('close')}</button>`, () => {});
}

function goFull() {
  const el = document.documentElement;
  if (!S.settings.fullscreen || document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

async function shareFile(file, okMsg) {
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Hibi' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(okMsg);
}
function exportFile() {
  if (S.settings.account) toast(t('export_hint', { a: S.settings.account }));
  shareFile(new File([exportICS(S)], 'hibi.ics', { type: 'text/calendar' }), t('export_dl'));
}
function backupFile() {
  shareFile(new File([Store.backup(S)], `hibi-backup-${TODAY().replace(/-/g, '')}.json`, { type: 'application/json' }), t('backup_saved'));
}

// ---------- 操作 ----------
function switchTab(i) {
  ui.prevTab = ui.tab; ui.tab = i; ui.swapFrom = null;
  updateTabbar(true);
  const tab = $('#tabbar .t' + i);
  $('#tabbar').querySelectorAll('.tab').forEach((b) => b.classList.remove('pop'));
  void tab.offsetWidth; tab.classList.add('pop');
  render(i > ui.prevTab ? 'r' : 'l');
}
const shiftMonth = (n) => { const d = T.parseYMD(ui.month); d.setMonth(d.getMonth() + n); ui.month = T.ymd(d); };
const STEP = {
  'm-prev': () => { shiftMonth(-1); render('l'); }, 'm-next': () => { shiftMonth(1); render('r'); },
  'd-prev': () => { ui.day = T.addDays(ui.day, -1); render('l'); }, 'd-next': () => { ui.day = T.addDays(ui.day, 1); render('r'); },
  'w-prev': () => { ui.week = T.addDays(ui.week, -7); render('l'); }, 'w-next': () => { ui.week = T.addDays(ui.week, 7); render('r'); },
  'sd-prev': () => { ui.sday = T.addDays(ui.sday, -1); render('l'); }, 'sd-next': () => { ui.sday = T.addDays(ui.sday, 1); render('r'); },
};
const after = (fn) => { const open = $('#layer').classList.contains('on'); if (open) closeLayer(); setTimeout(fn, open ? 360 : 0); };
const ACT = {
  ...STEP,
  tab: (el) => {
    const i = +el.dataset.i;
    if (i !== ui.tab) { switchTab(i); return; }
    // 予定のタブをもう一度押すと、月と日を切り替える
    if (i === 0 && ui.sched === 'day') { ui.sched = 'month'; ui.month = ui.day.slice(0, 8) + '01'; ui.selDay = ui.day; ui.segAnim = { k: 'sched', from: 1 }; render('l'); }
    else if (i === 0) { ui.sched = 'day'; ui.day = ui.selDay || TODAY(); ui.segAnim = { k: 'sched', from: 0 }; render('r'); }
  },
  seg: (el) => {
    if (el.getAttribute('aria-selected') === 'true') return;
    const btns = [...el.parentNode.querySelectorAll('button')];
    const from = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const dir = btns.indexOf(el) > from ? 'r' : 'l';
    ui.segAnim = { k: el.dataset.k, from };
    if (el.dataset.k === 'sched' && el.dataset.v === 'day') ui.day = ui.selDay || ui.day;
    ui[el.dataset.k] = el.dataset.v; ui.swapFrom = null; render(dir);
  },
  menu: drawer, 'close-layer': (el) => (el.classList.contains('scrim') ? dismissLayer() : closeLayer()),
  'm-today': (el) => { if (el.getAttribute('aria-disabled') === 'true') return; const back = ui.month > TODAY(); ui.month = TODAY().slice(0, 8) + '01'; render(back ? 'l' : 'r'); },
  'd-today': (el) => { if (el.getAttribute('aria-disabled') === 'true') return; const back = ui.day > TODAY(); ui.day = TODAY(); render(back ? 'l' : 'r'); },
  'sd-today': (el) => { if (el.getAttribute('aria-disabled') === 'true') return; const back = ui.sday > TODAY(); ui.sday = TODAY(); render(back ? 'l' : 'r'); },
  cell: (el) => {
    if (Date.now() - range.endedAt < 500) return;
    markSel(el.dataset.d);
    setTimeout(() => { ui.day = el.dataset.d; ui.sched = 'day'; ui.segAnim = { k: 'sched', from: 0 }; render('r'); }, 180);
  },
  'd-pick': (el) => { const back = el.dataset.d < ui.day; ui.day = el.dataset.d; render(back ? 'l' : 'r'); },
  'sd-open': (el) => { ui.sday = el.dataset.d; ui.study = 'day'; render('r'); },
  'go-ai': () => { ui.ai = 'study'; ui.aiDate = ui.sday >= TODAY() ? ui.sday : null; ui.draft = null; switchTab(3); },
  'ev-new': () => eventSheet(null, ui.sched === 'day' ? ui.day : null),
  'ev-open': (el) => eventSheet(el.dataset.id, el.dataset.d),
  'ev-del': (el) => {
    const e = S.events.find((x) => x.id === el.dataset.id);
    after(() => confirmSheet({ title: t('del_q', { t: esc(e.title) }), note: (e.repeat || 'none') !== 'none' ? t('del_rep_note') : '', verb: t('delete'),
      onOk: () => withUndo(t('deleted'), () => { S.events = S.events.filter((x) => x.id !== e.id); }) }));
  },
  'ev-del-one': (el) => {
    const e = S.events.find((x) => x.id === el.dataset.id);
    const d = el.dataset.d;
    after(() => confirmSheet({ title: t('del_q', { t: esc(e.title) + ' ' + md(d) }), note: t('del_one_note'), verb: t('delete'),
      onOk: () => withUndo(t('deleted'), () => { (e.except ||= []).push(d); }) }));
  },
  'todo-new': () => todoSheet(null), 'todo-new-plan': () => todoSheet(null, 'plan'), 'todo-new-study': () => todoSheet(null, 'study'),
  'todo-open': (el) => todoSheet(el.dataset.id),
  'todo-del': (el) => {
    const td = S.todos.find((x) => x.id === el.dataset.id);
    after(() => confirmSheet({ title: t('del_q', { t: esc(td.title) }), note: (td.subs || []).length ? t('del_sub_note') : '', verb: t('delete'),
      onOk: () => withUndo(t('deleted'), () => { S.todos = S.todos.filter((x) => x.id !== td.id); }) }));
  },
  'toggle-done': () => { ui.showDone = !ui.showDone; render(); },
  'exam-new': examSheet,
  'exam-del': (el) => {
    const x = S.exams.find((y) => y.id === el.dataset.id);
    after(() => confirmSheet({ title: t('del_q', { t: esc(x.subject + ' ' + md(x.date)) }), note: t('del_exam_note'), verb: t('delete'),
      onOk: () => withUndo(t('deleted'), () => { S.exams = S.exams.filter((y) => y.id !== x.id); ui.aiDate = null; }) }));
  },
  'slot-done': (el) => markBlock(el.dataset.id, true),
  'slot-toggle': (el) => { const b = S.studyPlan.find((x) => x.id === el.dataset.id); if (b && b.kind === 'study') markBlock(b.id, !b.done); },
  'slot-edit': (el) => slotSheet(+el.dataset.i),
  'ai-prev': () => { ui.aiDate = T.addDays(ui.draft.date, -1); ui.swapFrom = null; render('l'); },
  'ai-next': () => { ui.aiDate = T.addDays(ui.draft.date, 1); ui.swapFrom = null; render('r'); },
  'ai-remake': () => {
    for (const o of ui.draft.orig) if (o.kind === 'study') AI.learn(S, { date: ui.draft.date, start: o.start, dur: o.end - o.start, kind: 'study', repeat: o.repeat, subject: o.subject, urgencyDays: o.deadline ? T.dayDiff(ui.draft.date, o.deadline) : null, sameDay: true }, 0, 0.05);
    persist(); ui.draft = null; ui.swapFrom = null; render();
  },
  'ai-apply': applyPlan,
  'rhythm-edit': () => after(rhythmSheet),
  'habit-add': (el) => { const p = ui.proposals['h' + el.dataset.id]; addHabit(S.todos.find((x) => x.id === el.dataset.id), p.slots.map((s) => ({ anchor: s.anchor, start: s.start, dur: s.dur })), p); },
  'habit-edit': (el) => habitSheet(el.dataset.id),
  'task-add': (el) => { const c = ui.proposals['t' + el.dataset.id]; addTask(S.todos.find((x) => x.id === el.dataset.id), c[0], c); },
  'task-alt': (el) => taskAltSheet(el.dataset.id),
  'onb-later': () => { S.settings.onboarded = true; persist(); render(); },
  set: (el) => {
    const k = el.dataset.k; let v = el.dataset.v;
    if (k === 'weekStart') v = +v;
    S.settings[k] = v; persist(); applyLook();
    if (k === 'lang') buildTabbar();
    render(); drawer();
  },
  'bg-menu': () => after(bgSheet),
  'bg-reset': async () => { await Store.saveBg(null); S.settings.hasBg = false; persist(); applyBg(); closeLayer(); },
  fullscreen: () => {
    S.settings.fullscreen = !S.settings.fullscreen; persist();
    if (S.settings.fullscreen) goFull(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    drawer();
  },
  'ics-export': exportFile,
  'backup-out': backupFile,
  notify: async () => {
    if (!S.settings.notify) {
      const p = await N.requestPermission();
      if (p !== 'granted') { toast(t('notify_denied')); return; }
    }
    S.settings.notify = !S.settings.notify; persist(); drawer(); N.check(S, persist);
  },
  'ai-reset': () => after(() => confirmSheet({ title: t('ai_reset_q'), note: t('ai_learned', { n: S.ai.updates || 0 }), verb: t('redo'), onOk: () => { S.ai = { w: {}, stats: {}, updates: 0 }; persist(); toast(t('saved')); } })),
  sample: () => after(() => confirmSheet({ title: t('sample_q'), verb: t('put_in'), onOk: () => { Store.sample(S); ui.draft = null; persist(); render(); toast(t('saved')); } })),
  erase: () => after(() => confirmSheet({ title: t('erase_q'), note: t('erase_note', { e: S.events.length, t: S.todos.length, x: S.exams.length }), verb: t('erase_verb'),
    onOk: () => { Store.reset(); Store.saveBg(null); setTimeout(() => location.reload(), 400); } })),
};

function markBlock(id, done) {
  const b = S.studyPlan.find((x) => x.id === id);
  if (!b) return;
  b.done = done;
  if (b.subId) {
    const td = S.todos.find((x) => x.id === b.todoId);
    const sub = td && (td.subs || []).find((s) => s.id === b.subId);
    const rest = S.studyPlan.filter((x) => x.subId === b.subId && x.part !== 'repeat2');
    if (sub && rest.every((x) => x.done)) sub.done = done;
  }
  persist(); render();
}

let lastDrag = 0;
document.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-grip]') || (Date.now() - lastDrag < 350 && ev.target.closest('#plan-rows'))) return;
  const el = ev.target.closest('[data-act]');
  if (!el) {
    const row = ev.target.closest('.prow');
    if (row && ui.swapFrom != null) doSwap(ui.swapFrom, +row.dataset.i);
    return;
  }
  const f = ACT[el.dataset.act];
  if (f) f(el, ev);
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  const k = el.dataset.chg;
  if (!k) return;
  if (k === 'todo') {
    const td = S.todos.find((x) => x.id === el.dataset.id);
    const prev = JSON.stringify(td);
    td.done = el.checked;
    if (el.checked) (td.subs || []).forEach((s) => { s.done = true; });
    ui.draft = null; persist(); render(); doneToast(td, prev);
  } else if (k === 'sub') {
    const td = S.todos.find((x) => x.id === el.dataset.id);
    const s = td.subs.find((x) => x.id === el.dataset.sub);
    const prev = JSON.stringify(td);
    s.done = el.checked;
    td.done = td.subs.every((x) => x.done);
    ui.draft = null; persist(); render(); doneToast(td, prev);
  } else if (k === 'glass') {
    S.settings.glass = +el.value; $('#glassv').textContent = el.value + '%'; applyLook(); persist();
  } else if (k === 'account') {
    S.settings.account = el.value.trim(); persist(); toast(t('saved'));
  } else if (k === 'bg') {
    const f = el.files[0];
    if (!f) return;
    await Store.saveBg(await shrink(f)); S.settings.hasBg = true; persist(); applyBg(); closeLayer();
  } else if (k === 'ics') {
    const f = el.files[0];
    if (!f) return;
    const evs = parseICS(await f.text());
    const seen = new Set(S.events.map((e) => e.title + e.date + e.start));
    const add = evs.filter((e) => !seen.has(e.title + e.date + e.start));
    S.events.push(...add); persist(); closeLayer(); render(); toast(t('imported', { n: add.length }));
  } else if (k === 'restore') {
    const f = el.files[0];
    if (!f) return;
    let next;
    try { next = Store.restore(await f.text()); } catch (e) { toast(t('restore_bad')); return; }
    after(() => confirmSheet({ title: t('restore_q'), note: t('restore_note'), verb: t('restore_verb'),
      onOk: () => { S = next; S.settings.onboarded = true; ui.draft = null; persist(); applyLook(); buildTabbar(); render(); toast(t('restored')); } }));
  }
});
document.addEventListener('input', (ev) => { if (ev.target.dataset.chg === 'glass') { S.settings.glass = +ev.target.value; $('#glassv').textContent = ev.target.value + '%'; applyLook(); } });

// 背景の写真は端末の中で小さくしてから保存する
function shrink(file) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const max = 1400, sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => res(b || file), 'image/jpeg', 0.86);
    };
    img.onerror = () => res(file);
    img.src = URL.createObjectURL(file);
  });
}

// ---------- AIの計画の並べ替え（つまみをドラッグ） ----------
function doSwap(i, j) {
  ui.swapFrom = null;
  if (i === j || isNaN(j)) { render(); return; }
  const next = swapSlots(ui.draft.slots, i, j);
  if (!validSlots(next, ui.draft.date)) { toast(t('time_bad')); render(); return; }
  ui.draft.slots = next;
  ui.draft.check = AI.checkDeadlines(S, ui.draft.date, next.filter((x) => x.kind !== 'empty'));
  render();
}
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const g = ev.target.closest('[data-grip]');
  if (!g) return;
  const row = g.closest('.prow');
  drag = { i: +g.dataset.grip, y0: ev.clientY, row, rows: [...document.querySelectorAll('#plan-rows .prow')], h: row.offsetHeight, moved: false, target: +g.dataset.grip };
  g.setPointerCapture(ev.pointerId);
});
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dy = ev.clientY - drag.y0;
  if (Math.abs(dy) > 6) drag.moved = true;
  if (!drag.moved) return;
  drag.row.classList.add('dragging');
  drag.row.style.transform = `translateY(${dy}px)`;
  const tgt = Math.max(0, Math.min(drag.rows.length - 1, drag.i + Math.round(dy / drag.h)));
  drag.rows.forEach((r, k) => r.classList.toggle('target', k === tgt && k !== drag.i));
  drag.target = tgt;
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  lastDrag = Date.now();
  if (!d.moved) { if (ui.swapFrom == null) { ui.swapFrom = d.i; render(); } else doSwap(ui.swapFrom, d.i); return; }
  doSwap(d.i, d.target);
});
document.addEventListener('pointercancel', () => { if (drag) { drag = null; render(); } });

// ---------- 月のカレンダー：タップで枠、長押ししてなぞると何日も続く予定を作る ----------
const range = { timer: 0, on: false, a: null, b: null, endedAt: 0, x: 0, y: 0 };
function markSel(d) {
  ui.selDay = d;
  document.querySelectorAll('.mgrid .cell').forEach((c) => c.classList.toggle('sel', c.dataset.d === d));
}
function paintRange() {
  const [lo, hi] = [range.a, range.b].sort();
  document.querySelectorAll('.mgrid .cell').forEach((c) => {
    const inR = c.dataset.d >= lo && c.dataset.d <= hi;
    c.classList.toggle('rng', inR);
    c.classList.toggle('rs', c.dataset.d === lo);
    c.classList.toggle('re', c.dataset.d === hi);
  });
}
document.addEventListener('pointerdown', (ev) => {
  const c = ev.target.closest('.mgrid .cell');
  if (!c || ev.button > 0) return;
  range.x = ev.clientX; range.y = ev.clientY;
  clearTimeout(range.timer);
  range.timer = setTimeout(() => {
    range.on = true; range.a = range.b = c.dataset.d;
    markSel(c.dataset.d); paintRange();
    if (navigator.vibrate) navigator.vibrate(12);
  }, 380);
});
document.addEventListener('pointermove', (ev) => {
  if (!range.on) {
    if (range.timer && Math.hypot(ev.clientX - range.x, ev.clientY - range.y) > 10) { clearTimeout(range.timer); range.timer = 0; }
    return;
  }
  const c = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mgrid .cell');
  if (c && c.dataset.d !== range.b) { range.b = c.dataset.d; paintRange(); }
});
function endRange() {
  clearTimeout(range.timer); range.timer = 0;
  if (!range.on) return;
  range.on = false; range.endedAt = Date.now();
  const [lo, hi] = [range.a, range.b].sort();
  document.querySelectorAll('.mgrid .cell').forEach((c) => c.classList.remove('rng', 'rs', 're'));
  markSel(lo);
  eventSheet(null, lo, lo === hi ? {} : { allDay: true, endDate: hi });
}
document.addEventListener('pointerup', endRange);
document.addEventListener('pointercancel', endRange);
document.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.mgrid')) ev.preventDefault(); });

// ---------- 横にスワイプして、前後の月・日・週に移る ----------
let swipe = null;
document.addEventListener('touchstart', (ev) => {
  if (ev.touches.length !== 1 || $('#layer').classList.contains('on')) return;
  if (ev.target.closest('.hscroll, .examrow, .prow, input, select, textarea, .tabbar')) return;
  const zone = [ui.sched, ui.study === 'week' ? 'week' : 'sday'][ui.tab]; // 画面のどこでもスワイプできる
  if (!zone || !ev.target.closest('.view')) return;
  swipe = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, zone };
}, { passive: true });
document.addEventListener('touchend', (ev) => {
  if (!swipe) return;
  const s = swipe; swipe = null;
  if (range.on || Date.now() - range.endedAt < 500) return;
  const dx = ev.changedTouches[0].clientX - s.x, dy = ev.changedTouches[0].clientY - s.y;
  if (Math.abs(dx) < 70 || Math.abs(dy) > 50) return;
  const map = { month: ['m-next', 'm-prev'], day: ['d-next', 'd-prev'], week: ['w-next', 'w-prev'], sday: ['sd-next', 'sd-prev'] };
  const act = map[s.zone] && map[s.zone][dx < 0 ? 0 : 1];
  if (act) STEP[act]();
}, { passive: true });

// ---------- シートの上のつまみや見出しを下に引いて閉じる ----------
let pull = null;
document.addEventListener('pointerdown', (ev) => {
  if (ev.button > 0 || !ev.target.closest('.sheet > .grab, .sheet > h2')) return;
  pull = { id: ev.pointerId, y: ev.clientY, dy: 0, el: ev.target.closest('.sheet') };
});
document.addEventListener('pointermove', (ev) => {
  if (!pull || ev.pointerId !== pull.id) return;
  pull.dy = Math.max(0, ev.clientY - pull.y);
  pull.el.style.transition = 'none';
  pull.el.style.transform = `translateY(${pull.dy}px)`;
});
const endPull = (ev) => {
  if (!pull || ev.pointerId !== pull.id) return;
  const p = pull; pull = null;
  p.el.style.transition = p.el.style.transform = '';
  if (ev.type === 'pointerup' && p.dy > 90) dismissLayer();
};
document.addEventListener('pointerup', endPull);
document.addEventListener('pointercancel', endPull);

document.addEventListener('submit', (ev) => {
  if (ev.target.id !== 'onb') return;
  ev.preventDefault();
  const fd = new FormData(ev.target);
  S.settings.rhythm = Object.fromEntries(['wake', 'breakfast', 'lunch', 'dinner', 'sleep'].map((k) => [k, fd.get(k)]));
  if (fd.get('sample')) Store.sample(S);
  S.settings.onboarded = true;
  persist(); render('r');
});
document.addEventListener('pointerdown', goFull, true);
// メニューや入力の画面が開いている間は、Tabキーの移動をその中に閉じ込める
document.addEventListener('keydown', (ev) => {
  const tp = $('#tp');
  if (tp.classList.contains('on')) {
    if (ev.key === 'Escape') { closeTimePicker(); return; }
    if (ev.key === 'Tab') {
      const items = [...tp.querySelectorAll('.wheel, button')];
      const i = items.indexOf(document.activeElement);
      if (ev.shiftKey && i <= 0) { ev.preventDefault(); items[items.length - 1].focus(); }
      else if (!ev.shiftKey && (i === items.length - 1 || i < 0)) { ev.preventDefault(); items[0].focus(); }
    }
    return;
  }
  const layer = $('#layer');
  if (!layer.classList.contains('on')) {
    // パソコンでは、予定の月と日を左右の矢印キーで移る
    const dir = { ArrowLeft: 'prev', ArrowRight: 'next' }[ev.key];
    if (dir && S.settings.onboarded && ui.tab === 0) STEP[(ui.sched === 'month' ? 'm-' : 'd-') + dir]();
    return;
  }
  if (ev.key === 'Escape') { dismissLayer(); return; }
  if (ev.key !== 'Tab') return;
  const items = [...layer.querySelectorAll('button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent !== null && el.type !== 'hidden');
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (ev.shiftKey && (document.activeElement === first || !layer.contains(document.activeElement))) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && (document.activeElement === last || !layer.contains(document.activeElement))) { ev.preventDefault(); first.focus(); }
});
// キーボードが出て画面が縮んでも、背景とカレンダーの大きさは変えない（入力シートだけがキーボードの上に収まる）
let fullW = 0, fullH = 0;
function keepFull() {
  const typing = document.activeElement?.matches('input, textarea, select');
  if (typing && innerWidth === fullW && innerHeight < fullH) return;
  fullW = innerWidth; fullH = innerHeight;
  document.documentElement.style.setProperty('--full', fullH + 'px');
}
keepFull();
window.addEventListener('resize', () => {
  const h = fullH;
  keepFull();
  if (h !== fullH && S.settings.onboarded && ui.tab === 0 && ui.sched === 'month') render();
  updateTabbar(false); placeSegs(document); fitEvents();
});

// ---------- 起動 ----------
applyLook();
applyBg();
buildTabbar();
render();
N.check(S, persist);
setInterval(() => N.check(S, persist), 60000);
// 日付が変わってから開き直したら、きのうのままにせず今日を見せる
let shownToday = TODAY();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  N.check(S, persist);
  if (!S.settings.onboarded) return; // はじめの設定の書きかけを消さない
  if (shownToday !== TODAY()) {
    shownToday = TODAY();
    ui.day = ui.week = ui.sday = shownToday; ui.month = shownToday.slice(0, 8) + '01';
    ui.selDay = ui.aiDate = ui.draft = ui.swapFrom = null;
  }
  render();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
