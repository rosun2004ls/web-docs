'use strict';

/* web-docs 前端逻辑 */

const $ = (id) => document.getElementById(id);

const state = {
  docs: [],          // 文档列表
  current: null,     // 当前文档名
  editing: false,    // 是否处于编辑态
  dirty: false,      // 是否有未保存改动
  saving: false,     // 是否正在保存（避免并发重复提交）
  loading: false,    // 是否正在程序化载入正文（屏蔽触发的 text-change）
  content: '',       // 当前正文（HTML）
  quill: null,       // Quill 实例
};

let autoSaveTimer = null;
const AUTO_SAVE_DELAY = 800;

// 图片拖拽缩放相关
let resizedImg = null;        // 当前选中的图片
let resizeHandle = null;      // 右下角拖拽控制点
let imgDrag = null;           // 拖拽过程状态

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
  fileImg: $('file-img'),
  fileAtt: $('file-att'),
  btnAttachment: $('btn-attachment'),
  btnTheme: $('btn-theme'),
  confirmModal: $('confirm-modal'),
  confirmMsg: $('confirm-msg'),
  confirmOk: $('confirm-ok'),
  confirmCancel: $('confirm-cancel'),
};

// ---------- 工具 ----------

function toast(msg, ms = 1800) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

/** 是否为窄屏（手机）视图，与 CSS 断点 720px 保持一致。 */
function isMobile() {
  return window.matchMedia('(max-width: 720px)').matches;
}

/** 进入文档视图（移动端隐藏列表）。 */
function enterDocView() {
  els.app.classList.add('doc-open');
}

/** 返回列表视图（移动端隐藏主区）。 */
function exitDocToList() {
  els.app.classList.remove('doc-open');
}

// ---------- 主题（深色/浅色） ----------
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  els.btnTheme.textContent = t === 'dark' ? '☀️' : '🌙';
}
function initTheme() {
  const saved = localStorage.getItem('wd-theme');
  applyTheme(saved === 'dark' ? 'dark' : 'light');
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('wd-theme', cur);
  applyTheme(cur);
}

// ---------- 居中确认弹窗 ----------
function confirmDialog(msg) {
  return new Promise((resolve) => {
    els.confirmMsg.textContent = msg;
    els.confirmModal.classList.remove('hidden');
    const onOk = () => close(true);
    const onCancel = () => close(false);
    const onOverlay = (e) => { if (e.target === els.confirmModal) close(false); };
    const close = (v) => {
      els.confirmModal.classList.add('hidden');
      els.confirmOk.removeEventListener('click', onOk);
      els.confirmCancel.removeEventListener('click', onCancel);
      els.confirmModal.removeEventListener('click', onOverlay);
      resolve(v);
    };
    els.confirmOk.addEventListener('click', onOk);
    els.confirmCancel.addEventListener('click', onCancel);
    els.confirmModal.addEventListener('click', onOverlay);
  });
}

/** 调度一次防抖自动保存（静默，不弹提示）。 */
function scheduleAutoSave() {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => { flushSave(); }, AUTO_SAVE_DELAY);
}

/** 离开/切换前立即把未保存改动静默落盘；无改动或正在保存则直接返回。 */
async function flushSave() {
  if (!state.dirty || state.saving) return;
  await saveDoc({ silent: true });
}

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 归一化 HTML：压缩空白、转义实体、去掉空段落，用于判断“内容是否真的变了”。 */
function normalizeHTML(html) {
  return (html || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<p>\s*<\/p>/gi, '')
    .replace(/\s+/g, '');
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
      await openFirst();
    } else {
      showLogin();
    }
  } catch (err) {
    showLogin();
  }
}

/** 列表加载后默认打开第一篇（手机端停留在列表，由用户自行点开）。 */
async function openFirst() {
  if (state.docs.length && !isMobile()) await openDoc(state.docs[0].name);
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
    await openFirst();
  } catch (err) {
    setLoginError(err.message);
  }
}

async function doLogout() {
  await flushSave();
  try {
    await api('/api/logout', { method: 'POST' });
  } catch (err) {
    /* 忽略退出接口异常 */
  }
  state.current = null;
  state.docs = [];
  exitDocToList();
  showLogin();
}

// ---------- Quill 富文本编辑器 ----------

function initQuill() {
  if (state.quill) return state.quill;
  state.quill = new Quill('#editor', {
    theme: 'snow',
    placeholder: '在此输入正文，支持加粗、标题、颜色、对齐、图片、附件等…',
    modules: { toolbar: '#toolbar' },
  });
  state.quill.root.setAttribute('spellcheck', 'false');
  const toolbar = state.quill.getModule('toolbar');
  toolbar.addHandler('image', onImageClick);
  state.quill.on('text-change', () => {
    if (state.loading) return;
    state.dirty = true;
    scheduleAutoSave();
  });
  // 点中图片显示拖拽控制点，点别处取消选中
  els.editor.addEventListener('click', (e) => {
    const img = e.target && e.target.closest ? e.target.closest('img') : null;
    if (img) selectImage(img); else clearImageSelection();
  });
  state.quill.root.addEventListener('scroll', positionResizeHandle);
  window.addEventListener('resize', positionResizeHandle);
  return state.quill;
}

