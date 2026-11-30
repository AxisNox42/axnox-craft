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
  all: ['전체 앱', ''],
  installed: ['설치됨', '이 PC에 설치된 AxNox 앱이에요'],
  update: ['업데이트', ''],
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
    renderHub();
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
  return appIcon(a.name, a.icon ? esc(a.icon) : null);
}

/** Version line under the app name: "0.1.0 → 0.2.0 · 3.9 MB". */
function verHtml(a) {
  const size = a.status !== 'installed' && a.size ? ` · ${fmtSize(a.size)}` : '';
  if (a.status === 'update') return `${esc(a.installed)} → ${esc(a.latest)}${size}`;
  if (a.status === 'installed') return `${esc(a.installed)}${a.in_catalog ? ' · 최신' : ''}`;
  return `${esc(a.latest)}${size}`;
}

/** Status tag next to the buttons. */
function tagHtml(a) {
  if (a.status === 'update') return `<span class="tag up">업데이트 있음</span>`;
  if (a.status === 'installed') return a.in_catalog ? `<span class="tag ok">설치됨</span>` : `<span class="tag">목록 밖 앱</span>`;
  if (a.available === false) return `<span class="tag">Mac 버전 준비 중</span>`;
  return `<span class="tag new">새로 나왔어요</span>`;
}

function descText(a) {
  if (a.tagline) return [a.tagline, ''];
  if (!a.in_catalog) return ['Craft 앱 목록에는 없지만 이 PC에 설치돼 있어요.', ' muted'];
  return ['아직 소개 글이 없어요.', ' muted'];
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
    return `<div class="app-actions"><button class="btn" disabled title="이 앱은 아직 Mac에서 쓸 수 없어요">${ic('down')}설치</button></div>`;
  }
  const main =
    a.status === 'not_installed'
      ? `<button class="btn primary" data-act="install">${ic('down')}설치</button>`
      : a.status === 'update'
      ? `<button class="btn" data-act="launch">${ic('play')}실행</button><button class="btn primary" data-act="install">${ic('up')}업데이트</button>`
      : `<button class="btn" data-act="launch">${ic('play')}실행</button>`;
  const remove = a.status !== 'not_installed' ? `<button class="btn ghost icon danger" data-act="remove" title="${esc(a.name)} 제거" aria-label="${esc(a.name)} 제거">${ic('trash')}</button>` : '';
  return `<div class="app-actions">${remove}${main}</div>`;
}

function cardHtml(a, i) {
  const j = state.jobs[a.id];
  const err = j && j.phase === 'error' ? `<div class="app-err">${esc(j.message)}</div>` : '';
  const [desc, muted] = descText(a);
  return `<article class="card app" data-id="${esc(a.id)}" style="--app:${appColor(a.name)}">
    <div class="app-head">
      ${logo(a)}
      <div class="app-name"><h3>${esc(a.name)}</h3><div class="ver num">${verHtml(a)}</div></div>
      ${tagHtml(a)}
    </div>
    <div class="app-body">
      <p class="desc${muted}" title="${esc(a.description || a.tagline)}">${esc(desc)}</p>
      ${err}
      ${busy(a.id) ? jobHtml(j) : actionsHtml(a)}
    </div>
  </article>`;
}

function emptyHtml() {
  if (state.loading && !state.apps.length) return `<div class="empty">앱 목록을 받아오는 중이에요…</div>`;
  if (state.query) return `<div class="empty">"${esc(state.query)}"과(와) 이름이 맞는 앱이 없어요</div>`;
  if (state.filter === 'update') return `<div class="empty">${ic('check')}설치한 앱이 모두 최신이에요</div>`;
  if (state.filter === 'installed') return `<div class="empty">아직 설치한 앱이 없어요<button class="btn sm" data-go="all">전체 앱 보기</button></div>`;
  return `<div class="empty">${ic('box')}앱 목록을 받지 못했어요<button class="btn sm" data-go="settings">앱 목록 주소 확인</button></div>`;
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
  renderSummary();
}

