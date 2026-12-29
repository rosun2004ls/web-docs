'use strict';

/* web-docs 前端逻辑 */

const $ = (id) => document.getElementById(id);

const state = {
  docs: [],          // 文档列表
  current: null,     // 当前文档名
  editing: false,   // 是否处于编辑态
  dirty: false,
};

const els = {
  search: $('search'),
  list: $('doc-list'),
  count: $('doc-count'),
  title: $('doc-title'),
  editor: $('editor'),
  rendered: $('rendered'),
  viewPane: $('view-pane'),
  editPane: $('edit-pane'),
  btnNew: $('btn-new'),
  btnEdit: $('btn-edit'),
  btnSave: $('btn-save'),
  btnDelete: $('btn-delete'),
  btnBack: $('btn-back'),
  toast: $('toast'),
  app: $('app'),
  loginView: $('login-view'),
  loginCard: $('login-card'),
  loginUser: $('login-user'),
  loginPass: $('login-pass'),
  loginError: $('login-error'),
  loginBtn: $('login-btn'),
  btnLogout: $('btn-logout'),
  btnUploadImg: $('btn-upload-img'),
  btnUploadAtt: $('btn-upload-att'),
  fileImg: $('file-img'),
  fileAtt: $('file-att'),
  uploadHint: $('upload-hint'),
};

// ---------- 工具 ----------

function toast(msg, ms = 1800) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function api(path, options = {}) {
  const headers = {};
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(path, { headers, ...options });
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401) handleUnauthorized();
  if (!resp.ok) throw new Error(data.error || `请求失败 (${resp.status})`);
  return data;
}

// ---------- 登录 / 退出 ----------

function showApp() {
  els.loginView.classList.add('hidden');
  els.app.classList.remove('hidden');
}

function showLogin() {
  els.app.classList.add('hidden');
  els.loginView.classList.remove('hidden');
  els.loginPass.value = '';
  els.loginError.classList.add('hidden');
  els.loginUser.focus();
}

function handleUnauthorized() {
  showLogin();
}

function setLoginError(msg) {
  els.loginError.textContent = msg;
  els.loginError.classList.remove('hidden');
}

async function checkAuth() {
  try {
    const data = await api('/api/me');
    if (data.authed) {
      showApp();
      await loadList();
    } else {
      showLogin();
    }
  } catch (err) {
    showLogin();
  }
}

async function doLogin(e) {
  e.preventDefault();
  const u = els.loginUser.value.trim();
  const p = els.loginPass.value;
  if (!u || !p) return setLoginError('请输入账号和密码');
  try {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username: u, password: p }),
    });
    showApp();
    await loadList();
  } catch (err) {
    setLoginError(err.message);
  }
}

async function doLogout() {
  try {
    await api('/api/logout', { method: 'POST' });
  } catch (err) {
    /* 忽略退出接口异常 */
  }
  state.current = null;
  state.docs = [];
  showLogin();
}

// ---------- 图片 / 附件上传 ----------

function insertAtCursor(text) {
  const ta = els.editor;
  const s = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
  const e = ta.selectionEnd != null ? ta.selectionEnd : s;
  const before = ta.value.slice(0, s);
  const after = ta.value.slice(e);
  ta.value = before + text + after;
  ta.focus();
  const pos = s + text.length;
  ta.selectionStart = ta.selectionEnd = pos;
  state.dirty = true;
}

async function uploadFile(file, kind) {
  if (!file) return;
  els.uploadHint.textContent = '上传中…';
  try {
    const fd = new FormData();
    fd.append('file', file);
    const data = await api('/api/upload', { method: 'POST', body: fd });
    const label = data.name || file.name;
    const link = kind === 'image'
      ? `![${label}](${data.url})`
      : `[${label}](${data.url})`;
    insertAtCursor('\n' + link + '\n');
    els.uploadHint.textContent = '';
    toast('已插入 ' + label);
  } catch (err) {
    els.uploadHint.textContent = '';
    toast(err.message);
  }
}

// ---------- 列表 ----------

async function loadList() {
  const kw = els.search.value.trim();
  const data = await api('/api/docs' + (kw ? '?search=' + encodeURIComponent(kw) : ''));
  state.docs = data.docs || [];
  renderList();
  els.count.textContent = `共 ${state.docs.length} 篇文档`;
}