function quillHTML() {
  if (!state.quill) return state.content;
  const clone = state.quill.root.cloneNode(true);
  clone.querySelectorAll('img.img-selected').forEach(i => i.classList.remove('img-selected'));
  return clone.innerHTML;
}

let loadTimer = null;

function setQuillHTML(html) {
  if (!state.quill) return;
  state.loading = true;
  clearImageSelection();
  if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
  state.quill.root.innerHTML = html || '';
  state.quill.root.querySelectorAll('img.img-selected').forEach(i => i.classList.remove('img-selected'));
  // Quill 的 text-change 可能在载入后异步触发，延迟再放开 loading，避免把载入误判成改动
  loadTimer = setTimeout(() => { state.loading = false; loadTimer = null; }, 150);
}

function insertHtmlAtCursor(html) {
  const range = state.quill.getSelection(true);
  const index = range ? range.index : state.quill.getLength();
  state.quill.clipboard.dangerouslyPasteHTML(index, html);
}

function insertImage(url) {
  const range = state.quill.getSelection(true);
  const index = range ? range.index : state.quill.getLength();
  state.quill.insertEmbed(index, 'image', url, 'user');
}

// ---------- 图片拖拽缩放 ----------

function ensureResizeHandle() {
  if (resizeHandle) return;
  resizeHandle = document.createElement('div');
  resizeHandle.className = 'img-resize-handle';
  resizeHandle.addEventListener('pointerdown', onHandleDown);
  els.editPane.appendChild(resizeHandle);
}

function positionResizeHandle() {
  if (!resizedImg || !resizeHandle) return;
  const rect = resizedImg.getBoundingClientRect();
  const pane = els.editPane.getBoundingClientRect();
  resizeHandle.style.left = (rect.right - pane.left - 7) + 'px';
  resizeHandle.style.top = (rect.bottom - pane.top - 7) + 'px';
}

function selectImage(img) {
  if (resizedImg === img) return;
  clearImageSelection();
  resizedImg = img;
  img.classList.add('img-selected');
  ensureResizeHandle();
  resizeHandle.classList.remove('hidden');
  positionResizeHandle();
}

function clearImageSelection() {
  if (resizedImg) resizedImg.classList.remove('img-selected');
  resizedImg = null;
  if (resizeHandle) resizeHandle.classList.add('hidden');
}

function onHandleDown(e) {
  if (!resizedImg) return;
  e.preventDefault();
  e.stopPropagation();
  const startX = e.clientX;
  const startW = resizedImg.getBoundingClientRect().width;
  const maxW = els.editor.clientWidth;
  imgDrag = { startX, startW, maxW };
  resizeHandle.setPointerCapture(e.pointerId);
  resizeHandle.addEventListener('pointermove', onHandleMove);
  resizeHandle.addEventListener('pointerup', onHandleUp);
}

function onHandleMove(e) {
  if (!imgDrag || !resizedImg) return;
  let w = imgDrag.startW + (e.clientX - imgDrag.startX);
  w = Math.max(60, Math.min(imgDrag.maxW, w));
  resizedImg.style.width = w + 'px';
  resizedImg.style.height = 'auto';
  positionResizeHandle();
}

function onHandleUp() {
  if (imgDrag) {
    imgDrag = null;
    state.dirty = true;
    scheduleAutoSave();
  }
  resizeHandle.removeEventListener('pointermove', onHandleMove);
  resizeHandle.removeEventListener('pointerup', onHandleUp);
  positionResizeHandle();
}

function onImageClick() {
  els.fileImg.click();
}

async function uploadToServer(file) {
  const fd = new FormData();
  fd.append('file', file, file.name || undefined);
  return await api('/api/upload', { method: 'POST', body: fd });
}

els.fileImg.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = await uploadToServer(file);
    insertImage(data.url);
    toast('图片已插入');
  } catch (err) {
    toast(err.message);
  }
});

