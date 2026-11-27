// レース補助機能（出走馬名メモ・出馬表テキスト自動取込・確定着順からの自動的中判定・バックアップ検証）
// IndexedDBの取引スキーマ(schema:1)を変更せず、馬名メモと確定着順を独立管理する。
import { assertState, clone } from './core.js';

const STORAGE_KEY = 'uma-points-race-assist-v1';

const NOISE_WORDS = new Set([
  '枠', '枠番', '馬番', '馬名', '性齢', '斤量', '騎手', '厩舎', '調教師',
  '単勝', 'オッズ', '人気', '馬体重', '印', '予想', '着順', '通過', '上り',
  'タイム', '着差', '取消', '除外', '中止', '出馬表', 'レース', '結果'
]);

function cleanHorseName(raw) {
  let s = String(raw ?? '').trim();
  // Remove leading gate/bracket numbers or symbols
  s = s.replace(/^[\s|｜・:：.\-−－\t]+/, '');
  // Split at sex/age (牡3, 牝4, セ5, 騸6), jockey/weight tokens, odds, or tabs
  const parts = s.split(/[\t|｜]+|\s{2,}/).map(x => x.trim()).filter(Boolean);
  let candidate = parts[0] || s;
  // If space-separated, cut before sex/age (e.g. "ドウデュース 牡5 58.0 武豊") or weight/odds
  candidate = candidate.replace(/\s+(?:[牡牝セ騸]\d.*|\d{2}(?:\.\d)?(?:kg)?\b.*|\d+\.\d\b.*|[◎○▲△☆×].*)$/, '').trim();
  // If candidate starts with another small gate number like "1 ドウデュース"
  candidate = candidate.replace(/^\d{1,2}\s+/, '').trim();
  // Remove trailing marks or brackets like "(地)" kept or cleaned lightly
  candidate = candidate.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})）\]］]+$/gu, '').trim();
  if (!candidate || candidate.length < 2 || candidate.length > 26) return '';
  if (/^[\d.,%+\-/:：]+$/.test(candidate)) return '';
  if (NOISE_WORDS.has(candidate)) return '';
  if (/^[牡牝セ騸]\d+$/.test(candidate)) return '';
  if (/^\d{3}\([+-]?\d+\)$/.test(candidate)) return '';
  return candidate;
}

/**
 * netkeiba / JRA / 地方競馬などの出馬表テキストを解析し、{ [馬番]: 馬名 } を返す。
 */
export function parseHorseListText(text, maxNumber = 18) {
  const result = {};
  const rawLines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Pattern 1: "枠番 馬番 馬名 ..." (e.g., "1 1 ドウデュース 牡5 58.0" or "8\t18\tイクイノックス")
    let m = line.match(/^(?:[1-8])[\s\t]+(\d{1,2})[\s\t]+(.+)$/);
    if (m) {
      const num = Number(m[1]);
      const name = cleanHorseName(m[2]);
      if (num >= 1 && num <= maxNumber && name) { result[num] = name; continue; }
    }

    // Pattern 2: "馬番[番.:) ] 馬名..." (e.g., "01 ドウデュース", "5番 ジャスティンパレス", "12. ソールオリエンス")
    m = line.match(/^0?(\d{1,2})(?:番|[.．:：)）]|\s+|\t+)(.+)$/);
    if (m) {
      const num = Number(m[1]);
      const name = cleanHorseName(m[2]);
      if (num >= 1 && num <= maxNumber && name) { result[num] = name; continue; }
    }

    // Pattern 3: Multiline mobile table copy ("1" then "1" then "ドウデュース", or "05" then "ジャスティンパレス")
    const onlyNum = line.match(/^0?(\d{1,2})番?$/);
    if (onlyNum && i + 1 < rawLines.length) {
      let num = Number(onlyNum[1]);
      let nextIdx = i + 1;
      // If next line is also a bare horse number (meaning current line was bracket 1..8), use next line as horse number
      const nextBare = rawLines[nextIdx].match(/^0?(\d{1,2})番?$/);
      if (nextBare && num >= 1 && num <= 8 && Number(nextBare[1]) >= 1 && Number(nextBare[1]) <= maxNumber && i + 2 < rawLines.length) {
        num = Number(nextBare[1]);
        nextIdx = i + 2;
      }
      if (num >= 1 && num <= maxNumber && nextIdx < rawLines.length) {
        const name = cleanHorseName(rawLines[nextIdx]);
        if (name && !result[num]) {
          result[num] = name;
          i = nextIdx;
        }
      }
    }
  }
  return result;
}

