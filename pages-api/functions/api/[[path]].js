/*
 * 星愿圣诞树 · Cloudflare Worker + D1 共享星河
 *
 * 两条路由：
 *   GET  /api/letters  → 返回所有星信的公开信息；保密信件的内容永远是 null
 *   POST /api/letters  → 写入一封新星信
 *
 * 环境变量：
 *   DB                D1 绑定，必须命名为 DB
 *   ALLOWED_ORIGIN    可选，默认 "*"；也可以写 "https://name.github.io"
 *   RATE_LIMIT        可选，每个 IP 每 10 分钟最多写几封，默认 12
 */

const MAX_NAME = 20;
const MAX_CONTENT = 600;
const MAX_LETTERS = 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const rateBuckets = new Map();
let schemaReady = false;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGIN || '*')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  let allow = '*';
  if (!allowed.includes('*')) {
    const origin = request.headers.get('Origin') || '';
    allow = allowed.includes(origin) ? origin : allowed[0] || '*';
  }
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data, status, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { ...JSON_HEADERS, ...(extra || {}) },
  });
}

async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new Error('D1 binding "DB" is missing');
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS letters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      content TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    )`
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_letters_created_at ON letters(created_at)'
  ).run();
  schemaReady = true;
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME + 1);
}

function cleanContent(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function checkRateLimit(request, env) {
  const limit = Math.max(1, Math.min(120, Number(env.RATE_LIMIT) || 12));
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(ip, bucket);
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  // opportunistic cleanup so the isolate memory stays small
  if (rateBuckets.size > 4000) {
    for (const [key, value] of rateBuckets) {
      if (now - value.start > RATE_WINDOW_MS) rateBuckets.delete(key);
    }
  }
  return true;
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return json({ ok: true, service: 'star-christmas-tree' }, 200, cors);
    }

    if (url.pathname !== '/api/letters') {
      return json({ error: 'Not found' }, 404, cors);
    }

    try {
      if (request.method === 'GET') {
        await ensureSchema(env);
        const { results } = await env.DB.prepare(
          `SELECT id, name, is_public, created_at, content
           FROM letters ORDER BY created_at DESC LIMIT ?`
        )
          .bind(MAX_LETTERS)
          .all();
        const rows = (results || []).slice().reverse();
        const letters = rows.map((row) => ({
          id: String(row.id),
          name: String(row.name),
          content: row.is_public ? String(row.content) : null,
          isPublic: !!row.is_public,
          createdAt: Number(row.created_at),
        }));
        return json({ letters, count: letters.length }, 200, cors);
      }

      if (request.method === 'POST') {
        const contentType = request.headers.get('Content-Type') || '';
        if (!contentType.includes('application/json')) {
          return json({ error: '请以 JSON 提交星信' }, 415, cors);
        }
        let body;
        try {
          body = await request.json();
        } catch (_) {
          return json({ error: '信件内容格式不正确' }, 400, cors);
        }
        if (!body || typeof body !== 'object') {
          return json({ error: '信件内容格式不正确' }, 400, cors);
        }
        const name = cleanName(body.name);
        const content = cleanContent(body.content);
        const isPublic = body.isPublic !== false;
        if (!name) return json({ error: '请先写下一个昵称' }, 400, cors);
        if (name.length > MAX_NAME) {
          return json({ error: `昵称最多 ${MAX_NAME} 个字` }, 400, cors);
        }
        if (!content) return json({ error: '信里还没有字，写一点点吧' }, 400, cors);
        if (content.length > MAX_CONTENT) {
          return json({ error: `信的内容最多 ${MAX_CONTENT} 个字` }, 400, cors);
        }
        if (!checkRateLimit(request, env)) {
          return json({ error: '星河有点忙，10 分钟后再写一封吧' }, 429, cors);
        }

        await ensureSchema(env);
        const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM letters').first();
        if ((countRow?.n || 0) >= 5000) {
          return json({ error: '星河已经装满了，暂时不能再写了' }, 507, cors);
        }

        const id =
          typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        const createdAt = Date.now();
        await env.DB.prepare(
          'INSERT INTO letters (id, name, content, is_public, created_at) VALUES (?, ?, ?, ?, ?)'
        )
          .bind(id, name, content, isPublic ? 1 : 0, createdAt)
          .run();

        return json(
          {
            letter: {
              id,
              name,
              content: isPublic ? content : null,
              isPublic,
              createdAt,
            },
          },
          201,
          cors
        );
      }

      return json({ error: 'Method not allowed' }, 405, cors);
    } catch (err) {
      const message = String(err?.message || err);
      console.error('[star-christmas]', message);
      const setupIssue = /D1 binding|no such table/i.test(message);
      return json(
        {
          error: setupIssue
            ? '共享星河还没有绑定数据库，请在 Worker 设置里绑定名为 DB 的 D1 数据库'
            : '星河暂时没有回应，请稍后再试',
        },
        500,
        cors
      );
    }
  },
};

export const onRequest = (context) => worker.fetch(context.request, context.env);
