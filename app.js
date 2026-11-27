import { catalog } from './catalog.js';
import { LocalStore } from './storage.js';
import {
  TYPES, CATEGORIES, SURFACES, CLASSES, JUDGMENTS, METHODS,
  uid, clone, jpDay, scopeKey, balance, allLines, scopeLines, scopeTickets,
  isLocked, isSettled, selectionText, allowedMethods, generate, preview,
  settlementDraft, payout, sum, dispatch, performances, metrics, classify, inPeriod
} from './core.js';
import { escapeHTML as h, paperHTML, pageCount, shareTicket, ticketDataURL, downloadTicketPNG } from './tickets.js';
import {
  gameCalendar, gamePeriod, currentGamePeriod, filterPrograms,
  raceFromProgram, calendarMigration, gradeClass
} from './game-calendar.js';
import {
  parseHorseListText, judgeLineByFinish, getRaceAssist,
  saveRaceHorses, saveRaceFinish, clearAllRaceAssist,
  exportAllRaceAssist, replaceAllRaceAssist, createBackupObject, parseBackupText,
  horseLabel, lineHorsesText, resultSearchURL
} from './race-assist.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const sheet = $('#sheet');
const cartDock = $('#cart-dock');
const offlineBanner = $('#offline-banner');

const THEME_KEY = 'uma-points-theme';
const WELCOME_KEY = 'uma-points-welcome-v1';
const STAKE_PRESETS = [100, 200, 300, 500, 1000, 2000, 3000, 5000];
const MS_STAKE_MARKS = [100, 200, 300, 500, 1000, 3000, 5000];
const DISTANCE_PRESETS = [1200, 1400, 1600, 1800, 2000, 2200, 2400];
const COMMON_VENUES = [
  '東京', '中山', '京都', '阪神', '中京', '新潟', '福島', '小倉', '札幌', '函館',
  '大井', '川崎', '船橋', '浦和', '門別', '盛岡', '水沢', '金沢', '笠松', '名古屋', '園田', '姫路', '高知', '佐賀', '帯広'
];
const CONDITIONS = {
  graded: '重賞すべて', grade1: 'GⅠ・JpnⅠ', grade2: 'GⅡ・JpnⅡ', grade3: 'GⅢ・JpnⅢ',
  regional: '地方独自の重賞', '新馬': '新馬', '未勝利': '未勝利',
  '1勝クラス': '1勝クラス', '2勝クラス': '2勝クラス', '3勝クラス': '3勝クラス', OP: 'オープン'
};
const DIMENSIONS = {
  category: '競馬区分', kind: '券種', venue: '競馬場', surface: '馬場',
  distance: '距離帯', grade: 'レース格', class: '競走条件', weekday: '曜日'
};

const pt = value => `${value.toLocaleString('ja-JP')} pt`;
const signedPt = value => `${value > 0 ? '+' : ''}${value.toLocaleString('ja-JP')} pt`;
const rate = value => value == null ? '—' : `${value.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}%`;
const dateText = (value, zone = 'Asia/Tokyo') => value
  ? new Intl.DateTimeFormat('ja-JP', { timeZone: zone, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
  : '時刻未登録';
const totalOf = lines => sum(lines.map(l => l.stake));
const titleOf = r => `${r.venue} ${r.number}R`;
const scopeShortTitle = key => {
  const ticket = scopeTickets(state, key)[0];
  if (!ticket) return 'レース';
  return ticket.kind === 'win5' ? 'WIN5（5レース）' : titleOf(ticket.races[0]);
};
const scopeRaceName = key => {
  const ticket = scopeTickets(state, key)[0];
  if (!ticket || ticket.kind === 'win5') return '';
  return ticket.races[0]?.name || '';
};
const routeLink = (route, text, css = 'btn-ghost') => `<button type="button" class="${css}" data-route="${h(route)}">${text}</button>`;
const optionList = (object, value, includeAll = false) =>
  `${includeAll ? '<option value="">すべて</option>' : ''}${Object.entries(object).map(([id, label]) => `<option value="${h(id)}" ${id === value ? 'selected' : ''}>${h(typeof label === 'object' ? label.name : label)}</option>`).join('')}`;
const field = (label, name, type, value, extra = '') =>
  `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${h(value)}" ${extra}></label>`;
const kvRow = (label, value, valueClass = '') =>
  `<div class="kv-row"><span>${label}</span><span class="mono ${valueClass}">${value}</span></div>`;

function normalizeDigits(text) {
  return String(text ?? '')
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[．。]/g, '.')
    .trim();
}

function yen100ToOdds(text) {
  const s = normalizeDigits(text).replace(/[,，\s円¥￥]/g, '');
  if (!/^\d+$/.test(s)) return s;
  const n = BigInt(s);
  if (n <= 0n) return '0';
  const whole = n / 100n;
  const frac = String(n % 100n).padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}

function oddsToYen100(odds) {
  const s = String(odds ?? '').trim();
  if (!s) return '';
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return s;
  const [w, f = ''] = s.split('.');
  return String(BigInt(w + f.padEnd(2, '0')));
}

const icons = {
  ticket: '<path d="M3 7.5h18v3.2a1.8 1.8 0 0 0 0 3.6v3.2H3v-3.2a1.8 1.8 0 0 0 0-3.6V7.5Z"/><path d="M15 8v1.8m0 2.6v1.8m0 2.6v1"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  list: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 8.5h1m3 0h4.5M8 12.2h1m3 0h4.5M8 15.9h1m3 0h4.5"/>',
  chart: '<path d="M4 19.5h16"/><path d="M6.5 15l3.5-4.5 3.5 2.5 4.5-6.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  prev: '<path d="m14 6-6 6 6 6"/>',
  next: '<path d="m10 6 6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3.5V6.5M16 3.5V6.5M3.5 9.5h17"/>',
  trash: '<path d="M4.5 6.5h15M9.5 4h5M7 6.5l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4l.8-12"/>',
  cart: '<circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/><path d="M3.5 5h2.4l2.1 10h9.8l2-7.2H6.5"/>',
  trophy: '<path d="M7 4.5h10v4a5 5 0 0 1-10 0v-4Z"/><path d="M7 6H4.5v2A2.5 2.5 0 0 0 7 10.5M17 6h2.5v2A2.5 2.5 0 0 1 17 10.5M12 13.5V18M8.5 19.5h7"/>',
  pencil: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/><path d="m14.5 5.5 4 4"/>',
  share: '<path d="M12 3.5v11M8 7.5 12 3.5l4 4"/><path d="M5 12.5v6a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-6"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 18.5h14"/>',
  upload: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 18.5h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.6-2.5 2-2.5 3.5M12 17h.01"/>',
  refresh: '<path d="M20 11a8 8 0 1 0 1.7 5M20 4v7h-7"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>'
};
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;

let state, store;
let ui = {
  compose: null,
  raceSearch: '',
  oddsMode: 'yen100',
  horseSheetTab: 'edit',
  persistGranted: null,
  history: { search: '', status: '', outcome: '', kind: '', venue: '', from: '', to: '' },
  analysis: { period: 'all', anchor: jpDay(Date.now()), dimension: 'category', balance: false, bars: false },
  checkout: null,
  issuing: null,
  editRace: null,
  editDirty: false,
  navStack: [],
  currentHash: 'races'
};
let toastTimer, dialogResolve, sheetHandler, saving = Promise.resolve(), animationTimer, animationFrame, animationContext, workerRegistration;
let busy = false;
let composingIME = false;

/* ==========================================================================
   Theme Management (Light / Dark / System — Stored outside IndexedDB)
   ========================================================================== */

function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return ['auto', 'light', 'dark'].includes(saved) ? saved : 'auto';
  } catch { return 'auto'; }
}

function applyTheme(mode = getTheme()) {
  const root = document.documentElement;
  if (mode === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  const dark = mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = $('#meta-theme-color');
  if (meta) meta.setAttribute('content', dark ? '#0d100e' : '#f5f6f4');
}

function setTheme(mode) {
  try { localStorage.setItem(THEME_KEY, mode); } catch {}
  applyTheme(mode);
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (getTheme() === 'auto') applyTheme('auto');
});
applyTheme();

/* ==========================================================================
   Navigation & UI Helpers
   ========================================================================== */

const ROOT_PAGES = new Set(['races', 'purchased', 'history', 'analysis', 'settings']);
const TRANSIENT_PAGES = new Set(['checkout', 'issuing', 'machine']);

function shouldShowWelcome() {
  try { return !localStorage.getItem(WELCOME_KEY) && state.orders.length === 0; }
  catch { return false; }
}
function dismissWelcome() {
  try { localStorage.setItem(WELCOME_KEY, '1'); } catch {}
}

function currentRoute() {
  const [page = 'races', encoded = ''] = (location.hash.slice(1) || 'races').split('/');
  let id = '';
  try { id = decodeURIComponent(encoded); } catch {}
  return { page, id };
}

function clearToast() {
  clearTimeout(toastTimer);
  $('#toast')?.classList.remove('show');
}

function go(route, { replace = false } = {}) {
  clearToast();
  const prev = location.hash.slice(1) || 'races';
  if (prev === route) { render(); return; }
  const prevPage = prev.split('/')[0];
  const nextPage = route.split('/')[0];
  if (ROOT_PAGES.has(nextPage)) {
    ui.navStack = [];
  } else if (!replace && prev && !TRANSIENT_PAGES.has(prevPage) && !(prevPage === 'settle' && nextPage === 'scope')) {
    if (ui.navStack.at(-1) !== prev) ui.navStack.push(prev);
    if (ui.navStack.length > 20) ui.navStack.shift();
  }
  location.hash = route;
}

async function goBack(fallback = 'races') {
  if (currentRoute().page === 'editor' && ui.editDirty) {
    const ok = await ask('入力内容を破棄しますか？', '保存していない変更内容は失われます。', '破棄して戻る', true);
    if (!ok) return;
    ui.editDirty = false;
  }
  const prev = ui.navStack.pop();
  const target = prev && prev !== (location.hash.slice(1) || 'races') ? prev : fallback;
  location.hash = target;
}

