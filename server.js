'use strict';

/**
 * web-docs —— 平替有道云笔记的自托管 Markdown 文档服务
 *
 * 零第三方依赖，仅使用 Node.js 内置模块。
 * 每个文档 = docs/ 目录下的一个 .md 文件。
 *
 * 功能：
 *   浏览器查看 / 搜索 / 新建 / 删除 / 列出全部文档；
 *   通过浏览器新建或编辑的 md 内容直接保存到本服务器磁盘。
 *
 * 运行：node server.js   （默认端口 3000，可用环境变量 PORT 覆盖）
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DOCS_DIR = path.join(ROOT, 'docs');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;

// ---------- 工具函数 ----------

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sendJSON(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJSON(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('请求体超过 5MB 上限'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 把用户输入的文档名清洗成安全的文件名（不带路径、不带后缀）。 */
function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  let name = raw.trim();
  if (!name) return '';
  // 去掉路径分隔符与盘符、危险字符
  name = name.replace(/[\\/:*?"<>|]/g, ' ').trim();
  // 去掉首尾空格与点（避免 . 或 .. 这类条目）
  name = name.replace(/^[\s.]+|[\s.]+$/g, '');
  if (!name || name === '..' || name === '.') return '';
  return name;
}

/** 由文件名（不带 .md）得到 docs 下的绝对路径，并阻止目录穿越。 */
function resolveDocFile(name) {
  const file = path.join(DOCS_DIR, name + '.md');
  const realDir = fs.realpathSync(DOCS_DIR);
  const realFile = path.resolve(file);
  if (!realFile.startsWith(realDir + path.sep)) return null;
  return realFile;
}

function listDocs() {
  ensureDir(DOCS_DIR);
  const files = fs.readdirSync(DOCS_DIR, { withFileTypes: true });
  const docs = [];
  for (const f of files) {
    if (!f.isFile()) continue;
    if (!f.name.toLowerCase().endsWith('.md')) continue;
    const full = path.join(DOCS_DIR, f.name);
    const stat = fs.statSync(full);
    const title = f.name.slice(0, -3);
    let preview = '';
    try {
      const text = fs.readFileSync(full, 'utf8');
      const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || '';
      preview = firstLine.replace(/^#+\s*/, '').trim().slice(0, 120);
    } catch (_) {
      /* 忽略读取失败 */
    }
    docs.push({
      name: title,
      updatedAt: stat.mtime.toISOString(),
      size: stat.size,
      preview,
    });
  }
  docs.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return docs;
}

// ---------- API 路由 ----------

async function handleAPI(req, res, url) {
  const method = req.method;
  const parts = url.pathname.split('/').filter(Boolean); // 例: ['api','docs','foo']

  // GET /api/docs?search=关键字
  if (method === 'GET' && parts[1] === 'docs' && parts.length === 2) {
    const kw = (url.searchParams.get('search') || '').trim().toLowerCase();
    let docs = listDocs();
    if (kw) {
      docs = docs.filter(
        (d) =>
          d.name.toLowerCase().includes(kw) ||
          (d.preview || '').toLowerCase().includes(kw)
      );
    }
    return sendJSON(res, 200, { docs });
  }

  // GET /api/docs/<name>  读取单个文档
  if (method === 'GET' && parts[1] === 'docs' && parts.length === 3) {
    const name = decodeURIComponent(parts[2]);
    const file = resolveDocFile(name);
    if (!file || !fs.existsSync(file)) return sendError(res, 404, '文档不存在');
    const content = fs.readFileSync(file, 'utf8');
    return sendJSON(res, 200, { name, content });
  }

  // POST /api/docs  新建（或覆盖）文档
  //   body JSON: { name, content }
  //   若 name 已存在则更新内容（浏览器"保存"），不存在则新建。
  if (method === 'POST' && parts[1] === 'docs' && parts.length === 2) {
    const raw = await readBody(req);
    let payload;
    try {
      payload = JSON.parse(raw || '{}');
    } catch (_) {
      return sendError(res, 400, '请求体不是合法 JSON');
    }
    const name = sanitizeName(payload.name);
    if (!name) return sendError(res, 400, '文档名不能为空且不能含 \\ / : * ? " < > | 等字符');
    const content = typeof payload.content === 'string' ? payload.content : '';
    const file = resolveDocFile(name);
    if (!file) return sendError(res, 400, '非法的文档名');
    ensureDir(DOCS_DIR);
    fs.writeFileSync(file, content, 'utf8');
    return sendJSON(res, 200, { ok: true, name });
  }

  // DELETE /api/docs/<name>  删除文档
  if (method === 'DELETE' && parts[1] === 'docs' && parts.length === 3) {
    const name = decodeURIComponent(parts[2]);
    const file = resolveDocFile(name);
    if (!file || !fs.existsSync(file)) return sendError(res, 404, '文档不存在');
    fs.unlinkSync(file);
    return sendJSON(res, 200, { ok: true, name });
  }

  return sendError(res, 404, '接口不存在');
}

// ---------- 静态资源 ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, url) {
  let rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  rel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(PUBLIC_DIR, rel);
  const realPub = fs.realpathSync(PUBLIC_DIR);
  const realFile = path.resolve(file);
  if (!realFile.startsWith(realPub + path.sep)) {
    return sendError(res, 403, '禁止访问');
  }
  if (!fs.existsSync(realFile) || !fs.statSync(realFile).isFile()) {
    // 前端 SPA 兜底：所有非静态路径都回退到 index.html
    const index = path.join(PUBLIC_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    return res.end(fs.readFileSync(index));
  }
  const ext = path.extname(realFile).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(realFile));
}

// ---------- 启动 ----------

ensureDir(DOCS_DIR);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleAPI(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error(err);
    sendError(res, 500, err.message || '服务器内部错误');
  }
});

server.listen(PORT, () => {
  console.log(`web-docs 已启动: http://localhost:${PORT}`);
  console.log(`文档目录: ${DOCS_DIR}`);
});
