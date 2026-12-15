import * as AI from './ai.js';
import * as Store from './store.js';
import * as T from './time.js';
import * as N from './notify.js';
import { t, setLang, getLang } from './i18n.js';
import { exportICS, parseICS } from './ics.js';

const uid = Store.uid;
let S = Store.load();
const persist = () => Store.save(S);
const TODAY = () => T.today();

const ui = {
  tab: 0, prevTab: 0, sched: 'month', study: 'week', todo: 'plan', ai: 'plan',
  month: TODAY().slice(0, 8) + '01', day: TODAY(), week: TODAY(), sday: TODAY(),
  showDone: false, draft: null, aiDate: null, swapFrom: null, sheet: null,
};

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- アイコン（線1.7、24の枠） ----------
const sv = (d, w = 18, sw = 1.8) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  menu: sv('<path d="M4 7h16M4 12h11M4 17h16"/>', 20),
  left: sv('<path d="M15 6l-6 6 6 6"/>'), right: sv('<path d="M9 6l6 6-6 6"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>', 22, 2), close: sv('<path d="M6 6l12 12M18 6L6 18"/>'),
  pen: sv('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 18, 1.7),
  check: sv('<path d="M4 12l5 5L20 6"/>', 14, 2.4), more: sv('<path d="M9 6l6 6-6 6"/>', 18),
  grip: '<svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="4" r="1.4"/><circle cx="10" cy="4" r="1.4"/><circle cx="4" cy="9" r="1.4"/><circle cx="10" cy="9" r="1.4"/><circle cx="4" cy="14" r="1.4"/><circle cx="10" cy="14" r="1.4"/></g></svg>',
  alert: sv('<path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/>', 14, 2.2),
};
const TAB_ICONS = [
  sv('<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17"/><g class="cal-ring"><path d="M8.5 3v4M15.5 3v4"/></g><circle class="cal-dot" cx="8.5" cy="14.5" r="1.6" fill="currentColor" stroke="none"/><path class="cal-fold" d="M15 20.5c.4-2.6 2.6-4.8 5.5-5.5"/>', 26, 1.7),
  sv('<path d="M12 7c-2-1.6-5-2.2-8.5-2v13c3.5-.2 6.5.4 8.5 2"/><path d="M12 7c2-1.6 5-2.2 8.5-2v13c-3.5-.2-6.5.4-8.5 2"/><path d="M12 7v13"/><path class="book-page" d="M12 7c1.6-1.1 3.8-1.6 6.5-1.6v11.5c-2.7 0-4.9.5-6.5 1.6"/>', 26, 1.7),
  sv('<rect x="3.5" y="4.5" width="7" height="7" rx="2"/><path class="todo-check" d="M5.2 8.2l1.6 1.6 2.6-3"/><path class="todo-line" d="M13.5 8h7"/><g class="todo-row2"><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><path d="M13.5 17h7"/></g>', 26, 1.7),
  sv('<path d="M12 5a5.5 5.5 0 0 0-3.3 9.9c.55.45.8 1 .8 1.6V18h5v-1.5c0-.6.25-1.15.8-1.6A5.5 5.5 0 0 0 12 5Z"/><path d="M10 20.8h4"/><path class="bar1" d="M10.3 9.5h3.4"/><path class="bar2" d="M10.8 12h2.4"/><path class="rays" d="M12 1.2v1.6M4 4.2l1.1 1.1M20 4.2l-1.1 1.1M1.6 10.5h1.6M20.8 10.5h1.6"/>', 26, 1.7),
];

// ---------- 表示の部品 ----------
const wdName = (d) => t('wd')[T.weekday(d)];
const md = (d) => (getLang() === 'en' ? `${wdName(d)} ${+d.slice(5, 7)}/${+d.slice(8)}` : `${+d.slice(5, 7)}/${+d.slice(8)}（${wdName(d)}）`);
const mdShort = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const relDay = (d) => (d === TODAY() ? t('today') : md(d));

function header(title, right = '') {
  return `<div class="hdr"><button class="icon-btn glass" data-act="menu" aria-label="${t('menu_open')}">${I.menu}</button><h1>${esc(title)}</h1>${right}</div>`;
}
function seg(key, opts, cur, full = false) {
  return `<div class="seg glass${full ? ' full' : ''}" role="tablist">${opts.map(([v, l]) => `<button role="tab" aria-selected="${v === cur}" data-act="seg" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
}
const navs = (a, b, la, lb) => `<div class="navs"><button class="round glass" data-act="${a}" aria-label="${la}">${I.left}</button><button class="round glass" data-act="${b}" aria-label="${lb}">${I.right}</button></div>`;
const fab = (act, label) => `<button class="fab" data-act="${act}" aria-label="${label}" title="${label}">${I.plus}</button>`;
function dateHead(d, extra = '', act = ['d-prev', 'd-next']) {
  return `<div class="datehead"><div class="f1"><span class="big dot">${+d.slice(8)}</span><span style="font-size:15px;font-weight:500">${t('wd_long')[T.weekday(d)]}</span><span class="muted" style="font-size:13px">${t('month_name')[+d.slice(5, 7) - 1]}</span>${extra}</div>${navs(act[0], act[1], t('prev_day'), t('next_day'))}</div>`;
}

