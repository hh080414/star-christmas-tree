/*
 * Data layer.
 *
 * - With a Cloudflare Worker URL in config.js, letters live in a shared D1
 *   database and show up for every visitor.
 * - Without it, the site runs in a safe local demo mode. Nothing leaves the
 *   browser and private letters stay private.
 */

const CONFIG = window.CHRISTMAS_CONFIG || {};
const RAW_BASE = String(CONFIG.apiBase || '').trim();
export const API_BASE = /YOUR|example|PASTE/i.test(RAW_BASE) ? '' : RAW_BASE.replace(/\/+$/, '');
export const IS_DEMO = !API_BASE;

const LS_LETTERS = 'xmas-star-letters-v1';
const LS_MINE = 'xmas-star-my-letters-v1';
const LS_NICK = 'xmas-star-nickname-v1';
const LS_SEEDED = 'xmas-star-seeded-v1';

const memoryStore = new Map();

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return memoryStore.has(key) ? memoryStore.get(key) : fallback;
  }
}

function writeLS(key, value) {
  memoryStore.set(key, value);
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {
    /* private browsing / storage full: keep in memory for this tab */
  }
}

function uid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

const DEMO_MESSAGES = [
  {
    id: 'demo-letter-01',
    name: '晚风',
    content: '愿今年的雪，落在你正在等的那个好消息上。',
    isPublic: true,
    ageHours: 2,
  },
  {
    id: 'demo-letter-02',
    name: '松针',
    content: '希望明年这个时候，我们还能一起看雪。',
    isPublic: true,
    ageHours: 5,
  },
  {
    id: 'demo-letter-03',
    name: '星野',
    content: '把烦恼折成一只纸船，放它顺着星河慢慢漂走吧。',
    isPublic: true,
    ageHours: 9,
  },
  {
    id: 'demo-letter-04',
    name: '小满',
    content: '今年最想实现的那个心愿，先悄悄藏在这里。',
    isPublic: false,
    ageHours: 12,
  },
  {
    id: 'demo-letter-05',
    name: '北栀',
    content: '平安夜快乐，记得吃一颗甜甜的苹果。',
    isPublic: true,
    ageHours: 20,
  },
  {
    id: 'demo-letter-06',
    name: '阿澈',
    content: '愿你在新的一年里，眼里有光，脚下有路，身边有一起看雪的人。',
    isPublic: true,
    ageHours: 27,
  },
];

function normalizeLetter(raw) {
  return {
    id: String(raw.id),
    name: String(raw.name || '无名星'),
    content: raw.content == null ? null : String(raw.content),
    isPublic: raw.isPublic !== false,
    createdAt: Number(raw.createdAt) || Date.now(),
    mine: !!raw.mine,
  };
}

function ensureDemoSeeded() {
  if (readLS(LS_SEEDED, false)) return;
  const now = Date.now();
  const letters = DEMO_MESSAGES.map((m) => ({
    id: m.id,
    name: m.name,
    content: m.content,
    isPublic: m.isPublic,
    createdAt: now - m.ageHours * 3600 * 1000,
    mine: false,
  }));
  writeLS(LS_LETTERS, letters);
  writeLS(LS_SEEDED, true);
}

function mergeMine(letters) {
  const mine = readLS(LS_MINE, {});
  return letters.map((l) => {
    const own = mine[l.id];
    if (!own) return l;
    return {
      ...l,
      mine: true,
      content: l.content != null ? l.content : own.content,
    };
  });
}

function demoList() {
  ensureDemoSeeded();
  const letters = readLS(LS_LETTERS, []).map(normalizeLetter);
  return mergeMine(letters);
}

function hidePrivateContent(letters) {
  return letters.map((l) => {
    if (l.isPublic || l.mine) return l;
    return { ...l, content: null };
  });
}

export function getMode() {
  return {
    demo: IS_DEMO,
    apiBase: API_BASE,
    label: IS_DEMO ? '本地演示' : '星河共享',
  };
}