els.fileAtt.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = await uploadToServer(file);
    const label = data.name || file.name || '附件';
    insertHtmlAtCursor(`<a href="${data.url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    toast('附件已插入 ' + label);
  } catch (err) {
    toast(err.message);
  }
});

els.btnAttachment.addEventListener('click', () => els.fileAtt.click());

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
    li.dataset.name = doc.name;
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

/** 在已有文档名中选一个不重复的默认名：已存在则在后面加序号（未命名、未命名 2、未命名 3…）。 */
function uniqueName(base) {
  const existing = new Set(state.docs.map((d) => d.name));
  if (!existing.has(base)) return base;
  let i = 2;
  while (existing.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}

/** 仅刷新列表里的当前高亮，避免切换文档时整列表重建。 */
function refreshActive() {
  [...els.list.children].forEach((li) => {
    li.classList.toggle('active', li.dataset.name === state.current);
  });
}

// ---------- 打开 / 渲染 ----------

async function openDoc(name) {
  await flushSave();
  const data = await api('/api/docs/' + encodeURIComponent(name));
  state.current = name;
  state.editing = true;
  state.content = data.content || '';
  state.dirty = false;
  els.title.value = data.name;
  showEdit();
  refreshActive();
  enterDocView();
}

function renderView() {
  els.rendered.innerHTML = state.content;
}

function showView() {
  state.editing = false;
  clearImageSelection();
  els.viewPane.classList.remove('hidden');
  els.editPane.classList.add('hidden');
  els.btnEdit.classList.remove('hidden');
  els.btnBack.classList.add('hidden');
  els.btnDelete.classList.remove('hidden');
  renderView();
}

function showEdit() {
  state.editing = true;
  initQuill();
  setQuillHTML(state.content);
  els.viewPane.classList.add('hidden');
  els.editPane.classList.remove('hidden');
  els.btnEdit.classList.add('hidden');
  els.btnBack.classList.remove('hidden');
  els.btnDelete.classList.remove('hidden');
  state.quill.focus();
}

// ---------- 新建 / 保存 / 删除 ----------

async function newDoc() {
  await flushSave();
  const name = uniqueName('未命名');
  const content = '<p><br></p>';
  state.saving = true;
  try {
    await api('/api/docs', {
      method: 'POST',
      body: JSON.stringify({ name, content }),
    });
    state.current = name;
    state.content = content;
    state.dirty = false;
    state.saving = false;
    state.editing = true;
    els.title.value = name;
    setQuillHTML(content);
    showEdit();
    enterDocView();
    await loadList();
  } catch (err) {
    state.saving = false;
    toast(err.message);
  }
}

async function saveDoc(opts = {}) {
  const silent = !!opts.silent;
  const name = els.title.value.trim();
  if (!name) {
    if (!silent) toast('文档标题不能为空');
    return;
  }
  const content = quillHTML();
  // 与载入快照比对（归一化后比较）：标题、正文都没变化则不写盘，避免刷新修改时间
  if (name === state.current && normalizeHTML(content) === normalizeHTML(state.content)) {
    state.dirty = false;
    return;
  }
  if (state.saving) return;        // 正在保存则跳过，避免并发重复提交
  state.saving = true;
  const oldName = state.current;
  try {
    await api('/api/docs', {
      method: 'POST',
      body: JSON.stringify({ name, content }),
    });
    // 改名：新文件写入成功后，删除旧标题对应的旧文件，避免留下一堆前缀副本
    if (oldName && oldName !== name) {
      await api('/api/docs/' + encodeURIComponent(oldName), { method: 'DELETE' }).catch(() => {});
    }
    state.current = name;
    state.content = content;
    state.dirty = false;
    state.saving = false;
    if (!silent) toast('已保存 ✅');
    await loadList();
  } catch (err) {
    state.saving = false;
    toast(err.message);
  }
}

async function deleteDoc() {
  if (!state.current) return toast('当前没有可删除的文档');
  const ok = await confirmDialog(`确定删除文档「${state.current}」吗？此操作不可恢复。`);
  if (!ok) return;
  try {
    await api('/api/docs/' + encodeURIComponent(state.current), { method: 'DELETE' });
    toast('已删除');
    state.current = null;
    state.content = '';
    state.dirty = false;
    els.title.value = '';
    setQuillHTML('');
    els.rendered.innerHTML = '';
    await loadList();
    if (isMobile()) exitDocToList();
    showView();
  } catch (err) {
    toast(err.message);
  }
}

// ---------- 事件绑定 ----------

els.btnNew.addEventListener('click', newDoc);
els.btnEdit.addEventListener('click', showEdit);
els.btnDelete.addEventListener('click', deleteDoc);
els.btnTheme.addEventListener('click', toggleTheme);
els.btnBack.addEventListener('click', async () => {
  await flushSave();
  if (isMobile()) {
    exitDocToList();
  } else {
    showView();
  }
  loadList();
});
els.loginCard.addEventListener('submit', doLogin);
els.btnLogout.addEventListener('click', doLogout);

let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadList, 200);
});

// 标题只标记改动；改名在失焦（或手动保存/切换）时提交，避免每敲一个字就另存出一个副本
els.title.addEventListener('input', () => { state.dirty = true; });
els.title.addEventListener('blur', () => { flushSave(); });

// 快捷键：Ctrl/Cmd + S 保存
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (state.editing) saveDoc();
  }
  if (e.key === 'Escape' && state.editing) showView();
});

// 初始加载：先恢复主题，再校验登录态
initTheme();
checkAuth();