function toast(message) {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function errorMessage(error) {
  const element = $('#page-error');
  if (element) {
    element.textContent = error.message || String(error);
    element.hidden = false;
    element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else {
    toast(error.message || String(error));
  }
}

async function run(action, payload = {}, redraw = true) {
  const result = await store.update(s => {
    const res = dispatch(s, action, payload, Date.now(), catalog);
    if (action === 'reset') calendarMigration(s);
    return res;
  });
  state = result.state;
  if (redraw) render();
  return result.result;
}

function warning() {
  return balance(state) < 100
    ? '<div class="alert-banner danger" role="alert">保有ポイントが100 pt未満のため購入できません</div>'
    : '';
}
function errorBox() { return '<p id="page-error" class="error" role="alert" hidden></p>'; }
function empty(title, body = '', action = '') {
  return `<div class="empty-state"><strong>${title}</strong>${body ? `<p>${body}</p>` : ''}${action ? `<div class="empty-action">${action}</div>` : ''}</div>`;
}

function header(title, back = '') {
  const hdr = $('#header');
  hdr.classList.toggle('is-root', !back);
  const bal = balance(state);
  hdr.innerHTML = `${back ? `<button type="button" class="back" data-action="back" data-fallback="${h(back)}" aria-label="戻る">${icon('back')}<span>戻る</span></button>` : ''}<h1>${h(title)}</h1><button type="button" class="balance ${bal < 0 ? 'danger' : ''}" data-route="points" aria-label="保有ポイント ${pt(bal)}。増減履歴を開く"><small>残高</small>${pt(bal)}</button>`;
}

function updateChrome(page) {
  const unsettledCount = purchasedScopes(false).length;
  const active = {
    race: 'races', program: 'races', dates: 'races', editor: 'races', compose: 'races',
    win5: 'races', cart: 'races', checkout: 'races', issuing: 'purchased',
    scope: ui.navStack.some(r => r.startsWith('history')) ? 'history' : 'purchased',
    ticket: ui.navStack.some(r => r.startsWith('history')) ? 'history' : 'purchased',
    settle: 'purchased', machine: 'purchased',
    points: ui.navStack[0]?.split('/')[0] || 'races'
  }[page] || page;

  const tabs = [
    ['purchased', '購入済み', 'ticket', unsettledCount],
    ['history', '履歴', 'clock', 0],
    ['races', 'レース', 'list', 0],
    ['analysis', '分析', 'chart', 0],
    ['settings', '設定', 'gear', 0]
  ];
  $('#tabs').innerHTML = tabs.map(([route, label, name, badge]) =>
    `<button type="button" data-route="${route}" class="${route === 'races' ? 'center' : ''}" ${active === route ? 'aria-current="page"' : ''}><span class="tab-icon-wrap">${icon(name)}${badge ? `<span class="tab-badge" aria-label="${badge}件未精算">${badge > 99 ? '99+' : badge}</span>` : ''}</span><span>${label}</span></button>`
  ).join('');

  const hideDockPages = new Set(['compose', 'win5', 'cart', 'checkout', 'issuing', 'settle', 'machine', 'editor']);
  const showDock = state.drafts.length > 0 && !hideDockPages.has(page);
  if (showDock) {
    const p = preview(state, Date.now());
    cartDock.innerHTML = `<button type="button" class="cart-dock-btn" data-route="cart"><span class="dock-left">${icon('cart', 'sm')}<span class="dock-count">${state.drafts.length}点</span><span>購入予定を確認</span></span><span class="mono">${pt(p.total)} ›</span></button>`;
    cartDock.hidden = false;
  } else {
    cartDock.hidden = true;
    cartDock.innerHTML = '';
  }

  const stickyPages = new Set(['compose', 'win5', 'cart', 'checkout', 'settle']);
  document.body.classList.toggle('has-cart-dock', showDock);
  document.body.classList.toggle('has-sticky-bar', stickyPages.has(page));
}

function render() {
  if (!state) return;
  clearTimeout(animationTimer);
  animationTimer = null;
  if (animationFrame) { cancelAnimationFrame(animationFrame); animationFrame = null; }
  const { page, id } = currentRoute();
  ui.currentHash = location.hash.slice(1) || 'races';
  if (page !== 'editor') ui.editDirty = false;
  updateChrome(page);
  const pages = {
    races: renderRaces, dates: renderDateRaces, program: () => renderProgram(id),
    race: () => renderRace(id), editor: () => renderEditor(id), compose: () => renderCompose(id),
    win5: renderWin5, cart: renderCart, checkout: renderCheckout, issuing: renderIssuing,
    purchased: renderPurchased, scope: () => renderScope(id), ticket: () => renderTicket(id),
    settle: () => renderSettlement(id), history: renderHistory, analysis: renderAnalysis,
    settings: renderSettings, points: renderPoints, machine: renderMachine
  };
  try {
    (pages[page] || renderRaces)();
    bindHold();
    bindMachineGesture();
  } catch (error) {
    header('読み込みエラー', 'races');
    main.innerHTML = `<div class="group group-pad"><p class="error">${h(error.message)}</p><div class="stack" style="margin-top:12px">${routeLink('races', 'レースへ戻る', 'btn-secondary full')}</div></div>`;
  }
}

/* ==========================================================================
   Shared Row Renderers
   ========================================================================== */

function gradeBadge(grade) {
  return grade ? `<span class="grade-badge ${gradeClass(grade)}">${h(grade)}</span>` : '';
}
function originOf(r) { return r.calendarOrigin || r.gameOrigin; }

function raceRow(r) {
  const gCls = gradeClass(r.grade);
  const settled = isSettled(state, r.id);
  return `<button type="button" class="race-row ${gCls ? `is-graded ${gCls}` : ''}" data-route="race/${h(r.id)}"><span class="race-num">${r.number}R</span><span class="race-info"><span class="race-name-line">${gradeBadge(r.grade)}<strong class="race-name">${h(r.name || titleOf(r))}</strong></span><span class="race-meta">${h(r.venue)} · ${h(SURFACES[r.surface])}${r.distance ? ` ${r.distance}m` : ''}${r.runners ? ` · ${r.runners}頭` : ''}</span></span><span class="race-tail"><span class="status-pill ${settled ? '' : 'positive'}">${settled ? '精算済' : '購入可'}</span><span class="chevron" aria-hidden="true">›</span></span></button>`;
}

function programRow(program, showPeriod = false) {
  const gCls = gradeClass(program.grade);
  const badge = gradeBadge(program.grade) || `<span class="class-badge">${h({ '新馬': '新馬', '未勝利': '未勝利', '1勝クラス': '1勝', '2勝クラス': '2勝', '3勝クラス': '3勝', OP: 'OP' }[program.condition] || program.condition)}</span>`;
  const periodPrefix = showPeriod ? `${program.month}月${program.week}週 · ` : '';
  return `<div class="race-row-wrap ${gCls ? `is-graded ${gCls}` : ''}">
    <button type="button" class="race-row" data-route="program/${h(program.id)}">
      ${badge}
      <span class="race-info">
        <strong class="race-name">${h(program.name)}</strong>
        <span class="race-meta">${h(periodPrefix)}${program.category === 'local' ? '地方 · ' : ''}${h(program.venue)} · ${h(program.age)} · ${h(SURFACES[program.surface])} ${program.distance}m${program.symbols.length ? ' · ' + h(program.symbols.join('・')) : ''}</span>
      </span>
    </button>
    <button type="button" class="row-quick-btn" data-action="program-buy" data-id="${h(program.id)}" aria-label="${h(program.name)}のマークシートを開く" ${balance(state) < 100 ? 'disabled' : ''}>${icon('pencil', 'sm')}<span>塗る</span></button>
  </div>`;
}

/* ==========================================================================
   1. Races Screen (Annual Calendar + Cross-Year Search + Direct Marksheet)
   ========================================================================== */

function getQuickMode(p) {
  if (p.gameCondition === 'graded' && !p.gameCategory) return 'graded';
  if (p.gameCategory === 'central' && !p.gameCondition) return 'central';
  if (p.gameCategory === 'local' && !p.gameCondition) return 'local';
  if (!p.gameCategory && !p.gameCondition) return 'all';
  return 'custom';
}

function activeRaceFilterCount(p) {
  let n = 0;
  if (p.gameCategory) n++;
  if (p.gameVenue) n++;
  if (p.gameCondition) n++;
  return n;
}

function searchAllYearPrograms(query, p) {
  const q = query.trim();
  const seen = new Set();
  const hits = [];
  for (const slot of gameCalendar.periods) {
    const matched = filterPrograms({
      month: slot.month, week: slot.week,
      category: p.gameCategory, venue: p.gameVenue, condition: p.gameCondition, search: q
    });
    for (const item of matched) {
      if (!seen.has(item.id)) { seen.add(item.id); hits.push(item); }
    }
  }
  return hits;
}

function renderRacesListHTML() {
  const p = state.preferences;
  const period = gamePeriod(p.gameMonth, p.gameWeek);
  const q = ui.raceSearch.trim();

  if (q) {
    const allHits = searchAllYearPrograms(q, p);
    if (!allHits.length) {
      return `<div class="group">${empty('該当するレースはありません', `年間1,871レースから「${h(q)}」が見つかりません。`, '<button type="button" class="btn-secondary btn-sm" data-action="race-filter-reset">条件をリセット</button>')}</div>`;
    }
    const shown = allHits.slice(0, 60);
    return `<div class="block"><div class="section-header"><h2>年間検索の結果<span class="count">${allHits.length}件${allHits.length > 60 ? '（上位60件）' : ''}</span></h2></div><div class="group">${shown.map(item => programRow(item, true)).join('')}</div></div>`;
  }

  const programs = filterPrograms({
    month: period.month, week: period.week,
    category: p.gameCategory, venue: p.gameVenue, condition: p.gameCondition
  });
  const graded = programs.filter(r => r.class === 'graded');
  const others = programs.filter(r => r.class !== 'graded');

  if (!programs.length) {
    return `<div class="group">${empty('該当するレースはありません', '月・週・クラス・競馬場の条件を変更してください。', '<button type="button" class="btn-secondary btn-sm" data-action="race-filter-reset">条件をリセット</button>')}</div>`;
  }

  let html = '';
  if (graded.length) {
    html += `<div class="block"><div class="section-header"><h2>今週の重賞<span class="count">${graded.length}</span></h2></div><div class="group">${graded.map(item => programRow(item, false)).join('')}</div></div>`;
  }
  if (others.length) {
    html += `<div class="block"><div class="section-header"><h2>${graded.length ? 'その他のレース' : 'レース一覧'}<span class="count">${others.length}</span></h2></div><div class="group">${others.map(item => programRow(item, false)).join('')}</div></div>`;
  }
  return html;
}

function renderRaces() {
  header('レース');
  const p = state.preferences;
  const period = gamePeriod(p.gameMonth, p.gameWeek);
  const current = currentGamePeriod();
  const isCurrent = period.id === current.id;
  const quickMode = getQuickMode(p);
  const fCount = activeRaceFilterCount(p);

  const chips = [];
  if (p.gameCategory) chips.push({ key: 'gameCategory', label: p.gameCategory === 'local' ? '地方' : '中央' });
  if (p.gameVenue) chips.push({ key: 'gameVenue', label: p.gameVenue });
  if (p.gameCondition) chips.push({ key: 'gameCondition', label: CONDITIONS[p.gameCondition] || p.gameCondition });

  main.innerHTML = `
    ${warning()}
    ${shouldShowWelcome() ? `
      <div class="welcome-card" id="welcome-card">
        <div class="welcome-head">
          <div>
            <span class="status-pill positive">現金なし・登録不要・自動保存</span>
            <h2>うまポイントへようこそ</h2>
          </div>
          <button type="button" class="welcome-close" data-action="dismiss-welcome" aria-label="案内を閉じる">${icon('close', 'sm')}</button>
        </div>
        <ol class="welcome-steps">
          <li>レースの<strong>「塗る」</strong>から本物風マークシートで発券</li>
          <li>発行した<strong>馬名入り紙馬券</strong>を画像で保存・共有</li>
          <li>レース後は<strong>1〜3着＋100円払戻金</strong>で自動精算</li>
        </ol>
        <div class="welcome-foot">
          <small>初期 10,000 pt（毎月3,000 pt補充）・JRA/地方公式ではありません</small>
          <button type="button" class="btn-ghost btn-sm" data-action="dismiss-welcome">閉じる</button>
        </div>
      </div>
    ` : ''}
    <div class="block">
      <div class="week-bar">
        <div class="week-stepper">
          <button type="button" class="step-btn" data-action="week-step" data-delta="-1" aria-label="前の週">${icon('prev')}</button>
          <button type="button" class="week-label-btn" data-action="open-period-sheet" aria-label="月と開催週を変更">
            <span>${period.month}月 第${period.week}週</span>
            <small>▾</small>
          </button>
          <button type="button" class="step-btn" data-action="week-step" data-delta="1" aria-label="次の週">${icon('next')}</button>
        </div>
        ${!isCurrent ? '<button type="button" class="week-today-btn" data-action="game-current">今週</button>' : ''}
      </div>

      <div class="search-row">
        <div class="search-box">
          ${icon('search', 'search-icon')}
          <input id="race-search" type="search" value="${h(ui.raceSearch)}" placeholder="年間1,871レースから検索" autocomplete="off" aria-label="レース名・競馬場で年間検索">
          <button type="button" class="search-clear" id="race-search-clear" data-action="clear-race-search" aria-label="検索をクリア" ${ui.raceSearch ? '' : 'hidden'}>${icon('close', 'sm')}</button>
        </div>
        <button type="button" class="filter-trigger ${fCount ? 'active' : ''}" data-action="open-race-filter" aria-label="詳細絞り込み">
          ${icon('filter', 'sm')}
          <span>絞込</span>
          ${fCount ? `<span class="filter-count">${fCount}</span>` : ''}
        </button>
      </div>

      <div class="segments" style="margin-top:8px" role="group" aria-label="クイック絞り込み">
        <button type="button" data-action="race-quick" data-mode="all" aria-pressed="${quickMode === 'all'}">すべて</button>
        <button type="button" data-action="race-quick" data-mode="graded" aria-pressed="${quickMode === 'graded'}">重賞</button>
        <button type="button" data-action="race-quick" data-mode="central" aria-pressed="${quickMode === 'central'}">中央</button>
        <button type="button" data-action="race-quick" data-mode="local" aria-pressed="${quickMode === 'local'}">地方</button>
      </div>

      ${chips.length ? `<div class="chip-row">${chips.map(c => `<button type="button" class="filter-chip" data-action="remove-race-chip" data-key="${c.key}">${h(c.label)} <span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}

      <div class="quick-strip">
        <button type="button" data-route="dates">${icon('calendar', 'sm')}<span>開催日</span></button>
        <button type="button" data-route="win5">${icon('trophy', 'sm')}<span>WIN5</span></button>
        <button type="button" data-route="editor">${icon('plus', 'sm')}<span>手動追加</span></button>
      </div>
    </div>

    <div id="races-list">${renderRacesListHTML()}</div>
  `;
}

function openPeriodSheet() {
  const p = state.preferences;
  const period = gamePeriod(p.gameMonth, p.gameWeek);
  const weeks = gameCalendar.periods.filter(slot => slot.month === period.month);
  openSheet('月・開催週を選ぶ', `
    <div class="field-grid">
      <label class="field"><span>月</span><select id="sheet-month">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${period.month === i + 1 ? 'selected' : ''}>${i + 1}月</option>`).join('')}</select></label>
      <label class="field"><span>開催週</span><select id="sheet-week">${weeks.map(slot => `<option value="${slot.week}" ${slot.week === period.week ? 'selected' : ''}>第${slot.week}週</option>`).join('')}</select></label>
    </div>
    <div class="actions-row" style="margin-top:16px">
      <button type="button" class="btn-secondary" data-action="sheet-current-week">今の月・週へ</button>
      <button type="button" class="btn-primary" data-action="sheet-apply-period">適用する</button>
    </div>
  `);
}

function openRaceFilterSheet() {
  const p = state.preferences;
  const period = gamePeriod(p.gameMonth, p.gameWeek);
  const base = filterPrograms({ month: period.month, week: period.week, category: p.gameCategory });
  const venues = [...new Set(base.map(r => r.venue))].sort((a, b) => a.localeCompare(b, 'ja'));
  openSheet('レースの絞り込み', `
    <div class="field-grid">
      <label class="field"><span>競馬区分</span><select id="sheet-game-category">${optionList({ central: '中央', local: '地方' }, p.gameCategory, true)}</select></label>
      <label class="field"><span>競馬場</span><select id="sheet-game-venue"><option value="">すべて</option>${venues.map(v => `<option ${v === p.gameVenue ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span>クラス・重賞格</span><select id="sheet-game-condition">${optionList(CONDITIONS, p.gameCondition, true)}</select></label>
    <div class="legend-grid" aria-label="重賞の色分け">
      <span class="grade-badge grade-1">GⅠ / JpnⅠ</span>
      <span class="grade-badge grade-2">GⅡ / JpnⅡ</span>
      <span class="grade-badge grade-3">GⅢ / JpnⅢ</span>
      <span class="grade-badge grade-regional">地方独自</span>
    </div>
    <div class="actions-row" style="margin-top:18px">
      <button type="button" class="btn-secondary" data-action="sheet-reset-race-filter">リセット</button>
      <button type="button" class="btn-primary" data-action="sheet-apply-race-filter">適用する</button>
    </div>
  `);
}

/* ==========================================================================
   2. Program Detail, Date Races, Race Detail, Editor
   ========================================================================== */

function renderProgram(id) {
  const program = gameCalendar.programs.find(p => p.id === id);
  if (!program) throw new Error('レースが見つかりません。');
  header('レース情報', 'races');
  const scheduled = state.races.filter(r => originOf(r)?.programId === id);
  main.innerHTML = `
    ${warning()}
    <div class="detail-hero">
      <div class="detail-hero-top">
        ${gradeBadge(program.grade) || `<span class="class-badge">${h(program.condition)}</span>`}
        <span class="status-pill">${program.category === 'local' ? '地方' : '中央'}</span>
      </div>
      <h2>${h(program.name)}</h2>
      <p class="detail-sub">${h(program.venue)} · ${h(SURFACES[program.surface])} ${program.distance}m · ${h(program.age)}</p>
    </div>

    <div class="block">
      <div class="group">
        ${kvRow('開催週の目安', `${program.month}月 第${program.week}週`)}
        ${kvRow('競馬区分', program.category === 'local' ? '地方' : '中央')}
        ${kvRow('競馬場', h(program.venue))}
        ${kvRow('年齢条件', h(program.age))}
        ${kvRow('クラス', h(program.condition === 'OP' ? 'オープン' : program.condition))}
        ${kvRow('馬場・距離', `${h(SURFACES[program.surface])} ${program.distance}m`)}
        ${program.symbols.length ? kvRow('条件', h(program.symbols.join('・'))) : ''}
      </div>
    </div>

    <div class="block stack">
      <button type="button" class="btn-primary full" data-action="program-buy" data-id="${h(id)}" ${balance(state) < 100 ? 'disabled' : ''}>${icon('pencil', 'sm')}<span>マークシートを塗る</span></button>
      ${routeLink(`editor/${encodeURIComponent('program:' + id)}`, '開催日・レース情報を設定する', 'btn-secondary full')}
    </div>

    ${scheduled.length ? `<div class="block"><div class="section-header"><h2>開催日を設定したレース<span class="count">${scheduled.length}</span></h2></div><div class="group">${scheduled.map(raceRow).join('')}</div></div>` : ''}
  `;
}

function renderDateRaces() {
  header('開催日で探す', 'races');
  const p = state.preferences;
  const races = state.races
    .filter(r => r.date === p.date && (!p.category || r.category === p.category) && (!p.venue || r.venue === p.venue))
    .sort((a, b) => a.venue.localeCompare(b.venue, 'ja') || a.number - b.number);
  const venues = [...new Set(state.races.filter(r => r.date === p.date).map(r => r.venue))].sort();
  main.innerHTML = `
    ${warning()}
    <div class="block">
      <div class="group group-pad">
        <div class="search-row" style="margin-bottom:12px">
          <input class="control" type="date" id="race-date" aria-label="開催日" value="${p.date}" style="flex:1">
          <button type="button" class="week-today-btn" data-action="today">今日</button>
        </div>
        <div class="field-grid">
          <label class="field"><span>競馬区分</span><select id="race-category">${optionList(CATEGORIES, p.category, true)}</select></label>
          <label class="field"><span>競馬場</span><select id="race-venue"><option value="">すべて</option>${venues.map(v => `<option ${v === p.venue ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></label>
        </div>
      </div>
    </div>

    <div class="block">
      <div class="section-header">
        <h2>${p.date}<span class="count">${races.length}レース</span></h2>
        ${routeLink('editor', '＋ 追加', 'btn-ghost btn-sm')}
      </div>
      <div class="group">
        ${races.length ? races.map(raceRow).join('') : empty('この日のレースは未設定です', '年間カレンダーから選ぶか、手動で追加してください。', routeLink('races', '年間カレンダーへ', 'btn-secondary btn-sm'))}
      </div>
    </div>

    <div class="block">
      <div class="group">
        <button type="button" class="group-item" data-route="win5">
          <span><strong>WIN5を選ぶ</strong><br><small>5レース横断のマークシートを作成</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  `;
}

function renderRace(id) {
  const r = state.races.find(r => r.id === id);
  if (!r) throw new Error('レースが見つかりません。');
  header(titleOf(r), 'races');
  const locked = isLocked(state, id);
  const settled = isSettled(state, id);
  main.innerHTML = `
    ${warning()}
    <div class="detail-hero">
      <div class="detail-hero-top">
        ${gradeBadge(r.grade)}
        <span class="status-pill ${settled ? '' : 'positive'}">${settled ? '精算済み' : '購入可能'}</span>
      </div>
      <h2>${h(r.name || titleOf(r))}</h2>
      <p class="detail-sub">${h(r.date)} · ${h(r.venue)} ${r.number}R</p>
    </div>

    <div class="block">
      <div class="group">
        ${kvRow('開催日', h(r.date))}
        ${kvRow('競馬区分', h(CATEGORIES[r.category]))}
        ${kvRow('開催地', h(r.country || '不明'))}
        ${kvRow('馬場・距離', h(SURFACES[r.surface]) + (r.distance ? ` ${r.distance}m` : ' · 距離不明'))}
        ${kvRow('レース格', h(r.grade || '不明'))}
      </div>
    </div>

    <div class="block stack">
      ${settled ? '' : balance(state) >= 100 ? routeLink(`compose/${id}`, `${icon('pencil', 'sm')}<span>マークシートを塗る</span>`, 'btn-primary full') : ''}
      <div class="actions-row">
        ${routeLink('cart', `購入予定 (${state.drafts.length})`, 'btn-secondary')}
        ${locked ? routeLink(`scope/${encodeURIComponent(scopeKey([id]))}`, '紙馬券・精算', 'btn-secondary') : routeLink(`editor/${id}`, 'レース編集', 'btn-secondary')}
      </div>
    </div>
  `;
}

function renderEditor(id) {
  const program = id.startsWith('program:') ? gameCalendar.programs.find(p => p.id === id.slice(8)) : null;
  if (id.startsWith('program:') && !program) throw new Error('番組が見つかりません。');
  const existing = state.races.find(r => r.id === id);
  if (existing && isLocked(state, id)) throw new Error('購入済みレースは変更できません。');
  const r = existing || (program ? raceFromProgram(program) : {
    id: uid(), date: state.preferences.date || jpDay(Date.now()), category: 'central',
    country: '日本', venue: '', number: 1, name: '', surface: 'unknown',
    distance: null, grade: null, class: 'unknown', zone: 'Asia/Tokyo',
    manual: true, sourceIDs: [], startAt: null
  });
  const lock = existing && !r.manual ? 'disabled' : '';
  ui.editRace = r;
  ui.editDirty = false;
  header(existing ? 'レースを編集' : 'レースを設定', existing ? `race/${id}` : program ? `program/${program.id}` : 'races');
  main.innerHTML = `
    <form id="race-form" novalidate>
      <div class="block">
        <div class="section-header"><h2>開催情報</h2></div>
        <div class="group group-pad">
          <div class="field-grid">
            ${field('開催日', 'date', 'date', r.date, `required ${lock}`)}
            <label class="field"><span>競馬区分</span><select name="category" ${lock}>${optionList(CATEGORIES, r.category)}</select></label>
          </div>
          <label class="field"><span>競馬場</span><input name="venue" type="text" list="venue-datalist" value="${h(r.venue)}" placeholder="例：東京・大井" required maxlength="60" ${lock}></label>
          <datalist id="venue-datalist">${COMMON_VENUES.map(v => `<option value="${v}">`).join('')}</datalist>
          <div class="field-grid">
            ${field('レース番号', 'number', 'number', r.number, `required min="1" max="99" inputmode="numeric" ${lock}`)}
            ${field('国・地域', 'country', 'text', r.country, lock)}
          </div>
          ${!lock ? `<div class="preset-row" style="margin-bottom:12px" aria-label="レース番号クイック選択">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => `<button type="button" class="preset-chip" data-action="preset-number" data-val="${n}" aria-pressed="${r.number === n}">${n}R</button>`).join('')}</div>` : ''}
          ${field('レース名', 'name', 'text', r.name, `maxlength="100" placeholder="任意" ${lock}`)}
        </div>
      </div>

      <div class="block">
        <div class="section-header"><h2>レース条件</h2></div>
        <div class="group group-pad">
          <div class="field-grid">
            <label class="field"><span>馬場</span><select name="surface" ${lock}>${optionList(SURFACES, r.surface)}</select></label>
            ${field('距離（m）', 'distance', 'number', r.distance ?? '', `min="1" inputmode="numeric" placeholder="例：2400" ${lock}`)}
          </div>
          ${!lock ? `<div class="preset-row" style="margin-bottom:12px" aria-label="距離クイック選択">${DISTANCE_PRESETS.map(d => `<button type="button" class="preset-chip" data-action="preset-distance" data-val="${d}" aria-pressed="${r.distance === d}">${d}m</button>`).join('')}</div>` : ''}
          <div class="field-grid">
            <label class="field"><span>競走条件</span><select name="class" ${lock}>${optionList(CLASSES, r.class)}</select></label>
            ${field('格付け', 'grade', 'text', r.grade || '', `placeholder="例：GⅠ" ${lock}`)}
          </div>
        </div>
      </div>

      ${errorBox()}
      <div class="block stack">
        <button class="btn-primary full" type="submit">保存する</button>
        ${existing?.manual ? `<button type="button" class="btn-destructive full" data-action="race-delete" data-id="${h(id)}">このレースと購入予定を削除</button>` : ''}
      </div>
    </form>
  `;
}

/* ==========================================================================
   3. Compose & WIN5 — Authentic Pegcil Marksheet Card
   ========================================================================== */

function getComposer(id, win5 = false) {
  if (ui.compose?.key !== id) {
    ui.compose = {
      key: id, kind: win5 ? 'win5' : 'win', method: win5 ? 'formation' : 'normal',
      stake: 100, active: 0, groups: [[], [], [], [], []], raceIds: win5 ? ['', '', '', '', ''] : [id]
    };
  }
  return ui.compose;
}
function groupCount(c) { return c.method === 'box' ? 1 : ['wheel', 'multi'].includes(c.method) ? 2 : TYPES[c.kind].size; }
function groupName(c, index) {
  return c.kind === 'win5' ? `第${index + 1}` :
    ['wheel', 'multi'].includes(c.method) ? (index ? '相手' : '軸') :
    c.method === 'box' ? 'ボックス' :
    TYPES[c.kind].ordered ? `${index + 1}着` : `${index + 1}頭目`;
}
function comboResult(c, max = 18) {
  try { return { lines: generate(c.kind, c.method, c.groups.slice(0, groupCount(c)), max) }; }
  catch (error) { return { lines: [], error: error.message }; }
}

function otherGroupNumbers(c) {
  const gCount = groupCount(c);
  if (gCount <= 1 || c.kind === 'bracket' || c.kind === 'win5') return new Set();
  const out = new Set();
  for (let i = 0; i < gCount; i++) {
    if (i !== c.active) c.groups[i].forEach(n => out.add(n));
  }
  return out;
}

function composeHintText(c, result, totalStake) {
  if (result.lines.length) {
    return `1点 ${pt(c.stake)}${totalStake > balance(state) ? '（残高不足）' : ''}`;
  }
  if (c.kind === 'win5') {
    if (new Set(c.raceIds).size !== 5 || c.raceIds.includes('')) return '異なる5レースをすべて選んでください';
    const emptyIdx = c.groups.slice(0, 5).findIndex(g => !g.length);
    return emptyIdx >= 0 ? `第${emptyIdx + 1}レースの馬番をマーク` : '馬番をマークしてください';
  }
  const unitLabel = c.kind === 'bracket' ? '枠番' : '馬番';
  const size = TYPES[c.kind].size;
  if (c.method === 'box') {
    const need = Math.max(1, size - c.groups[0].length);
    return `あと${need}つ${unitLabel}をマークすると成立`;
  }
  if (c.method === 'wheel' || c.method === 'multi') {
    if (!c.groups[0].length) return `まず「軸」をマークしてください`;
    if (c.groups[0].length >= size) return `軸は${size - 1}頭までにしてください`;
    if (!c.groups[1].length) return `「相手」をマークしてください`;
    return `軸以外の${unitLabel}を「相手」にマーク`;
  }
  const gCount = groupCount(c);
  if (gCount === 1) return `${unitLabel}を1つ以上マークしてください`;
  for (let i = 0; i < gCount; i++) {
    if (!c.groups[i].length) return `「${groupName(c, i)}」をマークしてください`;
  }
  return `異なる${unitLabel}の組み合わせにしてください`;
}

function numberGridHTML(c, max, horses = {}) {
  const isBracket = c.kind === 'bracket';
  const activeNums = c.groups[c.active];
  const otherNums = otherGroupNumbers(c);
  const hasAnyName = !isBracket && Object.keys(horses).length > 0;
  return `<div class="number-grid ${isBracket ? 'is-bracket' : ''}" id="number-grid">${Array.from({ length: max }, (_, i) => i + 1).map(n => {
    const hName = !isBracket ? horses[n] : '';
    const isOther = otherNums.has(n);
    return `<button type="button" class="num-cell ${isBracket ? `waku waku-${n}` : ''} ${hasAnyName ? 'has-name' : ''} ${isOther ? 'is-other-picked' : ''}" aria-label="${n}${isBracket ? '枠' : '番'}${hName ? ' ' + h(hName) : ''}" aria-pressed="${activeNums.includes(n)}" data-action="number" data-number="${n}"><span class="ms-num-oval"><span>${String(n).padStart(2, '0')}</span></span>${hasAnyName ? `<span class="ms-num-name">${h(hName || '')}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

function stakeMarksHTML(stake) {
  const custom = !MS_STAKE_MARKS.includes(stake);
  return `<div class="ms-stake-grid" id="ms-stake-grid" role="group" aria-label="1点あたりの購入ポイント">
    ${MS_STAKE_MARKS.map(v => `<button type="button" class="ms-oval-btn" data-action="compose-stake" data-val="${v}" aria-pressed="${stake === v}"><span class="ms-oval"><span>${v.toLocaleString('ja-JP')}</span></span></button>`).join('')}
    <button type="button" class="ms-oval-btn" data-action="compose-stake-custom" aria-pressed="${custom}"><span class="ms-oval"><span>${custom ? stake.toLocaleString('ja-JP') : '自由'}</span></span></button>
  </div>`;
}

function pickedHorseChipsHTML(c, horses) {
  if (c.kind === 'bracket' || c.kind === 'win5') return '';
  const nums = [...new Set(c.groups.slice(0, groupCount(c)).flat())].sort((a, b) => a - b);
  if (!nums.length) return '';
  const labeled = nums.filter(n => horses[n]);
  if (!labeled.length) return '';
  return `<div class="horse-chip-bar">${labeled.map(n => `<span class="horse-tag"><span class="ht-num">${String(n).padStart(2, '0')}</span><span>${h(horses[n])}</span></span>`).join('')}</div>`;
}

function comboPreviewHTML(c, lines, horses = {}) {
  if (!lines.length) return '';
  const sample = lines.slice(0, 18).map(nums => {
    const code = selectionText({ kind: c.kind, numbers: nums });
    if (c.kind !== 'bracket' && c.kind !== 'win5' && nums.some(n => horses[n])) {
      const names = nums.map(n => horses[n] || String(n).padStart(2, '0')).join(TYPES[c.kind].ordered ? '→' : '−');
      return `${code} (${names})`;
    }
    return code;
  });
  return `<details class="ms-combo-preview"><summary><span>マーク済み買い目を確認（${lines.length}点）</span><span class="chevron" aria-hidden="true">›</span></summary><div class="ms-combo-chips">${sample.map(t => `<span class="ms-combo-chip">${h(t)}</span>`).join('')}${lines.length > 18 ? `<span class="ms-combo-chip">他 ${lines.length - 18}点</span>` : ''}</div></details>`;
}

function syncComposeUI() {
  const c = ui.compose;
  if (!c) return;
  const r = state.races.find(x => x.id === c.raceIds[0]);
  const max = c.kind === 'win5' ? 30 : c.kind === 'bracket' ? 8 : r?.category === 'overseas' ? 30 : 18;
  const result = comboResult(c, max);
  const activeNums = c.groups[c.active];
  const gCount = groupCount(c);
  const horses = c.kind === 'win5' ? {} : getRaceAssist(c.raceIds[0]).horses;

  const otherNums = otherGroupNumbers(c);
  document.querySelectorAll('#number-grid .num-cell').forEach(btn => {
    const n = Number(btn.dataset.number);
    btn.setAttribute('aria-pressed', String(activeNums.includes(n)));
    btn.classList.toggle('is-other-picked', otherNums.has(n));
  });

  document.querySelectorAll('.group-tab').forEach(tab => {
    const i = Number(tab.dataset.index);
    tab.setAttribute('aria-pressed', String(c.active === i));
  });

  for (let i = 0; i < gCount; i++) {
    const valEl = document.getElementById(`gt-val-${i}`);
    if (valEl) valEl.textContent = c.groups[i].length ? c.groups[i].join('・') : '未マーク';
  }
  const activeTitle = document.getElementById('ms-num-label');
  if (activeTitle) {
    activeTitle.textContent = c.kind === 'win5'
      ? `${r ? titleOf(r) : '対象レース'} の馬番をマーク`
      : `② ${c.kind === 'bracket' ? '枠番' : '馬番'}${gCount > 1 ? `（${groupName(c, c.active)}をマーク）` : 'をマーク'}`;
  }
  const chipWrap = document.getElementById('ms-horse-chips');
  if (chipWrap) chipWrap.innerHTML = pickedHorseChipsHTML(c, horses);
  const previewWrap = document.getElementById('ms-preview-wrap');
  if (previewWrap) previewWrap.innerHTML = comboPreviewHTML(c, result.lines, horses);

  const totalStake = result.lines.length * c.stake;
  const countEl = $('#combo-count');
  if (countEl) countEl.textContent = `${result.lines.length}点 · ${pt(totalStake)}`;
  const subEl = $('#combo-sub');
  if (subEl) subEl.textContent = composeHintText(c, result, totalStake);

  const validWin5 = c.kind !== 'win5' || (new Set(c.raceIds).size === 5 && !c.raceIds.includes(''));
  const enabled = Boolean(result.lines.length && validWin5);
  const addBtn = $('[data-action="draft-add"]');
  if (addBtn) addBtn.disabled = !enabled;
  const buyBtn = $('[data-action="draft-buy-now"]');
  if (buyBtn) buyBtn.disabled = !enabled || totalStake > balance(state);
}

function renderCompose(id) {
  const r = state.races.find(r => r.id === id);
  if (!r) throw new Error('レースが見つかりません。');
  header('マークシート', `race/${id}`);
  const c = getComposer(id);
  const max = c.kind === 'bracket' ? 8 : r.category === 'overseas' ? 30 : 18;
  const result = comboResult(c, max);
  const availKinds = Object.entries(TYPES).filter(([kind]) => kind !== 'win5' && (!r.confirmedKinds || r.confirmedKinds.includes(kind)));
  const methods = allowedMethods(c.kind);
  const gCount = groupCount(c);
  const totalStake = result.lines.length * c.stake;
  const horses = getRaceAssist(id).horses;
  const horseCount = Object.keys(horses).length;

  main.innerHTML = `
    ${warning()}
    <div class="marksheet band-${c.method}">
      <div class="ms-head">
        <div class="ms-head-title">
          <small>MARK CARD · ${h(METHODS[c.method])}</small>
          <strong>${h(titleOf(r))}${r.name ? ` · ${h(r.name)}` : ''}</strong>
        </div>
        <div class="ms-head-actions">
          <button type="button" class="ms-head-btn" data-action="open-horse-sheet" data-race-id="${h(id)}">${icon('list', 'sm')}<span>${horseCount ? `馬名(${horseCount})` : '出走馬メモ'}</span></button>
        </div>
      </div>

      <div class="ms-body">
        <div class="ms-section">
          <div class="ms-sec-head">
            <span class="ms-sec-label">① 式別（券種）</span>
            ${state.drafts.length ? routeLink('cart', `予定(${state.drafts.length})`, 'btn-ghost btn-sm') : ''}
          </div>
          <div class="ms-kind-grid" id="bet-kind" role="group" aria-label="券種">
            ${availKinds.map(([kind, meta]) => `<button type="button" class="ms-oval-btn" data-action="bet-kind" data-value="${kind}" aria-pressed="${c.kind === kind}"><span class="ms-oval"><span>${h(meta.name)}</span></span></button>`).join('')}
          </div>
          ${methods.length > 1 ? `<div class="segments" id="bet-method" style="margin-top:8px" role="group" aria-label="購入方式">${methods.map(m => `<button type="button" data-action="bet-method" data-value="${m}" aria-pressed="${c.method === m}">${h(METHODS[m])}</button>`).join('')}</div>` : ''}
        </div>

        <div class="ms-section">
          <div class="ms-sec-head">
            <span class="ms-sec-label" id="ms-num-label">② ${c.kind === 'bracket' ? '枠番' : '馬番'}${gCount > 1 ? `（${groupName(c, c.active)}をマーク）` : 'をマーク'}</span>
            <button type="button" class="ms-sec-clear" data-action="compose-clear">消しゴム</button>
          </div>
          ${gCount > 1 ? `<div class="group-tabs" style="margin-top:0;margin-bottom:10px" role="group" aria-label="マーク欄の切替">${Array.from({ length: gCount }, (_, i) => `<button type="button" class="group-tab" aria-pressed="${c.active === i}" data-action="group" data-index="${i}"><span class="gt-label">${groupName(c, i)}</span><span class="gt-vals" id="gt-val-${i}">${c.groups[i].length ? c.groups[i].join('・') : '未マーク'}</span></button>`).join('')}</div>` : ''}
          ${numberGridHTML(c, max, horses)}
          <div id="ms-horse-chips">${pickedHorseChipsHTML(c, horses)}</div>
        </div>

        <div class="ms-section">
          <div class="ms-sec-head">
            <span class="ms-sec-label">③ 1点あたり金額（pt）</span>
          </div>
          ${stakeMarksHTML(c.stake)}
          <div id="ms-preview-wrap">${comboPreviewHTML(c, result.lines, horses)}</div>
        </div>
      </div>
    </div>

    <div class="sticky-action">
      ${errorBox()}
      <div class="sticky-bar-row">
        <div class="sticky-meta">
          <span class="sm-sub" id="combo-sub">${h(composeHintText(c, result, totalStake))}</span>
          <span class="sm-val" id="combo-count">${result.lines.length}点 · ${pt(totalStake)}</span>
        </div>
        <div class="sticky-cta-pair">
          <button type="button" class="btn-secondary" data-action="draft-add" ${!result.lines.length ? 'disabled' : ''}>予定へ</button>
          <button type="button" class="btn-primary" data-action="draft-buy-now" ${!result.lines.length || totalStake > balance(state) ? 'disabled' : ''}>発券へ</button>
        </div>
      </div>
    </div>
  `;
}

function renderWin5() {
  header('WIN5 マークシート', 'races');
  const c = getComposer('win5', true);
  const races = state.races
    .filter(r => !isSettled(state, r.id) && (!r.confirmedKinds || r.confirmedKinds.includes('win5')))
    .sort((a, b) => a.date.localeCompare(b.date) || a.venue.localeCompare(b.venue, 'ja') || a.number - b.number);
  const selected = races.find(r => r.id === c.raceIds[c.active]);
  const result = comboResult(c, 30);
  const totalStake = result.lines.length * c.stake;
  const ready = Boolean(result.lines.length && new Set(c.raceIds).size === 5 && !c.raceIds.includes(''));

  main.innerHTML = `
    <div class="block">
      <div class="section-header"><h2>対象5レース</h2></div>
      <div class="group group-pad">
        ${Array.from({ length: 5 }, (_, i) => `<label class="field"><span>第${i + 1}対象レース</span><select data-win5-leg="${i}"><option value="">選択してください</option>${races.map(r => `<option value="${h(r.id)}" ${c.raceIds[i] === r.id ? 'selected' : ''}>${r.date} ${h(titleOf(r))} ${h(r.name || '')}</option>`).join('')}</select></label>`).join('')}
      </div>
    </div>

    <div class="marksheet band-formation">
      <div class="ms-head">
        <div class="ms-head-title">
          <small>MARK CARD · WIN5</small>
          <strong>${selected ? h(titleOf(selected)) : '対象レースを選択'}</strong>
        </div>
        <span class="ms-pegcil-badge">${icon('pencil', 'sm')}<span>ペグシル</span></span>
      </div>
      <div class="ms-body">
        <div class="ms-section">
          <div class="group-tabs" style="margin-top:0;margin-bottom:10px" role="group" aria-label="対象レース切替">
            ${Array.from({ length: 5 }, (_, i) => `<button type="button" class="group-tab" data-action="group" data-index="${i}" aria-pressed="${c.active === i}"><span class="gt-label">第${i + 1}</span><span class="gt-vals" id="gt-val-${i}">${c.groups[i].length ? c.groups[i].join('・') : '未マーク'}</span></button>`).join('')}
          </div>
          ${selected
            ? `<div class="ms-sec-head"><span class="ms-sec-label" id="ms-num-label">${h(titleOf(selected))} の馬番をマーク</span><button type="button" class="ms-sec-clear" data-action="compose-clear">消しゴム</button></div>${numberGridHTML(c, selected.category === 'overseas' ? 30 : 18)}`
            : empty('対象レースを選択', '上で第1〜第5対象レースを選ぶと馬番マーク欄が表示されます。')}
        </div>
        <div class="ms-section">
          <div class="ms-sec-head"><span class="ms-sec-label">1点あたり金額（pt）</span></div>
          ${stakeMarksHTML(c.stake)}
        </div>
      </div>
    </div>

    <div class="sticky-action">
      ${errorBox()}
      <div class="sticky-bar-row">
        <div class="sticky-meta">
          <span class="sm-sub" id="combo-sub">1点 ${pt(c.stake)}</span>
          <span class="sm-val" id="combo-count">${result.lines.length}点 · ${pt(totalStake)}</span>
        </div>
        <div class="sticky-cta-pair">
          <button type="button" class="btn-secondary" data-action="draft-add" ${ready ? '' : 'disabled'}>予定へ</button>
          <button type="button" class="btn-primary" data-action="draft-buy-now" ${ready && totalStake <= balance(state) ? '' : 'disabled'}>発券へ</button>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   4. Cart, Checkout & Ticket Issuing Animation
   ========================================================================== */

function draftRaceText(d) {
  if (d.kind === 'win5') return 'WIN5（5レース）';
  const r = state.races.find(r => r.id === d.raceIds[0]);
  return r ? (r.name ? `${titleOf(r)} ${r.name}` : titleOf(r)) : 'レース';
}

function renderCart() {
  header('購入予定', 'races');
  const p = preview(state, Date.now());
  const grouped = new Map();
  state.drafts.forEach(d => {
    const k = scopeKey(d.raceIds);
    if (!grouped.has(k)) grouped.set(k, { title: draftRaceText(d), raceId: d.kind === 'win5' ? '' : d.raceIds[0], isWin5: d.kind === 'win5', items: [] });
    grouped.get(k).items.push(d);
  });
  const overBudget = p.total > p.balanceBefore;

  main.innerHTML = `
    ${warning()}
    ${p.excluded ? `<div class="alert-banner danger">精算済みのレースが ${p.excluded}点 含まれるため購入対象外です</div>` : ''}
    ${overBudget ? `<div class="alert-banner danger">購入合計が残高を ${pt(p.total - p.balanceBefore)} 超えています</div>` : ''}

    ${state.drafts.length ? `
      <div class="block">
        <div class="section-header">
          <h2>買い目<span class="count">${p.lines.length}点</span></h2>
          ${state.drafts.length > 1 ? '<div style="display:flex;gap:4px"><button type="button" class="btn-ghost btn-sm" data-action="stake-bulk">金額を揃える</button><button type="button" class="btn-ghost btn-sm danger" data-action="draft-clear-all">全削除</button></div>' : ''}
        </div>
        ${[...grouped.values()].map(g => {
          const canAddMore = g.raceId && !g.isWin5 && !isSettled(state, g.raceId);
          return `
          <div class="block" style="margin-bottom:12px">
            <div class="section-header" style="margin-bottom:6px">
              <h2>${h(g.title)}</h2>
              ${canAddMore ? `<button type="button" class="btn-ghost btn-sm" data-action="cart-add-more" data-race-id="${h(g.raceId)}">＋ 買い目を追加</button>` : ''}
            </div>
            <div class="group">
              ${g.items.map(d => {
                const excluded = d.raceIds.some(id => isSettled(state, id));
                const horseTxt = lineHorsesText(d, state.races);
                return `<div class="bet-item">
                  <div class="bet-item-top">
                    <div style="min-width:0">
                      <div class="bet-sel">
                        <span class="bet-kind-tag">${h(TYPES[d.kind].name)}</span>
                        <span class="bet-numbers">${h(selectionText(d))}</span>
                      </div>
                      ${horseTxt ? `<span class="bet-horse-sub">${h(horseTxt)}</span>` : ''}
                    </div>
                    ${excluded ? '<span class="status-pill danger">精算済</span>' : ''}
                  </div>
                  <div class="bet-controls">
                    <div class="stepper">
                      <button type="button" data-action="stake-step" data-id="${h(d.id)}" data-delta="-100" ${d.stake <= 100 ? 'disabled' : ''} aria-label="100pt減らす">−</button>
                      <button type="button" class="stepper-val" data-action="stake" data-id="${h(d.id)}" aria-label="購入ポイントを変更">${pt(d.stake)}</button>
                      <button type="button" data-action="stake-step" data-id="${h(d.id)}" data-delta="100" aria-label="100pt増やす">＋</button>
                    </div>
                    <button type="button" class="icon-delete-btn" data-action="draft-delete" data-id="${h(d.id)}" aria-label="この買い目を削除">${icon('trash', 'sm')}</button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>`;
        }).join('')}
      </div>
    ` : `<div class="group">${empty('購入予定はありません', 'レースからマークシートを塗って追加してください。', routeLink('races', 'レースを探す', 'btn-secondary btn-sm'))}</div>`}

    ${state.drafts.length ? `
      <div class="sticky-action">
        ${errorBox()}
        <div class="sticky-bar-row">
          <div class="sticky-meta">
            <span class="sm-sub">購入合計（${p.lines.length}点）</span>
            <span class="sm-val ${overBudget ? 'danger' : ''}">${pt(p.total)}</span>
          </div>
          <button type="button" class="btn-primary sticky-cta" data-action="checkout" ${!p.lines.length || overBudget ? 'disabled' : ''}>発券確認へ</button>
        </div>
      </div>
    ` : ''}
  `;
}

function renderCheckout() {
  header('発券確認', 'cart');
  const p = ui.checkout?.preview;
  if (!p) {
    main.innerHTML = `<div class="group">${empty('確認画面を開き直してください', '購入予定はそのまま保存されています。', routeLink('cart', '購入予定へ', 'btn-secondary btn-sm'))}</div>`;
    return;
  }
  const afterBal = p.balanceBefore - p.total;
  main.innerHTML = `
    <div class="block">
      <div class="group">
        ${kvRow('購入点数', `${p.lines.length}点`)}
        ${kvRow('購入合計', `<strong>${pt(p.total)}</strong>`)}
        ${kvRow('購入前残高', pt(p.balanceBefore))}
        ${kvRow('購入後残高', `<strong>${pt(afterBal)}</strong>`, afterBal < 100 ? 'warning-text' : '')}
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>発券する買い目<span class="count">${p.lines.length}点</span></h2></div>
      <div class="group">
        ${p.lines.map(d => {
          const horseTxt = lineHorsesText(d, state.races);
          return `<div class="bet-item">
          <small style="display:block;margin-bottom:4px">${h(draftRaceText(d))}</small>
          <div class="bet-item-top" style="margin-bottom:0">
            <div style="min-width:0">
              <div class="bet-sel">
                <span class="bet-kind-tag">${h(TYPES[d.kind].name)}</span>
                <span class="bet-numbers">${h(selectionText(d))}</span>
              </div>
              ${horseTxt ? `<span class="bet-horse-sub">${h(horseTxt)}</span>` : ''}
            </div>
            <strong class="mono nowrap" style="flex-shrink:0">${pt(d.stake)}</strong>
          </div>
          ${d.kind === 'win5' ? `<div class="win5-legs">${d.raceIds.map((id, i) => { const r = state.races.find(r => r.id === id); return `${i + 1}：${h(r.date)} ${h(titleOf(r))}`; }).join('<br>')}</div>` : ''}
        </div>`;
        }).join('')}
      </div>
    </div>

    <div class="sticky-action">
      ${errorBox()}
      <button type="button" class="hold" id="purchase-hold"><span>1秒長押しで馬券を発券</span></button>
      <button type="button" class="accessible-purchase" data-action="accessible-purchase">長押しせずに発券する</button>
    </div>
  `;
}

function ticketHorses(ticket) {
  if (!ticket || ticket.kind === 'bracket') return null;
  if (ticket.kind === 'win5') return ticket.races.map(r => getRaceAssist(r.id).horses);
  return getRaceAssist(ticket.races[0]?.id).horses;
}

function payoutFormulaHTML(line, input, yenMode) {
  let amount = null;
  try { amount = payout(line.stake, input); } catch {}
  if (input.judgment !== 'win') {
    return `<span>払戻予定</span><strong class="mono ${amount > 0 ? 'positive' : ''}">${amount == null ? '未確定' : pt(amount)}</strong>`;
  }
  const units = line.stake / 100;
  if (amount == null) {
    const hasVal = String(input.odds ?? '').trim() !== '';
    if (yenMode) {
      return `<span>${hasVal ? '100円以上の金額で入力（例：420）' : `${pt(line.stake)}分（${units}口）を自動計算`}</span><strong class="mono muted">未確定</strong>`;
    }
    return `<span>${hasVal ? '1.0以上の数値で入力（例：4.2）' : `${pt(line.stake)}分を自動計算`}</span><strong class="mono muted">未確定</strong>`;
  }
  if (yenMode) {
    const yenNum = Number(oddsToYen100(input.odds));
    const yenLabel = Number.isFinite(yenNum) ? `${yenNum.toLocaleString('ja-JP')}円` : `${h(oddsToYen100(input.odds))}円`;
    return `<span>${yenLabel} × ${units}口（${pt(line.stake)}）</span><strong class="mono positive">＝ ${pt(amount)}</strong>`;
  }
  return `<span>${h(input.odds)}倍 × ${pt(line.stake)}</span><strong class="mono positive">＝ ${pt(amount)}</strong>`;
}

function renderIssuing() {
  const ctx = ui.issuing;
  if (!ctx) { go('purchased'); return; }
  const idx = Math.max(0, Math.min(ctx.index || 0, ctx.ticketIds.length - 1));
  ctx.index = idx;
  const ticket = state.tickets.find(t => t.id === ctx.ticketIds[idx]);
  if (!ticket) { go('purchased'); return; }
  header('発券完了', 'purchased');
  main.innerHTML = `
    <div class="machine">
      <div class="machine-head">
        <h3>AUTOMATIC TICKET MACHINE</h3>
        <span class="machine-led">発券完了</span>
      </div>
      <div class="machine-display">
        <span class="machine-display-sub">投票受付完了 · ${ctx.ticketIds.length}枚発券</span>
        <span class="machine-display-val">${pt(ctx.total)}</span>
      </div>
      <div class="machine-slot-wrap">
        <span class="machine-slot-label">▼ 馬券取り出し口 ▼</span>
        <div class="machine-slot ready"></div>
      </div>
      <div class="machine-feeder" style="max-height:none">
        <div class="machine-ticket-stage ejecting">
          ${paperHTML(ticket, 0, ticketHorses(ticket))}
        </div>
      </div>
      ${ctx.ticketIds.length > 1 ? `
        <div class="issuing-pager">
          <button type="button" class="btn-secondary btn-sm" data-action="issuing-step" data-delta="-1" ${idx === 0 ? 'disabled' : ''}>‹ 前の馬券</button>
          <span class="issuing-pager-label">${idx + 1} / ${ctx.ticketIds.length}枚目</span>
          <button type="button" class="btn-secondary btn-sm" data-action="issuing-step" data-delta="1" ${idx === ctx.ticketIds.length - 1 ? 'disabled' : ''}>次の馬券 ›</button>
        </div>
      ` : ''}
    </div>

    <div class="block stack">
      ${routeLink(`scope/${encodeURIComponent(ctx.scope)}`, '券面・精算を開く', 'btn-primary full')}
      ${routeLink('races', '続けてレースを選ぶ', 'btn-secondary full')}
    </div>
  `;
}

/* ==========================================================================
   5. Purchased, Scope Detail, Paper Ticket, Settlement
   ========================================================================== */

function purchasedScopes(includeSettled = false) {
  return [...new Set(state.tickets.map(t => t.scope))]
    .filter(key => includeSettled || !state.settlements[key])
    .sort((a, b) => scopeTickets(state, a)[0].races[0].date.localeCompare(scopeTickets(state, b)[0].races[0].date));
}

function renderPurchased() {
  header('購入済み');
  const keys = purchasedScopes(false);
  const openStake = sum(keys.map(k => totalOf(scopeLines(state, k))));
  main.innerHTML = `
    ${warning()}
    ${keys.length ? `
      <div class="summary-strip">
        <span class="muted">未精算の合計（${keys.length}レース）</span>
        <strong class="mono">${pt(openStake)}</strong>
      </div>
      <div class="group">
        ${keys.map(key => {
          const tickets = scopeTickets(state, key);
          const lines = scopeLines(state, key);
          const t0 = tickets[0];
          const kinds = [...new Set(tickets.map(t => TYPES[t.kind].name))].join('・');
          const rName = scopeRaceName(key);
          return `<div class="race-row-wrap">
            <button type="button" class="scope-card-row" style="flex:1;padding-right:8px" data-route="scope/${encodeURIComponent(key)}">
              <span class="scope-main">
                <span class="scope-top"><strong>${h(rName || scopeShortTitle(key))}</strong><span class="status-pill warning">未精算</span></span>
                <span class="scope-sub">${h(t0.races[0].date)}${rName ? ` · ${h(scopeShortTitle(key))}` : ''} · ${h(kinds)}（${lines.length}点 / ${pt(totalOf(lines))}）</span>
              </span>
            </button>
            <button type="button" class="row-quick-btn" data-route="settle/${encodeURIComponent(key)}" aria-label="${h(rName || scopeShortTitle(key))}を精算する">精算</button>
          </div>`;
        }).join('')}
      </div>
    ` : `<div class="group">${empty('未精算の馬券はありません', '発券した馬券がここに並びます。精算済みは「履歴」から確認できます。', routeLink('races', 'レースを探す', 'btn-secondary btn-sm'))}</div>`}
  `;
}

function renderScope(key) {
  const backFallback = ui.navStack.some(r => r.startsWith('history')) ? 'history' : 'purchased';
  header(scopeShortTitle(key), backFallback);
  const lines = scopeLines(state, key);
  const result = state.settlements[key];
  const tickets = scopeTickets(state, key);
  if (!lines.length) throw new Error('購入した馬券が見つかりません。');
  const cost = totalOf(lines);
  const profit = result ? result.total - cost : null;
  const r0 = tickets[0].races[0];
  const isWin5 = tickets[0].kind === 'win5';
  const hasWin = Boolean(result && Object.values(result.inputs).some(i => i.judgment === 'win'));
  const assist = isWin5 ? { horses: {}, finish: null } : getRaceAssist(r0.id);
  const horseCount = Object.keys(assist.horses).length;
  const finishBadges = [];
  if (assist.finish?.first) finishBadges.push(`<span class="finish-rank-pill rank-1">1着 ${h(horseLabel(assist.horses, assist.finish.first))}</span>`);
  if (assist.finish?.second) finishBadges.push(`<span class="finish-rank-pill">2着 ${h(horseLabel(assist.horses, assist.finish.second))}</span>`);
  if (assist.finish?.third) finishBadges.push(`<span class="finish-rank-pill">3着 ${h(horseLabel(assist.horses, assist.finish.third))}</span>`);

  main.innerHTML = `
    <div class="detail-hero">
      <div class="detail-hero-top">
        ${!isWin5 ? gradeBadge(r0.grade) : '<span class="status-pill">WIN5</span>'}
        <span class="status-pill ${result ? (hasWin ? 'positive' : '') : 'warning'}">${result ? (hasWin ? '的中・精算済み' : '精算済み') : '未精算'}</span>
      </div>
      <h2>${h(scopeRaceName(key) || scopeShortTitle(key))}</h2>
      <p class="detail-sub">${h(r0.date)}${!isWin5 ? ` · ${h(titleOf(r0))}` : ''}</p>
      ${finishBadges.length ? `<div class="finish-badge-strip">${finishBadges.join('')}</div>` : ''}
    </div>

    <div class="block">
      <div class="group">
        ${kvRow('購入合計', `${pt(cost)}（${lines.length}点）`)}
        ${result ? kvRow('払戻合計', `<strong>${pt(result.total)}</strong>`) : ''}
        ${result ? kvRow('純損益', `<strong>${signedPt(profit)}</strong>`, profit > 0 ? 'positive' : profit < 0 ? 'danger' : '') : ''}
      </div>
    </div>

    <div class="block stack">
      ${routeLink(`settle/${encodeURIComponent(key)}`, result ? '精算結果を確認・修正' : 'レースを精算する', 'btn-primary full')}
      ${hasWin ? `<button type="button" class="btn-secondary full" data-action="replay-machine" data-scope="${h(key)}">払戻機に馬券を入れてみる</button>` : ''}
      ${!isWin5 ? `<button type="button" class="btn-secondary full" data-action="open-horse-sheet" data-race-id="${h(r0.id)}">${horseCount ? `出走馬メモを編集（${horseCount}頭登録済み）` : '出走馬メモを登録（馬番→馬名）'}</button>` : ''}
    </div>

    <div class="block">
      <div class="section-header"><h2>発行済みの紙馬券<span class="count">${tickets.length}枚</span></h2></div>
      <div class="group">
        ${tickets.map(t => {
          const previewNums = t.lines.slice(0, 2).map(l => selectionText(l)).join(' / ') + (t.lines.length > 2 ? ` 他${t.lines.length - 2}点` : '');
          const ticketPay = result ? sum(t.lines.map(l => result.byLine[l.id])) : null;
          return `<button type="button" class="ticket-row" data-route="ticket/${t.id}">
            <span class="ticket-stub-badge">${h(TYPES[t.kind].name)}</span>
            <span class="scope-main">
              <span class="scope-top"><strong class="mono">${h(previewNums)}</strong></span>
              <span class="scope-sub">${h(dateText(t.at))}発券 · ${t.lines.length}点 · ${pt(totalOf(t.lines))}</span>
            </span>
            <span class="scope-right">
              ${ticketPay != null ? `<span class="scope-delta ${ticketPay > 0 ? 'positive' : 'muted'}">${pt(ticketPay)}</span>` : ''}
              <span class="chevron" aria-hidden="true">›</span>
            </span>
          </button>`;
        }).join('')}
      </div>
    </div>
  `;
}

function renderTicket(id) {
  const t = state.tickets.find(t => t.id === id);
  if (!t) throw new Error('紙馬券が見つかりません。');
  header('紙馬券', `scope/${encodeURIComponent(t.scope)}`);
  const result = state.settlements[t.scope];
  const ticketPay = result ? sum(t.lines.map(l => result.byLine[l.id])) : null;
  const r0 = t.races[0];
  const horses = t.kind === 'win5' ? {} : getRaceAssist(r0.id).horses;
  const usedNums = t.kind === 'win5' || t.kind === 'bracket' ? [] : [...new Set(t.lines.flatMap(l => l.numbers))].sort((a, b) => a - b);
  const matchedHorses = usedNums.filter(n => horses[n]);

  const tHorses = ticketHorses(t);

  main.innerHTML = `
    <div class="ticket-detail">
      ${Array.from({ length: pageCount(t) }, (_, page) => `
        <div class="ticket-page-wrap">
          ${paperHTML(t, page, tHorses)}
          <button type="button" class="btn-secondary full" data-action="share-ticket" data-id="${t.id}" data-page="${page}">${pageCount(t) > 1 ? `${page + 1}ページ目の` : '券面の'}画像を保存・共有</button>
        </div>
      `).join('')}
      ${t.kind !== 'win5' ? `<div class="block"><button type="button" class="btn-secondary full" data-action="open-horse-sheet" data-race-id="${h(r0.id)}">${matchedHorses.length ? '紙馬券の馬名を編集する' : '紙馬券に馬名を入れる（出走馬メモ）'}</button></div>` : ''}
      <div class="block">
        <div class="group">
          ${kvRow('精算状況', result ? '精算済み' : '未精算')}
          ${result ? kvRow('この券の払戻', `<strong>${pt(ticketPay)}</strong>`, ticketPay > 0 ? 'positive' : '') : ''}
        </div>
      </div>
      ${routeLink(`settle/${encodeURIComponent(t.scope)}`, result ? '精算結果を確認・修正' : '精算を開く', 'btn-primary full')}
    </div>
  `;
}

function settlementTotal(key) {
  try {
    const d = settlementDraft(state, key, Date.now());
    return sum(scopeLines(state, key).map(l => payout(l.stake, d.inputs[l.id])));
  } catch { return null; }
}

function settleLineCardHTML(l, input, key, yenMode) {
  const displayVal = yenMode ? oddsToYen100(input.odds) : input.odds;
  const horseTxt = lineHorsesText(l, state.races);
  return `<div class="settle-line ${input.judgment === 'win' ? 'is-win' : ''}">
    <div class="settle-line-head">
      <div style="min-width:0">
        <div class="bet-sel">
          <span class="bet-kind-tag">${h(TYPES[l.kind].name)}</span>
          <span class="bet-numbers">${h(selectionText(l))}</span>
        </div>
        ${horseTxt ? `<span class="bet-horse-sub">${h(horseTxt)}</span>` : ''}
      </div>
      <span class="mono muted" style="font-size:13px;flex-shrink:0">${pt(l.stake)}</span>
    </div>
    <div class="outcome-select" role="group" aria-label="${h(selectionText(l))}の判定">
      ${Object.entries(JUDGMENTS).map(([value, label]) => `<button type="button" data-action="judgment" data-id="${l.id}" data-scope="${h(key)}" data-value="${value}" aria-pressed="${input.judgment === value}">${label}</button>`).join('')}
    </div>
    ${input.judgment === 'win' ? `
      <div class="payout-calc-box">
        <label class="payout-calc-label" for="odds-${l.id}">${yenMode ? '公式の払戻金（100円あたり）' : '確定倍率'}</label>
        <div class="odds-input-wrap">
          <input id="odds-${l.id}" class="control" type="text" inputmode="${yenMode ? 'numeric' : 'decimal'}" autocomplete="off" placeholder="${yenMode ? '例：420（単勝420円なら420）' : '例：4.2'}" aria-label="${h(selectionText(l))}の${yenMode ? '公式払戻金（100円あたり）' : '確定倍率'}" data-odds-line="${l.id}" data-scope="${h(key)}" value="${h(displayVal)}">
          <span class="odds-unit">${yenMode ? '円' : '倍'}</span>
        </div>
        <div class="payout-calc-formula" id="payout-${l.id}">${payoutFormulaHTML(l, input, yenMode)}</div>
      </div>
    ` : `<div class="settle-payout-line" id="payout-${l.id}">${payoutFormulaHTML(l, input, yenMode)}</div>`}
  </div>`;
}

function renderSettlement(key) {
  const d = settlementDraft(state, key, Date.now());
  const result = state.settlements[key];
  const lines = scopeLines(state, key);
  const total = settlementTotal(key);
  const cost = totalOf(lines);
  header(result ? '精算結果を修正' : '手動精算', `scope/${encodeURIComponent(key)}`);
  if (!lines.length) throw new Error('精算する買い目がありません。');
  ui.settlementToken = uid();
  ui.saveFailure = false;

  const isWin5 = lines[0].kind === 'win5';
  const race = !isWin5 ? state.races.find(r => r.id === lines[0].raceIds[0]) : null;
  const maxNum = race?.category === 'overseas' ? 30 : 18;
  const assist = race ? getRaceAssist(race.id) : { horses: {}, finish: null };
  const horses = assist.horses;
  const horseCount = Object.keys(horses).length;
  const fin = assist.finish || { first: '', second: '', third: '', cancelled: [] };

  const pendingCount = lines.filter(l => d.inputs[l.id]?.judgment === 'pending').length;
  const revisions = state.revisions.filter(r => r.scope === key).slice().reverse();
  const unchanged = Boolean(result && JSON.stringify(result.inputs) === JSON.stringify(d.inputs));
  const yenMode = ui.oddsMode === 'yen100';

  // Group lines: put Win / Pending / Refund at top so user only fills winning payouts!
  const focusLines = lines.filter(l => d.inputs[l.id]?.judgment !== 'loss');
  const lossLines = lines.filter(l => d.inputs[l.id]?.judgment === 'loss');
  const collapseLosses = lossLines.length >= 2 && (focusLines.length > 0 || pendingCount === 0);

  const horseSelectOpts = selected => `<option value="">未選択</option>${Array.from({ length: maxNum }, (_, i) => i + 1).map(n => `<option value="${n}" ${Number(selected) === n ? 'selected' : ''}>${h(horseLabel(horses, n))}</option>`).join('')}`;
  const hasBracket = lines.some(l => l.kind === 'bracket');

  main.innerHTML = `
    ${race ? `
      <div class="finish-panel">
        <div class="finish-panel-head">
          <h2>確定着順から自動判定</h2>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="assist-btn" data-action="open-horse-sheet" data-race-id="${h(race.id)}">${horseCount ? `馬名(${horseCount})` : '馬名メモ'}</button>
            <a class="finish-search-link" href="${h(resultSearchURL(race))}" target="_blank" rel="noopener noreferrer">配当検索 ↗</a>
          </div>
        </div>
        <div class="finish-grid">
          <div class="finish-slot"><label for="fin-1">1着</label><select id="fin-1">${horseSelectOpts(fin.first)}</select></div>
          <div class="finish-slot"><label for="fin-2">2着</label><select id="fin-2">${horseSelectOpts(fin.second)}</select></div>
          <div class="finish-slot"><label for="fin-3">3着</label><select id="fin-3">${horseSelectOpts(fin.third)}</select></div>
        </div>
        <button type="button" class="btn-secondary full" data-action="apply-finish" data-scope="${h(key)}" data-race-id="${h(race.id)}">この着順で全${lines.length}点を自動判定する</button>
        ${hasBracket ? '<small style="display:block;margin-top:6px">※ 枠連は出走頭数により枠番が異なるため手動で確認してください</small>' : ''}
      </div>
    ` : ''}

    <div class="settle-toolbar">
      <div class="mode-toggle" role="group" aria-label="配当の入力形式">
        <button type="button" data-action="odds-mode" data-value="yen100" aria-pressed="${yenMode}">100円払戻金(円)</button>
        <button type="button" data-action="odds-mode" data-value="odds" aria-pressed="${!yenMode}">倍率(倍)</button>
      </div>
      <button type="button" class="btn-secondary btn-sm" data-action="mark-loss" data-scope="${h(key)}" ${pendingCount ? '' : 'disabled'}>残りを不的中</button>
    </div>
    <p class="save-badge" id="save-state" role="status" style="margin:0 2px 10px">${pendingCount ? `未判定 ${pendingCount}点` : '全点判定済み'} · 自動保存</p>

    ${collapseLosses ? `
      ${focusLines.length ? `
        <div class="block">
          <div class="section-header"><h2>的中・要確認の買い目<span class="count">${focusLines.length}点</span></h2></div>
          <div class="group">${focusLines.map(l => settleLineCardHTML(l, d.inputs[l.id], key, yenMode)).join('')}</div>
        </div>
      ` : '<div class="alert-banner warning">このレースの的中買い目はありません（下の「精算を確定」で完了できます）</div>'}
      <details class="loss-collapse">
        <summary><span>不的中の買い目（${lossLines.length}点）を表示</span><span class="chevron" aria-hidden="true">›</span></summary>
        <div style="border-top:1px solid var(--border-subtle)">${lossLines.map(l => settleLineCardHTML(l, d.inputs[l.id], key, yenMode)).join('')}</div>
      </details>
    ` : `
      <div class="block">
        <div class="group">${lines.map(l => settleLineCardHTML(l, d.inputs[l.id], key, yenMode)).join('')}</div>
      </div>
    `}

    ${revisions.length ? `
      <div class="block" style="margin-top:16px">
        <div class="section-header"><h2>精算の変更履歴<span class="count">${revisions.length}</span></h2></div>
        <div class="group">
          ${revisions.map(rev => `<div class="revision-item">
            <small>${h(dateText(rev.at))} · ${rev.before ? '修正' : '初回精算'}</small>
            <p class="mono" style="margin:4px 0;font-weight:600">${pt(rev.before?.total || 0)} → ${pt(rev.after.total)}（差額 ${signedPt(rev.delta)}）</p>
            ${lines.filter(l => JSON.stringify(rev.before?.inputs[l.id]) !== JSON.stringify(rev.after.inputs[l.id])).map(l => `<small style="display:block">${h(selectionText(l))}：${h(JUDGMENTS[rev.before?.inputs[l.id]?.judgment] || '未判定')} ${h(rev.before?.inputs[l.id]?.odds || '')} → ${h(JUDGMENTS[rev.after.inputs[l.id].judgment])} ${h(rev.after.inputs[l.id].odds || '')}</small>`).join('')}
          </div>`).join('')}
        </div>
      </div>
    ` : ''}

    <div class="sticky-action">
      ${errorBox()}
      <div class="sticky-bar-row">
        <div class="sticky-meta">
          <span class="sm-sub" id="settlement-sub">${result ? `修正前 ${pt(result.total)}` : `購入 ${pt(cost)}`}</span>
          <span class="sm-val" id="settlement-total">${total == null ? '未確定' : `${pt(total)} (${signedPt(total - cost)})`}</span>
        </div>
        <button type="button" class="btn-primary sticky-cta" id="settlement-commit" data-action="settle" data-scope="${h(key)}" ${total == null || unchanged ? 'disabled' : ''}>${result ? '修正を確定' : '精算を確定'}</button>
      </div>
    </div>
  `;
}

function updateSettlementDisplay(key, lineId) {
  const d = settlementDraft(state, key, Date.now());
  const lines = scopeLines(state, key);
  const line = lines.find(l => l.id === lineId);
  const output = document.getElementById(`payout-${lineId}`);
  if (output && line) {
    output.innerHTML = payoutFormulaHTML(line, d.inputs[lineId], ui.oddsMode === 'yen100');
  }
  const total = settlementTotal(key);
  const cost = totalOf(lines);
  const element = $('#settlement-total');
  if (element) element.textContent = total == null ? '未確定' : `${pt(total)} (${signedPt(total - cost)})`;
  const button = $('#settlement-commit');
  if (button) {
    button.disabled = total == null || ui.saveFailure || Boolean(state.settlements[key] && JSON.stringify(state.settlements[key].inputs) === JSON.stringify(d.inputs));
  }
}

/* ==========================================================================
   6. History Screen
   ========================================================================== */

function activeHistoryFilterCount(f) {
  return ['status', 'outcome', 'kind', 'venue', 'from', 'to'].filter(k => f[k]).length;
}

function renderHistoryListHTML() {
  const f = ui.history;
  const q = (f.search || '').trim();
  const keys = purchasedScopes(true).filter(key => {
    const tickets = scopeTickets(state, key);
    const races = tickets[0].races;
    const result = state.settlements[key];
    if (f.status === 'open' && result || f.status === 'settled' && !result) return false;
    if (f.outcome === 'win' && !Object.values(result?.inputs || {}).some(i => i.judgment === 'win')) return false;
    if (f.outcome === 'loss' && (!result || Object.values(result.inputs).some(i => i.judgment !== 'loss'))) return false;
    if (f.outcome === 'refund' && !Object.values(result?.inputs || {}).some(i => i.judgment === 'refund')) return false;
    if (f.kind && !tickets.some(t => t.kind === f.kind) || f.venue && !races.some(r => r.venue === f.venue)) return false;
    if (f.from && !races.some(r => r.date >= f.from) || f.to && !races.some(r => r.date <= f.to)) return false;
    const text = races.map(r => `${r.date} ${titleOf(r)} ${r.name}`).join(' ') + tickets.map(t => TYPES[t.kind].name).join(' ');
    return !q || text.includes(q);
  }).sort((a, b) => scopeTickets(state, b)[0].at.localeCompare(scopeTickets(state, a)[0].at));

  if (!keys.length) {
    return `<div class="group">${empty('履歴がありません', q || activeHistoryFilterCount(f) ? '条件に一致する購入履歴はありません。' : '馬券を購入するとここに記録されます。', (q || activeHistoryFilterCount(f)) ? '<button type="button" class="btn-secondary btn-sm" data-action="history-reset">絞り込みを解除</button>' : '')}</div>`;
  }

  return `<div class="section-header"><h2>購入履歴<span class="count">${keys.length}件</span></h2></div><div class="group">${keys.map(key => {
    const result = state.settlements[key];
    const tickets = scopeTickets(state, key);
    const t0 = tickets[0];
    const cost = totalOf(scopeLines(state, key));
    const won = result && Object.values(result.inputs).some(i => i.judgment === 'win');
    const profit = result ? result.total - cost : null;
    const rName = scopeRaceName(key);
    const pillCls = !result ? 'warning' : won ? 'positive' : '';
    const pillTxt = !result ? '未精算' : won ? '的中' : '不的中';
    return `<button type="button" class="scope-card-row" data-route="scope/${encodeURIComponent(key)}">
      <span class="scope-main">
        <span class="scope-top"><strong>${h(rName || scopeShortTitle(key))}</strong><span class="status-pill ${pillCls}">${pillTxt}</span></span>
        <span class="scope-sub">${h(t0.races[0].date)}${rName ? ` · ${h(scopeShortTitle(key))}` : ''} · 購入 ${pt(cost)}</span>
      </span>
      <span class="scope-right">
        ${result ? `<span class="scope-amount">${pt(result.total)}</span><span class="scope-delta ${profit > 0 ? 'positive' : profit < 0 ? 'danger' : 'muted'}">${signedPt(profit)}</span>` : '<span class="chevron" aria-hidden="true">›</span>'}
      </span>
    </button>`;
  }).join('')}</div>`;
}

function renderHistory() {
  header('履歴');
  const f = ui.history;
  const fCount = activeHistoryFilterCount(f);
  const chipLabels = {
    status: { open: '未精算', settled: '精算済み' },
    outcome: { win: '的中', loss: '不的中のみ', refund: '返還あり' }
  };
  const chips = [];
  if (f.status) chips.push({ key: 'status', label: chipLabels.status[f.status] });
  if (f.outcome) chips.push({ key: 'outcome', label: chipLabels.outcome[f.outcome] });
  if (f.kind) chips.push({ key: 'kind', label: TYPES[f.kind]?.name || f.kind });
  if (f.venue) chips.push({ key: 'venue', label: f.venue });
  if (f.from) chips.push({ key: 'from', label: `${f.from}〜` });
  if (f.to) chips.push({ key: 'to', label: `〜${f.to}` });

  main.innerHTML = `
    <div class="block">
      <div class="search-row">
        <div class="search-box">
          ${icon('search', 'search-icon')}
          <input id="history-search" type="search" value="${h(f.search || '')}" placeholder="競馬場・レース名・券種で検索" autocomplete="off" aria-label="履歴を検索">
          <button type="button" class="search-clear" id="history-search-clear" data-action="clear-history-search" aria-label="検索をクリア" ${f.search ? '' : 'hidden'}>${icon('close', 'sm')}</button>
        </div>
        <button type="button" class="filter-trigger ${fCount ? 'active' : ''}" data-action="open-history-filter" aria-label="詳細絞り込み">
          ${icon('filter', 'sm')}
          <span>絞込</span>
          ${fCount ? `<span class="filter-count">${fCount}</span>` : ''}
        </button>
      </div>
      ${chips.length ? `<div class="chip-row">${chips.map(c => `<button type="button" class="filter-chip" data-action="remove-history-chip" data-key="${c.key}">${h(c.label)} <span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}
    </div>

    <div id="history-list">${renderHistoryListHTML()}</div>
  `;
}

function openHistoryFilterSheet() {
  const f = ui.history;
  const venues = [...new Set(state.tickets.flatMap(t => t.races).map(r => r.venue))].sort();
  openSheet('履歴の絞り込み', `
    <form id="history-filter-form">
      <div class="field-grid">
        <label class="field"><span>精算状況</span><select name="status">${optionList({ open: '未精算', settled: '精算済み' }, f.status, true)}</select></label>
        <label class="field"><span>結果</span><select name="outcome">${optionList({ win: '的中', loss: '不的中のみ', refund: '返還あり' }, f.outcome, true)}</select></label>
        <label class="field"><span>券種</span><select name="kind">${optionList(TYPES, f.kind, true)}</select></label>
        <label class="field"><span>競馬場</span><select name="venue"><option value="">すべて</option>${venues.map(v => `<option ${f.venue === v ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></label>
        ${field('開始日', 'from', 'date', f.from || '')}
        ${field('終了日', 'to', 'date', f.to || '')}
      </div>
      <div class="actions-row" style="margin-top:16px">
        <button type="button" class="btn-secondary" data-action="history-reset">リセット</button>
        <button type="submit" class="btn-primary">適用する</button>
      </div>
    </form>
  `);
}

/* ==========================================================================
   7. Analysis Screen
   ========================================================================== */

function kpiSummaryHTML(m, unit = 'レース') {
  const rrClass = m.returnRate == null ? '' : m.returnRate >= 100 ? 'positive' : '';
  const profClass = !m.count ? '' : m.profit > 0 ? 'positive' : m.profit < 0 ? 'danger' : '';
  return `<div class="kpi-grid">
    <div class="kpi-cell"><span class="kpi-label">回収率</span><span class="kpi-value ${rrClass}">${rate(m.returnRate)}</span><span class="kpi-sub">払戻 ${m.count ? pt(m.payout) : '—'}</span></div>
    <div class="kpi-cell"><span class="kpi-label">純損益</span><span class="kpi-value ${profClass}">${m.count ? signedPt(m.profit) : '—'}</span><span class="kpi-sub">購入 ${m.count ? pt(m.cost) : '—'}</span></div>
    <div class="kpi-cell"><span class="kpi-label">的中率</span><span class="kpi-value">${rate(m.hitRate)}</span><span class="kpi-sub">${m.wins}/${m.count}${unit}</span></div>
  </div>`;
}

function metricGridHTML(m, unit = 'レース') {
  const rows = [
    ['購入ポイント', m.count ? pt(m.cost) : '—'],
    ['払戻ポイント', m.count ? pt(m.payout) : '—'],
    [`精算済み${unit}数`, `${m.count}${unit}`],
    [`的中${unit}数`, `${m.wins}${unit}`],
    ['最高払戻', m.maxPayout == null ? '—' : pt(m.maxPayout)],
    ['平均購入', m.average == null ? '—' : `${m.average.toLocaleString('ja-JP', { maximumFractionDigits: 1 })} pt`],
    ['最大利益', m.maxProfit == null ? '—' : signedPt(m.maxProfit)],
    ['最大損失', m.maxLoss == null ? '—' : pt(m.maxLoss)]
  ];
  return `<div class="group"><div class="metric-grid">${rows.map(([l, v]) => `<div class="m-item"><span class="m-label">${l}</span><span class="m-val">${v}</span></div>`).join('')}</div></div>`;
}

function graphHTML(items, a) {
  const amounts = new Map();
  if (a.balance) state.ledger.forEach(e => amounts.set(jpDay(e.at), (amounts.get(jpDay(e.at)) || 0) + e.amount));
  else items.forEach(i => amounts.set(i.day, (amounts.get(i.day) || 0) + i.profit));
  let running = 0;
  const points = [];
  [...amounts].sort(([x], [y]) => x.localeCompare(y)).forEach(([day, amount]) => {
    running += amount;
    if (inPeriod(day + 'T12:00:00+09:00', a.period, a.anchor + 'T12:00:00+09:00')) points.push({ day, value: running });
  });
  if (!points.length) return empty('データなし', '精算が完了すると推移グラフが表示されます。', routeLink('races', 'レースを選んで塗る', 'btn-secondary btn-sm'));
  const values = points.map(p => p.value);
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const range = max - min || 1;
  const padL = 56, padR = 16, plotW = 600 - padL - padR, topY = 18, botY = 162, plotH = botY - topY;
  const xy = points.map((p, i) => ({
    x: padL + (points.length === 1 ? plotW / 2 : i / (points.length - 1) * plotW),
    y: botY - (p.value - min) / range * plotH,
    ...p
  }));
  const y0 = botY - (0 - min) / range * plotH;
  const barW = Math.min(20, Math.max(6, Math.floor(plotW / Math.max(points.length * 1.6, 1))));
  return `<svg class="graph" viewBox="0 0 600 194" role="img" aria-label="${a.balance ? '保有ポイント' : '確定馬券損益'}の推移">
    <line x1="${padL}" y1="${topY}" x2="${600 - padR}" y2="${topY}" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
    <line x1="${padL}" y1="${y0}" x2="${600 - padR}" y2="${y0}" stroke="var(--border-strong)"/>
    <line x1="${padL}" y1="${botY}" x2="${600 - padR}" y2="${botY}" stroke="var(--border-subtle)"/>
    <text x="${padL - 8}" y="${topY + 4}" text-anchor="end">${max.toLocaleString('ja-JP')}</text>
    <text x="${padL - 8}" y="${botY + 4}" text-anchor="end">${min.toLocaleString('ja-JP')}</text>
    ${a.bars
      ? xy.map(p => `<rect x="${p.x - barW / 2}" y="${Math.min(y0, p.y)}" width="${barW}" height="${Math.max(3, Math.abs(p.y - y0))}" rx="2" fill="${p.value >= 0 ? 'var(--accent)' : 'var(--danger)'}"/>`).join('')
      : `<polyline points="${xy.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${xy.map(p => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="var(--bg-surface)" stroke="var(--accent)" stroke-width="2"/>`).join('')}`}
    <text x="${padL}" y="186">${xy[0].day.slice(5)}</text>
    <text x="${600 - padR}" y="186" text-anchor="end">${xy.at(-1).day.slice(5)}</text>
  </svg>`;
}

function renderAnalysis() {
  header('分析');
  const a = ui.analysis;
  const items = performances(state, a.period, a.anchor + 'T12:00:00+09:00');
  const normal = metrics(items.filter(i => !i.win5));
  const win5 = metrics(items.filter(i => i.win5));
  const groups = classify(state, items, a.dimension).sort((x, y) => (y.returnRate ?? -1) - (x.returnRate ?? -1));

  main.innerHTML = `
    <div class="block">
      <div class="segments" role="group" aria-label="集計期間">
        ${Object.entries({ all: '累計', year: '年別', month: '月別', week: '週別' }).map(([p, label]) => `<button type="button" data-action="analysis-period" data-value="${p}" aria-pressed="${a.period === p}">${label}</button>`).join('')}
      </div>
      ${a.period !== 'all' ? `<div style="margin-top:8px"><input class="control" type="date" id="analysis-anchor" aria-label="基準日（日本時間）" value="${a.anchor}"></div>` : ''}
    </div>

    <div class="block">
      <div class="section-header"><h2>確定成績<span class="count">${normal.count}レース</span></h2></div>
      ${kpiSummaryHTML(normal)}
      <div style="margin-top:8px">${metricGridHTML(normal)}</div>
    </div>

    ${win5.count ? `<div class="block"><div class="section-header"><h2>WIN5 確定成績<span class="count">${win5.count}組</span></h2></div>${kpiSummaryHTML(win5, '組')}<div style="margin-top:8px">${metricGridHTML(win5, '組')}</div></div>` : ''}

    <div class="block">
      <div class="section-header"><h2>推移</h2></div>
      <div class="group group-pad">
        <div class="graph-controls">
          <div class="segments">
            <button type="button" data-action="analysis-balance" data-value="false" aria-pressed="${!a.balance}">馬券損益</button>
            <button type="button" data-action="analysis-balance" data-value="true" aria-pressed="${a.balance}">保有残高</button>
          </div>
          <div class="segments">
            <button type="button" data-action="analysis-bars" data-value="false" aria-pressed="${!a.bars}">折れ線</button>
            <button type="button" data-action="analysis-bars" data-value="true" aria-pressed="${a.bars}">棒</button>
          </div>
        </div>
        ${graphHTML(items, a)}
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>分類別<span class="count">${items.length}対象</span></h2></div>
      <div class="dim-pills" role="group" aria-label="分類項目">
        ${Object.entries(DIMENSIONS).map(([dim, label]) => `<button type="button" class="dim-pill" data-action="analysis-dimension" data-value="${dim}" aria-pressed="${a.dimension === dim}">${h(label)}</button>`).join('')}
      </div>
      <div class="group">
        ${groups.length ? groups.map(g => {
          const pct = g.returnRate == null ? 0 : Math.min(100, Math.round(g.returnRate / 2));
          const isPlus = (g.returnRate ?? 0) >= 100;
          return `<div class="class-row">
            <div class="class-head">
              <strong>${h(g.label)} <small class="muted">${g.count}${g.label.includes('WIN5') ? '組' : 'R'}</small></strong>
              <span class="class-rate ${isPlus ? 'positive' : ''}">${rate(g.returnRate)}</span>
            </div>
            <div class="class-bar-track"><div class="class-bar-fill ${isPlus ? '' : 'is-loss'}" style="width:${pct}%"></div></div>
            <div class="class-stats">
              <span>的中 ${g.wins}/${g.count} · 購入 ${pt(g.cost)}</span>
              <strong class="${g.profit > 0 ? 'positive' : g.profit < 0 ? 'danger' : ''}">${signedPt(g.profit)}</strong>
            </div>
          </div>`;
        }).join('') : empty('データなし', '精算済みの記録が増えると分類別の傾向を比較できます。')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   8. Points, Settings & Interactive Payout Machine (Zero Persistence Calls)
   ========================================================================== */

function renderPoints() {
  header('ポイント', 'races');
  const bal = balance(state);
  const monthly = sum(state.ledger.filter(e => e.kind === 'monthly').map(e => e.amount));
  const profit = sum(state.ledger.filter(e => ['purchase', 'payout', 'correction'].includes(e.kind)).map(e => e.amount));
  main.innerHTML = `
    ${warning()}
    <div class="points-hero">
      <div class="ph-label">現在の保有ポイント</div>
      <div class="ph-val ${bal < 0 ? 'danger' : ''}">${pt(bal)}</div>
      <div class="points-breakdown">
        <div class="pb-item"><small>初期元本</small><strong>10,000 pt</strong></div>
        <div class="pb-item"><small>月次配布</small><strong>${pt(monthly)}</strong></div>
        <div class="pb-item"><small>馬券損益</small><strong class="${profit > 0 ? 'positive' : profit < 0 ? 'danger' : ''}">${signedPt(profit)}</strong></div>
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>増減履歴<span class="count">${state.ledger.length}件</span></h2></div>
      <div class="group">
        ${state.ledger.slice().reverse().map(e => `<div class="revision-item">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px">
            <strong>${h(e.note)}</strong>
            <strong class="mono ${e.amount > 0 ? 'positive' : e.amount < 0 ? '' : 'muted'}">${signedPt(e.amount)}</strong>
          </div>
          <small>${h(dateText(e.at))}（日本時間）</small>
        </div>`).join('')}
      </div>
    </div>
  `;
}

function renderSettings() {
  header('設定');
  const theme = getTheme();
  const raceCount = purchasedScopes(true).length;
  const ticketCount = state.tickets.length;
  const hasUpdate = Boolean(workerRegistration?.waiting);
  const persistLabel = ui.persistGranted === true ? '保護有効' : ui.persistGranted === false ? 'ブラウザ管理' : '自動保存中';
  main.innerHTML = `
    <div class="block">
      <div class="section-header"><h2>外観</h2></div>
      <div class="group group-pad">
        <div class="segments" role="group" aria-label="カラーテーマ">
          <button type="button" data-action="theme" data-value="auto" aria-pressed="${theme === 'auto'}">システム自動</button>
          <button type="button" data-action="theme" data-value="light" aria-pressed="${theme === 'light'}">ライト</button>
          <button type="button" data-action="theme" data-value="dark" aria-pressed="${theme === 'dark'}">ダーク</button>
        </div>
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>ガイドと共有</h2></div>
      <div class="group">
        <button type="button" class="group-item" data-action="open-guide-sheet">
          <span><strong>使い方ガイド</strong><br><small>発券から精算までの3ステップと活用ヒント</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
        <button type="button" class="group-item" data-action="share-app">
          <span><strong>このアプリを共有・URLをコピー</strong><br><small>友達やXへリンクを送れます</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>データ管理・引き継ぎ<span class="count">${raceCount}レース · ${ticketCount}枚</span></h2></div>
      <div class="group">
        <button type="button" class="group-item" data-action="open-backup-sheet">
          <span><strong>バックアップを保存・引き継ぎ</strong><br><small>ファイル保存やコピーで他ブラウザ・端末へ移行</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
        <button type="button" class="group-item" data-action="open-restore-sheet">
          <span><strong>バックアップから復元</strong><br><small>保存したファイル・引き継ぎテキストを読み込む</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
        <button type="button" class="group-item" data-action="persist">
          <span><strong>端末データの保護を依頼</strong><br><small>現在の状態：${h(persistLabel)}</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
        ${hasUpdate ? `<button type="button" class="group-item" data-action="update-app">
          <span><strong class="positive">更新して再読み込み</strong><br><small>新しいバージョンが届いています（データは保持）</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>` : `<button type="button" class="group-item" data-action="check-update">
          <span><strong>アプリの更新を確認</strong><br><small>最新の状態か確認します（データは保持）</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>`}
      </div>
      <p class="settings-footnote">データは端末内に自動保存され、外部サーバーへ送信されません。Xなどのアプリ内ブラウザから長く続ける場合は、Safariで開いて「ホーム画面に追加」すると7日以上空いてもデータが消えにくくなります。</p>
    </div>

    <div class="block">
      <div class="section-header"><h2>このアプリについて</h2></div>
      <div class="group">
        <details>
          <summary><span>免責事項・プライバシー</span><span class="chevron" aria-hidden="true">›</span></summary>
          <div class="legal-body">
            <ul>
              <li>本アプリは架空ポイント（初期 10,000 pt・翌月から毎月 3,000 pt）のみを使う無料シミュレーションです。実際の金銭のやり取り・投票・換金・課金は一切ありません。</li>
              <li>JRA・地方競馬（NAR）その他関係団体の公式サービスではありません。</li>
              <li>購入・精算・馬名メモなどの記録はすべてご利用端末内のみに保存され、開発者や外部サーバーへ送信されません。</li>
              <li>内蔵の年間カレンダーは参考データに基づく目安であり、公式の開催日・条件と異なる場合があります。</li>
            </ul>
          </div>
        </details>
        <details style="border-top:1px solid var(--border-subtle)">
          <summary><span>データ出典</span><span class="chevron" aria-hidden="true">›</span></summary>
          <div class="source-links" style="border-top:1px solid var(--border-subtle)">
            ${gameCalendar.sources.map(source => `<a class="source-link-item" href="${h(source.url)}" target="_blank" rel="noopener noreferrer"><span>${h(source.title)}</span><span aria-hidden="true">↗</span></a>`).join('')}
          </div>
        </details>
      </div>
    </div>

    <div class="block">
      <div class="section-header"><h2>初期化</h2></div>
      <div class="group">
        <button type="button" class="group-item danger" data-action="reset-first">
          <span><strong>全データを初期化</strong><br><small>10,000 ptから新しく開始します</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  `;
}

function renderMachine() {
  if (!animationContext) { go('purchased'); return; }
  const a = animationContext;
  const tickets = a.receipt.winningIds.map(id => state.tickets.find(t => t.id === id)).filter(Boolean);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const done = a.index >= tickets.length || reduced;
  const t = tickets[a.index];
  const result = state.settlements[a.scope];
  const runningPaid = a.paidSoFar || 0;
  const shownAmount = done ? a.receipt.total : runningPaid;
  header('自動払戻機', `scope/${encodeURIComponent(a.scope)}`);

  const statusText = done
    ? 'お受け取りください'
    : a.ingesting
      ? '馬券を読み取っています…'
      : '的中馬券を挿入口へ入れてください';

  main.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
      <span class="status-pill positive">精算済み</span>
      <button type="button" class="btn-ghost btn-sm" data-action="machine-skip">${done ? '閉じる' : 'スキップ'}</button>
    </div>

    <div class="machine">
      <div class="machine-head">
        <h3>AUTOMATIC PAYOUT MACHINE</h3>
        <span class="machine-led" id="machine-led">${done ? '払戻完了' : a.ingesting ? '読取中' : '投入待機'}</span>
      </div>
      <div class="machine-display">
        <span class="machine-display-sub" id="machine-lcd-sub">${statusText}</span>
        <span class="machine-display-val" id="machine-lcd-val">${pt(shownAmount)}</span>
      </div>
      <div class="machine-slot-wrap">
        <span class="machine-slot-label">▲ 馬券挿入口 ▲</span>
        <div class="machine-slot ${!done && !a.ingesting ? 'ready' : ''}"></div>
      </div>

      ${!done ? `
        <div class="machine-feeder">
          <div class="machine-ticket-stage ${a.ingesting ? 'ingesting' : 'awaiting'}" id="machine-ticket" data-action="machine-insert" role="button" tabindex="0" aria-label="紙馬券を挿入口へ入れる">
            ${paperHTML(t, 0, ticketHorses(t))}
          </div>
        </div>
        ${!a.ingesting ? `
          <div class="machine-hint">馬券をタップ、または上にスワイプして投入</div>
          <div style="margin-top:10px"><button type="button" class="btn-primary full" data-action="machine-insert">馬券を機械に入れる（${a.index + 1} / ${tickets.length}枚目）</button></div>
        ` : `<div class="machine-state">紙馬券 ${a.index + 1} / ${tickets.length}枚 読取中…</div>`}
      ` : `
        <div class="machine-complete-tray">
          <strong>${pt(a.receipt.total)} 払戻完了</strong>
          <span>損益 ${signedPt(a.receipt.total - totalOf(scopeLines(state, a.scope)))}</span>
        </div>
      `}
    </div>

    ${done ? `<div class="block"><button type="button" class="btn-primary full" data-action="machine-skip">レース詳細へ戻る</button></div>` : ''}
  `;
}

function triggerMachineInsert() {
  const a = animationContext;
  if (!a || a.ingesting) return;
  const tickets = a.receipt.winningIds.map(id => state.tickets.find(t => t.id === id)).filter(Boolean);
  const t = tickets[a.index];
  if (!t) return;
  const result = state.settlements[a.scope];
  const ticketPay = sum(t.lines.map(l => result.byLine[l.id]));
  const startVal = a.paidSoFar || 0;
  const endVal = startVal + ticketPay;

  a.ingesting = true;
  const el = $('#machine-ticket');
  if (el) { el.classList.remove('awaiting'); el.classList.add('ingesting'); }
  const led = $('#machine-led');
  if (led) led.textContent = '読取中';
  const sub = $('#machine-lcd-sub');
  if (sub) sub.textContent = '馬券を読み取っています…';
  const hint = $('.machine-hint');
  if (hint) hint.textContent = '紙馬券を読み取り中です…';
  document.querySelectorAll('[data-action="machine-insert"]').forEach(b => { if (b.tagName === 'BUTTON') b.disabled = true; });

  animationTimer = setTimeout(() => {
    const valEl = $('#machine-lcd-val');
    const lcdSub = $('#machine-lcd-sub');
    if (lcdSub) lcdSub.textContent = `的中！ +${pt(ticketPay)}`;
    const t0 = performance.now();
    const dur = 680;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      if (valEl) valEl.textContent = pt(Math.round(startVal + ticketPay * eased));
      if (p < 1) animationFrame = requestAnimationFrame(step);
      else {
        a.paidSoFar = endVal;
        animationTimer = setTimeout(() => {
          if (currentRoute().page === 'machine' && animationContext === a) {
            a.index++;
            a.ingesting = false;
            render();
          }
        }, 550);
      }
    };
    animationFrame = requestAnimationFrame(step);
  }, 900);
}

function bindMachineGesture() {
  const el = $('#machine-ticket');
  if (!el) return;
  let startY = null;
  el.addEventListener('pointerdown', e => {
    if (animationContext?.ingesting) return;
    startY = e.clientY;
  });
  el.addEventListener('pointermove', e => {
    if (startY == null || animationContext?.ingesting) return;
    const dy = e.clientY - startY;
    if (dy < -36) { startY = null; triggerMachineInsert(); }
  });
  el.addEventListener('pointerup', () => { startY = null; });
  el.addEventListener('pointercancel', () => { startY = null; });
}

/* ==========================================================================
   Dialogs & Bottom Sheets
   ========================================================================== */

function ask(title, body, confirm = '確認する', danger = false) {
  return new Promise(resolve => {
    dialogResolve = resolve;
    $('#dialog-body').innerHTML = `<h2>${h(title)}</h2><p>${body}</p><div class="dialog-actions"><button type="button" class="btn-secondary" data-dialog="cancel">キャンセル</button><button type="button" class="${danger ? 'btn-destructive-solid' : 'btn-primary'}" data-dialog="ok">${h(confirm)}</button></div>`;
    dialog.showModal();
  });
}

function closeDialog(result) {
  const resolve = dialogResolve;
  dialogResolve = null;
  if (dialog.open) dialog.close();
  resolve?.(result);
}

dialog.addEventListener('cancel', () => { dialogResolve?.(false); dialogResolve = null; });
dialog.addEventListener('click', event => {
  if (event.target === dialog) { closeDialog(false); return; }
  const button = event.target.closest('[data-dialog]');
  if (button) closeDialog(button.dataset.dialog === 'ok');
});

function openSheet(title, bodyHTML, onFormSubmit = null) {
  sheetHandler = onFormSubmit;
  $('#sheet-body').innerHTML = `<div class="sheet-header"><h2>${h(title)}</h2><button type="button" class="sheet-close" data-sheet-close aria-label="閉じる">${icon('close', 'sm')}</button></div>${bodyHTML}`;
  sheet.showModal();
}

function closeSheet() {
  sheetHandler = null;
  if (sheet.open) sheet.close();
}

sheet.addEventListener('cancel', () => { sheetHandler = null; });
sheet.addEventListener('click', event => {
  if (event.target === sheet || event.target.closest('[data-sheet-close]')) closeSheet();
});

function openStakeSheet(title, currentStake, onApply) {
  openSheet(title, `
    <div class="stake-presets">
      ${STAKE_PRESETS.map(v => `<button type="button" class="stake-preset ${v === currentStake ? 'active' : ''}" data-action="pick-stake-preset" data-val="${v}">${v.toLocaleString('ja-JP')}</button>`).join('')}
    </div>
    <form id="stake-form">
      ${field('自由入力（100 pt以上、100 pt刻み）', 'stake', 'number', currentStake, 'required min="100" step="100" inputmode="numeric"')}
      <p class="error" id="dialog-error" hidden></p>
      <div class="actions-row" style="margin-top:16px">
        <button type="button" class="btn-secondary" data-sheet-close>キャンセル</button>
        <button type="submit" class="btn-primary">適用する</button>
      </div>
    </form>
  `, async form => {
    const stake = Number(new FormData(form).get('stake'));
    await onApply(stake);
    closeSheet();
  });
}

function openHorseMemoSheet(raceId, tab = ui.horseSheetTab || 'edit') {
  const r = state.races.find(x => x.id === raceId);
  if (!r) return;
  ui.horseSheetTab = tab;
  const maxNum = r.category === 'overseas' ? 30 : 18;
  const horses = getRaceAssist(raceId).horses;

  // Highlight horse numbers currently picked in composer or already purchased for this race
  const pickedSet = new Set();
  if (ui.compose?.key === raceId && ui.compose.kind !== 'bracket') {
    ui.compose.groups.slice(0, groupCount(ui.compose)).flat().forEach(n => pickedSet.add(n));
  }
  scopeLines(state, scopeKey([raceId])).forEach(l => {
    if (l.kind !== 'bracket') l.numbers.forEach(n => pickedSet.add(n));
  });
  const orderedNums = Array.from({ length: maxNum }, (_, i) => i + 1)
    .sort((a, b) => Number(pickedSet.has(b)) - Number(pickedSet.has(a)) || a - b);

  const isPaste = tab === 'paste';
  openSheet(`出走馬メモ · ${titleOf(r)}`, `
    <div class="segments" style="margin-bottom:12px" role="group" aria-label="入力方法">
      <button type="button" data-action="horse-sheet-tab" data-race-id="${h(raceId)}" data-tab="edit" aria-pressed="${!isPaste}">馬番ごとに入力</button>
      <button type="button" data-action="horse-sheet-tab" data-race-id="${h(raceId)}" data-tab="paste" aria-pressed="${isPaste}">出馬表を貼付</button>
    </div>
    ${isPaste ? `
      <form id="horse-paste-form" data-race-id="${h(raceId)}">
        <label class="field">
          <span>netkeiba・JRAなどの出馬表テキストを貼り付け</span>
          <textarea name="paste" class="sheet-textarea" placeholder="例：\n1 1 ドウデュース\n2 3 イクイノックス\n5番 ジャスティンパレス"></textarea>
        </label>
        <p class="error" id="dialog-error" hidden></p>
        <div class="actions-row" style="margin-top:14px">
          <button type="button" class="btn-secondary" data-sheet-close>キャンセル</button>
          <button type="submit" class="btn-primary">自動読取して保存</button>
        </div>
      </form>
    ` : `
      <form id="horse-edit-form" data-race-id="${h(raceId)}">
        <div class="horse-edit-grid">
          ${orderedNums.map(n => `<div class="horse-edit-row"><span class="horse-edit-num ${pickedSet.has(n) ? 'is-picked' : ''}">${String(n).padStart(2, '0')}</span><input type="text" name="h_${n}" value="${h(horses[n] || '')}" maxlength="26" placeholder="${pickedSet.has(n) ? '選択中の馬名（任意）' : `${n}番の馬名（任意）`}" autocomplete="off"></div>`).join('')}
        </div>
        <div class="actions-row" style="margin-top:14px">
          <button type="button" class="btn-secondary" data-action="clear-horse-memo" data-race-id="${h(raceId)}">全消去</button>
          <button type="submit" class="btn-primary">保存する</button>
        </div>
      </form>
    `}
  `, async form => {
    if (form.id === 'horse-paste-form') {
      const text = String(new FormData(form).get('paste') || '');
      const parsed = parseHorseListText(text, maxNum);
      const count = Object.keys(parsed).length;
      if (!count) throw new Error('馬番と馬名を読み取れませんでした。「1 ドウデュース」のように馬番と馬名を含むテキストを貼り付けてください。');
      saveRaceHorses(raceId, { ...horses, ...parsed });
      closeSheet();
      render();
      toast(`${count}頭の馬名を取り込みました`);
    } else if (form.id === 'horse-edit-form') {
      const f = new FormData(form);
      const next = {};
      for (let n = 1; n <= maxNum; n++) {
        const val = String(f.get(`h_${n}`) || '').trim();
        if (val) next[n] = val;
      }
      saveRaceHorses(raceId, next);
      closeSheet();
      render();
      toast(`${Object.keys(next).length}頭の馬名を保存しました`);
    }
  });
}

function openGuideSheet() {
  openSheet('使い方ガイド', `
    <div class="guide-list">
      <div class="guide-step"><span class="guide-num">1</span><div><strong>レースを選んで「塗る」</strong><p>年間1,871レースから探すか、手動追加してマークシートを開きます。出走馬メモにnetkeiba等の出馬表を貼り付けると馬名も表示されます。</p></div></div>
      <div class="guide-step"><span class="guide-num">2</span><div><strong>マークシートで発券＆紙馬券を保存</strong><p>券種・馬番・1点金額を塗りつぶして発券。馬名入りの紙馬券はPNG画像として保存・Xへ共有できます。</p></div></div>
      <div class="guide-step"><span class="guide-num">3</span><div><strong>確定着順＆100円払戻金で自動精算</strong><p>レース後に1〜3着を選ぶと全買い目を自動判定。公式の100円あたり払戻金を入れるだけで購入口数分を自動計算し、自動払戻機で受け取れます。</p></div></div>
    </div>
    <p class="settings-footnote" style="margin:0 0 14px">※ 初期10,000 pt（翌月から毎月3,000 pt補充）の無料シミュレーションです。現金・換金はありません。データはご利用端末内に自動保存されます。</p>
    <button type="button" class="btn-primary full" data-sheet-close>閉じる</button>
  `);
}

function openTicketImageSheet(ticket, page) {
  const horses = ticketHorses(ticket);
  const dataUrl = ticketDataURL(ticket, page, 3, horses);
  const hasNativeShare = Boolean(navigator.share && navigator.canShare);
  openSheet('紙馬券の画像', `
    <div class="ticket-preview-wrap">
      <img class="ticket-preview-img" src="${dataUrl}" alt="紙馬券の画像プレビュー">
    </div>
    <p class="settings-footnote" style="margin:0 0 14px;text-align:center">スマホでは上の画像を長押しして「写真に保存」できます。</p>
    <div class="stack">
      ${hasNativeShare ? `<button type="button" class="btn-primary full" data-action="native-share-ticket" data-id="${h(ticket.id)}" data-page="${page}">${icon('share', 'sm')}<span>共有シートで送る（X・写真保存）</span></button>` : ''}
      <button type="button" class="${hasNativeShare ? 'btn-secondary' : 'btn-primary'} full" data-action="download-ticket-png" data-id="${h(ticket.id)}" data-page="${page}">${icon('download', 'sm')}<span>PNG画像をダウンロード</span></button>
      <button type="button" class="btn-ghost full" data-sheet-close>閉じる</button>
    </div>
  `);
}

function openBackupSheet() {
  const raceCount = purchasedScopes(true).length;
  const ticketCount = state.tickets.length;
  openSheet('バックアップを保存・引き継ぎ', `
    <p style="font-size:13px;color:var(--ink-secondary);line-height:1.6;margin-bottom:14px">
      現在の残高（${pt(balance(state))}）・購入 ${raceCount}レース・紙馬券 ${ticketCount}枚・出走馬メモをまとめてバックアップします。X内ブラウザからSafari／ホーム画面へ移すときにも使えます。
    </p>
    <div class="stack">
      <button type="button" class="btn-primary full" data-action="backup-download">${icon('download', 'sm')}<span>JSONファイルとして保存</span></button>
      <button type="button" class="btn-secondary full" data-action="backup-copy">${icon('copy', 'sm')}<span>引き継ぎテキストをコピー</span></button>
      <button type="button" class="btn-ghost full" data-sheet-close>閉じる</button>
    </div>
  `);
}

function openRestoreSheet() {
  openSheet('バックアップから復元', `
    <form id="backup-restore-form">
      <label class="file-pick-label" style="margin-bottom:12px">
        ${icon('upload', 'sm')}
        <span id="restore-file-name">JSONファイルを選択する</span>
        <input id="restore-file-input" type="file" accept=".json,application/json,text/plain">
      </label>
      <label class="field">
        <span>または引き継ぎテキストを貼り付け</span>
        <textarea id="restore-textarea" name="backup" class="sheet-textarea" placeholder='{"app":"uma-points",...}'></textarea>
      </label>
      <p class="error" id="dialog-error" hidden></p>
      <div class="actions-row" style="margin-top:14px">
        <button type="button" class="btn-secondary" data-sheet-close>キャンセル</button>
        <button type="submit" class="btn-primary">確認して復元</button>
      </div>
    </form>
  `, async form => {
    const raw = String(new FormData(form).get('backup') || '');
    const parsed = parseBackupText(raw);
    const { orders, tickets, settlements, assistRaces } = parsed.summary;
    const msg = `残高 ${pt(balance(parsed.state))}・購入 ${orders}件・紙馬券 ${tickets}枚・精算 ${settlements}件${assistRaces ? `・馬名メモ ${assistRaces}レース` : ''} を復元します。現在の端末データは上書きされます。`;
    closeSheet();
    if (!await ask('バックアップから復元しますか？', msg, '復元する', true)) return;
    await saving;
    const updated = await store.update(s => {
      Object.keys(s).forEach(k => delete s[k]);
      Object.assign(s, clone(parsed.state));
      calendarMigration(s);
    });
    state = updated.state;
    replaceAllRaceAssist(parsed.assist);
    ui.compose = null;
    ui.checkout = null;
    ui.issuing = null;
    animationContext = null;
    render();
    toast('バックアップを復元しました');
  });
}

function downloadBackupJSON() {
  const payload = createBackupObject(state, exportAllRaceAssist());
  const json = JSON.stringify(payload);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `uma-points-backup-${jpDay(Date.now())}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function copyBackupText() {
  const payload = createBackupObject(state, exportAllRaceAssist());
  const json = JSON.stringify(payload);
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(json);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = json;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  const ok = document.execCommand?.('copy');
  ta.remove();
  return Boolean(ok);
}

async function shareAppURL() {
  const url = `${location.origin}${location.pathname}`;
  const title = 'うまポイント';
  const text = '現金なし・登録不要で遊べる無料競馬シミュレーター。本物風マークシートと馬名入り紙馬券で予想＆収支管理！';
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; }
    catch (error) { if (error.name === 'AbortError') return 'cancelled'; }
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return 'copied';
  }
  const ta = document.createElement('textarea');
  ta.value = url;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  document.execCommand?.('copy');
  ta.remove();
  return 'copied';
}

/* ==========================================================================
   Purchase Execution & Hold-to-Confirm
   ========================================================================== */

async function buy() {
  if (busy || !ui.checkout) return;
  busy = true;
  const button = $('#purchase-hold');
  if (button) button.disabled = true;
  try {
    await saving;
    if (ui.saveFailure) throw new Error('未保存の入力があります。確認してから再実行してください。');
    const order = await run('purchase', { preview: ui.checkout.preview, token: ui.checkout.token }, false);
    const issued = state.tickets.filter(t => t.orderId === order.id);
    const first = issued[0];
    const total = sum(order.lines.map(l => l.stake));
    ui.checkout = null;
    ui.issuing = { scope: first.scope, ticketIds: issued.map(t => t.id), total, index: 0 };
    ui.navStack = ['purchased'];
    go('issuing', { replace: true });
  } catch (error) {
    errorMessage(error);
    if (button) button.disabled = false;
  } finally {
    busy = false;
  }
}

function bindHold() {
  const button = $('#purchase-hold');
  if (!button || button.disabled) return;
  let timer = null, started = 0, complete = false;
  const cancel = () => { clearTimeout(timer); timer = null; button.classList.remove('holding'); };
  const start = event => {
    if (busy || button.disabled || document.hidden || event.button > 0) return;
    cancel();
    started = performance.now();
    complete = false;
    button.classList.add('holding');
    if (event.pointerId != null) button.setPointerCapture(event.pointerId);
    timer = setTimeout(() => {
      if (document.hidden || performance.now() - started < 990) return;
      complete = true; cancel(); buy();
    }, 1000);
  };
  button.addEventListener('pointerdown', start);
  button.addEventListener('pointerup', cancel);
  button.addEventListener('pointercancel', cancel);
  button.addEventListener('lostpointercapture', cancel);
  button.addEventListener('contextmenu', e => e.preventDefault());
  button.addEventListener('keydown', e => { if ([' ', 'Enter'].includes(e.key) && !e.repeat) { e.preventDefault(); start(e); } });
  button.addEventListener('keyup', e => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!complete) cancel(); } });
  document.addEventListener('visibilitychange', cancel, { once: true });
}

/* ==========================================================================
   Event Delegation (Click, Change, Input, IME, Submit)
   ========================================================================== */

document.addEventListener('compositionstart', () => { composingIME = true; });
document.addEventListener('compositionend', event => {
  composingIME = false;
  const target = event.target;
  if (target?.id === 'race-search') {
    ui.raceSearch = target.value;
    const clearBtn = $('#race-search-clear');
    if (clearBtn) clearBtn.hidden = !target.value;
    const list = $('#races-list');
    if (list) list.innerHTML = renderRacesListHTML();
  } else if (target?.id === 'history-search') {
    ui.history.search = target.value;
    const clearBtn = $('#history-search-clear');
    if (clearBtn) clearBtn.hidden = !target.value;
    const list = $('#history-list');
    if (list) list.innerHTML = renderHistoryListHTML();
  }
});

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-route],[data-action]');
  if (!target) return;
  if (target.dataset.route) { go(target.dataset.route); return; }
  const action = target.dataset.action, id = target.dataset.id, key = target.dataset.scope;
  try {
    if (action === 'back') { await goBack(target.dataset.fallback || 'races'); return; }
    if (action === 'theme') { setTheme(target.dataset.value); render(); return; }
    if (action === 'dismiss-welcome') { dismissWelcome(); $('#welcome-card')?.remove(); return; }
    if (action === 'issuing-step') {
      if (!ui.issuing) return;
      ui.issuing.index = Math.max(0, Math.min((ui.issuing.index || 0) + Number(target.dataset.delta), ui.issuing.ticketIds.length - 1));
      render();
      return;
    }

    /* Races Controls */
    if (action === 'week-step') {
      const p = state.preferences;
      const cur = gamePeriod(p.gameMonth, p.gameWeek);
      const idx = gameCalendar.periods.findIndex(slot => slot.id === cur.id);
      const next = gameCalendar.periods[(idx + Number(target.dataset.delta) + gameCalendar.periods.length) % gameCalendar.periods.length];
      await run('preferences', { gameMonth: next.month, gameWeek: next.week, gameVenue: '' });
      return;
    }
    if (action === 'open-period-sheet') { openPeriodSheet(); return; }
    if (action === 'sheet-current-week') {
      const period = currentGamePeriod();
      closeSheet();
      await run('preferences', { gameMonth: period.month, gameWeek: period.week, gameVenue: '' });
      return;
    }
    if (action === 'sheet-apply-period') {
      const m = Number($('#sheet-month')?.value || 1);
      const w = Number($('#sheet-week')?.value || 1);
      const period = gamePeriod(m, w);
      closeSheet();
      await run('preferences', { gameMonth: period.month, gameWeek: period.week, gameVenue: '' });
      return;
    }
    if (action === 'open-race-filter') { openRaceFilterSheet(); return; }
    if (action === 'sheet-apply-race-filter') {
      const gameCategory = $('#sheet-game-category')?.value || '';
      const gameVenue = $('#sheet-game-venue')?.value || '';
      const gameCondition = $('#sheet-game-condition')?.value || '';
      closeSheet();
      await run('preferences', { gameCategory, gameVenue, gameCondition });
      return;
    }
    if (action === 'sheet-reset-race-filter' || action === 'race-filter-reset') {
      closeSheet();
      ui.raceSearch = '';
      await run('preferences', { gameCategory: '', gameVenue: '', gameCondition: '' });
      return;
    }
    if (action === 'race-quick') {
      const mode = target.dataset.mode;
      if (mode === 'all') await run('preferences', { gameCategory: '', gameVenue: '', gameCondition: '' });
      else if (mode === 'graded') await run('preferences', { gameCategory: '', gameVenue: '', gameCondition: 'graded' });
      else if (mode === 'central') await run('preferences', { gameCategory: 'central', gameVenue: '', gameCondition: '' });
      else if (mode === 'local') await run('preferences', { gameCategory: 'local', gameVenue: '', gameCondition: '' });
      return;
    }
    if (action === 'remove-race-chip') {
      const k = target.dataset.key;
      const patch = { [k]: '' };
      if (k === 'gameCategory') patch.gameVenue = '';
      await run('preferences', patch);
      return;
    }
    if (action === 'clear-race-search') { ui.raceSearch = ''; render(); $('#race-search')?.focus(); return; }
    if (action === 'game-current') {
      const period = currentGamePeriod();
      await run('preferences', { gameMonth: period.month, gameWeek: period.week, gameVenue: '', gameCategory: '', gameCondition: '' });
      return;
    }
    if (action === 'today') { await run('preferences', { date: jpDay(Date.now()), category: '', venue: '' }); return; }

    /* Program Buy Direct */
    if (action === 'program-buy') {
      if (ui.openingProgram) return;
      ui.openingProgram = true;
      try {
        const program = gameCalendar.programs.find(p => p.id === id);
        if (!program) throw new Error('レースが見つかりません。');
        const day = jpDay(Date.now());
        let r = state.races.find(r => originOf(r)?.programId === id && r.date === day && !isSettled(state, r.id));
        if (!r) {
          r = raceFromProgram(program, { day });
          const used = new Set(state.races.filter(x => x.date === day && x.venue === r.venue).map(x => x.number));
          r.number = Array.from({ length: 99 }, (_, i) => i + 1).find(n => !used.has(n));
          if (!r.number) throw new Error('この開催のレース数が上限です。開催日を変更してください。');
          await run('raceSave', r, false);
        }
        go('compose/' + r.id);
      } finally { ui.openingProgram = false; }
      return;
    }

    /* Editor Quick Presets */
    if (action === 'preset-number') {
      const input = document.querySelector('#race-form input[name="number"]');
      if (input) { input.value = target.dataset.val; ui.editDirty = true; }
      document.querySelectorAll('[data-action="preset-number"]').forEach(b => b.setAttribute('aria-pressed', String(b === target)));
      return;
    }
    if (action === 'preset-distance') {
      const input = document.querySelector('#race-form input[name="distance"]');
      if (input) { input.value = target.dataset.val; ui.editDirty = true; }
      document.querySelectorAll('[data-action="preset-distance"]').forEach(b => b.setAttribute('aria-pressed', String(b === target)));
      return;
    }

    /* Marksheet Compose Controls */
    if (action === 'bet-kind') {
      ui.compose.kind = target.dataset.value;
      ui.compose.method = allowedMethods(ui.compose.kind)[0];
      ui.compose.groups = [[], [], [], [], []];
      ui.compose.active = 0;
      render();
      return;
    }
    if (action === 'bet-method') {
      ui.compose.method = target.dataset.value;
      ui.compose.groups = [[], [], [], [], []];
      ui.compose.active = 0;
      render();
      return;
    }
    if (action === 'compose-stake') {
      ui.compose.stake = Number(target.dataset.val);
      const wrap = $('#ms-stake-grid');
      if (wrap) wrap.outerHTML = stakeMarksHTML(ui.compose.stake);
      syncComposeUI();
      return;
    }
    if (action === 'compose-stake-custom') {
      openStakeSheet('1点あたりの金額', ui.compose.stake, async stake => {
        if (!Number.isSafeInteger(stake) || stake < 100 || stake % 100) throw new Error('100 pt以上、100 pt刻みで入力してください。');
        ui.compose.stake = stake;
        const wrap = $('#ms-stake-grid');
        if (wrap) wrap.outerHTML = stakeMarksHTML(ui.compose.stake);
        syncComposeUI();
      });
      return;
    }
    if (action === 'number') {
      const c = ui.compose;
      const n = Number(target.dataset.number);
      const selected = c.groups[c.active];
      const wasSelected = selected.includes(n);
      if (wasSelected) {
        c.groups[c.active] = selected.filter(v => v !== n);
      } else {
        const size = TYPES[c.kind].size;
        const isAxisSlot = ['wheel', 'multi'].includes(c.method) && c.active === 0;
        const singleSlot = (c.method === 'normal' && size > 1) || (isAxisSlot && size === 2);
        if (isAxisSlot && size > 2 && selected.length >= size - 1) {
          toast(`軸は${size - 1}頭までです。「相手」欄に切り替えてください`);
          return;
        }
        c.groups[c.active] = (singleSlot ? [n] : [...selected, n]).sort((a, b) => a - b);
        const gCount = groupCount(c);
        if (singleSlot && c.active + 1 < gCount && c.groups[c.active + 1].length === 0) {
          c.active++;
        }
      }
      syncComposeUI();
      return;
    }
    if (action === 'compose-clear') {
      const c = ui.compose;
      if (c.groups[c.active].length) {
        c.groups[c.active] = [];
      } else if (c.groups.some(g => g.length)) {
        c.groups = [[], [], [], [], []];
        c.active = 0;
        toast('すべてのマークを消去しました');
      }
      syncComposeUI();
      return;
    }
    if (action === 'group') { ui.compose.active = Number(target.dataset.index); syncComposeUI(); return; }
    if (action === 'draft-add' || action === 'draft-buy-now') {
      const c = ui.compose;
      const r = state.races.find(r => r.id === c.raceIds[0]);
      const max = c.kind === 'win5' ? 30 : c.kind === 'bracket' ? 8 : r?.category === 'overseas' ? 30 : 18;
      const result = generate(c.kind, c.method, c.groups.slice(0, groupCount(c)), max);
      const count = await run('draftAdd', {
        lines: result.map(numbers => ({ id: uid(), raceIds: c.raceIds.slice(), kind: c.kind, numbers, stake: c.stake }))
      }, false);
      if (action === 'draft-buy-now') {
        await run('refresh', {}, false);
        const p = preview(state, Date.now());
        if (!p.lines.length || p.total > p.balanceBefore) { go('cart'); return; }
        ui.checkout = { token: uid(), preview: p };
        go('checkout');
      } else {
        go('cart');
        toast(`${count}点を購入予定に追加`);
      }
      return;
    }

    /* Cart Controls */
    if (action === 'cart-add-more') {
      const raceId = target.dataset.raceId;
      if (ui.compose?.key === raceId) {
        ui.compose.groups = [[], [], [], [], []];
        ui.compose.active = 0;
      }
      go(`compose/${raceId}`);
      return;
    }
    if (action === 'draft-clear-all') {
      if (!state.drafts.length) return;
      if (!await ask('購入予定をすべて削除しますか？', `購入予定の ${state.drafts.length}点をすべて削除します。`, 'すべて削除', true)) return;
      const ids = state.drafts.map(d => d.id);
      for (let i = 0; i < ids.length; i++) {
        await run('draftDelete', { id: ids[i] }, i === ids.length - 1);
      }
      toast('購入予定をすべて削除しました');
      return;
    }
    if (action === 'draft-delete') { await run('draftDelete', { id }); return; }
    if (action === 'stake-step') {
      const d = state.drafts.find(x => x.id === id);
      if (!d) return;
      const next = Math.max(100, d.stake + Number(target.dataset.delta));
      if (next !== d.stake) await run('draftStake', { id, stake: next });
      return;
    }
    if (action === 'stake') {
      const d = state.drafts.find(x => x.id === id);
      if (!d) return;
      openStakeSheet('購入ポイントを変更', d.stake, async stake => {
        await run('draftStake', { id, stake });
      });
      return;
    }
    if (action === 'stake-bulk') {
      const baseStake = state.drafts[0]?.stake || 100;
      openStakeSheet('全点の金額を揃える', baseStake, async stake => {
        const ids = state.drafts.map(d => d.id);
        for (let i = 0; i < ids.length; i++) {
          await run('draftStake', { id: ids[i], stake }, i === ids.length - 1);
        }
        toast(`全${ids.length}点を ${pt(stake)} に変更しました`);
      });
      return;
    }
    if (action === 'pick-stake-preset') {
      const input = document.querySelector('#stake-form input[name="stake"]');
      if (input) input.value = target.dataset.val;
      document.querySelectorAll('.stake-preset').forEach(b => b.classList.toggle('active', b === target));
      return;
    }
    if (action === 'checkout') {
      await run('refresh', {}, false);
      ui.checkout = { token: uid(), preview: preview(state, Date.now()) };
      go('checkout');
      return;
    }
    if (action === 'accessible-purchase') {
      if (await ask('馬券を発券しますか？', `${pt(ui.checkout.preview.total)}で購入・発券します。`, '発券を確定')) await buy();
      return;
    }
    if (action === 'race-delete') {
      if (await ask('手動レースを削除しますか？', 'このレースと購入予定を削除します。購入済みの場合は削除できません。', '削除する', true)) {
        ui.editDirty = false;
        await run('raceDelete', { id }, false);
        go('races');
      }
      return;
    }

    /* Horse Memo & Finish Auto-Judge */
    if (action === 'open-horse-sheet') { openHorseMemoSheet(target.dataset.raceId); return; }
    if (action === 'horse-sheet-tab') { openHorseMemoSheet(target.dataset.raceId, target.dataset.tab); return; }
    if (action === 'clear-horse-memo') {
      saveRaceHorses(target.dataset.raceId, {});
      closeSheet();
      render();
      toast('馬名メモを消去しました');
      return;
    }
    if (action === 'apply-finish') {
      await saving;
      const raceId = target.dataset.raceId;
      const f1 = Number($('#fin-1')?.value) || null;
      const f2 = Number($('#fin-2')?.value) || null;
      const f3 = Number($('#fin-3')?.value) || null;
      if (!f1) throw new Error('少なくとも1着の馬番を選択してください。');
      const picked = [f1, f2, f3].filter(Boolean);
      if (new Set(picked).size !== picked.length) throw new Error('1着〜3着に同じ馬番は選べません。');
      const finish = { first: f1, second: f2, third: f3, cancelled: [] };
      saveRaceFinish(raceId, finish);
      const d = settlementDraft(state, key, Date.now());
      const lines = scopeLines(state, key);
      let wins = 0, losses = 0, skipped = 0;
      await store.update(s => {
        const draft = settlementDraft(s, key, Date.now());
        if (draft.baseVersion !== d.baseVersion) throw new Error('精算結果が更新されました。開き直してください。');
        for (const l of lines) {
          const judged = judgeLineByFinish(l, finish);
          if (!judged) { skipped++; continue; }
          const prev = draft.inputs[l.id] || { judgment: 'pending', odds: '' };
          draft.inputs[l.id] = { judgment: judged, odds: judged === 'win' ? (prev.odds || '') : '' };
          if (judged === 'win') wins++;
          else if (judged === 'loss') losses++;
        }
        draft.updatedAt = new Date().toISOString();
        s.settlementDrafts[key] = draft;
      }).then(res => { state = res.state; });
      render();
      toast(wins ? `的中 ${wins}点・不的中 ${losses}点を自動判定しました${skipped ? `（手動確認 ${skipped}点）` : ''}` : `全${losses}点を不的中に判定しました${skipped ? `（手動確認 ${skipped}点）` : ''}`);
      if (wins > 0) {
        setTimeout(() => $('.payout-calc-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
      }
      return;
    }

    /* Settlement Controls */
    if (action === 'odds-mode') {
      ui.oddsMode = target.dataset.value;
      render();
      return;
    }
    if (action === 'judgment') {
      await saving;
      if (ui.saveFailure) throw new Error('未保存の倍率があります。入力をやり直してください。');
      const d = settlementDraft(state, key, Date.now());
      const y = window.scrollY;
      await run('settlementInput', { scope: key, lineId: id, input: { ...d.inputs[id], judgment: target.dataset.value }, baseVersion: d.baseVersion });
      window.scrollTo({ top: y });
      if (target.dataset.value === 'win') {
        const input = document.getElementById(`odds-${id}`);
        if (input && !input.value) input.focus({ preventScroll: true });
      }
      return;
    }
    if (action === 'mark-loss') {
      await saving;
      const d = settlementDraft(state, key, Date.now());
      await run('markLoss', { scope: key, baseVersion: d.baseVersion });
      return;
    }
    if (action === 'settle') {
      await saving;
      if (ui.saveFailure) throw new Error('未保存の入力があります。再入力してから確定してください。');
      const d = settlementDraft(state, key, Date.now());
      const total = settlementTotal(key);
      if (total === null) throw new Error('判定・倍率をすべて確認してください。');
      const existing = state.settlements[key];
      const msg = `払戻合計は ${pt(total)} です。${existing ? `台帳には差額 ${signedPt(total - existing.total)} だけ記録します。` : '購入ポイントは精算時に再度引きません。'}`;
      if (!await ask(existing ? '差額を記録して修正しますか？' : '精算を確定しますか？', msg, '確定する')) return;
      const receipt = await run('settle', { scope: key, baseVersion: d.baseVersion, token: ui.settlementToken }, false);
      if (receipt.first && receipt.winningIds.length) {
        animationContext = { receipt, scope: key, index: 0, paidSoFar: 0, ingesting: false };
        ui.navStack = ui.navStack.some(r => r.startsWith('history')) ? ['history'] : ['purchased'];
        go('machine', { replace: true });
      } else {
        render();
        toast('精算と残高を保存しました');
      }
      return;
    }
    if (action === 'replay-machine') {
      const result = state.settlements[key];
      if (!result) return;
      const winningIds = scopeTickets(state, key).filter(t => t.lines.some(l => result.inputs[l.id]?.judgment === 'win')).map(t => t.id);
      if (!winningIds.length) return;
      animationContext = { receipt: { total: result.total, winningIds }, scope: key, index: 0, paidSoFar: 0, ingesting: false };
      go('machine', { replace: true });
      return;
    }
    if (action === 'machine-insert') { triggerMachineInsert(); return; }
    if (action === 'share-ticket') {
      const ticket = state.tickets.find(t => t.id === id);
      if (!ticket) return;
      openTicketImageSheet(ticket, Number(target.dataset.page));
      return;
    }
    if (action === 'native-share-ticket') {
      target.disabled = true;
      try {
        const ticket = state.tickets.find(t => t.id === id);
        if (!ticket) return;
        const page = Number(target.dataset.page);
        const status = await shareTicket(ticket, page, ticketHorses(ticket));
        if (status === 'fallback') {
          await downloadTicketPNG(ticket, page, ticketHorses(ticket));
          toast('紙馬券PNGを保存しました');
        }
      } finally { target.disabled = false; }
      return;
    }
    if (action === 'download-ticket-png') {
      const ticket = state.tickets.find(t => t.id === id);
      if (!ticket) return;
      await downloadTicketPNG(ticket, Number(target.dataset.page), ticketHorses(ticket));
      toast('紙馬券PNGを保存しました');
      return;
    }
    if (action === 'machine-skip') {
      const scope = animationContext?.scope;
      animationContext = null;
      go(scope ? `scope/${encodeURIComponent(scope)}` : 'purchased');
      return;
    }

    /* History Controls */
    if (action === 'open-history-filter') { openHistoryFilterSheet(); return; }
    if (action === 'clear-history-search') { ui.history.search = ''; render(); $('#history-search')?.focus(); return; }
    if (action === 'remove-history-chip') { ui.history[target.dataset.key] = ''; render(); return; }
    if (action === 'history-reset') {
      closeSheet();
      ui.history = { search: '', status: '', outcome: '', kind: '', venue: '', from: '', to: '' };
      render();
      return;
    }

    /* Analysis Controls */
    if (action === 'analysis-period') { ui.analysis.period = target.dataset.value; render(); return; }
    if (action === 'analysis-balance') { ui.analysis.balance = target.dataset.value === 'true'; render(); return; }
    if (action === 'analysis-bars') { ui.analysis.bars = target.dataset.value === 'true'; render(); return; }
    if (action === 'analysis-dimension') { ui.analysis.dimension = target.dataset.value; render(); return; }

    /* Settings Controls */
    if (action === 'open-guide-sheet') { openGuideSheet(); return; }
    if (action === 'share-app') {
      const res = await shareAppURL();
      if (res === 'copied') toast('アプリのURLをコピーしました');
      return;
    }
    if (action === 'open-backup-sheet') { openBackupSheet(); return; }
    if (action === 'backup-download') {
      downloadBackupJSON();
      closeSheet();
      toast('バックアップJSONを保存しました');
      return;
    }
    if (action === 'backup-copy') {
      const ok = await copyBackupText();
      closeSheet();
      toast(ok ? '引き継ぎテキストをコピーしました' : 'コピーできませんでした。ファイル保存をお試しください');
      return;
    }
    if (action === 'open-restore-sheet') { openRestoreSheet(); return; }
    if (action === 'persist') {
      const ok = await navigator.storage?.persist?.();
      ui.persistGranted = Boolean(ok);
      render();
      toast(ok ? '端末データの保護が有効になりました' : 'ブラウザ側で自動管理されます。サイトデータを消さずご利用ください');
      return;
    }
    if (action === 'check-update') {
      if (!workerRegistration) { toast('最新バージョンを利用中です'); return; }
      await workerRegistration.update();
      if (workerRegistration.waiting) {
        render();
        toast('新しいバージョンがあります。「更新して再読み込み」を押してください');
      } else {
        toast('最新バージョンを利用中です');
      }
      return;
    }
    if (action === 'update-app') {
      await saving;
      workerRegistration?.waiting?.postMessage('ACTIVATE_UPDATE');
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      return;
    }
    if (action === 'reset-first') {
      if (!await ask('全データを初期化しますか？', '購入・精算・履歴・下書き・手動レース・馬名メモを削除します。保存済みの画像には触れません。', '最終確認へ', true)) return;
      if (!await ask('この操作は取り消せません', '必要な場合は先に「バックアップを保存」してから実行してください。初期元本10,000 ptで新しく開始します。', '全データを削除して開始', true)) return;
      await saving;
      await run('reset', {}, false);
      clearAllRaceAssist();
      ui.compose = null;
      ui.checkout = null;
      ui.issuing = null;
      animationContext = null;
      go('races');
      toast('10,000 ptで新しく開始しました');
      return;
    }
  } catch (error) {
    errorMessage(error);
  }
});

document.addEventListener('change', async event => {
  const target = event.target;
  try {
    if (target.closest('#race-form')) ui.editDirty = true;
    if (target.id === 'sheet-month') {
      const m = Number(target.value);
      const weeks = gameCalendar.periods.filter(slot => slot.month === m);
      const weekSel = $('#sheet-week');
      if (weekSel) weekSel.innerHTML = weeks.map(slot => `<option value="${slot.week}">第${slot.week}週</option>`).join('');
      return;
    }
    if (target.id === 'sheet-game-category') {
      const p = state.preferences;
      const period = gamePeriod(p.gameMonth, p.gameWeek);
      const base = filterPrograms({ month: period.month, week: period.week, category: target.value });
      const venues = [...new Set(base.map(r => r.venue))].sort((a, b) => a.localeCompare(b, 'ja'));
      const venueSel = $('#sheet-game-venue');
      if (venueSel) venueSel.innerHTML = `<option value="">すべて</option>${venues.map(v => `<option>${h(v)}</option>`).join('')}`;
      return;
    }
    if (target.id === 'race-date') { await run('preferences', { date: target.value || jpDay(Date.now()), venue: '' }); return; }
    if (target.id === 'race-category') { await run('preferences', { category: target.value, venue: '' }); return; }
    if (target.id === 'race-venue') { await run('preferences', { venue: target.value }); return; }
    if (target.dataset.win5Leg != null) {
      const i = Number(target.dataset.win5Leg);
      ui.compose.raceIds[i] = target.value;
      ui.compose.groups[i] = [];
      render();
      return;
    }
    if (target.id === 'restore-file-input') {
      const file = target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const ta = $('#restore-textarea');
      if (ta) ta.value = text;
      const label = $('#restore-file-name');
      if (label) label.textContent = `読込済み：${file.name}`;
      return;
    }
    if (target.id === 'analysis-anchor') { ui.analysis.anchor = target.value || jpDay(Date.now()); render(); return; }
  } catch (error) {
    errorMessage(error);
  }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.closest('#race-form')) ui.editDirty = true;
  if (target.id === 'race-search') {
    if (composingIME) return;
    ui.raceSearch = target.value;
    const clearBtn = $('#race-search-clear');
    if (clearBtn) clearBtn.hidden = !target.value;
    const list = $('#races-list');
    if (list) list.innerHTML = renderRacesListHTML();
    return;
  }
  if (target.id === 'history-search') {
    if (composingIME) return;
    ui.history.search = target.value;
    const clearBtn = $('#history-search-clear');
    if (clearBtn) clearBtn.hidden = !target.value;
    const list = $('#history-list');
    if (list) list.innerHTML = renderHistoryListHTML();
    return;
  }
  if (!target.matches('[data-odds-line]')) return;
  const key = target.dataset.scope;
  const lineId = target.dataset.oddsLine;
  const d = settlementDraft(state, key, Date.now());
  const normalizedOdds = ui.oddsMode === 'yen100'
    ? yen100ToOdds(target.value)
    : normalizeDigits(target.value).replace(/[,，\s倍xX×]/g, '');
  const input = { ...d.inputs[lineId], odds: normalizedOdds };
  const indicator = $('#save-state');
  if (indicator) indicator.textContent = '保存中…';
  saving = saving.then(async () => {
    await run('settlementInput', { scope: key, lineId, input, baseVersion: d.baseVersion }, false);
    ui.saveFailure = false;
    updateSettlementDisplay(key, lineId);
    const pendingCount = scopeLines(state, key).filter(l => settlementDraft(state, key, Date.now()).inputs[l.id]?.judgment === 'pending').length;
    if ($('#save-state')) $('#save-state').textContent = `${pendingCount ? `未判定 ${pendingCount}点` : '全点判定済み'} · 保存済み`;
  }).catch(error => {
    ui.saveFailure = true;
    if ($('#save-state')) $('#save-state').textContent = '保存に失敗しました。再入力してください。';
    errorMessage(error);
  });
});

document.addEventListener('focusout', event => {
  const target = event.target;
  if (!target?.matches?.('[data-odds-line]')) return;
  if (ui.oddsMode === 'yen100') {
    const cleaned = normalizeDigits(target.value).replace(/[,，\s円¥￥]/g, '');
    if (/^\d+$/.test(cleaned) && target.value !== cleaned) {
      target.value = cleaned;
    }
  }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  if (composingIME) return;
  try {
    if (form.id === 'stake-form' || form.id === 'horse-edit-form' || form.id === 'horse-paste-form' || form.id === 'backup-restore-form') {
      try { await sheetHandler?.(form); }
      catch (error) { const err = $('#dialog-error'); if (err) { err.hidden = false; err.textContent = error.message; } }
      return;
    }
    if (form.id === 'history-filter-form') {
      const f = Object.fromEntries(new FormData(form));
      ui.history = { ...ui.history, ...f };
      closeSheet();
      render();
      return;
    }
    if (form.id === 'race-form') {
      const f = new FormData(form), old = ui.editRace, get = name => f.has(name) ? f.get(name) : old[name];
      const r = {
        ...old, date: get('date'), category: get('category'), country: get('country'),
        venue: String(get('venue')).trim(), number: Number(get('number')), name: get('name'),
        surface: get('surface'), distance: get('distance') == null || get('distance') === '' ? null : Number(get('distance')),
        grade: get('grade') || null, class: get('class'), zone: get('zone'), startAt: null
      };
      await run('raceSave', r, false);
      ui.editDirty = false;
      go(`race/${r.id}`);
      toast('レースを保存しました');
      return;
    }
  } catch (error) {
    errorMessage(error);
  }
});

/* ==========================================================================
   iOS Safari Visual Viewport (Software Keyboard) & Offline Lifecycle
   ========================================================================== */

if (window.visualViewport) {
  const syncViewport = () => {
    const keyboardOpen = window.innerHeight - window.visualViewport.height > 120;
    document.body.classList.toggle('keyboard-open', keyboardOpen);
  };
  window.visualViewport.addEventListener('resize', syncViewport);
}

document.addEventListener('focusin', event => {
  const t = event.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) {
    setTimeout(() => {
      if (document.activeElement === t && !t.closest('dialog')) {
        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, 260);
  }
});

function syncOfflineBanner() {
  if (offlineBanner) offlineBanner.hidden = navigator.onLine !== false;
}
window.addEventListener('online', syncOfflineBanner);
window.addEventListener('offline', syncOfflineBanner);
syncOfflineBanner();

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo({ top: 0 });
  main.focus({ preventScroll: true });
});

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    if (currentRoute().page === 'machine') {
      const key = animationContext?.scope;
      animationContext = null;
      if (key) go(`scope/${encodeURIComponent(key)}`);
    }
    return;
  }
  if (store) {
    try { await saving; await run('refresh', {}, currentRoute().page !== 'settle'); }
    catch (error) { errorMessage(error); }
  }
});

window.addEventListener('pageshow', async event => {
  if (event.persisted && store) {
    try { await run('refresh'); } catch (error) { errorMessage(error); }
  }
});

async function boot() {
  try {
    const base = new URL('.', location.href).pathname;
    store = await LocalStore.open(`uma-points-v1:${base}`, catalog);
    const migrated = await store.update(s => calendarMigration(s));
    state = migrated.state;
    await run('refresh', {}, false);
    navigator.storage?.persisted?.().then(v => { ui.persistGranted = Boolean(v); }).catch(() => {});
    render();
    if (store.channel) {
      store.channel.onmessage = async () => {
        try { state = await store.read(); if (currentRoute().page !== 'settle') render(); }
        catch (error) { errorMessage(error); }
      };
    }
    if ('serviceWorker' in navigator) {
      try {
        workerRegistration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
        workerRegistration.addEventListener('updatefound', () => {
          const installing = workerRegistration.installing;
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              toast('新しい版があります。設定から更新できます');
            }
          });
        });
      } catch {
        toast('オフライン保存を準備できませんでした');
      }
    }
  } catch (error) {
    $('#header').innerHTML = '<h1>うまポイント</h1>';
    main.innerHTML = `<div class="group group-pad"><h2>保存データを開けません</h2><p class="error">${h(error.message)}</p><button type="button" class="btn-secondary full" id="retry-open">再読み込み</button></div>`;
    $('#retry-open').onclick = () => location.reload();
  }
}

boot();