export async function listLetters() {
  if (IS_DEMO) {
    const letters = demoList();
    // private demo letters are hidden unless they belong to this browser's author
    return sortLetters(hidePrivateContent(letters));
  }
  const data = await request('/api/letters');
  const raw = Array.isArray(data) ? data : data.letters || [];
  return sortLetters(mergeMine(raw.map(normalizeLetter)));
}

export async function submitLetter({ name, content, isPublic }) {
  const payload = {
    name: String(name || '').trim().slice(0, 20),
    content: String(content || '').trim().slice(0, 600),
    isPublic: isPublic !== false,
  };
  if (!payload.name || !payload.content) throw new Error('昵称和信的内容都要写一点点哦');

  if (IS_DEMO) {
    ensureDemoSeeded();
    const letters = readLS(LS_LETTERS, []).map(normalizeLetter);
    const letter = {
      id: uid(),
      name: payload.name,
      content: payload.content,
      isPublic: payload.isPublic,
      createdAt: Date.now(),
      mine: true,
    };
    letters.push(letter);
    writeLS(LS_LETTERS, letters);
    rememberMine(letter);
    return letter;
  }

  const data = await request('/api/letters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const raw = data.letter || data;
  const letter = normalizeLetter({ ...raw, name: raw.name ?? payload.name, createdAt: raw.createdAt ?? Date.now() });
  const mine = {
    id: letter.id,
    name: payload.name,
    content: payload.content,
    createdAt: letter.createdAt,
    isPublic: payload.isPublic,
  };
  rememberMine(mine);
  return {
    ...letter,
    mine: true,
    content: payload.isPublic ? letter.content ?? payload.content : payload.content,
  };
}

function rememberMine(letter) {
  const mine = readLS(LS_MINE, {});
  mine[letter.id] = {
    id: letter.id,
    name: letter.name,
    content: letter.content,
    createdAt: letter.createdAt,
    isPublic: letter.isPublic,
  };
  // keep the local index small
  const entries = Object.values(mine).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  const trimmed = {};
  for (const e of entries) trimmed[e.id] = e;
  writeLS(LS_MINE, trimmed);
}

export function getNickname() {
  try {
    return localStorage.getItem(LS_NICK) || '';
  } catch (_) {
    return memoryStore.get(LS_NICK) || '';
  }
}

export function setNickname(name) {
  try {
    localStorage.setItem(LS_NICK, String(name || '').slice(0, 20));
  } catch (_) {
    memoryStore.set(LS_NICK, String(name || '').slice(0, 20));
  }
}

async function request(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let res;
  try {
    res = await fetch(API_BASE + path, {
      cache: 'no-store',
      signal: controller.signal,
      ...options,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') throw new Error('星河回信有点慢，请稍后再试');
    throw new Error('暂时连不上星河，请检查网络后再试');
  }
  clearTimeout(timer);
  let body = null;
  try {
    body = await res.json();
  } catch (_) {
    body = null;
  }
  if (!res.ok) {
    const message =
      (body && body.error) ||
      (res.status === 429
        ? '星河有点忙，稍等片刻再写一封吧'
        : res.status === 404
          ? '共享星河还没准备好，请检查 config.js'
          : '星河暂时没有回应，请稍后再试');
    throw new Error(message);
  }
  return body ?? {};
}

function sortLetters(letters) {
  return letters
    .filter((l) => l && l.id)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((l) => (l.content != null ? l : { ...l, content: null }));
}

export function formatTime(ts, withTime = false) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const now = Date.now();
  const diff = now - ts;
  if (diff >= 0 && diff < 60000) return '刚刚';
  if (diff >= 0 && diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff >= 0 && diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (withTime) {
    return `${y}年${m}月${day}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const thisYear = new Date(now).getFullYear();
  return y === thisYear ? `${m} 月 ${day} 日` : `${y} 年 ${m} 月 ${day} 日`;
}