function renderList() {
  els.list.innerHTML = '';
  if (state.docs.length === 0) {
    els.list.innerHTML = '<li class="empty-tip">暂无文档，点「＋ 新建」开始</li>';
    return;
  }
  for (const doc of state.docs) {
    const li = document.createElement('li');
    li.className = 'doc-item' + (doc.name === state.current ? ' active' : '');
    li.innerHTML = `
      <div class="item-name"></div>
      <div class="item-preview"></div>
      <div class="item-meta"></div>`;
    li.querySelector('.item-name').textContent = doc.name;
    li.querySelector('.item-preview').textContent = doc.preview || '';
    li.querySelector('.item-meta').textContent = fmtTime(doc.updatedAt);
    li.addEventListener('click', () => openDoc(doc.name));
    els.list.appendChild(li);
  }
}

// ---------- 打开 / 渲染 ----------

async function openDoc(name) {
  const data = await api('/api/docs/' + encodeURIComponent(name));
  state.current = name;
  state.editing = false;
  els.title.value = data.name;
  els.editor.value = data.content;
  showView();
  renderList();
}

function showView() {
  state.editing = false;
  els.viewPane.classList.remove('hidden');
  els.editPane.classList.add('hidden');
  els.btnEdit.classList.remove('hidden');
  els.btnSave.classList.add('hidden');
  els.btnBack.classList.add('hidden');
  els.btnDelete.classList.remove('hidden');
  els.rendered.innerHTML = renderMarkdown(els.editor.value);
}

function showEdit() {
  state.editing = true;
  els.viewPane.classList.add('hidden');
  els.editPane.classList.remove('hidden');
  els.btnEdit.classList.add('hidden');
  els.btnSave.classList.remove('hidden');
  els.btnBack.classList.remove('hidden');
  els.btnDelete.classList.remove('hidden');
  els.editor.focus();
}

// ---------- 新建 / 保存 / 删除 ----------

function newDoc() {
  const name = prompt('请输入新文档标题：');
  if (name === null) return;
  const clean = name.trim();
  if (!clean) return toast('标题不能为空');
  state.current = null;
  els.title.value = clean;
  els.editor.value = '';
  showEdit();
  els.editor.focus();
}

async function saveDoc() {
  const name = els.title.value.trim();
  if (!name) return toast('文档标题不能为空');
  const content = els.editor.value;
  try {
    await api('/api/docs', {
      method: 'POST',
      body: JSON.stringify({ name, content }),
    });
    state.current = name;
    toast('已保存 ✅');
    await loadList();
    showView();
  } catch (err) {
    toast(err.message);
  }
}

async function deleteDoc() {
  if (!state.current) return toast('当前没有可删除的文档');
  if (!confirm(`确定删除文档「${state.current}」吗？此操作不可恢复。`)) return;
  try {
    await api('/api/docs/' + encodeURIComponent(state.current), { method: 'DELETE' });
    toast('已删除');
    state.current = null;
    els.title.value = '';
    els.editor.value = '';
    els.rendered.innerHTML = '';
    await loadList();
    showView();
  } catch (err) {
    toast(err.message);
  }
}

// ---------- 事件绑定 ----------

els.btnNew.addEventListener('click', newDoc);
els.btnEdit.addEventListener('click', showEdit);
els.btnSave.addEventListener('click', saveDoc);
els.btnDelete.addEventListener('click', deleteDoc);
els.btnBack.addEventListener('click', () => { showView(); loadList(); });
els.loginCard.addEventListener('submit', doLogin);
els.btnLogout.addEventListener('click', doLogout);
els.btnUploadImg.addEventListener('click', () => els.fileImg.click());
els.btnUploadAtt.addEventListener('click', () => els.fileAtt.click());
els.fileImg.addEventListener('change', (e) => {
  uploadFile(e.target.files[0], 'image');
  e.target.value = '';
});
els.fileAtt.addEventListener('change', (e) => {
  uploadFile(e.target.files[0], 'att');
  e.target.value = '';
});

let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadList, 200);
});

els.title.addEventListener('input', () => { state.dirty = true; });
els.editor.addEventListener('input', () => { state.dirty = true; });

// 快捷键：Ctrl/Cmd + S 保存
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (state.editing) saveDoc();
  }
  if (e.key === 'Escape' && state.editing) showView();
});

// 初始加载：先校验登录态
checkAuth();
