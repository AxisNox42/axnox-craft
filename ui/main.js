// macOS: native traffic-light buttons replace the custom ones; the install folder is fixed.
if (/Mac/.test(navigator.userAgent) || new URLSearchParams(location.search).get('mac') === '1') document.documentElement.classList.add('mac');

// AxNox Craft UI: shows the app list Rust builds, forwards button presses, and draws job progress
// from `job` events. Filtering by tab/search is the only thing decided here.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function fmtSize(n) {
  if (!n) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const TITLES = {
  all: ['전체 앱', 'AxNox 시리즈 앱을 설치하고 최신으로 유지합니다'],
  installed: ['설치됨', '이 PC에 설치된 AxNox 앱'],
  update: ['업데이트', '새 버전이 나온 앱'],
};

const state = {
  filter: 'all',
  query: '',
  apps: [],
  loading: false,
  error: null,
  jobs: {}, // id -> { phase, pct, message }
};

/* ---------- feedback ---------- */
function showError(msg) {
  $('#errtext').textContent = msg;
  $('#errbar').hidden = false;
}
function hideError() {
  $('#errbar').hidden = true;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}
function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    $('#modal-ok').textContent = okLabel;
    $('#modal').hidden = false;
    const done = (v) => {
      $('#modal').hidden = true;
      $('#modal-ok').onclick = $('#modal-cancel').onclick = $('#modal').onclick = null;
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => e.key === 'Escape' && done(false);
    document.addEventListener('keydown', onKey);
    $('#modal-ok').onclick = () => done(true);
    $('#modal-cancel').onclick = () => done(false);
    $('#modal').onclick = (e) => e.target.id === 'modal' && done(false);
    $('#modal-cancel').focus();
  });
}

/* ---------- data ---------- */
async function refresh() {
  if (state.loading) return;
  state.loading = true;
  renderStatus();
  try {
    const res = await api.invoke('list_apps');
    state.apps = res.apps;
    state.error = res.error;
    if (res.error) showError(res.error);
    else hideError();
  } catch (e) {
    state.error = errText(e);
    showError(state.error);
  } finally {
    state.loading = false;
    render();
  }
}

/* ---------- render ---------- */
const busy = (id) => state.jobs[id] && !['done', 'error'].includes(state.jobs[id].phase);

function visibleApps() {
  const q = state.query.trim().toLowerCase();
  return state.apps.filter((a) => {
    if (state.filter === 'installed' && a.status === 'not_installed') return false;
    if (state.filter === 'update' && a.status !== 'update') return false;
    return !q || a.name.toLowerCase().includes(q) || a.tagline.toLowerCase().includes(q);
  });
}

function logo(a) {
  return a.icon ? `<img src="${esc(a.icon)}" alt="">` : ic('box');
}

function metaHtml(a) {
  const size = a.status !== 'installed' && a.size ? `<span class="num">${fmtSize(a.size)}</span>` : '';
  if (a.status === 'update') return `<span class="pill work">업데이트</span><span class="num">v${esc(a.installed)} → v${esc(a.latest)}</span>${size}`;
  if (a.status === 'installed') {
    const ver = `<span class="num">v${esc(a.installed)}</span>`;
    return `<span class="pill ok">${ic('check')}설치됨</span>${ver}${a.in_catalog ? '' : '<span>목록에 없는 앱</span>'}`;
  }
  if (a.available === false) return `<span class="pill">Mac 버전 준비 중</span><span class="num">v${esc(a.latest)}</span>`;
  return `<span class="pill">새 앱</span><span class="num">v${esc(a.latest)}</span>${size}`;
}

function jobHtml(j) {
  const indeterminate = j.phase !== 'download' || j.pct <= 0;
  const pct = Math.round(j.pct * 100);
  return `<div class="job">
    <div class="job-line"><span>${esc(j.message)}</span><span class="num">${indeterminate ? '' : pct + '%'}</span></div>
    <div class="bar ${indeterminate ? 'busy' : ''}"><i style="--p:${pct}%"></i></div>
  </div>`;
}