// ---------- 予定：月 ----------
function viewMonth() {
  const m0 = T.parseYMD(ui.month);
  const cells = T.monthGrid(m0.getFullYear(), m0.getMonth(), S.settings.weekStart);
  const rows = cells.length / 7;
  const wd = Array.from({ length: 7 }, (_, i) => t('wd')[(S.settings.weekStart + i) % 7]);
  const today = TODAY();
  const examsBy = {};
  for (const x of S.exams) (examsBy[x.date] ||= []).push(x);
  const grid = cells.map((d) => {
    const out = d.slice(0, 7) !== ui.month.slice(0, 7);
    const w = T.weekday(d);
    const evs = AI.eventsOn(S, d).filter((e) => e.kind !== 'habit');
    const ex = examsBy[d] || [];
    const chips = [...ex.map((x) => `<span class="chip x">${esc(x.subject)}</span>`), ...evs.map((e) => `<span class="chip">${esc(e.title)}</span>`)];
    const max = rows > 5 ? 2 : 3;
    const shown = chips.slice(0, max).join('') + (chips.length > max ? `<span class="chip more">+${chips.length - max}</span>` : '');
    return `<button class="cell${out ? ' out' : ''}${w === 0 || w === 6 ? ' we' : ''}${d === today ? ' today' : ''}" data-act="cell" data-d="${d}" aria-label="${md(d)}"><span class="n">${+d.slice(8)}</span>${shown}</button>`;
  }).join('');
  return {
    fill: true,
    html: header(t('tab_sched'), seg('sched', [['month', t('month')], ['day', t('day')]], 'month')) +
      `<div class="datehead"><div class="f1"><span class="big dot">${+ui.month.slice(5, 7)}</span><span style="font-size:15px;font-weight:500">${getLang() === 'en' ? t('month_name')[+ui.month.slice(5, 7) - 1] : '月'}</span><span class="muted" style="font-size:13px">${ui.month.slice(0, 4)}</span></div>
       <button class="btn-pill glass" data-act="m-today">${t('today')}</button>${navs('m-prev', 'm-next', t('prev_month'), t('next_month'))}</div>
       <div class="glass month grow"><div class="wdays">${wd.map((x) => `<span>${x}</span>`).join('')}</div><div class="mgrid" style="grid-template-rows:repeat(${rows},minmax(0,1fr))">${grid}</div>
       <div class="legend"><span><i></i>${t('legend_plan')}</span><span><i class="x"></i>${t('legend_exam')}</span></div></div>`,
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
  const timed = evs.filter((e) => !e.allDay);
  const ticks = Array.from({ length: H1 - H0 }, (_, i) => `<span class="vline" style="left:${i * HW}px"></span><span class="tick" style="left:${i * HW}px">${H0 + i}:00</span>`).join('');
  const lanes = []; // 重なる予定は段を分ける
  const blocks = timed.map((e) => {
    const s = T.toMin(e.start), en = Math.max(T.toMin(e.end), s + 15);
    let lane = 0;
    while (lanes[lane] && lanes[lane] > s) lane++;
    lanes[lane] = en;
    return { e, s, en, lane };
  });
  const nl = Math.max(1, lanes.length);
  const lh = nl > 1 ? Math.floor(88 / nl) : 88;
  const tl = blocks.map(({ e, s, en, lane }) => `<button class="blk${e.kind === 'plan' || e.kind === 'todo' ? ' strong' : ''}" data-act="ev-open" data-id="${e.id}" data-d="${d}" style="left:${(s / 60 - H0) * HW + 2}px;width:${Math.max(40, ((en - s) / 60) * HW - 4)}px;top:${36 + lane * lh}px;height:${lh - 4}px"><b>${esc(e.title)}</b><small>${e.start}〜${e.end}</small></button>`).join('');
  let now = '';
  if (d === TODAY()) {
    const x = (T.nowMin() / 60 - H0) * HW;
    if (x > 0) now = `<span class="nowline" style="left:${x}px"></span><span class="nowtag" style="left:${x - 18}px">${T.toHM(T.nowMin())}</span>`;
  }
  const scrollTo = d === TODAY() ? Math.max(0, (T.nowMin() / 60 - H0 - 1) * HW) : (blocks[0] ? (blocks[0].s / 60 - H0 - 0.5) * HW : 2 * HW);
  const list = evs.length ? evs.map((e) => `<button class="lrow" data-act="ev-open" data-id="${e.id}" data-d="${d}"><span class="tm">${e.allDay ? t('all_day') : e.start}</span><span class="tt">${esc(e.title)}</span><span class="pl">${esc(e.place || '')}</span></button>`).join('') : `<div class="empty">${t('no_events')}</div>`;
  return {
    html: header(t('tab_sched'), seg('sched', [['month', t('month')], ['day', t('day')]], 'day')) + dateHead(d) +
      `<div class="wstrip glass">${strip}</div>
       <div class="glass tlcard"><div class="hscroll" data-scroll="${Math.round(scrollTo)}"><div class="tl" style="width:${(H1 - H0) * HW}px;height:${40 + 88}px">${ticks}${tl}${now}</div></div></div>
       <div class="label"><span>${t('day_events')}</span><span>${t('n_items', { n: evs.length })}</span></div>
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
  return b ? Math.round((a / b) * 100) : 0;
}
function viewStudyWeek() {
  const ws = T.startOfWeek(ui.week, S.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => T.addDays(ws, i));
  const today = TODAY();
  const x = AI.nextExam(S, today);
  const left = x ? T.dayDiff(today, x.date) : null;
  let wkAll = 0, wkDone = 0;
  const cols = days.map((d) => {
    const blocks = S.studyPlan.filter((b) => b.date === d && b.kind === 'study');
    blocks.forEach((b) => { const m = T.toMin(b.end) - T.toMin(b.start); wkAll += m; if (b.done) wkDone += m; });
    const groups = {};
    for (const b of blocks) {
      const k = b.todoId + ':' + (b.subId || '') + (b.part === 'repeat2' ? 'r' : '');
      (groups[k] ||= { title: (b.subject ? b.subject + ' ' : '') + (b.label || b.title), min: 0, done: true, rep: b.part === 'repeat2' });
      groups[k].min += T.toMin(b.end) - T.toMin(b.start);
      groups[k].done = groups[k].done && !!b.done;
    }
    const ex = S.exams.filter((e) => e.date === d).map((e) => `<div class="fitem x"><b>${esc(e.subject)}</b><small>${t('exam')}</small></div>`);
    const items = Object.values(groups).map((g) => `<div class="fitem${g.done ? ' d' : ''}"><b>${esc(g.title)}${g.rep ? ' ' + t('repeat2') : ''}</b><small>${fmtMin(g.min)}</small></div>`);
    const dues = S.todos.filter((td) => td.area === 'study' && !td.done && td.due === d && !blocks.length).map((td) => `<div class="fitem"><b>${esc(td.subject + ' ' + td.title)}</b><small>${t('due')}</small></div>`);
    const all = [...ex, ...items, ...dues];
    const tag = d === today ? t('is_today') : (d < today && blocks.length && blocks.every((b) => b.done) ? t('done') : '');
    return `<button class="fcol${d === today ? ' today' : ''}" data-act="sd-open" data-d="${d}" style="text-align:left"><div class="fh"><span class="dot">${+d.slice(8)}</span><span style="font-size:13px;font-weight:500">${wdName(d)}</span><span class="tag">${tag}</span></div>${all.join('') || `<div class="hint" style="padding:12px">${t('nothing')}</div>`}</button>`;
  }).join('');
  const examCard = x ? `<div class="glass pad f15"><div class="sub" style="font-size:13px">${t('exam_until', { s: esc(x.subject) })}</div>
      <div style="display:flex;align-items:baseline;gap:4px;margin-top:6px"><span class="big-num dot">${left}</span><span style="font-size:15px;font-weight:500">${t('days')}</span></div>
      <div class="bar" style="margin-top:16px"><i style="width:${subjectProgress(x.subject)}%"></i></div><div class="hint" style="margin-top:8px">${t('done_ratio', { p: subjectProgress(x.subject) })}</div></div>`
    : `<button class="glass pad f15" data-act="exam-new" style="text-align:left"><div class="sub" style="font-size:13px">${t('no_exam')}</div><div style="font-size:15px;font-weight:700;margin-top:8px">${t('add_exam')}</div></button>`;
  return {
    html: header(t('tab_study'), seg('study', [['week', t('week')], ['day', t('day')]], 'week')) +
      `<div class="cols stretch">${examCard}
        <div class="glass pad f1" style="display:flex;flex-direction:column;justify-content:space-between"><div class="sub" style="font-size:13px">${t('week_study')}</div>
        <div><div style="font-size:30px;font-weight:700;line-height:1">${(wkDone / 60).toFixed(1)}<span style="font-size:14px;font-weight:500;margin-left:2px">${t('hours')}</span></div><div class="hint" style="margin-top:8px">${t('planned', { h: (wkAll / 60).toFixed(1) })}</div></div></div></div>
       <div class="between"><div style="font-size:15px;font-weight:700">${mdShort(days[0])}〜${mdShort(days[6])}</div>${navs('w-prev', 'w-next', t('prev_week'), t('next_week'))}</div>
       <div class="glass flowcard" style="margin-top:-8px"><div class="hscroll" style="flex:1" data-scroll="${Math.max(0, (days.indexOf(today) - 0.3) * 148)}"><div class="flow">${cols}</div></div></div>`,
    after: fab('exam-new', t('add_exam')),
  };
}
const fmtMin = (m) => (m >= 60 ? (m / 60).toFixed(m % 60 ? 1 : 0) + t('hours') : m + t('min'));

// ---------- 勉強：1日 ----------
function viewStudyDay() {
  const d = ui.sday;
  const blocks = S.studyPlan.filter((b) => b.date === d).sort((a, b) => a.start.localeCompare(b.start));
  const test = AI.isTestWeek(S, d);
  const extra = `<span class="muted" style="font-size:12px">${test ? t('test_mode') : t('normal_mode')}</span>`;
  const head = header(t('tab_study'), seg('study', [['week', t('week')], ['day', t('day')]], 'day')) + dateHead(d, extra, ['sd-prev', 'sd-next']);
  if (!blocks.length) {
    return { html: head + `<div class="glass pad" style="text-align:center;display:flex;flex-direction:column;gap:16px;align-items:center;padding:32px 20px"><div class="sub">${t('no_plan')}</div><button class="btn primary" data-act="go-ai">${t('make_plan')}</button></div>`, after: fab('exam-new', t('add_exam')) };
  }
  const now = d === TODAY() ? T.nowMin() : -1;
  const studies = blocks.filter((b) => b.kind === 'study');
  const cur = studies.find((b) => !b.done && T.toMin(b.end) > now) || null;
  const isNow = cur && now >= T.toMin(cur.start);
  const curCard = cur ? `<div class="glass pad row"><div class="f1"><div class="sub" style="font-size:13px">${t(isNow ? 'now_slot' : 'next_slot', { a: cur.start, b: cur.end })}</div><div style="font-size:18px;font-weight:700;margin-top:4px">${esc(unitName(cur)[0])} <span style="font-size:13px;font-weight:500" class="sub">${esc(unitName(cur)[1])}</span></div></div><button class="btn sm primary" data-act="slot-done" data-id="${cur.id}">${t('mark_done')}</button></div>` : '';
  const SW = 112;
  const t0 = T.toMin(blocks[0].start);
  const tl = blocks.map((b, i) => {
    const cls = b.kind === 'break' ? 'rest' : (b.done ? 'done' : (cur && b.id === cur.id ? 'strong' : ''));
    const w = b.kind === 'break' ? 56 : SW - 6;
    return { b, cls, w };
  });
  let x = 0;
  const tlh = tl.map(({ b, cls, w }) => { const h = `<span class="tick" style="left:${x}px">${b.start}</span><button class="blk ${cls}" data-act="slot-toggle" data-id="${b.id}" style="left:${x}px;top:24px;width:${w}px;height:120px"><b>${esc(b.kind === 'break' ? t('break') : unitName(b)[0])}</b><small>${esc(b.kind === 'break' ? (T.toMin(b.end) - T.toMin(b.start)) + t('min') : unitName(b)[1])}</small></button>`; x += w + 6; return h; }).join('');
  const bySub = {};
  for (const b of studies) { const k = b.subject || b.title; (bySub[k] ||= { done: 0, all: 0 }); const m = T.toMin(b.end) - T.toMin(b.start); bySub[k].all += m; if (b.done) bySub[k].done += m; }
  const bars = Object.entries(bySub).map(([k, v]) => `<div class="sbar"><b>${esc(k)}</b><div class="bar"><i style="width:${(v.done / v.all) * 100}%"></i></div><small>${v.done} / ${v.all}${t('min')}</small></div>`).join('');
  const leftMin = studies.filter((b) => !b.done).reduce((a, b) => a + T.toMin(b.end) - T.toMin(b.start), 0);
  const curIdx = cur ? tl.findIndex((z) => z.b.id === cur.id) : 0;
  void t0;
  return {
    html: head + curCard +
      `<div class="glass tlcard"><div class="hscroll" data-scroll="${Math.max(0, curIdx - 1) * SW}"><div class="tl" style="width:${x}px;height:144px">${tlh}</div></div></div>
       <div class="cols stretch"><div class="glass f15" style="padding:16px 20px"><div class="sub" style="font-size:13px;margin-bottom:4px">${t('subjects_today')}</div>${bars}</div>
       <div class="glass f1" style="padding:16px 20px;display:flex;flex-direction:column;justify-content:space-between"><div class="sub" style="font-size:13px">${t('left')}</div><div><div style="font-size:28px;font-weight:700;line-height:1">${Math.floor(leftMin / 60)}:${T.pad(leftMin % 60)}</div><div class="hint" style="margin-top:8px">${t('excl_break')}</div></div></div></div>`,
    after: fab('exam-new', t('add_exam')),
  };
}

// ---------- ToDo ----------
function subCount(td) { const s = td.subs || []; return s.length ? `${s.filter((x) => x.done).length}/${s.length}` : ''; }
function todoRows(td, compact = false) {
  const subs = (td.subs || []).length ? `<div class="subs">${td.subs.map((s) => `<label class="srow${s.done || td.done ? ' is-done' : ''}"><input type="checkbox" data-chg="sub" data-id="${td.id}" data-sub="${s.id}" ${s.done ? 'checked' : ''} aria-label="${esc(s.title)}"><span>${esc(s.title)}</span></label>`).join('')}</div>` : '';
  return `<label class="trow${td.done ? ' is-done' : ''}"><input type="checkbox" data-chg="todo" data-id="${td.id}" ${td.done ? 'checked' : ''} aria-label="${esc(td.title)}">${compact ? `<span class="tt tt2"><span>${esc(td.title)}</span><small>${td.due ? (td.due === TODAY() ? t('today') : mdShort(td.due)) : t('no_due')}</small></span>` : `<span class="tt">${esc(td.title)}</span><span class="cnt">${subCount(td)}</span><span class="du">${td.due ? (td.due === TODAY() ? t('today') : mdShort(td.due)) : t('no_due')}</span>`}<button class="open" data-act="todo-open" data-id="${td.id}" aria-label="${t('edit_todo')}">${I.more}</button></label>${subs}`;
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
        ${done.length ? `<button class="btn sm glass" style="align-self:flex-start;color:var(--sub)" data-act="toggle-done">${ui.showDone ? t('hide_done') : t('show_done', { n: done.length })}</button>` : ''}`,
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
    return `<div class="glass subjcard${half ? ' half f1' : ''}"><div class="subjhead"><b>${esc(s)}</b><span>${ex ? t('exam_on', { d: mdShort(ex.date) }) : ''}</span></div>${tds.map((x) => todoRows(x, half)).join('')}</div>`;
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
  const late = T.nowMin() > 17 * 60;
  let d = late ? T.addDays(today, 1) : today;
  if (!AI.isTestWeek(S, d)) d = d === today ? T.addDays(today, 1) : today;
  return d;
}
function ensureDraft() {
  if (!ui.aiDate) ui.aiDate = aiDefaultDate();
  if (!ui.draft || ui.draft.date !== ui.aiDate) {
    const p = AI.buildStudyDay(S, ui.aiDate);
    ui.draft = { date: ui.aiDate, slots: p.slots, orig: JSON.parse(JSON.stringify(p.slots)), check: p.check };
  }
}
function unitName(s) {
  const main = (s.subject ? s.subject + ' ' : '') + (s.label || s.title || '');
  const part = s.part === 'repeat2' ? t('repeat2') : (s.part || '');
  return [main, [s.label ? s.title : '', part].filter(Boolean).join(' ')];
}
function slotTitle(s) {
  if (s.kind === 'break') return [t('break'), (s.end - s.start) + t('min')];
  if (s.kind === 'empty') return ['—', ''];
  return unitName(s);
}
function viewAiStudy() {
  const today = TODAY();
  const x = AI.nextExam(S, today);
  const days = S.settings.examDays ?? 7;
  if (!x || !AI.isTestWeek(S, today) && !AI.isTestWeek(S, T.addDays(today, 1))) {
    return `<div class="glass pad" style="display:flex;flex-direction:column;gap:12px"><div style="font-size:17px;font-weight:700">${t('ai_wait', { n: days })}</div>
      <div class="sub" style="font-size:14px">${x ? t('ai_next_exam', { d: md(x.date), s: esc(x.subject) }) : t('ai_add_exam')}</div>
      <button class="btn primary" style="align-self:flex-start" data-act="exam-new">${t('add_exam')}</button></div>`;
  }
  ensureDraft();
  const dr = ui.draft;
  const ex = AI.nextExam(S, dr.date);
  const badge = dr.check.ok ? `<span class="badge">${I.check}${t('ai_ok')}</span>` : `<span class="badge warn">${I.alert}${t('ai_ng')}</span>`;
  const issues = dr.check.ok ? '' : `<div class="hint" style="margin-top:-12px">${dr.check.issues.map((i) => t('short_by', { t: esc((i.subject ? i.subject + ' ' : '') + i.title), m: i.short })).join(' ・ ')}</div>`;
  const rows = dr.slots.length ? dr.slots.map((s, i) => {
    const [a, b] = slotTitle(s);
    const sel = ui.swapFrom === i;
    return `<div class="prow${s.kind !== 'study' ? ' rest' : ''}${sel ? ' sel' : ''}" data-i="${i}">
      <button class="grip" data-grip="${i}" aria-label="${t('drag_handle', { t: T.toHM(s.start) })}">${I.grip}</button>
      <span class="tm">${T.toHM(s.start)}</span><span class="tt">${esc(a)}<small>${esc(b)}</small></span>
      <button class="pen" data-act="slot-edit" data-i="${i}" aria-label="${t('edit_slot', { t: T.toHM(s.start) })}">${I.pen}</button></div>`;
  }).join('') : `<div class="empty">${t('nothing')}</div>`;
  const canPrev = dr.date > today, canNext = ex && T.addDays(dr.date, 1) < ex.date;
  return `<div class="row" style="margin-top:-4px;flex-wrap:wrap">${badge}<span class="sub" style="font-size:13px">${ex ? t('exam_in', { s: esc(ex.subject), n: T.dayDiff(today, ex.date) }) : ''}</span></div>${issues}
    <div class="glass plan grow" style="margin-top:-8px;overflow-y:auto">
      <div class="between" style="padding:0 8px 8px"><span style="font-size:17px;font-weight:700">${t('plan_of', { d: md(dr.date) })}</span>
        <span class="navs"><button class="round" style="width:36px;height:36px" data-act="ai-prev" ${canPrev ? '' : 'disabled style="opacity:.3"'} aria-label="${t('prev_day')}">${I.left}</button><button class="round" style="width:36px;height:36px" data-act="ai-next" ${canNext ? '' : 'disabled style="opacity:.3"'} aria-label="${t('next_day')}">${I.right}</button></span></div>
      <div id="plan-rows">${rows}</div>
      <p class="hint" style="margin:12px 8px 0">${ui.swapFrom != null ? t('swap_pick') : t('ai_hint')}</p></div>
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
function viewAiPlan() {
  const r = S.settings.rhythm;
  const rh = `<div class="rhythm glass">${[['wake', r.wake], ['lunch', r.lunch], ['dinner', r.dinner], ['sleep', r.sleep]].map(([k, v]) => `<div><small>${t(k)}</small><b>${v}</b></div>`).join('')}<button class="round" data-act="rhythm-edit" aria-label="${t('edit_rhythm')}">${I.pen}</button></div>`;
  const todos = S.todos.filter((x) => x.area === 'plan' && !x.done);
  const habits = todos.filter((x) => x.repeat && !habitTaken(x));
  const tasks = todos.filter((x) => !x.repeat && !taskTaken(x)).sort(byDue);
  ui.proposals = {};
  let out = rh;
  for (const td of habits.slice(0, 2)) {
    const p = AI.proposeHabit(S, td);
    ui.proposals['h' + td.id] = p;
    if (!p.slots.length) continue;
    out += `<div class="glass" style="padding:16px 20px"><div class="between" style="align-items:baseline"><span style="font-size:17px;font-weight:700">${esc(td.title)}</span><span class="hint">${td.due ? t('due') + ' ' + mdShort(td.due) : t('daily')}</span></div>
      <div style="margin-top:8px">${p.slots.map((s) => `<div class="hrow"><span class="dot">${T.toHM(s.start)}</span><span>${t('a_' + s.anchor)}</span><span class="muted" style="font-size:13px">${s.dur}${t('min')}</span></div>`).join('')}</div>
      <p class="sub" style="margin:8px 0 12px;font-size:13px;line-height:1.6">${t('habit_why')}</p>
      <div class="btn-row"><button class="btn soft sm" style="height:44px" data-act="habit-edit" data-id="${td.id}">${t('change_time')}</button><button class="btn primary sm" style="height:44px" data-act="habit-add" data-id="${td.id}">${t('add_daily')}</button></div></div>`;
  }
  const minis = [];
  for (const td of tasks.slice(0, 4)) {
    const cands = AI.proposeTask(S, td);
    ui.proposals['t' + td.id] = cands;
    if (!cands.length) continue;
    const c = cands[0];
    minis.push(`<div class="glass mini f1"><div><div style="font-size:15px;font-weight:700;line-height:1.4">${esc(td.title)}</div><div class="hint">${td.due ? t('due') + ' ' + mdShort(td.due) : t('no_due')}</div></div>
      <div style="font-size:14px;font-weight:500">${relDay(c.date)} ${T.toHM(c.start)}〜${T.toHM(c.end)}</div><div class="why">${whyText(c)}</div>
      <div class="row" style="gap:8px"><button class="btn primary sm f1" data-act="task-add" data-id="${td.id}" data-k="0">${t('put_in')}</button><button class="round" style="background:var(--chip)" data-act="task-alt" data-id="${td.id}" aria-label="${t('other_times')}">${I.pen}</button></div></div>`);
  }
  for (let i = 0; i < minis.length; i += 2) out += `<div class="cols stretch">${minis[i]}${minis[i + 1] || '<div class="f1"></div>'}</div>`;
  if (!habits.length && !minis.length) out += `<div class="glass pad"><div class="empty">${t('ai_none_plan')}</div></div>`;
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
  return `<form class="view onb" id="onb" style="padding-bottom:calc(32px + var(--safe-b))"><div class="muted" style="font-size:13px">${t('onb_kicker')}</div><h1>${t('onb_title')}</h1><p class="lead">${t('onb_body')}</p>
    <div class="glass pad-x">${rows}</div>
    <label class="check"><input type="checkbox" name="sample" checked>${t('onb_sample')}</label>
    <div style="margin-top:auto;display:flex;flex-direction:column;gap:12px"><button class="btn primary" type="submit" style="height:52px;font-size:16px">${t('start_app')}</button><button class="btn" type="button" data-act="onb-later" style="color:var(--sub)">${t('later')}</button></div></form>`;
}

// ---------- 描画 ----------
const VIEWS = [() => (ui.sched === 'month' ? viewMonth() : viewDay()), () => (ui.study === 'week' ? viewStudyWeek() : viewStudyDay()), viewTodo, viewAi];
function render(anim = false) {
  const root = $('#screen');
  if (!S.settings.onboarded) {
    root.innerHTML = viewOnboarding();
    $('#tabbar').hidden = true;
    return;
  }
  $('#tabbar').hidden = false;
  if (!$('#tabbar .ind').style.left) updateTabbar(false);
  const v = VIEWS[ui.tab]();
  const html = typeof v === 'string' ? v : v.html;
  const keep = $('.view', root)?.scrollTop || 0;
  root.innerHTML = `<main class="view${v.fill ? ' fill' : ''}${anim ? ' slide-' + (anim === 'l' ? 'l' : 'r') : ''}">${html}</main>${v.after || ''}`;
  if (!anim) $('.view', root).scrollTop = keep;
  root.querySelectorAll('.hscroll[data-scroll]').forEach((el) => { el.scrollLeft = +el.dataset.scroll; });
}

function buildTabbar() {
  const names = [t('tab_sched'), t('tab_study'), t('tab_todo'), t('tab_ai')];
  $('#tabbar').innerHTML = `<span class="ind"></span><div class="tabs">${TAB_ICONS.map((ic, i) => `<button class="tab t${i}" role="tab" data-act="tab" data-i="${i}" aria-label="${names[i]}" title="${names[i]}" aria-selected="${i === ui.tab}">${ic}</button>`).join('')}</div>`;
  updateTabbar(false);
}
function updateTabbar(animate) {
  const bar = $('#tabbar');
  const ind = $('.ind', bar);
  const w = bar.clientWidth;
  if (!w) return;
  const slot = (w - 12) / 4;
  const E = 'var(--ease)';
  if (animate) {
    const fwd = ui.tab > ui.prevTab;
    ind.style.transition = fwd ? `right 260ms ${E}, left 480ms ${E} 40ms` : `left 260ms ${E}, right 480ms ${E} 40ms`;
  } else ind.style.transition = 'none';
  ind.style.left = 6 + ui.tab * slot + 'px';
  ind.style.right = 6 + (3 - ui.tab) * slot + 'px';
  bar.querySelectorAll('.tab').forEach((b, i) => b.setAttribute('aria-selected', String(i === ui.tab)));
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
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
}

// ---------- シートとメニュー ----------
function openSheet(html, onSubmit) {
  const layer = $('#layer');
  layer.innerHTML = `<div class="scrim" data-act="close-layer"></div><form class="sheet" role="dialog" aria-modal="true" novalidate><span class="grab"></span>${html}</form>`;
  requestAnimationFrame(() => layer.classList.add('on'));
  const form = $('form', layer);
  form.addEventListener('submit', (e) => { e.preventDefault(); if (onSubmit(new FormData(form), form) !== false) closeLayer(); });
  return form;
}
function closeLayer() {
  const layer = $('#layer');
  layer.classList.remove('on');
  setTimeout(() => { if (!layer.classList.contains('on')) layer.innerHTML = ''; }, 380);
}

const opt = (v, l, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`;

function eventSheet(id, date) {
  const e = id ? S.events.find((x) => x.id === id) : { title: '', date: date || (ui.sched === 'day' ? ui.day : TODAY()), start: '10:00', end: '11:00', allDay: false, place: '', repeat: 'none', notify: -1 };
  if (!e) return;
  const rep = e.repeat && e.repeat !== 'none';
  const form = openSheet(`<h2>${id ? t('edit_event') : t('add_event')}</h2>
    <label class="field"><span>${t('title')}</span><input class="inp" name="title" value="${esc(e.title)}" required></label>
    <div class="frow"><label class="field"><span>${t('date')}</span><input class="inp" type="date" name="date" value="${e.date}"></label>
      <label class="check" style="flex:none;align-self:flex-end"><input type="checkbox" name="allDay" ${e.allDay ? 'checked' : ''}>${t('all_day')}</label></div>
    <div class="frow times" ${e.allDay ? 'hidden' : ''}><label class="field"><span>${t('start')}</span><input class="inp" type="time" name="start" value="${e.start}"></label><label class="field"><span>${t('end')}</span><input class="inp" type="time" name="end" value="${e.end}"></label></div>
    <label class="field"><span>${t('place')}</span><input class="inp" name="place" value="${esc(e.place || '')}"></label>
    <div class="frow"><label class="field"><span>${t('repeat')}</span><select class="inp" name="repeat">${['none', 'daily', 'weekdays', 'weekly', 'monthly'].map((r) => opt(r, t('r_' + r), e.repeat || 'none')).join('')}</select></label>
      <label class="field"><span>${t('notify_before')}</span><select class="inp" name="notify">${[[-1, 'n_off'], [0, 'n_0'], [10, 'n_10'], [30, 'n_30'], [60, 'n_60']].map(([v, k]) => opt(v, t(k), e.notify ?? -1)).join('')}</select></label></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>
    ${id ? `<div class="btn-row">${rep ? `<button class="btn soft sm" type="button" data-act="ev-del-one" data-id="${id}" data-d="${date}">${t('delete_this')}</button>` : ''}<button class="btn soft sm" type="button" data-act="ev-del" data-id="${id}">${rep ? t('delete_all') : t('delete')}</button></div>` : ''}`,
    (fd) => {
      const v = Object.fromEntries(fd);
      if (!v.title.trim()) { toast(t('required')); return false; }
      const allDay = !!v.allDay;
      if (!allDay && v.end <= v.start) { toast(t('time_bad')); return false; }
      const data = { title: v.title.trim(), date: v.date, start: allDay ? '00:00' : v.start, end: allDay ? '23:59' : v.end, allDay, place: v.place, repeat: v.repeat, notify: +v.notify };
      if (id) Object.assign(e, data); else S.events.push({ id: uid(), kind: 'plan', ...data });
      persist(); render(); toast(t('saved'));
    });
  form.allDay.addEventListener('change', () => { form.querySelector('.times').hidden = form.allDay.checked; });
}

function todoSheet(id) {
  const td = id ? S.todos.find((x) => x.id === id) : { title: '', area: ui.todo, subject: '', due: TODAY(), estimateMin: 30, repeat: false, subs: [] };
  if (!td) return;
  const subjects = [...new Set([...S.todos.map((x) => x.subject), ...S.exams.map((x) => x.subject)].filter(Boolean))];
  const subRow = (s = { id: '', title: '' }) => `<div class="subedit"><input class="inp" name="sub" value="${esc(s.title)}" data-sid="${s.id}" aria-label="${t('subtasks')}"><button type="button" class="round" style="background:var(--chip)" data-act="sub-del" aria-label="${t('delete')}">${I.close}</button></div>`;
  const form = openSheet(`<h2>${id ? t('edit_todo') : t('add_todo')}</h2>
    <label class="field"><span>${t('title')}</span><input class="inp" name="title" value="${esc(td.title)}" required></label>
    <div class="mseg" role="radiogroup" style="align-self:flex-start">${[['plan', t('plan_area')], ['study', t('study_area')]].map(([v, l]) => `<button type="button" role="radio" data-act="area" data-v="${v}" aria-checked="${td.area === v}">${l}</button>`).join('')}</div>
    <input type="hidden" name="area" value="${td.area}">
    <label class="field subj" ${td.area === 'study' ? '' : 'hidden'}><span>${t('subject')}</span><input class="inp" name="subject" list="subjlist" value="${esc(td.subject || '')}"><datalist id="subjlist">${subjects.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
    <div class="frow"><label class="field"><span>${t('due')}</span><input class="inp" type="date" name="due" value="${td.due || ''}" ${td.due ? '' : 'disabled'}></label>
      <label class="check" style="flex:none;align-self:flex-end"><input type="checkbox" name="nodue" ${td.due ? '' : 'checked'}>${t('no_due')}</label></div>
    <label class="field"><span>${t('estimate')}</span><select class="inp" name="estimateMin">${[10, 15, 20, 30, 45, 60, 90, 120].map((m) => opt(m, fmtMin(m), td.estimateMin || 30)).join('')}</select></label>
    <label class="check"><input type="checkbox" name="repeat" ${td.repeat ? 'checked' : ''}>${t('repeat_learn')}</label>
    <div class="field"><span>${t('subtasks')}</span><div class="subslist" style="display:flex;flex-direction:column;gap:8px">${(td.subs || []).map(subRow).join('')}</div>
      <button type="button" class="btn xs" style="align-self:flex-start" data-act="sub-add">${t('add_sub')}</button></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>
    ${id ? `<button class="btn soft sm" type="button" style="align-self:flex-start" data-act="todo-del" data-id="${id}">${t('delete')}</button>` : ''}`,
    (fd, f) => {
      const title = (fd.get('title') || '').trim();
      if (!title) { toast(t('required')); return false; }
      const old = new Map((td.subs || []).map((s) => [s.id, s]));
      const subs = [...f.querySelectorAll('input[name=sub]')].map((inp) => ({ id: inp.dataset.sid || uid(), title: inp.value.trim(), done: old.get(inp.dataset.sid)?.done || false })).filter((s) => s.title);
      const data = { title, area: fd.get('area'), subject: fd.get('area') === 'study' ? (fd.get('subject') || '').trim() : '', due: fd.get('nodue') ? null : fd.get('due') || null, estimateMin: +fd.get('estimateMin'), repeat: !!fd.get('repeat'), subs };
      if (id) Object.assign(td, data); else S.todos.push({ id: uid(), done: false, ...data });
      ui.draft = null;
      persist(); render(); toast(t('saved'));
    });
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
  openSheet(`<h2>${t('exams')}</h2>
    ${list.length ? `<div class="grp">${list.map((x) => `<div class="srw"><div class="f1"><div>${esc(x.subject)}</div><div>${md(x.date)}</div></div><button type="button" class="btn xs" data-act="exam-del" data-id="${x.id}">${t('delete')}</button></div>`).join('')}</div>` : ''}
    <div class="frow"><label class="field"><span>${t('subject')}</span><input class="inp" name="subject" list="subjlist2"><datalist id="subjlist2">${[...new Set(S.todos.map((x) => x.subject).filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label class="field"><span>${t('date')}</span><input class="inp" type="date" name="date" value="${T.addDays(TODAY(), 7)}"></label></div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('close')}</button><button class="btn primary" type="submit">${t('add_exam')}</button></div>`,
    (fd) => {
      const subject = (fd.get('subject') || '').trim();
      if (!subject) { toast(t('required')); return false; }
      S.exams.push({ id: uid(), subject, date: fd.get('date') });
      ui.draft = null; ui.aiDate = null;
      persist(); render(); toast(t('saved'));
    });
}

function rhythmSheet() {
  const r = S.settings.rhythm;
  openSheet(`<h2>${t('rhythm')}</h2><div class="grp">${['wake', 'breakfast', 'lunch', 'dinner', 'sleep'].map((k) => `<label class="trow-in"><span>${t(k)}</span><input type="time" name="${k}" value="${r[k]}"></label>`).join('')}</div>
    <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>`,
    (fd) => { S.settings.rhythm = Object.fromEntries(fd); ui.draft = null; persist(); render(); toast(t('saved')); });
}

// AIの枠を変更するシート
function slotSheet(i) {
  const dr = ui.draft;
  const s = dr.slots[i];
  const [a, b] = slotTitle(s);
  const units = AI.studyUnits(S, dr.date);
  const optsHtml = units.map((u, k) => `<label class="opt"><input type="radio" name="c" value="u${k}" ${s.todoId === u.todoId && s.subId === u.subId ? 'checked' : ''}><span>${esc(unitName(u).filter(Boolean).join(' ・ '))}</span><small>${u.deadline ? t('due') + ' ' + mdShort(u.deadline) : ''}</small></label>`).join('')
    + `<label class="opt"><input type="radio" name="c" value="break" ${s.kind === 'break' ? 'checked' : ''}><span>${t('make_break')}</span></label><label class="opt"><input type="radio" name="c" value="empty" ${s.kind === 'empty' ? 'checked' : ''}><span>${t('make_empty')}</span></label>`;
  const form = openSheet(`<div><div class="sub" style="font-size:13px">${T.toHM(s.start)}〜${T.toHM(s.end)}</div><h2>${esc(a)} <span style="font-size:14px;font-weight:500">${esc(b)}</span></h2></div>
    <div class="seg solid full" role="tablist">${[['content', 'c_content'], ['swap', 'c_swap'], ['time', 'c_time']].map(([v, k], j) => `<button type="button" role="tab" data-act="slot-mode" data-v="${v}" aria-selected="${j === 0}">${t(k)}</button>`).join('')}</div>
    <div data-pane="content">${optsHtml}</div>
    <div data-pane="swap" hidden>${dr.slots.map((x, j) => j === i ? '' : `<label class="opt"><input type="radio" name="sw" value="${j}"><span>${T.toHM(x.start)} ${esc(slotTitle(x)[0])}</span><small>${esc(slotTitle(x)[1])}</small></label>`).join('')}</div>
    <div data-pane="time" hidden class="frow"><label class="field"><span>${t('start_min')}</span><input class="inp" type="time" name="st" value="${T.toHM(s.start)}" step="300"></label>
      <label class="field"><span>${t('length')}</span><select class="inp" name="len">${[10, 20, 30, 40, 50, 60].map((m) => opt(m, m + t('min'), s.end - s.start)).join('')}</select></label></div>
    <input type="hidden" name="mode" value="content">
    <div class="row sub" style="font-size:13px;gap:8px" id="chk-line"></div>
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
    const b = e.target.closest('[data-act=slot-mode]');
    if (!b) return;
    form.mode.value = b.dataset.v;
    form.querySelectorAll('[data-act=slot-mode]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    form.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.v; });
    preview();
  });
  preview();
}

function reflow(slots, from, to, orig) {
  // from〜to の並びを、もとの枠の間の空きを保ったまま時刻を付け直す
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
  const busy = AI.busyOn(S, date, { ignorePlan: true });
  const r = AI.rhythm(S);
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
  if (mode === 'content') {
    const c = fd.get('c');
    const s = next[i];
    if (c === 'break') Object.assign(s, { kind: 'break', title: '', label: '', todoId: null, subId: null, subject: '', part: '' });
    else if (c === 'empty') Object.assign(s, { kind: 'empty', title: '', label: '', todoId: null, subId: null, subject: '', part: '' });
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
  // 学習：最終的に残った枠は「採用」、AIの元の案から変えられた枠は「不採用」
  const key = (s) => [s.kind, s.todoId, s.subId, s.start, s.end].join('|');
  const finalKeys = new Set(live.map(key));
  let acc = 0;
  for (const o of dr.orig) {
    if (o.kind !== 'study') continue;
    const ctx = { date: dr.date, start: o.start, dur: o.end - o.start, kind: 'study', repeat: o.repeat, urgencyDays: o.deadline ? T.dayDiff(dr.date, o.deadline) : null, sameDay: true };
    const kept = finalKeys.has(key(o));
    if (kept) acc++;
    AI.learn(S, ctx, kept ? 1 : 0);
  }
  const origKeys = new Set(dr.orig.map(key));
  for (const s of live) {
    if (s.kind !== 'study' || origKeys.has(key(s))) continue;
    AI.learn(S, { date: dr.date, start: s.start, dur: s.end - s.start, kind: 'study', repeat: s.repeat, urgencyDays: s.deadline ? T.dayDiff(dr.date, s.deadline) : null, sameDay: true }, 1);
  }
  AI.recordOutcome(S, 'study', acc, dr.orig.filter((o) => o.kind === 'study').length);
  S.studyPlan = S.studyPlan.filter((b) => b.date !== dr.date).concat(live.map((s) => ({
    id: uid(), date: dr.date, start: T.toHM(s.start), end: T.toHM(s.end), kind: s.kind, title: s.title || '', label: s.label || '',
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
  const r = AI.rhythm(S);
  const ANCH = [['wake', r.wake + 10, 10], ['breakfast', r.breakfast + 25, 10], ['lunch', r.lunch + 45, 10], ['dinner', r.dinner + 50, 15], ['sleep', r.sleep - 25, 15]];
  const chosen = new Set(p.slots.map((s) => s.anchor));
  openSheet(`<h2>${esc(td.title)}</h2>${ANCH.map(([a, st, dur]) => {
    const sel = p.slots.find((s) => s.anchor === a);
    return `<div class="opt"><input type="checkbox" name="a" value="${a}" ${chosen.has(a) ? 'checked' : ''} aria-label="${t('a_' + a)}"><span>${t('a_' + a)}</span><input class="inp" style="width:120px;height:40px" type="time" name="t_${a}" value="${T.toHM(sel ? sel.start : Math.round(st / 5) * 5)}"><select class="inp" style="width:96px;height:40px" name="d_${a}">${[5, 10, 15, 20, 30].map((m) => opt(m, m + t('min'), sel ? sel.dur : dur)).join('')}</select></div>`;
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
    S.events.push({ id: uid(), kind: 'habit', todoId: td.id, title: td.title, date, start: T.toHM(s.start), end: T.toHM(s.start + s.dur), allDay: false, place: '', repeat: 'daily', notify: 0 });
    AI.learn(S, { date, start: s.start, dur: s.dur, kind: 'habit', repeat: true, urgencyDays: null }, 1);
  }
  AI.recordOutcome(S, 'habit', picks.filter((x) => p.slots.some((s) => s.anchor === x.anchor && s.start === x.start)).length, p.slots.length);
  persist(); render(); toast(t('added'));
}
function addTask(td, c, cands) {
  S.events.push({ id: uid(), kind: 'todo', todoId: td.id, title: td.title, date: c.date, start: T.toHM(c.start), end: T.toHM(c.end), allDay: false, place: '', repeat: 'none', notify: 10 });
  for (const x of cands) AI.learn(S, x.ctx, x === c ? 1 : 0, x === c ? 0.2 : 0.08);
  AI.recordOutcome(S, 'task', c === cands[0] ? 1 : 0, 1);
  persist(); render(); toast(t('added'));
}
function taskAltSheet(id) {
  const td = S.todos.find((x) => x.id === id);
  const cands = ui.proposals['t' + id];
  openSheet(`<h2>${esc(td.title)}</h2><div class="sub" style="font-size:13px;margin-top:-8px">${t('other_times')}</div>
    <div>${cands.map((c, k) => `<label class="opt"><input type="radio" name="k" value="${k}" ${k === 0 ? 'checked' : ''}><span>${relDay(c.date)} ${T.toHM(c.start)}〜${T.toHM(c.end)}</span><small>${whyText(c)}</small></label>`).join('')}</div>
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
  const layer = $('#layer');
  layer.innerHTML = `<div class="scrim" data-act="close-layer"></div><nav class="drawer" aria-label="${t('settings')}">
    <div class="dhead"><h1>${t('settings')}</h1><button class="icon-btn" style="background:var(--chip)" data-act="close-layer" aria-label="${t('menu_close')}">${I.close}</button></div>
    ${sec(t('display'),
      row(t('theme'), mseg('theme', [['light', t('light')], ['dark', t('dark')]])) +
      row(t('language'), mseg('lang', [['ja', '日本語'], ['en', 'English']])) +
      row(t('week_start'), mseg('weekStart', [[1, t('mon')], [0, t('sun')]])) +
      nav('bg-menu', t('bg_photo'), st.hasBg ? t('bg_mine') : t('bg_default')) +
      `<div class="srw col"><div class="between"><span class="sl">${t('glass')}</span><span class="sv" id="glassv">${st.glass}%</span></div><input type="range" min="0" max="100" value="${st.glass}" data-chg="glass" aria-label="${t('glass')}"></div>` +
      row(t('fullscreen'), sw('fullscreen', st.fullscreen, t('fullscreen')), t('fullscreen_sub')))}
    ${sec(t('life_study'),
      nav('rhythm-edit', t('rhythm'), `${st.rhythm.wake}〜${st.rhythm.sleep}`) +
      row(t('exam_days'), `<select class="inp sel-sm" data-chg="examDays" aria-label="${t('exam_days')}">${[3, 5, 7, 10, 14].map((n) => opt(n, n + t('days'), st.examDays)).join('')}</select>`, t('exam_days_sub', { n: st.examDays })) +
      row(t('notifications'), sw('notify', st.notify, t('notifications')), t('notify_note')))}
    ${sec(t('ics_sec'),
      nav('account', t('fav_account'), esc(st.account || t('not_set')), t('ics_note')) +
      nav('ics-export', t('ics_export'), '', t('ics_export_sub')) +
      nav('', t('ics_import'), '', t('ics_import_sub'), '<input type="file" accept=".ics,text/calendar" data-chg="ics" hidden>'))}
    ${sec(t('ai_data'),
      nav('ai-reset', t('ai_learn_row'), t('redo'), t('ai_learned', { n: S.ai.updates || 0 })) +
      nav('sample', t('sample_add')))}
    <div class="grp" style="margin-top:24px"><button type="button" class="danger" data-act="erase">${t('reset_all')}</button></div>
    <div class="dfoot">Hibi · ${t('offline_ready')}</div></nav>`;
  requestAnimationFrame(() => layer.classList.add('on'));
}

function bgSheet() {
  closeLayer();
  setTimeout(() => openSheet(`<h2>${t('bg_photo')}</h2><div class="grp">
    <label class="srw nav"><div class="f1"><div class="sl">${t('pick_photo')}</div></div><span class="chev">${I.right}</span><input type="file" accept="image/*" data-chg="bg" hidden></label>
    ${S.settings.hasBg ? `<button type="button" class="srw nav" data-act="bg-reset"><div class="f1"><div class="sl">${t('bg_back')}</div></div><span class="chev">${I.right}</span></button>` : ''}</div>
    <button class="btn soft" type="button" data-act="close-layer">${t('close')}</button>`, () => {}), 200);
}

function goFull() {
  const el = document.documentElement;
  if (!S.settings.fullscreen || document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

async function exportFile() {
  const text = exportICS(S);
  const file = new File([text], 'hibi.ics', { type: 'text/calendar' });
  if (S.settings.account) toast(t('export_hint', { a: S.settings.account }));
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Hibi' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'hibi.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(t('export_dl'));
}

// ---------- 操作 ----------
function switchTab(i) {
  ui.prevTab = ui.tab; ui.tab = i; ui.swapFrom = null;
  updateTabbar(true);
  const ind = $('#tabbar .ind');
  ind.classList.remove('go'); void ind.offsetWidth; ind.classList.add('go');
  const tab = $('#tabbar .t' + i);
  $('#tabbar').querySelectorAll('.tab').forEach((b) => b.classList.remove('pop'));
  void tab.offsetWidth; tab.classList.add('pop');
  render(i > ui.prevTab ? 'r' : 'l');
}

const ACT = {
  tab: (el) => {
    const i = +el.dataset.i;
    if (i !== ui.tab) { switchTab(i); return; }
    // いま開いているタブをもう一度押したら、最初の表示に戻す（予定なら日→月）
    if (i === 0 && ui.sched === 'day') { ui.sched = 'month'; ui.month = ui.day.slice(0, 8) + '01'; render('l'); }
  },
  seg: (el) => {
    if (el.getAttribute('aria-selected') === 'true') return;
    const btns = [...el.parentNode.children];
    const dir = btns.indexOf(el) > btns.findIndex((b) => b.getAttribute('aria-selected') === 'true') ? 'r' : 'l';
    ui[el.dataset.k] = el.dataset.v; ui.swapFrom = null; render(dir);
  },
  menu: drawer, 'close-layer': closeLayer,
  'm-prev': () => { const d = T.parseYMD(ui.month); d.setMonth(d.getMonth() - 1); ui.month = T.ymd(d); render(); },
  'm-next': () => { const d = T.parseYMD(ui.month); d.setMonth(d.getMonth() + 1); ui.month = T.ymd(d); render(); },
  'm-today': () => { ui.month = TODAY().slice(0, 8) + '01'; render(); },
  cell: (el) => { ui.day = el.dataset.d; ui.sched = 'day'; render('r'); },
  'd-prev': () => { ui.day = T.addDays(ui.day, -1); render(); }, 'd-next': () => { ui.day = T.addDays(ui.day, 1); render(); },
  'd-pick': (el) => { ui.day = el.dataset.d; render(); },
  'w-prev': () => { ui.week = T.addDays(ui.week, -7); render(); }, 'w-next': () => { ui.week = T.addDays(ui.week, 7); render(); },
  'sd-prev': () => { ui.sday = T.addDays(ui.sday, -1); render(); }, 'sd-next': () => { ui.sday = T.addDays(ui.sday, 1); render(); },
  'sd-open': (el) => { ui.sday = el.dataset.d; ui.study = 'day'; render('r'); },
  'go-ai': () => { ui.ai = 'study'; ui.aiDate = AI.isTestWeek(S, ui.sday) ? ui.sday : null; ui.draft = null; switchTab(3); },
  'ev-new': () => eventSheet(null, ui.sched === 'day' ? ui.day : null),
  'ev-open': (el) => eventSheet(el.dataset.id, el.dataset.d),
  'ev-del': (el) => { S.events = S.events.filter((e) => e.id !== el.dataset.id); persist(); closeLayer(); render(); toast(t('deleted')); },
  'ev-del-one': (el) => { const e = S.events.find((x) => x.id === el.dataset.id); (e.except ||= []).push(el.dataset.d); persist(); closeLayer(); render(); toast(t('deleted')); },
  'todo-new': () => todoSheet(null), 'todo-open': (el, ev) => { ev.preventDefault(); todoSheet(el.dataset.id); },
  'todo-del': (el) => { S.todos = S.todos.filter((x) => x.id !== el.dataset.id); ui.draft = null; persist(); closeLayer(); render(); toast(t('deleted')); },
  'toggle-done': () => { ui.showDone = !ui.showDone; render(); },
  'exam-new': examSheet,
  'exam-del': (el) => { S.exams = S.exams.filter((x) => x.id !== el.dataset.id); ui.draft = null; persist(); closeLayer(); render(); },
  'slot-done': (el) => markBlock(el.dataset.id, true),
  'slot-toggle': (el) => { const b = S.studyPlan.find((x) => x.id === el.dataset.id); if (b && b.kind === 'study') markBlock(b.id, !b.done); },
  'slot-edit': (el) => slotSheet(+el.dataset.i),
  'ai-prev': () => { ui.aiDate = T.addDays(ui.draft.date, -1); ui.swapFrom = null; render(); },
  'ai-next': () => { ui.aiDate = T.addDays(ui.draft.date, 1); ui.swapFrom = null; render(); },
  'ai-remake': () => {
    for (const o of ui.draft.orig) if (o.kind === 'study') AI.learn(S, { date: ui.draft.date, start: o.start, dur: o.end - o.start, kind: 'study', repeat: o.repeat, urgencyDays: o.deadline ? T.dayDiff(ui.draft.date, o.deadline) : null, sameDay: true }, 0, 0.05);
    persist(); ui.draft = null; ui.swapFrom = null; render();
  },
  'ai-apply': applyPlan,
  'rhythm-edit': () => { closeLayer(); setTimeout(rhythmSheet, $('#layer').innerHTML ? 200 : 0); },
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
  'bg-reset': async () => { await Store.saveBg(null); S.settings.hasBg = false; persist(); applyBg(); closeLayer(); },
  'bg-menu': bgSheet,
  fullscreen: () => {
    S.settings.fullscreen = !S.settings.fullscreen; persist();
    if (S.settings.fullscreen) goFull(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    drawer();
  },
  account: () => {
    closeLayer();
    setTimeout(() => openSheet(`<h2>${t('account_q')}</h2><label class="field"><span>Google</span><input class="inp" type="email" name="a" value="${esc(S.settings.account)}" placeholder="name@gmail.com" autocomplete="email"></label><p class="hint">${t('ics_note')}</p>
      <div class="btn-row"><button class="btn soft" type="button" data-act="close-layer">${t('cancel')}</button><button class="btn primary" type="submit">${t('save')}</button></div>`,
      (fd) => { S.settings.account = (fd.get('a') || '').trim(); persist(); toast(t('saved')); }), 200);
  },
  'ics-export': exportFile,
  notify: async () => {
    if (!S.settings.notify) {
      const p = await N.requestPermission();
      if (p !== 'granted') { toast(t('notify_denied')); return; }
    }
    S.settings.notify = !S.settings.notify; persist(); drawer(); N.check(S, persist);
  },
  'ai-reset': () => { if (!confirm(t('ai_reset_q'))) return; S.ai = { w: {}, stats: {}, updates: 0 }; persist(); drawer(); toast(t('saved')); },
  sample: () => { if (!confirm(t('sample_q'))) return; Store.sample(S); ui.draft = null; persist(); closeLayer(); render(); toast(t('saved')); },
  erase: () => { if (confirm(t('reset_q'))) { Store.reset(); Store.saveBg(null); location.reload(); } },
};

function markBlock(id, done) {
  const b = S.studyPlan.find((x) => x.id === id);
  if (!b) return;
  b.done = done;
  // 計画の枠を終えたら、もとのサブタスクも、その枠がすべて終わっていれば完了にする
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
    // 入れ替えの相手を選ぶとき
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
    td.done = el.checked;
    if (el.checked) (td.subs || []).forEach((s) => { s.done = true; });
    ui.draft = null; persist(); render();
  } else if (k === 'sub') {
    const td = S.todos.find((x) => x.id === el.dataset.id);
    const s = td.subs.find((x) => x.id === el.dataset.sub);
    s.done = el.checked;
    td.done = td.subs.every((x) => x.done);
    ui.draft = null; persist(); render();
  } else if (k === 'glass') {
    S.settings.glass = +el.value; $('#glassv').textContent = el.value + '%'; applyLook(); persist();
  } else if (k === 'examDays') {
    S.settings.examDays = +el.value; ui.draft = null; persist(); render(); drawer();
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
  const rows = [...document.querySelectorAll('#plan-rows .prow')];
  drag = { i: +g.dataset.grip, y0: ev.clientY, row, rows, h: row.offsetHeight, moved: false, target: +g.dataset.grip };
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
const endDrag = () => {
  if (!drag) return;
  const d = drag; drag = null;
  lastDrag = Date.now();
  if (!d.moved) {
    if (ui.swapFrom == null) { ui.swapFrom = d.i; render(); } else doSwap(ui.swapFrom, d.i);
    return;
  }
  doSwap(d.i, d.target);
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', () => { if (drag) { drag = null; render(); } });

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
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('#layer').classList.contains('on')) closeLayer(); });
window.addEventListener('resize', () => updateTabbar(false));

// ---------- 起動 ----------
applyLook();
applyBg();
buildTabbar();
render();
N.check(S, persist);
setInterval(() => N.check(S, persist), 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { N.check(S, persist); render(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