/** "업데이트 3개를 받을 수 있어요 · 합계 30.7 MB  [모두 업데이트]" above the grid. */
function renderSummary() {
  const ups = state.apps.filter((a) => a.status === 'update');
  // Craft's own update restarts it, so "update all" leaves it for its own button.
  const others = ups.filter((a) => !a.is_self && !busy(a.id));
  const show = ups.length > 0 && (state.filter === 'all' || state.filter === 'update') && !state.query;
  $('#sumbar').hidden = !show;
  if (!show) return;
  $('#sum-icons').innerHTML = ups.slice(0, 4).map((a) => appIcon(a.name, a.icon ? esc(a.icon) : null)).join('');
  const total = ups.reduce((s, a) => s + (a.size || 0), 0);
  const self = ups.some((a) => a.is_self) && others.length ? ' · Craft는 카드에서 따로 업데이트해요' : '';
  $('#sum-text').innerHTML = `<b>업데이트 ${ups.length}개</b>를 받을 수 있어요${total ? ` · 합계 ${fmtSize(total)}` : ''}${self}`;
  $('#btn-update-all').hidden = others.length < 1;
}

function renderStatus() {
  const working = Object.keys(state.jobs).filter(busy).length;
  const st = $('#status');
  const dot = $('.dot', st);
  st.classList.toggle('bad', !!state.error && !state.loading);
  dot.classList.toggle('live', state.loading || working > 0);
  $('#btn-refresh').classList.toggle('spin', state.loading);
  let text;
  if (state.loading) text = '새 버전 확인 중';
  else if (working) text = `${working}개 설치하는 중`;
  else if (state.error) text = '목록을 받지 못했어요';
  else text = `${new Date().toTimeString().slice(0, 5)}에 확인했어요`;
  renderSummary();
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

/* ---------- tester (AxNox Hub) ---------- */
const hub = { status: null, checking: false, sending: false, kind: 'general' };

/** Apps feedback can be about: Craft and every installed app (catalog order). */
function feedbackApps() {
  return state.apps.filter((a) => a.is_self || a.status !== 'not_installed');
}

function renderHub() {
  const s = hub.status;
  const on = !!(s && s.connected);
  const pill = $('#hub-pill');
  pill.className = 'pill' + (on && !s.error ? ' ok' : s && s.error ? ' bad' : '');
  pill.textContent = hub.checking ? '확인 중' : on ? (s.error ? '확인 못 함' : '연결됨') : '연결 안 됨';
  $('#hub-join-form').hidden = on;
  $('#hub-joined').hidden = !on;
  if (s) {
    $('#hub-tester').textContent = s.tester ? `테스터 #${s.tester}` : '테스터';
    $('#hub-server-text').textContent = s.server;
    if (!on && !$('#hub-server').value) $('#hub-server').placeholder = s.server;
  }
  $('#hub-dot').className = 'cnt hub-dot' + (on ? (s.error ? ' bad' : ' on') : '');

  const sel = $('#fb-app');
  const prev = sel.value;
  const apps = feedbackApps();
  sel.innerHTML = apps.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.installed ? ' · v' + esc(a.installed) : ''}</option>`).join('');
  if (apps.some((a) => a.id === prev)) sel.value = prev;
  const off = !on || hub.sending;
  $$('#hub-fb select, #hub-fb textarea, #hub-fb .seg button').forEach((el) => (el.disabled = off));
  $('#fb-send').disabled = off || !$('#fb-text').value.trim();
  $('#fb-send span').textContent = hub.sending ? '보내는 중' : '보내기';
  $('#hub-connect').disabled = hub.checking;
}

async function hubCall(cmd, args) {
  hub.checking = true;
  renderHub();
  try {
    hub.status = await api.invoke(cmd, args);
    if (hub.status.error) showError(hub.status.error);
    return true;
  } catch (e) {
    showError(errText(e));
    return false;
  } finally {
    hub.checking = false;
    renderHub();
  }
}

async function hubConnect() {
  const code = $('#hub-code').value.trim();
  if (!code) {
    showError('초대 코드를 입력하세요');
    return $('#hub-code').focus();
  }
  hideError();
  if (await hubCall('hub_connect', { server: $('#hub-server').value, code })) {
    $('#hub-code').value = '';
    toast('AxNox Hub에 연결했습니다');
  }
}

async function hubDisconnect() {
  const ok = await confirmBox('Hub 연결 해제', '이 PC에서 테스터 연결을 지웁니다. 다시 연결하려면 새 초대 코드가 필요합니다.', '연결 해제');
  if (ok && (await hubCall('hub_disconnect'))) toast('연결을 해제했습니다');
}

async function sendFeedback() {
  const a = state.apps.find((x) => x.id === $('#fb-app').value);
  const text = $('#fb-text').value;
  if (!a || !text.trim()) return;
  hub.sending = true;
  renderHub();
  try {
    await api.invoke('hub_feedback', { feedback: { app: a.id, app_name: a.name, version: a.installed || '', kind: hub.kind, text } });
    $('#fb-text').value = '';
    $('#fb-count').textContent = '0';
    hideError();
    toast('피드백을 보냈습니다. 고맙습니다!');
  } catch (e) {
    showError(errText(e));
    // A revoked token: re-check so the join form comes back.
    if (/취소/.test(errText(e))) hubCall('hub_status');
  } finally {
    hub.sending = false;
    renderHub();
  }
}

/* ---------- UI packs ---------- */
const PACK_APPS = [['craft', 'AxNox Craft'], ['emote', 'AxNox Emote'], ['focus', 'AxNox Focus'], ['mail', 'AxNox Mail'], ['switch', 'AxNox Switch']];
const packs = { app: 'craft', local: null, list: null, loading: false, busy: false, error: null };
const packAppName = (k) => (PACK_APPS.find((a) => a[0] === k) || [k, k])[1];

function renderPacks() {
  const sel = $('#pk-app');
  if (!sel.options.length) sel.innerHTML = PACK_APPS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  sel.value = packs.app;
  const on = !!hub.status?.connected;
  const l = packs.local;
  const has = !!(l && l.files.length);
  $('#pk-local-title').textContent = !has ? '기본 화면 사용 중' : l.disabled ? '내 폴더 (꺼 둠)' : l.name ? `「${l.name}」 적용 중` : '내 폴더 적용 중';
  $('#pk-local-sub').textContent = l ? (has ? `파일 ${l.files.length}개 · ${l.files.slice(0, 4).join(', ')}${l.files.length > 4 ? ' …' : ''}` : l.dir) : '';
  $('#pk-local-sub').title = l ? l.dir : '';
  $('#pk-reset').disabled = !has || packs.busy;
  $('#pk-upload').disabled = !on || !has || packs.busy;
  if (l && !$('#pk-name').value && l.name) $('#pk-name').value = l.name;

  const box = $('#pk-list');
  if (!on) return (box.innerHTML = '<p class="pk-msg">Hub에 연결하면 다른 테스터가 올린 팩을 받을 수 있습니다.</p>');
  if (packs.loading && !packs.list) return (box.innerHTML = '<p class="pk-msg">불러오는 중…</p>');
  if (packs.error) return (box.innerHTML = `<p class="pk-msg">${esc(packs.error)}</p>`);
  if (!packs.list || !packs.list.length) return (box.innerHTML = `<p class="pk-msg">아직 ${esc(packAppName(packs.app))} 팩이 없습니다. 첫 팩을 올려 보세요.</p>`);
  box.innerHTML = packs.list
    .map(
      (p) => `<div class="pk-row" data-id="${p.id}">
      <div class="pk-info">
        <b>${esc(p.name)}${p.has_script ? '<span class="pk-js" title="앱 권한으로 실행되는 코드(.js/.html)가 들어 있습니다">코드 포함</span>' : ''}</b>
        ${p.description ? `<span class="desc">${esc(p.description)}</span>` : ''}
        <span class="pk-meta">${p.mine ? '내가 올림' : `테스터 #${p.author}`} · ${fmtSize(Math.round((p.size * 3) / 4))} · 받은 수 ${p.downloads}</span>
      </div>
      <div class="pk-acts">
        ${p.mine ? '<button class="btn ghost sm icon danger" data-pk="delete" title="내 팩 지우기" aria-label="내 팩 지우기"><i data-ic="trash"></i></button>' : ''}
        <button class="btn sm" data-pk="install" ${packs.busy ? 'disabled' : ''}><i data-ic="down"></i><span>설치</span></button>
      </div>
    </div>`,
    )
    .join('');
  hydrateIcons(box);
}

async function loadPacks() {
  const app = packs.app;
  packs.error = null;
  packs.loading = true;
  renderPacks();
  try {
    packs.local = await api.invoke('ui_local', { app });
    if (hub.status?.connected) packs.list = await api.invoke('ui_packs', { app });
  } catch (e) {
    if (app === packs.app) packs.error = errText(e);
  } finally {
    packs.loading = false;
    if (app === packs.app) renderPacks();
  }
}

async function packAction(act, p) {
  const name = packAppName(p.app);
  if (act === 'install') {
    const has = packs.local && packs.local.files.length;
    let text = `${name}의 화면 폴더를 「${p.name}」 팩 파일로 바꿉니다.`;
    if (has) text += ' 지금 폴더에 있는 파일은 지워집니다.';
    if (p.has_script) text += '\n\n이 팩에는 앱 권한으로 실행되는 코드(.js/.html)가 들어 있습니다. 메일 읽기·앱 설치처럼 그 앱이 할 수 있는 일을 모두 할 수 있으니, 믿을 수 있는 사람이 만든 팩만 설치하세요.';
    if (!(await confirmBox('UI 팩 설치', text, '설치'))) return;
  } else if (!(await confirmBox('내 팩 지우기', `Hub에서 「${p.name}」 팩을 지웁니다. 이미 받은 사람의 화면은 그대로입니다.`, '지우기'))) return;
  packs.busy = true;
  renderPacks();
  try {
    if (act === 'install') {
      packs.local = await api.invoke('ui_install', { id: p.id });
      p.downloads++;
      toast(`${name}을(를) 다시 켜면 적용됩니다`);
    } else {
      await api.invoke('ui_delete_pack', { id: p.id });
      packs.list = packs.list.filter((x) => x.id !== p.id);
      toast('팩을 지웠습니다');
    }
    hideError();
  } catch (e) {
    showError(errText(e));
  } finally {
    packs.busy = false;
    renderPacks();
  }
}

async function packReset() {
  const name = packAppName(packs.app);
  if (!(await confirmBox('기본 화면으로', `${name}의 화면 폴더를 지웁니다. 앱을 다시 켜면 기본 화면으로 돌아갑니다.`, '기본으로'))) return;
  try {
    packs.local = await api.invoke('ui_reset', { app: packs.app });
    toast(`${name}을(를) 다시 켜면 기본 화면이 됩니다`);
  } catch (e) {
    showError(errText(e));
  }
  renderPacks();
}

async function packUpload() {
  const name = $('#pk-name').value.trim();
  if (!name) {
    showError('팩 이름을 적어 주세요');
    return $('#pk-name').focus();
  }
  const files = packs.local ? packs.local.files : [];
  const js = files.some((f) => /\.(js|html)$/.test(f));
  const text = `${packAppName(packs.app)} 화면 폴더의 파일 ${files.length}개를 「${name}」(으)로 Hub에 올립니다. 다른 테스터가 받아 쓸 수 있습니다.` + (js ? '\n\n코드(.js/.html)가 들어 있어 받는 사람에게 경고가 표시됩니다.' : '');
  if (!(await confirmBox('UI 팩 올리기', text, '올리기'))) return;
  packs.busy = true;
  renderPacks();
  try {
    await api.invoke('ui_upload', { app: packs.app, name, description: $('#pk-desc').value });
    $('#pk-desc').value = '';
    $('#pk-share').open = false;
    hideError();
    toast('UI 팩을 올렸습니다');
    packs.list = await api.invoke('ui_packs', { app: packs.app });
  } catch (e) {
    showError(errText(e));
  } finally {
    packs.busy = false;
    renderPacks();
  }
}

/* ---------- navigation ---------- */
const PAGES = { settings: '#view-settings', hub: '#view-hub' };
function go(filter) {
  state.filter = filter;
  $$('.nav .tab').forEach((t) => t.classList.toggle('active', t.dataset.filter === filter));
  const page = PAGES[filter] || '#view-apps';
  $$('.main .page').forEach((p) => p.classList.toggle('active', '#' + p.id === page));
  if (filter === 'settings') loadSettings();
  else if (filter === 'hub') {
    renderHub();
    renderPacks();
    hubCall('hub_status').then(loadPacks);
  } else render();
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
  $('#hub-connect').addEventListener('click', hubConnect);
  $('#hub-code').addEventListener('keydown', (e) => e.key === 'Enter' && hubConnect());
  $('#hub-disconnect').addEventListener('click', hubDisconnect);
  $('#hub-recheck').addEventListener('click', () => hubCall('hub_status'));
  $('#fb-kind').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    hub.kind = b.dataset.kind;
    $$('#fb-kind button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-checked', x === b);
    });
  });
  $('#fb-text').addEventListener('input', (e) => {
    $('#fb-count').textContent = e.target.value.length;
    $('#fb-send').disabled = !hub.status?.connected || hub.sending || !e.target.value.trim();
  });
  $('#fb-send').addEventListener('click', sendFeedback);
  $('#pk-app').addEventListener('change', (e) => {
    packs.app = e.target.value;
    packs.list = null;
    packs.local = null;
    $('#pk-name').value = '';
    loadPacks();
  });
  $('#pk-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pk]');
    const p = b && packs.list.find((x) => x.id === Number(b.closest('.pk-row').dataset.id));
    if (p && !packs.busy) packAction(b.dataset.pk, p);
  });
  $('#pk-folder').addEventListener('click', async () => {
    try {
      await api.invoke('ui_open_folder', { app: packs.app });
      setTimeout(loadPacks, 400);
    } catch (e) {
      showError(errText(e));
    }
  });
  $('#pk-reset').addEventListener('click', packReset);
  $('#pk-upload').addEventListener('click', packUpload);
  $('#pk-guide').addEventListener('click', (e) => {
    e.preventDefault();
    api.invoke('open_url', { url: 'https://github.com/AxisNox42/axnox-ui#readme' }).catch((x) => showError(errText(x)));
  });
  $('#set-save').addEventListener('click', () => saveSettings(false));
  $('#set-reset').addEventListener('click', () => saveSettings(true));
  $('#btn-min').addEventListener('click', () => api.win().minimize());
  $('#btn-max').addEventListener('click', () => api.win().toggleMaximize());
  $('#btn-close').addEventListener('click', () => api.win().close());
  window.addEventListener('focus', () => {
    // Apps installed or removed outside Craft show up when the window comes back.
    if (!Object.keys(state.jobs).some(busy)) refresh();
    // Files dropped into a UI folder show up when the window comes back.
    if (state.filter === 'hub' && !packs.busy) api.invoke('ui_local', { app: packs.app }).then((l) => ((packs.local = l), renderPacks())).catch(() => {});
  });
}

hydrateIcons();
hydrateAppIcons();
// Broken catalog icon URL → fall back to the built-in mark / letter tile.
$('#grid').addEventListener('error', (e) => {
  if (e.target.tagName !== 'IMG') return;
  const card = e.target.closest('.app');
  const a = card && state.apps.find((x) => x.id === card.dataset.id);
  if (a) e.target.parentElement.outerHTML = appIcon(a.name);
}, true);
bind();
// The nav dot shows whether this PC is joined as a tester.
// A revoked token is forgotten by this check, so say why (offline errors stay quiet here).
api.invoke('hub_status').then((s) => {
  hub.status = s;
  if (!s.connected && s.error) showError(s.error);
  renderHub();
}).catch(() => {});
api.listen('job', (e) => onJob(e.payload));
refresh();