function actionsHtml(a) {
  // Craft itself: only update (it restarts), never launch or remove from here.
  if (a.is_self) {
    const self = a.status === 'update'
      ? `<button class="btn primary" data-act="install">${ic('up')}업데이트 후 다시 시작</button>`
      : `<button class="btn" disabled>${ic('check')}지금 사용 중</button>`;
    return `<div class="app-actions">${self}</div>`;
  }
  if (a.available === false && a.status === 'not_installed') {
    return `<div class="app-actions"><button class="btn" disabled title="이 앱은 아직 Mac에서 쓸 수 없습니다">${ic('down')}설치</button></div>`;
  }
  const main =
    a.status === 'not_installed'
      ? `<button class="btn primary" data-act="install">${ic('down')}설치</button>`
      : a.status === 'update'
      ? `<button class="btn primary" data-act="install">${ic('up')}업데이트</button><button class="btn" data-act="launch">${ic('play')}실행</button>`
      : `<button class="btn primary" data-act="launch">${ic('play')}실행</button>`;
  const remove = a.status !== 'not_installed' ? `<span class="grow"></span><button class="btn ghost sm icon danger" data-act="remove" title="제거">${ic('trash')}</button>` : '';
  return `<div class="app-actions">${main}${remove}</div>`;
}

function cardHtml(a, i) {
  const j = state.jobs[a.id];
  const err = j && j.phase === 'error' ? `<div class="meta"><span class="pill bad">${esc(j.message)}</span></div>` : '';
  return `<article class="card lift app" data-id="${esc(a.id)}">
    <div class="app-top">
      <div class="logo">${logo(a)}</div>
      <div class="app-name"><h3>${esc(a.name)}</h3><p title="${esc(a.description || a.tagline)}">${esc(a.tagline || '설명 없음')}</p></div>
    </div>
    <div class="meta">${metaHtml(a)}</div>
    ${err}
    ${busy(a.id) ? jobHtml(j) : actionsHtml(a)}
  </article>`;
}

function emptyHtml() {
  if (state.loading && !state.apps.length) return `<div class="empty">불러오는 중…</div>`;
  if (state.query) return `<div class="empty">"${esc(state.query)}"에 맞는 앱이 없습니다</div>`;
  if (state.filter === 'update') return `<div class="empty">${ic('check')}모든 앱이 최신입니다</div>`;
  if (state.filter === 'installed') return `<div class="empty">아직 설치한 앱이 없습니다</div>`;
  return `<div class="empty">${ic('box')}보여줄 앱이 없습니다<button class="btn sm" data-go="settings">앱 목록 주소 확인</button></div>`;
}

function renderGrid() {
  const list = visibleApps();
  $('#grid').innerHTML = list.length ? list.map(cardHtml).join('') : emptyHtml();
}

function renderCard(id) {
  const el = $(`.app[data-id="${CSS.escape(id)}"]`);
  const a = state.apps.find((x) => x.id === id);
  if (!el || !a) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = cardHtml(a, 0);
  const next = tmp.firstElementChild;
  next.style.animation = 'none';
  el.replaceWith(next);
}

function renderCounts() {
  const n = (f) => state.apps.filter(f).length;
  const updates = n((a) => a.status === 'update');
  $('#cnt-all').textContent = state.apps.length || '';
  $('#cnt-installed').textContent = n((a) => a.status !== 'not_installed') || '';
  const cu = $('#cnt-update');
  cu.textContent = updates || '';
  cu.classList.toggle('hot', updates > 0);
  // Broken icon URL → fall back to the generic box icon.
  $('#grid').addEventListener('error', (e) => {
    if (e.target.tagName === 'IMG') e.target.parentElement.innerHTML = ic('box');
  }, true);
  // Craft's own update restarts it, so "update all" leaves it for its own button.
  const others = n((a) => a.status === 'update' && !a.is_self);
  $('#btn-update-all').hidden = !(state.filter === 'update' && others > 1);
}

function renderStatus() {
  const working = Object.keys(state.jobs).filter(busy).length;
  const st = $('#status');
  const dot = $('.dot', st);
  st.classList.toggle('bad', !!state.error && !state.loading);
  dot.classList.toggle('live', state.loading || working > 0);
  $('#btn-refresh').classList.toggle('spin', state.loading);
  let text;
  if (state.loading) text = '확인 중';
  else if (working) text = `작업 ${working}개 진행 중`;
  else if (state.error) text = '목록 오류';
  else {
    const u = state.apps.filter((a) => a.status === 'update').length;
    text = u ? `업데이트 ${u}개` : '모두 최신';
  }
  $('#status-text').textContent = text;
}

function render() {
  const [title, sub] = TITLES[state.filter] || TITLES.all;
  $('#apps-title').textContent = title;
  $('#apps-sub').textContent = sub;
  renderGrid();
  renderCounts();
  renderStatus();
}