/**
 * 確定着順（1着・2着・3着・取消除外）から、単一レースの各買い目の的中/不的中/返還を厳密判定する。
 * 枠連（bracket）は出走頭数により枠番割当が異なるため自動判定せず null（手動確認維持）を返す。
 * 返り値: 'win' | 'loss' | 'refund' | null
 */
export function judgeLineByFinish(line, finish) {
  if (!line || !finish || line.kind === 'win5') return null;
  const { first, second, third, cancelled = [] } = finish;
  const cancelSet = new Set(cancelled.map(Number).filter(n => Number.isInteger(n) && n >= 1));

  // 枠連は頭数依存のため自動誤判定を防止
  if (line.kind === 'bracket') return null;

  // 除外・取消馬を含む買い目は返還
  if (line.numbers.some(n => cancelSet.has(n))) return 'refund';

  const has1 = Number.isInteger(first) && first >= 1;
  const has2 = Number.isInteger(second) && second >= 1;
  const has3 = Number.isInteger(third) && third >= 1;
  const nums = line.numbers;

  if (line.kind === 'win') {
    if (!has1) return null;
    return nums[0] === first ? 'win' : 'loss';
  }
  if (line.kind === 'place') {
    if (!has1 || !has2) return null;
    const top = has3 ? [first, second, third] : [first, second];
    return top.includes(nums[0]) ? 'win' : 'loss';
  }
  if (line.kind === 'quinella') {
    if (!has1 || !has2) return null;
    const pair = [first, second].sort((a, b) => a - b);
    const sel = nums.slice().sort((a, b) => a - b);
    return sel[0] === pair[0] && sel[1] === pair[1] ? 'win' : 'loss';
  }
  if (line.kind === 'exacta') {
    if (!has1 || !has2) return null;
    return nums[0] === first && nums[1] === second ? 'win' : 'loss';
  }
  if (line.kind === 'wide') {
    if (!has1 || !has2 || !has3) return null;
    const topSet = new Set([first, second, third]);
    return topSet.has(nums[0]) && topSet.has(nums[1]) ? 'win' : 'loss';
  }
  if (line.kind === 'trio') {
    if (!has1 || !has2 || !has3) return null;
    const top = [first, second, third].sort((a, b) => a - b);
    const sel = nums.slice().sort((a, b) => a - b);
    return sel[0] === top[0] && sel[1] === top[1] && sel[2] === top[2] ? 'win' : 'loss';
  }
  if (line.kind === 'trifecta') {
    if (!has1 || !has2 || !has3) return null;
    return nums[0] === first && nums[1] === second && nums[2] === third ? 'win' : 'loss';
  }
  return null;
}

/* ==========================================================================
   LocalStorage Auxiliary Store (Safe, Zero Impact on IndexedDB Schema)
   ========================================================================== */

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function writeStore(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

export function getRaceAssist(raceId) {
  if (!raceId) return { horses: {}, finish: null };
  const all = readStore();
  const entry = all[raceId];
  return {
    horses: entry?.horses && typeof entry.horses === 'object' ? { ...entry.horses } : {},
    finish: entry?.finish && typeof entry.finish === 'object' ? { ...entry.finish } : null
  };
}

export function saveRaceHorses(raceId, horses) {
  if (!raceId) return;
  const all = readStore();
  const cleaned = {};
  for (const [k, v] of Object.entries(horses || {})) {
    const num = Number(k);
    const name = String(v ?? '').trim().slice(0, 26);
    if (Number.isInteger(num) && num >= 1 && num <= 30 && name) cleaned[num] = name;
  }
  all[raceId] = { ...(all[raceId] || {}), horses: cleaned };
  writeStore(all);
}

export function saveRaceFinish(raceId, finish) {
  if (!raceId) return;
  const all = readStore();
  all[raceId] = { ...(all[raceId] || {}), finish };
  writeStore(all);
}

export function clearAllRaceAssist() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
}

function sanitizeAssistMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [raceId, entry] of Object.entries(raw)) {
    if (!raceId || !entry || typeof entry !== 'object') continue;
    const horses = {};
    if (entry.horses && typeof entry.horses === 'object') {
      for (const [k, v] of Object.entries(entry.horses)) {
        const num = Number(k);
        const name = String(v ?? '').trim().slice(0, 26);
        if (Number.isInteger(num) && num >= 1 && num <= 30 && name) horses[num] = name;
      }
    }
    let finish = null;
    if (entry.finish && typeof entry.finish === 'object') {
      const toNum = x => { const n = Number(x); return Number.isInteger(n) && n >= 1 && n <= 30 ? n : null; };
      const f1 = toNum(entry.finish.first), f2 = toNum(entry.finish.second), f3 = toNum(entry.finish.third);
      const cancelled = Array.isArray(entry.finish.cancelled) ? entry.finish.cancelled.map(toNum).filter(Boolean) : [];
      if (f1 || f2 || f3 || cancelled.length) finish = { first: f1, second: f2, third: f3, cancelled };
    }
    if (Object.keys(horses).length || finish) out[raceId] = { horses, finish };
  }
  return out;
}

export function exportAllRaceAssist() {
  return sanitizeAssistMap(readStore());
}

export function replaceAllRaceAssist(data) {
  const clean = sanitizeAssistMap(data);
  writeStore(clean);
  return clean;
}

export function createBackupObject(state, assist = null) {
  const copy = clone(state);
  assertState(copy);
  return {
    app: 'uma-points',
    format: 1,
    exportedAt: new Date().toISOString(),
    state: copy,
    assist: sanitizeAssistMap(assist ?? exportAllRaceAssist())
  };
}

export function parseBackupText(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) throw new Error('バックアップデータが入力されていません。');
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Error('バックアップの形式が正しくありません（JSONとして読み込めません）。'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('バックアップの形式が正しくありません。');
  }
  let rawState;
  let rawAssist = {};
  if (parsed.app === 'uma-points' && parsed.state) {
    rawState = parsed.state;
    rawAssist = parsed.assist || {};
  } else if (parsed.schema === 1 && Array.isArray(parsed.ledger)) {
    rawState = parsed;
  } else {
    throw new Error('うまポイントのバックアップデータではありません。');
  }
  const nextState = clone(rawState);
  assertState(nextState);
  const assist = sanitizeAssistMap(rawAssist);
  return {
    state: nextState,
    assist,
    summary: {
      orders: nextState.orders.length,
      tickets: nextState.tickets.length,
      settlements: Object.keys(nextState.settlements).length,
      assistRaces: Object.keys(assist).length
    }
  };
}

export function horseLabel(horses, num) {
  const name = horses?.[num];
  const pad = String(num).padStart(2, '0');
  return name ? `${pad} ${name}` : pad;
}

export function lineHorsesText(line, races, getAssistFn = getRaceAssist) {
  if (!line || line.kind === 'bracket') return '';
  if (line.kind === 'win5') {
    const names = line.numbers.map((n, i) => {
      const h = getAssistFn(line.raceIds[i]).horses[n];
      return h ? `${i + 1}:${h}` : '';
    }).filter(Boolean);
    return names.join(' / ');
  }
  const horses = getAssistFn(line.raceIds[0]).horses;
  const names = line.numbers.map(n => horses[n] || '');
  if (!names.some(Boolean)) return '';
  return line.numbers.map((n, i) => horses[n] || `${String(n).padStart(2, '0')}番`).join(line.kind === 'exacta' || line.kind === 'trifecta' ? ' → ' : ' − ');
}

export function resultSearchURL(race) {
  if (!race) return 'https://www.google.com/search?q=' + encodeURIComponent('競馬 結果 払戻');
  const q = [race.date?.slice(0, 4), race.venue, race.name || `${race.number}R`, '結果 払戻'].filter(Boolean).join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}