/* ---------- actions ---------- */
async function startJob(cmd, a, firstMsg) {
  state.jobs[a.id] = { phase: 'start', pct: 0, message: firstMsg };
  renderCard(a.id);
  renderStatus();
  try {
    await api.invoke(cmd, { id: a.id });
  } catch (e) {
    state.jobs[a.id] = { phase: 'error', pct: 0, message: errText(e) };
    renderCard(a.id);
    renderStatus();
  }
}

async function onAction(act, a) {
  if (act === 'install' && a.is_self) return selfUpdate(a);
  if (act === 'install') return startJob('install_app', a, '준비 중');
  if (act === 'launch') {
    try {
      await api.invoke('launch_app', { id: a.id });
      toast(`${a.name} 실행`);
    } catch (e) {
      showError(errText(e));
    }
    return;
  }
  if (act === 'remove') {
    const ok = await confirmBox(`${a.name} 제거`, '앱을 이 PC에서 제거합니다. 앱에 저장한 데이터는 남아 있어서 다시 설치하면 이어서 쓸 수 있습니다.', '제거');
    if (ok) startJob('uninstall_app', a, '제거 준비 중');
  }
}

async function selfUpdate(a) {
  if (Object.keys(state.jobs).some(busy)) return showError('다른 앱 작업이 끝난 뒤 Craft를 업데이트하세요');
  const ok = await confirmBox(`${a.name} 업데이트`, `v${a.latest}을(를) 설치하는 동안 Craft가 잠시 닫혔다가 새 버전으로 다시 열립니다.`, '업데이트');
  if (ok) startJob('install_app', a, '준비 중');
}

function onJob(j) {
  state.jobs[j.id] = j;
  if (j.phase === 'done') {
    toast(j.message);
    delete state.jobs[j.id];
    refresh();
    return;
  }
  renderCard(j.id);
  renderStatus();
}

/* ---------- settings ---------- */
async function loadSettings() {
  try {
    const s = await api.invoke('get_settings');
    $('#set-catalog').value = s.catalog;
    $('#set-root').value = s.install_root;
  } catch (e) {
    showError(errText(e));
  }
}
async function saveSettings(reset) {
  const settings = reset ? { catalog: '', install_root: '' } : { catalog: $('#set-catalog').value, install_root: $('#set-root').value };
  try {
    const s = await api.invoke('save_settings', { settings });
    $('#set-catalog').value = s.catalog;
    $('#set-root').value = s.install_root;
    toast('설정을 저장했습니다');
    refresh();
  } catch (e) {
    showError(errText(e));
  }
}

/* ---------- navigation ---------- */
function go(filter) {
  state.filter = filter;
  $$('.nav .tab').forEach((t) => t.classList.toggle('active', t.dataset.filter === filter));
  const settings = filter === 'settings';
  $('#view-settings').classList.toggle('active', settings);
  $('#view-apps').classList.toggle('active', !settings);
  if (settings) loadSettings();
  else render();
}

function bind() {
  $$('.nav .tab').forEach((t) => t.addEventListener('click', () => go(t.dataset.filter)));
  $('#btn-refresh').addEventListener('click', refresh);
  $('#errclose').addEventListener('click', hideError);
  $('#search').addEventListener('input', (e) => {
    state.query = e.target.value;
    renderGrid();
  });
  $('#grid').addEventListener('click', (e) => {
    const goBtn = e.target.closest('[data-go]');
    if (goBtn) return go(goBtn.dataset.go);
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const a = state.apps.find((x) => x.id === btn.closest('.app').dataset.id);
    if (a && !busy(a.id)) onAction(btn.dataset.act, a);
  });
  $('#btn-update-all').addEventListener('click', () => {
    state.apps.filter((a) => a.status === 'update' && !a.is_self && !busy(a.id)).forEach((a) => startJob('install_app', a, '대기 중'));
  });
  $('#set-save').addEventListener('click', () => saveSettings(false));
  $('#set-reset').addEventListener('click', () => saveSettings(true));
  $('#btn-min').addEventListener('click', () => api.win().minimize());
  $('#btn-max').addEventListener('click', () => api.win().toggleMaximize());
  $('#btn-close').addEventListener('click', () => api.win().close());
  window.addEventListener('focus', () => {
    // Apps installed or removed outside Craft show up when the window comes back.
    if (!Object.keys(state.jobs).some(busy)) refresh();
  });
}

hydrateIcons();
bind();
api.listen('job', (e) => onJob(e.payload));
refresh();
